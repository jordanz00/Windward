// Places strip copy and the number-key cameras. Eval'd from app.js (direct) so
// WEATHER, lookYP, fieldSample and downhillYaw are in scope. var so the names land there.
// Keys 1–8 snap to nShots; key 9 is the sea-cave beauty framing (goSeaCave).
// Shift+1–6 still uses PLACES. Shift+9 keeps the spinner-pod snap.
var wxRows = {};
var wxRow = function (id) {
  var row = wxRows[id];
  if (row) return row;
  row = WEATHER[id].slice(1);
  wxRows[id] = row;
  return row;
};
var PLACES = [
  { title: 'Palm Beach', line: 'Sand, palms, and the wash.', swatch: 'linear-gradient(#bfe0ea, #37a9a0 48%, #efe3c4 52%)' },
  { title: 'Cliff Overlook', line: 'Open doorway, ocean beyond.', swatch: 'linear-gradient(#c9d8e2, #4f9f9c 46%, #2f5a3c 78%)' },
  { title: 'Island From Above', line: 'The island and the reef ring.', swatch: 'radial-gradient(circle at 50% 55%, #2f6b3a 0 22%, #e4d6ae 23% 30%, #46bfae 31% 56%, #1d6a94)' },
  { title: 'Lagoon Shallows', line: 'Knee-deep, palms on the shore.', swatch: 'linear-gradient(#d3ecee, #58c6b6 50%, #cfe3c4)' },
  { title: 'Offshore', line: 'Swell, with the island ahead.', swatch: 'linear-gradient(#b7cbe4 40%, #2c7a50 41% 47%, #1d6f98 48%, #0f4a70)' },
  { title: 'Coral Garden', line: 'Underwater, by a coral head.', swatch: 'linear-gradient(#2a8fa2, #1f6f86 55%, #e8b7b0)' }
];
var SPACES = [
  { title: 'Palm Beach', line: 'Along the sand, toward the water.', swatch: 'linear-gradient(#f6d7a2, #e08a3c 48%, #efe3c4)', hour: ENV_OPEN, wx: 'clear', v: wxRow('clear'), wet: 0, dur: 3.2, spot: 0 },
  { title: 'Lagoon Bank', line: 'The lagoon, from the high bank.', swatch: 'linear-gradient(#f7e7c1, #7ec8c3 52%, #d7ead0)', hour: 8, wx: 'clouds', v: [0.14, 0, 0.38, 0.74, 2.8, 0.18, 0.24, 0.06, 0.3, 0.18], wet: 0.22, dur: 3.0, spot: 3 },
  { title: 'The Island', line: 'The whole island, from above.', swatch: 'linear-gradient(#9fd4f2, #1f7eb8 46%, #3ec6b0)', hour: 12, wx: 'clear', v: wxRow('clear'), wet: 0, dur: 2.6, spot: 3 },
  { title: 'Lagoon Level', line: 'Over the water, across the shallows.', swatch: 'linear-gradient(#f4f7fb, #8aa4c4 42%, #4d6d58)', hour: ENV_H0, wx: 'clouds', v: [0.55, 0, 0, 0.5, 6.5, 0.55, 0.7, 0.4, 1.05, 0.35], wet: 0, dur: 3.6, spot: 2 },
  { title: 'Offshore', line: 'The island, low on the horizon.', swatch: 'linear-gradient(#f3a07a, #c45b78 44%, #2a3d6b)', hour: 18.02, wx: 'after', v: wxRow('after'), wet: 0.85, dur: 3.4, spot: 4 },
  { title: 'The Reef', line: 'Underwater, among the coral heads.', swatch: 'linear-gradient(#6d7888, #2c3a48 50%, #1a2830)', hour: ENV_H0, wx: 'storm', v: wxRow('storm'), wet: 1, dur: 3.8, spot: 1 },
  { title: 'The Forest', line: 'Out of the trees, onto the headland.', swatch: 'linear-gradient(#1b2740, #3d5a7a 48%, #c5d2e4)', hour: 22.5, wx: 'clear', v: [0.05, 0, 0.16, 0.4, 2.0, 0.12, 0.1, 0, 0.1, 0.45], wet: 0.05, dur: 3.6, spot: 0 },
  { title: 'The Wreck', line: 'Underwater, a century of weed and sand.', swatch: 'linear-gradient(#2a7f93, #14505c 52%, #4a3a26)', hour: ENV_H0, wx: 'clear', v: wxRow('clear'), wet: 0, dur: 3.6, spot: 5 },
  { title: 'Sea Cave', line: 'Oculus light, lit throat, wash at the mouth.', swatch: 'linear-gradient(#9ec7e0, #3a6a78 42%, #2a2a28 70%, #6a9aaa)', hour: 10.5, wx: 'clear', v: wxRow('clear'), wet: 0.55, dur: 3.2, spot: null, cave: 1 }
];
var shots = [];
var goShot = function (i) {
  const space = SPACES[i];
  if (space && space.cave && typeof goSeaCave === 'function') {
    goSeaCave();
    return;
  }
  const prevY = camY;
  const s = shots[i];
  if (!s) goSpot(space && space.spot);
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
// Poses are fixed. tools: node source/view-check.mjs ray-tests every one against the tree
// instances and the terrain and checks the eye against the swell, so a new pose needs a rerun.
var nShots = function (world) {
  const sunYaw = Math.atan2(SUN[0], -SUN[2]);
  const eye = (x, z) => fieldSample(world, x, z) + 1.65;
  const walk = (x, z, yaw, pitch) => ({ x: x, y: eye(x, z), z: z, yaw: yaw, pitch: pitch, fly: false, dive: 0 });
  const fly = (x, y, z, yaw, pitch) => ({ x: x, y: y, z: z, yaw: yaw, pitch: pitch, fly: true, dive: 0 });
  // 1. Palm beach. On the sand a few strides back from the wash, palms framing the left
  // edge and the shore running away as a leading line toward the turquoise.
  const shot1 = walk(-171, -42, -2.05, -0.04);
  // 2. Horseshoe from the high bank. The horizon sits on the upper third, the lagoon
  // fills the middle, and the palms of the near shore close the lower right.
  const shot2 = walk(33.99, 21.73, 1.198, -0.22);
  // 3. Aerial. Oblique and close enough that the island fills the frame, with the
  // horizon and a band of sky above it. Fly, so the next step does not stand the camera up.
  const aimX = 8, aimY = 4, aimZ = -6, range = 430, depress = 0.38;
  const horiz = range * Math.cos(depress), azm = sunYaw + 2.15;
  const x3 = aimX - Math.sin(azm) * horiz, z3 = aimZ + Math.cos(azm) * horiz;
  const y3 = aimY + range * Math.sin(depress);
  const yp3 = lookYP(aimX - x3, aimY - y3, aimZ - z3);
  const shot3 = fly(x3, y3, z3, yp3[0], yp3[1]);
  // 4. Lagoon level. Over the water, eye clear of the swell crests, looking across the
  // shallows to the forested bank. Fly holds the height.
  const shot4 = fly(94, 3.32, -42, -2.356, -0.06);
  // 5. Offshore, looking back. The island sits on the left third of the horizon.
  const shot5 = fly(-281.6, 3.2, -147, 2.3, 0.0);
  // 6. Underwater on the outer reef slope, well under the swell trough, with coral
  // heads in the near middle distance and the surface overhead.
  const shot6 = fly(235, -4.52, 20, -2.618, -0.1);
  // 7. Headland clearing. Out of the trees onto the grass, broadleaf trees framing
  // both sides, the sea open ahead.
  const shot7 = walk(1, -56, -0.5, -0.15);
  // 8. The wreck. Underwater, 12 m down and 25 m off the hull's open flank (the bed falls away behind the lens):
  // the whole hull stands behind the half-buried chest, with boulders and weed
  // either side and the water column above.
  const shot8 = fly(336.4, -12.3, -123.5, 0.11, -0.2);
  return [shot1, shot2, shot3, shot4, shot5, shot6, shot7, shot8];
};
