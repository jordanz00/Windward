// Living-world shared environmental simulation — named READ hooks over env.js.
// Sole writers stay envStep / envSet / envApplySnap / envCine*. This module never
// invents a second weather, wind, or clock. Trees (GPU windAt), audio beds, wildlife
// shelter, and future ecology should read these fields (or envSimWindAt) instead of
// inventing parallel rain/gust/TOD state.
//
// Opaque weather row layout (env.v) remains owned by env.js:
//   [0] cover  [1] rain  [2] mist  [3] humidity  [4] wind m/s  [5] gustiness
//   [6] cumulus  [7] deck  [8] instability  [9] cirrus
//
// schemaVersion 2: additive `sunY` named read (was dug via env.sun[1] by some consumers).
// v1 readers remain valid; prefer envSim / envSimCapture / envSimWindAt for new code.

// Tropical trade-island air temperature proxy (°C). Derived from the shared sun,
// cover, rain, night, wind, and humidity — not a separate climate simulation.
function envSimTempC() {
  const sy = env.sun ? env.sun[1] : 0;
  const heat = sy < 0 ? 0 : sy > 1 ? 1 : sy;
  const rain = env.v ? env.v[1] : 0;
  const night = env.night || 0;
  const humid = env.humid || 0;
  const cover = env.cover || 0;
  const speed = env.speed || 0;
  const over = speed > 4 ? speed - 4 : 0;
  return 24.5 + 6.5 * heat - 3.2 * rain - 1.4 * cover - 2.8 * night - 0.08 * over + 1.2 * (humid - 0.4);
}

const envSim = {
  schemaVersion: 2,
  get hour() { return env.hour; },
  get wx() { return env.wx; },
  get cover() { return env.cover; },
  get rain() { return env.v[1]; },
  get mist() { return env.mist; },
  get humid() { return env.humid; },
  get wet() { return env.wet; },
  get dew() { return env.dew; },
  get haze() { return env.haze; },
  get windX() { return env.wx0; },
  get windZ() { return env.wz0; },
  get speed() { return env.speed; },
  get gust() { return env.gust; },
  get sea() { return env.sea; },
  get night() { return env.night; },
  get expo() { return env.expo; },
  get gnd() { return env.gnd; },
  get sunY() { return env.sun ? env.sun[1] : 0; },
  get tempC() { return envSimTempC(); }
};

function envSimHooks() { return envSim; }

// Same travelling gust vegetation / birds / insects already use.
function envSimWindAt(x, z) { return envWindAt(x, z); }

// Spatial field. Moisture, habitat, and plant vigor need a place — not on the
// global capture. schemaVersion here is the field sample, not envSim.schemaVersion.
// v2 additive: vigor (plant condition from moisture × habitat). v1 readers stay valid.
function envFieldAt(x, z) {
  const moisture = typeof fieldMemoryAt === 'function' ? fieldMemoryAt(x, z) : null;
  const habitat = typeof fieldHabitatAt === 'function' ? fieldHabitatAt(x, z, moisture) : 'dry scrub';
  const vigor = typeof fieldPlantVigorAt === 'function'
    ? fieldPlantVigorAt(x, z, moisture)
    : (moisture == null ? 0.55 : moisture);
  return { schemaVersion: 2, moisture: moisture, habitat: habitat, vigor: vigor };
}

// Optional plain-object capture for once-per-frame systems (reuses `out` when given).
// Capture ≡ live hooks for every named field at the moment of the call — no second clock.
function envSimCapture(out) {
  const o = out || {};
  o.schemaVersion = envSim.schemaVersion;
  o.hour = envSim.hour;
  o.wx = envSim.wx;
  o.cover = envSim.cover;
  o.rain = envSim.rain;
  o.mist = envSim.mist;
  o.humid = envSim.humid;
  o.wet = envSim.wet;
  o.dew = envSim.dew;
  o.haze = envSim.haze;
  o.windX = envSim.windX;
  o.windZ = envSim.windZ;
  o.speed = envSim.speed;
  o.gust = envSim.gust;
  o.sea = envSim.sea;
  o.night = envSim.night;
  o.expo = envSim.expo;
  o.gnd = envSim.gnd;
  o.sunY = envSim.sunY;
  o.tempC = envSim.tempC;
  return o;
}
