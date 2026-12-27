// Menu, moon aim, and place snaps.
function openMenu() {
  if (mode === 0) return;
  mode = 0;
  document.body.classList.remove('playing', 'places-open', 'hour-open', 'weather-open', 'cinema', 'cinema-peek', 'locked');
  syncPickOpen();
  velX = velY = velZ = 0;
  if (document.pointerLockElement) document.exitPointerLock();
}
// Point the camera at tonight's moon. The moon in the uniform is turned by sunAng; the
// camera is not, so the aim uses that same turn. moonview=land keeps the coast in frame.
function aimMoon() {
  envLight(env.cover || 0);
  const m = env.moon, a = (typeof wp !== 'undefined' && wp.sunAng) || 0;
  const ca = Math.cos(a), sa = Math.sin(a);
  const x = m[0] * ca - m[2] * sa, y = m[1], z = m[0] * sa + m[2] * ca;
  const land = qstr.get('moonview') === 'land';
  const yp = lookYP(x, land ? Math.min(y, 0.2) : y, z);
  yaw = yp[0];
  pitch = land ? Math.max(0.02, Math.min(0.22, 0.06 + yp[1] * 0.2)) : Math.max(-1.2, Math.min(1.2, yp[1]));
}
// 9 snaps to the sea-cave beauty framing: apron in the wash, arch + oculus ahead.
function goSeaCave() {
  const sc = globalThis.__seaCave;
  if (!sc || !world) return;
  const pose = sc.beauty || sc.approach || sc.interior;
  if (!pose) return;
  const prevY = camY;
  orbit = false;
  trip = null;
  camX = pose.x;
  camZ = pose.z;
  yaw = pose.yaw;
  pitch = pose.pitch != null ? pose.pitch : 0.18;
  const cf = typeof sc.floorAt === 'function' ? sc.floorAt(camX, camZ) : null;
  const bed = fieldSample(world, camX, camZ);
  const wash = waveY(world, camX, camZ, typeof time === 'number' ? time : 0);
  camY = Math.max(cf != null ? cf + 1.35 : bed + 1.55, wash + 0.55);
  setFlyMode(false);
  dive = 0.35;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  if (typeof snapCamFeel === 'function') snapCamFeel();
  if (typeof env !== 'undefined' && env) {
    env.expoSmooth = null;
    env.jump = 1;
    if (Math.abs(prevY - camY) > 12) env.skyDirty = true;
  }
  {
    const half = simDomain * 0.5;
    const sx = sc.splash ? sc.splash.x : camX;
    const sz = sc.splash ? sc.splash.z : camZ;
    simOx = sx - half;
    simOz = sz - half;
    ripClear = 1;
  }
  showCaption({ title: 'Sea Cave', line: 'Oculus light through the rock. Wash at the lit entrance.' });
}
// Shift+9 snaps onto the spinner pod where it is now. One frame, same as a place.
function goDolphins() {
  const life = window.__fishLife;
  if (!life || typeof life.findDolphin !== 'function' || !world) return;
  const s = life.findDolphin(0);
  if (!s) return;
  let x = s.cx, y = s.cy, z = s.cz, head = s.face;
  for (let i = s.first; i < s.first + s.n; i++) {
    if (life.breach[i] === 2 || life.py[i] > 0.2) {
      x = life.px[i]; y = life.py[i]; z = life.pz[i]; head = life.yaw[i];
      break;
    }
  }
  const side = head + 1.2;
  const back = 16;
  orbit = false;
  trip = null;
  camX = x - Math.cos(side) * back;
  camZ = z - Math.sin(side) * back;
  let bed = fieldSample(world, camX, camZ);
  for (let k = 0; k < 6 && bed > -0.4; k++) {
    camX += (x - camX) * 0.18;
    camZ += (z - camZ) * 0.18;
    bed = fieldSample(world, camX, camZ);
  }
  camY = Math.max(bed, 0.15) + 2.4;
  yaw = Math.atan2(x - camX, -(z - camZ));
  const dist = Math.hypot(x - camX, z - camZ) || 1;
  pitch = Math.atan2((y + 0.6) - camY, dist);
  setFlyMode(qstr.has('spacecam'));
  dive = 0;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  if (typeof snapCamFeel === 'function') snapCamFeel();
  if (typeof env !== 'undefined' && env) { env.expoSmooth = null; env.jump = 1; }
  // Keep the touch-ripple domain on the pod so exit / reentry rings land in view.
  {
    const half = simDomain * 0.5;
    simOx = x - half;
    simOz = z - half;
    ripClear = 1;
  }
  showCaption({ title: 'Spinner dolphins', line: 'The pod, where it is now. They leap and come back down.' });
}
function goSpot(i) {
  orbit = false;
  const s = spots[i];
  if (!s) return;
  camX = s.x; camY = s.y; camZ = s.z; yaw = s.yaw; pitch = s.pitch;
  setFlyMode(!!s.fly); dive = s.dive || 0;
  mode = 2;
  velX = velY = velZ = 0;
  present.y = present.pitch = present.roll = 0;
  snapCamFeel();
}

