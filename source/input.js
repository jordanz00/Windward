// Keyboard, pointer, and touch.
function bootKeys() {
  addEventListener('keydown', (e) => {
    const kc = ARROWS[e.code] || e.code;
    if (K[kc] != null) {
      K[kc] = 1; e.preventDefault();
      // A move key in the orbit view takes it over in first person (the frame does the rest).
      if (orbit && mode === 2 && kc.length === 4 && 'WASD'.includes(kc[3])) tryLockPointer();
    }
    if (e.code === 'BracketLeft' || e.code === 'BracketRight') {
      musicVol = Math.min(1, Math.max(0.15, musicVol + (e.code === 'BracketRight' ? 0.08 : -0.08)));
    }
    if (e.repeat) return;
    if (e.code === 'Enter' && mode === 0 && goEl && !goEl.hidden) {
      const t = e.target;
      if (t && t.closest && t.closest('button, summary, a, input')) return;
      e.preventDefault();
      goEl.click();
      return;
    }
    if (e.code === 'KeyM') { muted = !muted; if (audio) audio.master.gain.value = muted ? 0 : 0.9; }
    if (e.code === 'KeyN') {
      musicOn = !musicOn;
      paintMusic();
      if (score) score.setAudible(musicOn && !muted, musicVol);
      else if (audio) score = startIslandScore(audio.ac, audio.under);
    }
    if (e.code === 'KeyX') setSfx(!sfxOn);
    if (e.code === 'KeyH') statsEl.hidden = !statsEl.hidden;
    if (e.code === 'KeyF' && mode === 2 && !orbit) {
      setFlyMode(!fly);
      showModeHint(fly);
    }
    if (e.code === 'Escape') {
      if (document.body.classList.contains('cinema')) {
        document.body.classList.remove('cinema', 'cinema-peek');
        if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        return;
      }
      if (document.body.classList.contains('places-open')
        || document.body.classList.contains('hour-open')
        || document.body.classList.contains('weather-open')) {
        document.body.classList.remove('places-open', 'hour-open', 'weather-open');
        syncPickOpen();
        return;
      }
      // First Esc releases look without resetting the camera; second opens the menu.
      if (document.pointerLockElement) {
        document.exitPointerLock();
        return;
      }
      openMenu();
    }
    if (e.code === 'KeyC' && mode === 2) $('watchbtn').click();
    if (e.code === 'KeyT' && mode > 0) {
      if (e.shiftKey) stepHour(true);
      else {
        if (document.pointerLockElement) document.exitPointerLock();
        document.body.classList.remove('places-open', 'weather-open');
        document.body.classList.toggle('hour-open');
        paintPickMenus();
        syncPickOpen();
      }
    }
    if (e.code === 'KeyR' && mode > 0) {
      if (e.shiftKey) stepWeather(true);
      else {
        if (document.pointerLockElement) document.exitPointerLock();
        document.body.classList.remove('places-open', 'hour-open');
        document.body.classList.toggle('weather-open');
        paintPickMenus();
        syncPickOpen();
      }
    }
    // 1–9 (and the Places strip) snap the camera instantly. Weather, clouds, and hour stay put.
    // Shift+1–6 still jumps to the six geographic spots (incl. Coral Garden).
    // 9 = sea cave beauty (oculus + lit throat + mouth wash). Shift+9 = spinner pod.
    if (e.code === 'Digit9' && mode === 2) {
      document.body.classList.remove('hour-open', 'weather-open');
      if (e.shiftKey) goDolphins();
      else applySpace(8, { cam: true, keepEnv: true });
    }
    if (e.code >= 'Digit1' && e.code <= 'Digit8' && mode === 2) {
      const n = e.code.charCodeAt(5) - 49;
      if (e.shiftKey && n < PLACES.length) {
        document.body.classList.remove('hour-open', 'weather-open');
        goPlace(n, false);
      } else {
        document.body.classList.remove('hour-open', 'weather-open');
        applySpace(n, { cam: true, keepEnv: true });
      }
    }
  });
  addEventListener('keyup', (e) => { const kc = ARROWS[e.code] || e.code; if (K[kc] != null) K[kc] = 0; });
  // A key held when the window loses focus never sends its keyup, and the walker would run on.
  addEventListener('blur', () => {
    for (const c in K) K[c] = 0;
    stickX = stickZ = stickSprint = 0;
    touchDive = 0;
    finger.clear();
    moveId = lookId = null;
  });
  const canvas = $('c');
  function claimFinger(t) {
    const rect = canvas.getBoundingClientRect();
    const x = t.clientX - rect.left, y = t.clientY - rect.top;
    const zone = wwTouchZone(x, rect.width);
    if (zone === 'move' && moveId == null) {
      moveId = t.identifier;
      finger.set(t.identifier, { zone: 'move', x0: x, y0: y });
    } else if (zone === 'look' && lookId == null) {
      lookId = t.identifier;
      finger.set(t.identifier, { zone: 'look', lx: x, ly: y });
    }
  }
  function releaseFinger(id) {
    const f = finger.get(id);
    if (!f) return;
    finger.delete(id);
    if (id === moveId) { moveId = null; stickX = 0; stickZ = 0; stickSprint = 0; }
    else if (id === lookId) lookId = null;
  }
  canvas.addEventListener('mousedown', (e) => {
    if (mode !== 2 || e.button !== 0) return;
    // A phone touch can synthesize a click. The finger path already looks.
    if (coarseOnly() && !orbit) return;
    dragging = true;
    if (orbit) { downX = e.clientX; downY = e.clientY; moved = 0; return; }
    // With the mouse already looking, a click touches the water where the eye is aimed.
    if (document.pointerLockElement === canvas) { dropRipple(innerWidth / 2, innerHeight / 2); return; }
    tryLockPointer();
  });
  canvas.addEventListener('wheel', (e) => {
    if (!orbit || mode !== 2) return;
    orbitDist = Math.min(180, Math.max(4, orbitDist * (e.deltaY > 0 ? 1.08 : 0.92)));
    applyOrbitPose();
    e.preventDefault();
  }, { passive: false });
  addEventListener('mouseup', (e) => {
    if (orbit && dragging && moved < 6 && mode === 2) dropRipple(e.clientX, e.clientY);
    dragging = false;
  });
  addEventListener('mousemove', (e) => {
    if (mode !== 2) return;
    if (orbit && dragging) {
      if (trip) trip = null;
      orbitYaw -= e.movementX * 0.005;
      orbitPitch = Math.max(0.08, Math.min(1.25, orbitPitch + e.movementY * 0.004));
      moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      applyOrbitPose();
      return;
    }
    // FPS look only while pointer-locked. Mouse look never moves the player.
    // Dragging looks too, for a browser that will not lock the mouse.
    if (document.pointerLockElement === canvas || dragging) { lookX += e.movementX; lookY += e.movementY; }
  });
  canvas.addEventListener('touchstart', (e) => {
    touchN = e.touches.length;
    if (mode === 2) e.preventDefault();
    if (mode !== 2) return;
    if (orbit) {
      if (e.touches[0]) { touchLX = e.touches[0].clientX; touchLY = e.touches[0].clientY; moved = 0; }
      return;
    }
    for (let i = 0; i < e.changedTouches.length; i++) claimFinger(e.changedTouches[i]);
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    if (mode !== 2 || !e.touches.length) return;
    if (orbit) {
      const t = e.touches[0];
      if (e.touches.length === 1 && touchLX != null) {
        if (trip) trip = null;
        orbitYaw -= (t.clientX - touchLX) * 0.007;
        orbitPitch = Math.max(0.08, Math.min(1.25, orbitPitch + (t.clientY - touchLY) * 0.006));
        moved += Math.abs(t.clientX - touchLX) + Math.abs(t.clientY - touchLY);
        applyOrbitPose();
      } else if (e.touches.length >= 2) {
        orbitDist = Math.min(180, Math.max(4, orbitDist * 0.985));
        applyOrbitPose();
      }
      touchLX = t.clientX; touchLY = t.clientY;
      touchN = e.touches.length;
      e.preventDefault();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    for (let i = 0; i < e.changedTouches.length; i++) {
      const t = e.changedTouches[i];
      const f = finger.get(t.identifier);
      if (!f) continue;
      const x = t.clientX - rect.left, y = t.clientY - rect.top;
      if (f.zone === 'move') {
        const s = wwTouchSample('move', x - f.x0, y - f.y0);
        stickX = s.x; stickZ = s.z; stickSprint = s.sprint;
      } else if (f.zone === 'look') {
        const s = wwTouchSample('look', x - f.lx, y - f.ly);
        lookYawAdd += s.yaw;
        lookPitchAdd += s.pitch;
        f.lx = x; f.ly = y;
      }
    }
    touchN = e.touches.length;
    e.preventDefault();
  }, { passive: false });
  const endTouch = (e) => {
    const t = e.changedTouches && e.changedTouches[0];
    if (orbit && e.touches.length === 0 && moved < 8 && t) dropRipple(t.clientX, t.clientY);
    if (!orbit && mode === 2 && e.changedTouches) {
      for (let i = 0; i < e.changedTouches.length; i++) releaseFinger(e.changedTouches[i].identifier);
    }
    touchN = e.touches.length;
    if (!e.touches.length) { touchLX = null; touchLY = null; }
  };
  canvas.addEventListener('touchend', endTouch);
  canvas.addEventListener('touchcancel', endTouch);
  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === $('c');
    document.body.classList.toggle('locked', locked);
    if (!locked && mode === 2 && !orbit && !qstr.has('shot')) {
      hintEl.textContent = 'Click to look. Esc opens the menu.';
      showHint = 4;
      hintEl.classList.add('show');
    }
  });
  document.addEventListener('pointerlockerror', () => {
    hintEl.textContent = 'Click the picture to look';
    showHint = 4;
    hintEl.classList.add('show');
  });
}
let touchLX = null, touchLY = null;

