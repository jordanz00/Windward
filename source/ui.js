// Places, studio chrome, hour and weather menus.
function putPlace(p) {
  WP_KEYS.forEach((k) => { wp[k] = p[k]; });
  wp.deep[0] = p.deep[0]; wp.deep[1] = p.deep[1]; wp.deep[2] = p.deep[2];
  wp.shal[0] = p.shal[0]; wp.shal[1] = p.shal[1]; wp.shal[2] = p.shal[2];
  wp.mood[0] = p.mood[0]; wp.mood[1] = p.mood[1]; wp.mood[2] = p.mood[2]; wp.mood[3] = p.mood[3];
}
// The view the island opens on: a slow look round the lagoon from a little above it.
function openOrbit() {
  const s = spots[3] || spots[0];
  putPlace(WATER);
  trip = null;
  orbit = true;
  targetX = s.x + Math.sin(s.yaw) * 14;
  targetZ = s.z - Math.cos(s.yaw) * 14;
  orbitYaw = s.yaw + Math.PI; orbitPitch = 0.36; orbitDist = 22;
  applyOrbitPose();
  markPlace(-1);
}
function applyOrbitPose() {
  const op = -orbitPitch;
  const cp = Math.cos(op), sp = Math.sin(op);
  const fx = Math.sin(orbitYaw) * cp;
  const fy = sp;
  const fz = -Math.cos(orbitYaw) * cp;
  camX = targetX - fx * orbitDist;
  camY = 0.4 - fy * orbitDist;
  camZ = targetZ - fz * orbitDist;
  yaw = orbitYaw;
  pitch = op;
}
function showCaption(p) {
  const el = $('caption');
  if (!el) return;
  el.replaceChildren();
  const b = document.createElement('b');
  b.textContent = p.title;
  const s = document.createElement('span');
  s.textContent = p.line;
  el.append(b, s);
  el.classList.add('show');
  capTimer = 3.6;
}
function markPlace(i) {
  // Places strip lists SPACES; highlight every card whose spot matches this place.
  document.querySelectorAll('#places button').forEach((b, n) => {
    const s = SPACES[n];
    const on = !!(s && s.spot === i);
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}
function markSpace(i) {
  document.querySelectorAll('#places button').forEach((b, n) => {
    const on = n === i;
    b.classList.toggle('on', on);
    if (on) b.setAttribute('aria-current', 'true');
    else b.removeAttribute('aria-current');
  });
}
function syncPlacesOpen() {
  const b = $('placebtn');
  if (!b) return;
  b.setAttribute('aria-controls', 'places');
  b.setAttribute('aria-expanded', document.body.classList.contains('places-open') ? 'true' : 'false');
}
function releaseSpace() {
  envCineRelease();
  markSpace(-1);
}
function spaceSpec(i) {
  const s = SPACES[i];
  const spec = { hour: s.hour, wx: s.wx, v: s.v, wet: s.wet, dur: s.dur, id: i, astroDay: 0, spaceId: 0 };
  // Moonlit Island keeps its weather row and its ease, and lands on the hour tonight's
  // real moon stands highest, once the island sun is below the twilight.
  if (i === 6 && typeof astroMoonlitHour === 'function') {
    const pick = astroMoonlitHour();
    spec.hour = pick.hour;
    spec.astroDay = pick.day;
    spec.spaceId = 7;
  }
  return spec;
}
// Apply space i. By default eases hour/weather; snap jumps them. keepEnv leaves weather,
// clouds, and time of day alone (Places strip + number keys). cam snaps to the composed
// framing (shots[]) on this frame: position, exposure, and immersion. No fly arc.
function applySpace(i, opt) {
  const s = SPACES[i];
  if (!s) return;
  const o = opt || {};
  if (!o.keepEnv) {
    const same = env.spacePick === i && (env._cine || env.pin);
    if (o.snap) envCineSnap(spaceSpec(i));
    else if (!same) envCineBegin(spaceSpec(i));
  }
  markSpace(i);
  if (o.cam && (s.cave || (s.spot != null && spots[s.spot]))) { trip = null; goShot(i); }
  if (!o.quiet) showCaption(s);
}
// Go to place i. animate=true still flies the scenic arc (spacecam / legacy); chrome snaps.
function goPlace(i, animate) {
  const s = spots[i];
  if (!s || !PLACES[i]) return;
  markPlace(i);
  showCaption(PLACES[i]);
  if (!animate) { trip = null; goSpot(i); return; }
  orbit = false;
  mode = 2;
  setFlyMode(true);
  const apart = Math.hypot(s.x - camX, s.y - camY, s.z - camZ);
  // One smooth arc, as high as it has to be to pass over the ground and the trees between.
  const clear = Math.min(22, apart * 0.25);
  let lift = Math.min(72, apart * 0.28);
  for (let k = 1; k < 48 && apart > 2; k++) {
    const u = ease01(k / 48), arc = Math.sin(Math.PI * u);
    const g = fieldSample(world, camX + (s.x - camX) * u, camZ + (s.z - camZ) * u);
    // Close to either end only the ground matters: one end may be under water.
    const need = arc > 0.2 ? Math.max(g, 0) + clear * Math.min(1, arc * 1.2) : g + 0.4;
    lift = Math.max(lift, Math.min(150, (need - camY - (s.y - camY) * u) / arc));
  }
  trip = { t: 0, dur: Math.min(7, 2 + (apart + lift) / 80), i: i, x: camX, y: camY, z: camZ, yaw: yaw, pitch: pitch, lift: lift, far: apart > 2 };
}
function advanceTrip(dt) {
  const s = spots[trip.i];
  trip.t += dt;
  const u = smoother01(trip.t / trip.dur);
  if (u >= 1) { const i = trip.i; trip = null; goSpot(i); return; }
  const arc = Math.sin(Math.PI * u);
  camX = trip.x + (s.x - trip.x) * u;
  camZ = trip.z + (s.z - trip.z) * u;
  camY = trip.y + (s.y - trip.y) * u + arc * trip.lift;
  // Never through the ground, whatever the arc missed. Both ends are exact: one is under water.
  const d = Math.min(2, fieldSample(world, camX, camZ) + 0.5 - camY);
  if (d > -2 && trip.far) camY += (d + 2) * (d + 2) / 8 * Math.min(1, arc * 8);
  // The look arrives a little before the body, so the flight feels aimed.
  const look = smoother01(Math.min(1, (trip.t / trip.dur) * 1.22));
  yaw = lerpAng(trip.yaw, s.yaw, look);
  // Looking a little down at the island while high over it.
  pitch = trip.pitch + (s.pitch - trip.pitch) * look - arc * Math.min(0.3, trip.lift / 150);
}
function dropRipple(cx, cy) {
  const canvas = $('c');
  const rect = canvas.getBoundingClientRect();
  const nx = ((cx - rect.left) / rect.width) * 2 - 1;
  const ny = 1 - ((cy - rect.top) / rect.height) * 2;
  cameraVectors(yaw, pitch, fwd, right, up);
  const th = Math.tan((60 * Math.PI / 180) * 0.5);
  const aspect = rect.width / Math.max(rect.height, 1);
  let dx = fwd[0] + right[0] * nx * th * aspect + up[0] * ny * th;
  let dy = fwd[1] + right[1] * nx * th * aspect + up[1] * ny * th;
  let dz = fwd[2] + right[2] * nx * th * aspect + up[2] * ny * th;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  if (dy > -0.0008) return;
  const t = -camY / dy;
  if (t < 0.2 || t > 500) return;
  const x = camX + dx * t;
  const z = camZ + dz * t;
  const half = simDomain * 0.5;
  if (Math.abs(x - (simOx + half)) > half * 0.9 || Math.abs(z - (simOz + half)) > half * 0.9) {
    simOx = x - half;
    simOz = z - half;
    ripClear = 1;
  }
  pendingSplat = { x: x, z: z, s: 0.34 * wp.disturb, r: Math.max(0.35, wp.ripSize) };
}
function bindStudio() {
  const nav = $('places');
  if (!nav) return;
  // One Places strip: keys 1–9. Click snaps the camera; weather/clouds/hour stay put.
  SPACES.forEach((p, id) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card';
    const sw = document.createElement('i');
    sw.style.background = p.swatch;
    sw.textContent = String(id + 1);
    const name = document.createElement('b');
    name.textContent = p.title;
    const line = document.createElement('span');
    line.textContent = p.line;
    b.append(sw, name, line);
    b.addEventListener('click', () => {
      document.body.classList.remove('hour-open', 'weather-open');
      document.body.classList.add('places-open');
      applySpace(id, { cam: true, keepEnv: true });
    });
    nav.append(b);
  });
  markSpace(env.spacePick);
  $('placebtn').addEventListener('click', () => {
    document.body.classList.remove('hour-open', 'weather-open');
    document.body.classList.toggle('places-open');
    syncPlacesOpen();
  });
  bindPickMenus();
  bindDepthHold('sinkbtn', 1);
  bindDepthHold('risebtn', -1);
  $('walkbtn').addEventListener('click', () => {
    trip = null;
    orbit = false;
    setFlyMode(false);
    mode = 2;
    document.body.classList.add('playing', 'studio');
    document.body.classList.remove('places-open', 'cinema');
    syncPlacesOpen();
    showModeHint(false);
    if (!coarseOnly()) tryLockPointer();
  });
  const flyBtn = $('flybtn');
  if (flyBtn) flyBtn.addEventListener('click', () => {
    trip = null;
    orbit = false;
    mode = 2;
    document.body.classList.add('playing', 'studio');
    document.body.classList.remove('places-open', 'cinema');
    syncPlacesOpen();
    setFlyMode(true);
    showModeHint(true);
    if (!coarseOnly()) tryLockPointer();
  });
  const musicBtn = $('musicbtn');
  if (musicBtn) musicBtn.addEventListener('click', () => { musicOn = !musicOn; paintMusic(); });
  const sfxBtn = $('sfxbtn');
  if (sfxBtn) sfxBtn.addEventListener('click', () => setSfx(!sfxOn));
  paintSfx();
  $('watchbtn').addEventListener('click', () => {
    const on = !document.body.classList.contains('cinema');
    document.body.classList.toggle('cinema', on);
    document.body.classList.remove('places-open', 'cinema-peek');
    syncPlacesOpen();
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {});
  });
  addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) document.body.classList.remove('cinema', 'cinema-peek');
  });
  addEventListener('mousemove', (e) => {
    if (!document.body.classList.contains('cinema')) return;
    document.body.classList.toggle('cinema-peek', e.clientY > innerHeight - 88);
  });
}

const SIM_WGSL = `struct Sim {
  splat: vec4<f32>,
  k: vec4<f32>,
  origin: vec2<f32>,
  pad: vec2<f32>,
}
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<uniform> S: Sim;
struct SV { @builtin(position) clip: vec4<f32> }
@vertex fn vs(@builtin(vertex_index) i: u32) -> SV {
  var p = array<vec2<f32>, 3>(vec2<f32>(-1.0, -1.0), vec2<f32>(3.0, -1.0), vec2<f32>(-1.0, 3.0));
  var o: SV;
  o.clip = vec4<f32>(p[i], 0.0, 1.0);
  return o;
}
@fragment fn fs(in: SV) -> @location(0) vec4<f32> {
  let dim = 256;
  let p = vec2<i32>(in.clip.xy);
  let c = textureLoad(srcTex, p, 0);
  let h = c.r;
  let v = c.g;
  let L = textureLoad(srcTex, clamp(p + vec2<i32>(-1, 0), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let R = textureLoad(srcTex, clamp(p + vec2<i32>(1, 0), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let U = textureLoad(srcTex, clamp(p + vec2<i32>(0, -1), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let D = textureLoad(srcTex, clamp(p + vec2<i32>(0, 1), vec2<i32>(0), vec2<i32>(dim - 1)), 0).r;
  let lap = L + R + U + D - 4.0 * h;
  let edge = f32(p.x == 0 || p.y == 0 || p.x == dim - 1 || p.y == dim - 1);
  var nv = v * mix(S.k.y, 0.8, edge) + lap * S.k.x;
  var nh = h + nv;
  let uv = (vec2<f32>(p) + vec2<f32>(0.5)) / f32(dim);
  let xz = S.origin + uv * S.k.z;
  let d = length(xz - S.splat.xy);
  let rad = max(S.splat.w, 0.35);
  if (S.splat.z != 0.0 && d < rad * 3.2) {
    let g = exp(-(d * d) / (rad * rad));
    let ring = exp(-(d * d) / (rad * rad * 2.6));
    nh += S.splat.z * (g * 1.15 - ring * 0.62);
  }
  return vec4<f32>(clamp(nh, -1.6, 1.6), clamp(nv, -0.8, 0.8), 0.0, 1.0);
}
`;

let audio = null;
let score = null;
let muted = false;
let musicOn = true;
// Everything the island makes by itself: surf, wind, rain, birds, insects, frogs, bubbles.
// The music is not one of them and has its own switch.
let sfxOn = true;
try { sfxOn = localStorage.getItem('ww-sfx') !== '0'; } catch (e) {}
let musicVol = 0.88;

function setSfx(on) {
  sfxOn = on;
  try { localStorage.setItem('ww-sfx', on ? '1' : '0'); } catch (e) {}
  // A short ramp, so that the switch is not itself a click.
  if (audio) audio.sfx.gain.setTargetAtTime(on ? 1 : 0, audio.ac.currentTime, 0.03);
  paintSfx();
}
function paintSfx() {
  const b = $('sfxbtn');
  if (!b) return;
  b.textContent = sfxOn ? 'Sound' : 'Muted';
  b.setAttribute('aria-pressed', sfxOn ? 'true' : 'false');
}
function paintMusic() {
  const b = $('musicbtn');
  if (!b) return;
  b.textContent = musicOn ? 'Music' : 'Quiet';
  b.setAttribute('aria-pressed', musicOn ? 'true' : 'false');
}

const K = Object.create(null);
const ARROWS = { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD' };
['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'Space', 'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight'].forEach((c) => { K[c] = 0; });
let lookX = 0, lookY = 0, lookYawAdd = 0, lookPitchAdd = 0, dragging = false, touchN = 0;
let stickX = 0, stickZ = 0, stickSprint = 0, touchDive = 0, wet = false;
const finger = new Map();
let moveId = null, lookId = null;
let velX = 0, velY = 0, velZ = 0, hop = 0, hopV = 0;
// What a walker cannot pass through: trunks, boulders and the skiff as upright columns,
// coral and sea stacks as domes. Each is a circle on the plan at the eye's height.
let walkHits = []; // x, z, radius of each column, as it is planted
let reefBlocks = null;
let walkC = null, walkL = null, walkGrid = null; // x, z, radius, centre height, dome?; links; 4 m cells of both
// The pad keeps the near plane out of the bark and no more: a walker fits between any two
// trunks that stand apart.
const WALK_PAD = 0.22, WALK_CELL = 4;
const walkOut = [0, 0];
// The height the eye came to stand at on the last step, before any easing toward it.
let walkEye = 1e9;

// T / Hour and R / Weather open pickers. Shift+T / Shift+R still step for capture.
function stepHour(back) {
  releaseSpace();
  envNextStop(back);
  envSnapHour(env.goal != null ? env.goal : env.hour);
  showCaption(envLabel());
  paintPickMenus();
}
function stepWeather(back) {
  releaseSpace();
  const names = Object.keys(WEATHER), i = names.indexOf(env.wx) + (back ? -1 : 1);
  env.auto = i < 0 || i >= names.length;
  if (env.auto) {
    env.hold = 240;
  } else {
    envSet(names[(i + names.length) % names.length], true);
    env.hold = 1e9;
  }
  showCaption(envLabel());
  paintPickMenus();
}
function syncPickOpen() {
  const hourBtn = $('hourbtn'), skyBtn = $('skybtn');
  if (hourBtn) hourBtn.setAttribute('aria-expanded', document.body.classList.contains('hour-open') ? 'true' : 'false');
  if (skyBtn) skyBtn.setAttribute('aria-expanded', document.body.classList.contains('weather-open') ? 'true' : 'false');
  syncPlacesOpen();
}
// Close Hour / Weather pick trays and return to the chrome dock.
function closePickMenus() {
  document.body.classList.remove('hour-open', 'weather-open');
  syncPickOpen();
}
function pickHour(stopH) {
  releaseSpace();
  envSnapHour(stopH);
  // Leave the Hour menu open next to the chrome so another stop can be chosen.
  document.body.classList.remove('weather-open', 'places-open');
  document.body.classList.add('hour-open');
  showCaption(envLabel());
  paintPickMenus();
  syncPickOpen();
}
function pickWeather(wx) {
  releaseSpace();
  if (wx === 'auto') {
    env.auto = true;
    env.hold = 240;
  } else {
    env.auto = false;
    envSet(wx, true);
    env.hold = 1e9;
  }
  // Leave the Weather menu open next to the chrome so another kind can be chosen.
  document.body.classList.remove('hour-open', 'places-open');
  document.body.classList.add('weather-open');
  showCaption(envLabel());
  paintPickMenus();
  syncPickOpen();
}
function paintPickMenus() {
  const hourMenu = $('hourmenu');
  if (hourMenu) {
    const from = env.goal != null ? env.goal : env.hour;
    hourMenu.querySelectorAll('button[data-h]').forEach((b) => {
      const h = +b.dataset.h;
      b.classList.toggle('on', Math.abs(h - from) < 0.2);
    });
  }
  const wxMenu = $('weathermenu');
  if (wxMenu) {
    wxMenu.querySelectorAll('button[data-wx]').forEach((b) => {
      const id = b.dataset.wx;
      const held = !!(env.pin || env._cine);
      b.classList.toggle('on', !held && (id === 'auto' ? env.auto : (!env.auto && id === env.wx)));
    });
  }
}
function makePickBack(menu) {
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'back';
  back.textContent = 'Back';
  back.setAttribute('aria-label', 'Back to menu');
  back.addEventListener('click', (e) => {
    e.stopPropagation();
    closePickMenus();
  });
  menu.prepend(back);
  return back;
}
function bindPickMenus() {
  const hourMenu = $('hourmenu'), wxMenu = $('weathermenu');
  if (hourMenu && !hourMenu.dataset.ready) {
    hourMenu.dataset.ready = '1';
    makePickBack(hourMenu);
    DAY_STOPS.forEach(([h, name]) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.h = String(h);
      b.textContent = name;
      b.addEventListener('click', () => pickHour(h));
      hourMenu.append(b);
    });
  }
  if (wxMenu && !wxMenu.dataset.ready) {
    wxMenu.dataset.ready = '1';
    makePickBack(wxMenu);
    const auto = document.createElement('button');
    auto.type = 'button';
    auto.dataset.wx = 'auto';
    auto.textContent = 'Auto';
    auto.addEventListener('click', () => pickWeather('auto'));
    wxMenu.append(auto);
    Object.keys(WEATHER).forEach((id) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.wx = id;
      b.textContent = WEATHER[id][0];
      b.addEventListener('click', () => pickWeather(id));
      wxMenu.append(b);
    });
  }
  const hourBtn = $('hourbtn'), skyBtn = $('skybtn');
  if (hourBtn) {
    hourBtn.setAttribute('aria-controls', 'hourmenu');
    hourBtn.setAttribute('aria-expanded', 'false');
    hourBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      document.body.classList.remove('places-open', 'weather-open');
      document.body.classList.toggle('hour-open');
      paintPickMenus();
      syncPickOpen();
    });
  }
  if (skyBtn) {
    skyBtn.setAttribute('aria-controls', 'weathermenu');
    skyBtn.setAttribute('aria-expanded', 'false');
    skyBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (document.pointerLockElement) document.exitPointerLock();
      document.body.classList.remove('places-open', 'hour-open');
      document.body.classList.toggle('weather-open');
      paintPickMenus();
      syncPickOpen();
    });
  }
  paintPickMenus();
  syncPickOpen();
}
function paintMoveMode() {
  const w = $('walkbtn'), f = $('flybtn');
  if (w) w.setAttribute('aria-pressed', fly ? 'false' : 'true');
  if (f) f.setAttribute('aria-pressed', fly ? 'true' : 'false');
}
function paintDepthButtons() {
  const show = coarseOnly() && (fly || wet);
  const s = $('sinkbtn'), r = $('risebtn');
  if (s) s.hidden = !show;
  if (r) r.hidden = !show;
  if (!show) touchDive = 0;
}
function bindDepthHold(id, dir) {
  const b = $(id);
  if (!b || b.dataset.ready) return;
  b.dataset.ready = '1';
  const down = (e) => {
    e.preventDefault();
    e.stopPropagation();
    try { b.setPointerCapture(e.pointerId); } catch (err) {}
    touchDive = dir;
    b.setAttribute('aria-pressed', 'true');
  };
  const up = () => {
    if (touchDive === dir) touchDive = 0;
    b.setAttribute('aria-pressed', 'false');
  };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
}
function setFlyMode(on) {
  fly = !!on;
  if (fly) { dive = 0; wet = false; }
  velX = velY = velZ = 0;
  paintMoveMode();
  paintDepthButtons();
}
function showModeHint(flying) {
  hintEl.textContent = coarseOnly()
    ? (flying
      ? 'Drag the left side to fly. Drag the right side to look. Down and Up are in the bar.'
      : 'Drag the left side to move. Drag the right side to look. In the water, Down and Up are in the bar.')
    : (flying
      ? 'Mouse looks. W flies. Space up, Q down. F walks.'
      : 'Mouse looks. WASD moves. Shift runs. F flies.');
  showHint = 6;
  hintEl.classList.add('show');
}
function tryLockPointer() {
  const canvas = $('c');
  if (!canvas || document.pointerLockElement === canvas || qstr.has('shot')) return;
  const fail = () => {
    hintEl.textContent = 'Click the picture to look';
    showHint = 4;
    hintEl.classList.add('show');
  };
  try {
    const req = canvas.requestPointerLock({ unadjustedMovement: true });
    if (req && typeof req.then === 'function') req.catch(fail);
  } catch (err) {
    try { canvas.requestPointerLock(); } catch (e2) { fail(); }
  }
}
// Opaque swapchain paints black on configure — cover hides that gap until first present.
// Do NOT keep this until Enter: the cover is sky blue (#8eb0c4) and reads as a dead solid screen.
function dismissBootCover() {
  const bootCover = $('bootcover');
  if (!bootCover || bootCover.dataset.dismissed === '1') return;
  bootCover.dataset.dismissed = '1';
  bootCover.classList.add('gone');
  setTimeout(() => { try { bootCover.remove(); } catch (e) {} }, 400);
}
