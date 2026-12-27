// Walk, swim, and fly input shared by the keyboard and a phone.
// The left 38% of the screen is a stick. The rest looks. Nothing here filters
// the stick: the sample is the wish. Lag lives in wwApproach / wwApproachAng
// (and the view eye follow in app.js), not in the sample itself.

const WW_MOVE_SPLIT = 0.38;
const WW_STICK_DEAD = 0.18;
const WW_STICK_SPRINT = 0.72;
const WW_STICK_R = 72;
// Pointer-lock pixels. A phone swipe uses WW_LOOK_TOUCH (160 px turns 90°).
const WW_LOOK_FINE = 0.00215;
const WW_LOOK_TOUCH = (Math.PI / 2) / 160;
// Play-mode feel. 63% of a step closes in 1/rate seconds. Look tracks faster
// so a turn does not leave a motion trail. Captures / Places snap exact.
const WW_LOOK_SMOOTH = 24;
const WW_MOVE_SMOOTH = 16;
// Large look error speeds catch-up so a flick is not mushy; micro-aims stay soft.
const WW_LOOK_BOOST = 0.85;
const WW_LOOK_BOOST_ERR = 0.55;
// Velocity approach: faster into a wish, creamier coast when releasing.
const WW_WALK_ACCEL = 8;
const WW_WALK_DECEL = 6;
const WW_SWIM_ACCEL = 5;
const WW_SWIM_DECEL = 4;
const WW_FLY_ACCEL = 7;
const WW_FLY_DECEL = 5;

function wwTouchZone(x, width) {
  if (!(width > 0) || !Number.isFinite(x)) return 'look';
  return x < width * WW_MOVE_SPLIT ? 'move' : 'look';
}

// dx, dy are pixels from the finger-down point. Client y grows downward.
// x is strafe right, z is forward, each in [-1, 1] after the dead zone.
function wwStick(dx, dy, radius) {
  const r = radius > 8 ? radius : WW_STICK_R;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { x: 0, z: 0, sprint: 0, mag: 0 };
  const x = dx / r, z = -dy / r;
  const mag = Math.hypot(x, z);
  if (!(mag >= WW_STICK_DEAD)) return { x: 0, z: 0, sprint: 0, mag: 0 };
  const u = Math.min(1, (mag - WW_STICK_DEAD) / (1 - WW_STICK_DEAD));
  const s = u / mag;
  return { x: x * s, z: z * s, sprint: u >= WW_STICK_SPRINT ? 1 : 0, mag: u };
}

function wwLookDelta(dx, dy, fine) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return { yaw: 0, pitch: 0 };
  const g = fine ? WW_LOOK_FINE : WW_LOOK_TOUCH;
  return { yaw: dx * g, pitch: -dy * g };
}

// One touch sample. Look never returns a wish. Move never returns a turn.
const wwTouchLook = { x: 0, z: 0, sprint: 0, yaw: 0, pitch: 0, mag: 0 };
const wwTouchMove = { x: 0, z: 0, sprint: 0, yaw: 0, pitch: 0, mag: 0 };
function wwTouchSample(zone, dx, dy) {
  const o = zone === 'look' ? wwTouchLook : wwTouchMove;
  o.x = 0; o.z = 0; o.sprint = 0; o.yaw = 0; o.pitch = 0; o.mag = 0;
  if (zone === 'look') {
    const d = wwLookDelta(dx, dy, false);
    o.yaw = d.yaw;
    o.pitch = d.pitch;
    return o;
  }
  if (zone === 'move') {
    const s = wwStick(dx, dy);
    o.x = s.x;
    o.z = s.z;
    o.sprint = s.sprint;
    o.mag = s.mag;
  }
  return o;
}

// Camera wish. Keys are 0 or 1. Stick axes are already in [-1, 1].
// Length above 1 is brought back to 1. A shorter stick stays short, so a
// small push is not a full run. Fly adds rise and sink after that, matching
// the old Space / Q add.
function wwWish(yaw, pitch, forward, back, left, right, stickX, stickZ, fly, rise, sink) {
  const fx = Math.sin(yaw), fz = -Math.cos(yaw);
  const rx = Math.cos(yaw), rz = Math.sin(yaw);
  const along = (forward || 0) - (back || 0) + (stickZ || 0);
  const side = (right || 0) - (left || 0) + (stickX || 0);
  let x, y = 0, z;
  if (fly) {
    const cp = Math.cos(pitch);
    x = fx * cp * along + rx * side;
    y = Math.sin(pitch) * along;
    z = fz * cp * along + rz * side;
    const L = Math.hypot(x, y, z);
    if (L > 1) { x /= L; y /= L; z /= L; }
    if (rise) y += 1;
    if (sink) y -= 1;
  } else {
    x = fx * along + rx * side;
    z = fz * along + rz * side;
    const L = Math.hypot(x, z);
    if (L > 1) { x /= L; z /= L; }
  }
  return { x, y, z };
}

// vel moves toward target. The time to 63% of a step is 1/rate seconds.
function wwApproach(vel, target, rate, dt) {
  if (!Number.isFinite(vel)) return 0;
  if (!Number.isFinite(target) || !(dt > 0) || !(rate > 0)) return vel;
  return vel + (target - vel) * (1 - Math.exp(-rate * dt));
}

function wwShortTurn(d) {
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

// Same closed form as wwApproach, but the shortest signed turn (±π).
function wwApproachAng(cur, target, rate, dt) {
  if (!Number.isFinite(cur)) cur = 0;
  if (!Number.isFinite(target) || !(dt > 0) || !(rate > 0)) return cur;
  return cur + wwShortTurn(target - cur) * (1 - Math.exp(-rate * dt));
}

// Look rate that stays soft on micro-aims and catches up on a hard flick.
function wwLookRate(cur, target, base) {
  const b = Number.isFinite(base) && base > 0 ? base : WW_LOOK_SMOOTH;
  if (!Number.isFinite(cur) || !Number.isFinite(target)) return b;
  const d = wwShortTurn(target - cur);
  const u = Math.min(1, Math.abs(d) / WW_LOOK_BOOST_ERR);
  return b * (1 + WW_LOOK_BOOST * u * u);
}

// Asymmetric velocity: accel into a wish, creamier coast when releasing.
function wwApproachToward(cur, target, rateAccel, rateDecel, dt) {
  if (!Number.isFinite(cur)) return 0;
  if (!Number.isFinite(target) || !(dt > 0)) return cur;
  const to = target - cur;
  const slowing = (cur * to) < 0 || Math.abs(target) < Math.abs(cur) - 1e-9;
  const rate = slowing
    ? (rateDecel > 0 ? rateDecel : rateAccel)
    : (rateAccel > 0 ? rateAccel : rateDecel);
  if (!(rate > 0)) return cur;
  return wwApproach(cur, target, rate, dt);
}

// Dive metres. Down wins if both are held. Same rates as the old Q / Space branch.
function wwDive(dive, dt, down, up) {
  let d = Number.isFinite(dive) ? dive : 0;
  if (!(dt > 0)) return d < 0 ? 0 : d > 6 ? 6 : d;
  if (down) d = Math.min(6, d + dt * 1.6);
  else if (up) d = Math.max(0, d - dt * 2.2);
  else if (d < 0.7) d = Math.max(0, d - dt * 0.35);
  return d;
}

// Move lane and the clear height above a bar of barH pixels.
function wwLane(w, h, barH) {
  const width = Number.isFinite(w) ? w : 0;
  const height = Number.isFinite(h) ? h : 0;
  const bar = Number.isFinite(barH) ? barH : 0;
  const moveW = width * WW_MOVE_SPLIT;
  const freeH = height - bar;
  return {
    moveW: moveW,
    freeH: freeH,
    ok: moveW >= 96 && freeH >= 160 && bar >= 44,
  };
}
