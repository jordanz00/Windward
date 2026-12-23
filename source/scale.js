// Measured picture scaler aimed at a hard ≥30 fps floor.
// Starts at the preset's full picture (or a restored session settle).
// A slow window sheds a pass, then pixels; the two never move together.
// A pixel cut that does not lift a rate already at 30 is undone and locked:
// the frame was not fill-bound — unless the rate stays below the floor, in
// which case the lock yields so the floor can still be defended.
// A cut within 6 s of a rise sets the ceiling so a failed climb is not retried.
// Thresholds are frame-loop heuristics, not a measured GPU budget.
// SwiftShader does not time the shaders.

var WW_FPS_TARGET = 30;

function wwScaleCreate() {
  return {
    scale: 1,
    ceil: 1,
    lock: 0,
    good: 0,
    prev: 0,
    undoScale: 1,
    upAt: -1e9,
    pace: 0,
    floor: 0,
    undoPace: -1,
    resize: 0,
    reason: '',
    sampleMs: 1000
  };
}

// Shorter windows while under the floor so a stall sheds load before a full second.
function wwScaleSampleMs(fps) {
  if (!(fps > 0) || fps !== fps) return 1000;
  if (fps < WW_FPS_TARGET) return 300;
  if (fps < 34) return 600;
  return 1000;
}

function wwScaleStep(s, fps, now) {
  s.resize = 0;
  s.reason = '';
  s.sampleMs = wwScaleSampleMs(fps);
  if (!(fps > 0) || fps !== fps) { s.reason = 'skip'; return s; }
  if (fps > 55) s.floor = 0;
  // Still below the floor after a fill-bound lock → unlock so pixels can cut again.
  if (s.lock && fps < 28) {
    s.lock = 0;
    s.reason = 'scale-unlock';
  }
  let changedPace = 0;
  if (s.undoPace >= 0) {
    // Trial pass return must keep ≥30 with headroom; else put the shed back.
    if (fps < 34) {
      s.pace = s.undoPace;
      s.floor = s.pace;
      s.reason = 'pace-restore';
    }
    s.undoPace = -1;
    changedPace = 1;
  // Prefer shedding pass cadence before pixels (keep mesh/FLIP fidelity).
  // Pace as soon as the window is under the 30 floor; restore only when healthy.
  } else if (fps < WW_FPS_TARGET && s.pace < 3) {
    s.pace++;
    changedPace = 1;
    s.reason = 'pace-down';
  } else if (fps > 45 && s.pace > s.floor) {
    // Restore quality sooner once above the floor with headroom (was 50).
    s.undoPace = s.pace;
    s.pace--;
    changedPace = 1;
    s.reason = 'pace-up';
  }
  if (changedPace) {
    s.prev = 0;
    s.good = 0;
    s.sampleMs = wwScaleSampleMs(fps);
    return s;
  }
  if (s.prev && fps < s.prev * 1.04 && fps >= WW_FPS_TARGET) {
    s.scale = s.undoScale;
    s.lock = 1;
    s.prev = 0;
    s.good = 0;
    s.resize = 1;
    s.reason = 'scale-undo';
    return s;
  }
  s.prev = 0;
  // Pixel cuts after pace is exhausted, or while still under the floor.
  // Cut when under 32 so the settle lands at ≥30 with a little margin.
  // Showcase floor: allow down to 0.40 so M1 can hold ≥30 before content cuts.
  if (fps < 32 && s.scale > 0.40 && !s.lock) {
    s.prev = fps;
    s.undoScale = s.scale;
    // Slightly deeper cuts once pace is exhausted so M1 High settles ≥30 faster.
    const cut = fps < 18 ? 0.50 : fps < 24 ? 0.62 : fps < WW_FPS_TARGET ? 0.74 : 0.84;
    s.scale = Math.max(0.40, s.scale * cut);
    if (now - s.upAt < 6000) s.ceil = s.scale;
    s.good = 0;
    s.resize = 1;
    s.reason = 'scale-down';
    return s;
  }
  // Climb only with clear headroom and every pass live — never chase 60 at the
  // cost of dipping back under 30.
  if (fps > 42 && s.scale < s.ceil && s.pace === 0) {
    s.good++;
    if (s.good >= 5) {
      s.scale = Math.min(s.ceil, s.scale / 0.86);
      s.upAt = now;
      s.good = 0;
      s.resize = 1;
      s.reason = 'scale-up';
    } else s.reason = 'scale-hold';
    return s;
  }
  s.good = 0;
  return s;
}
