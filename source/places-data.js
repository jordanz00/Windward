// Places strip copy and the seven number-key cameras. Eval'd from app.js (direct) so
// WEATHER, lookYP, fieldSample and downhillYaw are in scope. var so the names land there.
// Keys 1–7 snap to nShots (the seven composite views). Shift+1–6 still uses PLACES.
var wxRow = (id) => WEATHER[id].slice(1);
var PLACES = [
  { title: 'Palm Beach', line: 'White sand, leaning palms and the wash running up the shore', swatch: 'linear-gradient(#bfe0ea, #37a9a0 48%, #efe3c4 52%)' },
  { title: 'Cliff Overlook', line: 'High on the bluff, with the cove and its shallows below', swatch: 'linear-gradient(#c9d8e2, #4f9f9c 46%, #2f5a3c 78%)' },
  { title: 'Island From Above', line: 'The whole island, ringed by reef and turquoise water', swatch: 'radial-gradient(circle at 50% 55%, #2f6b3a 0 22%, #e4d6ae 23% 30%, #46bfae 31% 56%, #1d6a94)' },
  { title: 'Lagoon Shallows', line: 'Knee-deep in clear water, with palms along the lagoon shore', swatch: 'linear-gradient(#d3ecee, #58c6b6 50%, #cfe3c4)' },
  { title: 'Offshore', line: 'Out on the swell, the island standing across the water', swatch: 'linear-gradient(#b7cbe4 40%, #2c7a50 41% 47%, #1d6f98 48%, #0f4a70)' },
  { title: 'Coral Garden', line: 'Under the surface, beside a coral head and its school', swatch: 'linear-gradient(#2a8fa2, #1f6f86 55%, #e8b7b0)' }
];
var SPACES = [
  { title: 'Palm Beach', line: 'Eye above the sand, along the shore toward the water. Palms frame it.', swatch: 'linear-gradient(#f6d7a2, #e08a3c 48%, #efe3c4)', hour: ENV_OPEN, wx: 'clear', v: wxRow('clear'), wet: 0, dur: 3.2, spot: 0 },
  { title: 'Lagoon Bank', line: 'From the high bank. The lagoon fills the frame, and the sea is beyond.', swatch: 'linear-gradient(#f7e7c1, #7ec8c3 52%, #d7ead0)', hour: 8, wx: 'clouds', v: [0.14, 0, 0.38, 0.74, 2.8, 0.18, 0.24, 0.06, 0.3, 0.18], wet: 0.22, dur: 3.0, spot: 3 },
  { title: 'The Island', line: 'High over the island, so the horseshoe and the reef ring both read.', swatch: 'linear-gradient(#9fd4f2, #1f7eb8 46%, #3ec6b0)', hour: 12, wx: 'clear', v: wxRow('clear'), wet: 0, dur: 2.6, spot: 3 },
  { title: 'Waterline', line: 'The lens sits on the surface. Half the frame is above, half below.', swatch: 'linear-gradient(#f4f7fb, #8aa4c4 42%, #4d6d58)', hour: ENV_H0, wx: 'clouds', v: [0.55, 0, 0, 0.5, 6.5, 0.55, 0.7, 0.4, 1.05, 0.35], wet: 0, dur: 3.6, spot: 2 },
  { title: 'Offshore', line: 'Out on the water. The island is a dark shape on the horizon.', swatch: 'linear-gradient(#f3a07a, #c45b78 44%, #2a3d6b)', hour: 18.02, wx: 'after', v: wxRow('after'), wet: 0.85, dur: 3.4, spot: 4 },
  { title: 'The Reef', line: 'Under the surface, close to the reef.', swatch: 'linear-gradient(#6d7888, #2c3a48 50%, #1a2830)', hour: ENV_H0, wx: 'storm', v: wxRow('storm'), wet: 1, dur: 3.8, spot: 1 },
  { title: 'The Forest', line: 'Inside the trees. Trunks fill the frame, and light comes through the canopy.', swatch: 'linear-gradient(#1b2740, #3d5a7a 48%, #c5d2e4)', hour: 22.5, wx: 'clear', v: [0.05, 0, 0.16, 0.4, 2.0, 0.12, 0.1, 0, 0.1, 0.45], wet: 0.05, dur: 3.6, spot: 0 }
];
var shots = [];
var goShot = function (i) {
  const prevY = camY;
  const s = shots[i];
  if (!s) goSpot(SPACES[i] && SPACES[i].spot);
  else {
    orbit = false;
    camX = s.x; camY = s.y; camZ = s.z; yaw = s.yaw; pitch = s.pitch;
    setFlyMode(!!s.fly); dive = s.dive || 0;
    mode = 2;
    velX = velY = velZ = 0;
    present.y = present.pitch = present.roll = 0;
    if (typeof snapCamFeel === 'function') snapCamFeel();
  }
  // Pose lands now. Exposure and the underwater fade jump on the next frame.
  // Rebuild the sky only when the eye changes height, so a level snap does not hitch.
  trip = null;
  env.expoSmooth = null;
  env.jump = 1;
  if (Math.abs(prevY - camY) > 12) env.skyDirty = true;
};
var nShots = function (world) {
  const rnd = mulberry32(0x51A7C0DE);
  const sunYaw = Math.atan2(SUN[0], -SUN[2]);
  const sdx = Math.sin(sunYaw), sdz = -Math.cos(sunYaw);
  // The beach hunt only keeps the cliff and lagoon searches on the same seed.
  hunt(world, rnd, 5000, (x, z, h, s) => {
    if (h < 0.25 || h > 0.85 || s > 0.16 || x > -40) return -1;
    if (fieldSample(world, x + sdx * 6, z + sdz * 6) > -0.8) return -1;
    if (fieldSample(world, x - sdx * 5, z - sdz * 5) < 0.4) return -1;
    return 8 - Math.abs(h - 0.45) * 5 - s * 6 - Math.abs(z) * 0.003;
  });
  const cliff = hunt(world, rnd, 2000, (x, z, h, s) => {
    if (h < 12 || h > 34 || s < 0.28) return -1;
    return s * 2 + (z > 20 ? 1.5 : 0) + (x < 40 ? 0.4 : 0);
  }) || { x: -10, z: 90, h: 20 };
  const lagoon = hunt(world, rnd, 2000, (x, z, h, s) => {
    if (h < 0.35 || h > 1.3 || s > 0.3 || x < 50) return -1;
    const w = fieldSample(world, x + 18, z);
    if (w > -0.3 || w < -3) return -1;
    return 4 - Math.abs(h - 0.6) - s;
  }) || { x: 130, z: 8, h: 0.6 };
  const shore = findBeach(world);
  const wade = findShallows(world, lagoon, sdx, sdz) || { x: lagoon.x, z: lagoon.z, h: lagoon.h, yaw: downhillYaw(world, lagoon.x, lagoon.z) };
  const bed = (x, z) => fieldSample(world, x, z);
  const yawToward = (dx, dz) => Math.atan2(dx, -dz);
  const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const fx = shore ? shore.fx : sdx, fz = shore ? shore.fz : sdz;
  const ox = shore ? shore.x : -180, oz = shore ? shore.z : -30;
  // 1. Palm beach. Stand in the palm line, eye above the sand, looking along
  // the shore and turned toward the water. The row is planted on this same offset.
  const ix = -fx, iz = -fz, ax = -fz, az = fx;
  let x1 = ox + ix * 2.4 + ax * 1.2, z1 = oz + iz * 2.4 + az * 1.2;
  for (let k = 0; k < 6; k++) {
    const h = bed(x1, z1);
    if (h > 0.4 && h < 1.7) break;
    x1 += ix * 0.45; z1 += iz * 0.45;
  }
  const h1 = bed(x1, z1);
  const yawAlong = yawToward(ax, az), yawSea = yawToward(fx, fz);
  let turn = yawSea - yawAlong;
  while (turn > Math.PI) turn -= Math.PI * 2;
  while (turn < -Math.PI) turn += Math.PI * 2;
  const shot1 = { x: x1, y: Math.max(h1, 0.05) + 1.65, z: z1, yaw: wrap(yawAlong + turn * 0.32), pitch: -0.07, fly: false, dive: 0 };
  // 2. Horseshoe from the high bank. The bluff looks across the lagoon to the
  // mouth and the open sea. Standing, so a step stays on the bank.
  const yaw2 = downhillYaw(world, cliff.x, cliff.z);
  const shot2 = { x: cliff.x, y: cliff.h + 1.65, z: cliff.z, yaw: yaw2, pitch: -0.33, fly: false, dive: 0 };
  // 3. Aerial. High enough, and steep enough, that the horseshoe and the reef
  // ring read as a plan. Fly, so the next step does not stand the camera up.
  const aimX = 8, aimY = 4, aimZ = -6, range = 620, depress = 0.52;
  const horiz = range * Math.cos(depress), azm = sunYaw + 2.15;
  const x3 = aimX - Math.sin(azm) * horiz, z3 = aimZ + Math.cos(azm) * horiz;
  const y3 = aimY + range * Math.sin(depress);
  const yp3 = lookYP(aimX - x3, aimY - y3, aimZ - z3);
  const shot3 = { x: x3, y: y3, z: z3, yaw: yp3[0], pitch: yp3[1], fly: true, dive: 0 };
  // 4. Waterline. Lens just over the surface in the lagoon, level, so the frame
  // splits. Water stays ahead; the bank sits off to one side. Fly holds the height.
  const wy = wade.yaw, fxw = Math.sin(wy), fzw = -Math.cos(wy), sx = Math.cos(wy), sz = Math.sin(wy);
  let x4 = wade.x + fxw * 14 + sx * 8, z4 = wade.z + fzw * 14 + sz * 8;
  for (let k = 0; k < 8; k++) {
    const h = bed(x4, z4);
    if (h < -0.9 && h > -2.3) break;
    x4 += fxw * 1.6; z4 += fzw * 1.6;
  }
  // Along the lagoon, not into the bank: water stays in front, the shore sits off to one side.
  let yaw4 = wy, best4 = -1e9;
  for (let k = -8; k <= 8; k++) {
    const yaw = wrap(wy + k * 0.12);
    let water = 0, blocked = 0;
    for (let d = 6; d <= 42; d += 6) {
      const g = bed(x4 + Math.sin(yaw) * d, z4 - Math.cos(yaw) * d);
      if (g < -0.25) water++;
      else if (g > 0.4 && d < 16) blocked = 1;
    }
    let side = 0;
    for (const s of [-0.65, 0.65]) {
      const sy = wrap(yaw + s);
      for (let d = 8; d <= 32; d += 4) {
        if (bed(x4 + Math.sin(sy) * d, z4 - Math.cos(sy) * d) > 0.45) { side = 1; break; }
      }
    }
    const sc = water * 2 + side * 3 - blocked * 5;
    if (sc > best4) { best4 = sc; yaw4 = yaw; }
  }
  const shot4 = { x: x4, y: 0.22, z: z4, yaw: yaw4, pitch: -0.02, fly: true, dive: 0 };
  // 5. Offshore, low, looking back. The island sits on the horizon as a shape.
  let x5 = ox + fx * 240, z5 = oz + fz * 240;
  for (let d = 200; d <= 320; d += 10) {
    const nx = ox + fx * d, nz = oz + fz * d, nh = bed(nx, nz);
    if (nh < -8) { x5 = nx; z5 = nz; }
    if (nh < -20 && d >= 230) break;
  }
  const y5 = 2.6;
  const yp5 = lookYP(ox - x5, 7 - y5, oz - z5);
  const shot5 = { x: x5, y: y5, z: z5, yaw: yp5[0], pitch: Math.max(-0.04, Math.min(0.03, yp5[1])), fly: true, dive: 0 };
  // 6. Underwater, a few metres off the reef crest, over a bed deep enough that
  // fly does not lift the eye. Looks at the crest, where the heads grow.
  let reef = null;
  for (let z = -24; z <= 24; z += 3) {
    for (let x = 168; x <= 208; x += 3) {
      const b = bed(x, z);
      if (b > -0.75 || b < -3.1) continue;
      const gdn = reefBiome(x, z, b).garden;
      if (gdn < 0.12) continue;
      const cx = x - 4.4, cz = z + (z >= 0 ? -1.1 : 1.1), cb = bed(cx, cz);
      if (cb > -1.85 || cb < -4.4) continue;
      const y = -0.9;
      if (y < cb + 0.55) continue;
      const sc = gdn - Math.abs(b + 1.6) * 0.05;
      if (!reef || sc > reef.sc) reef = { x: cx, y: y, z: cz, hx: x, hy: b + 0.5, hz: z, sc: sc };
    }
  }
  if (!reef) reef = { x: 172, y: -0.9, z: 0, hx: 188, hy: -1.0, hz: 0 };
  const yp6 = lookYP(reef.hx - reef.x, reef.hy - reef.y, reef.hz - reef.z);
  const shot6 = { x: reef.x, y: reef.y, z: reef.z, yaw: yp6[0], pitch: Math.max(-0.42, Math.min(0.05, yp6[1])), fly: true, dive: 0 };
  // 7. Forest interior. Trunks close in, and the look runs toward a gap where
  // the ground falls away so the light comes through the canopy. On foot.
  const x7 = -62, z7 = 60, h7 = bed(x7, z7);
  let yaw7 = -2.36, best7 = -1e9;
  for (let k = 0; k < 16; k++) {
    const yaw = -Math.PI + k * (Math.PI / 8);
    const at = (d) => {
      const x = x7 + Math.sin(yaw) * d, z = z7 - Math.cos(yaw) * d, h = bed(x, z);
      return { h: h, m: forestMask(x, z, h, fieldSlope(world, x, z)) };
    };
    const near = at(7), mid = at(16), far = at(48);
    if (near.m < 0.4) continue;
    const sc = near.m * 2 + (mid.m < 0.4 ? 0.75 : 0) + Math.max(0, h7 - far.h) * 0.03;
    if (sc > best7) { best7 = sc; yaw7 = yaw; }
  }
  const shot7 = { x: x7, y: Math.max(h7, 0.2) + 1.65, z: z7, yaw: yaw7, pitch: 0.08, fly: false, dive: 0 };
  return [shot1, shot2, shot3, shot4, shot5, shot6, shot7];
};
