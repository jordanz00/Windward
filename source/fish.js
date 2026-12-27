function FishLife(world, reef, q, stacks) {
  // Deep-sea pack must already be eval'd (app ensureDeepSea). Underwater extras next.
  // Dolphin registers later, after those appends, so it never steals indices 12–20.
  if (typeof registerExtraMarineSpecies === 'function') registerExtraMarineSpecies();
  this.world = world;
  this.splashes = [];
  this._splashPool = [];
  this._splashTake = [
    { x: 0, z: 0, s: 0, r: 0, ready: 0 },
    { x: 0, z: 0, s: 0, r: 0, ready: 0 }
  ];
  this._splashTakeI = 0;
  const rnd = seeded(9127);
  const S = this.schools = [];
  const heads = reef.heads;
  const bedAt = (x, z) => fieldSample(world, x, z);
  // A straight swim between two places has to stay in water deep enough to swim in.
  const open = (a, b, need) => {
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      if (bedAt(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t) > -need) return false;
    }
    return true;
  };
  const school = (sp, n, home, r, route, linger) => {
    n = Math.max(1, Math.round(n));
    S.push({ sp: sp, n: n, first: 0, hx: home[0], hy: home[1], hz: home[2], cx: home[0], cy: home[1], cz: home[2], r: r,
      route: route, ri: 0, linger: linger || 0, wait: 0, feed: false, alarm: 0, level: 2, lx: 0, ly: 0, lz: 0,
      face: rnd() * 6.2832, ax: 0, az: 0, id: S.length, moving: false });
  };
  // A route through nearby coral heads, each leg checked for depth.
  const tour = (from, reach, stops, need, lift) => {
    const pts = [[from.x, Math.min(from.top + lift, -0.45), from.z]];
    for (let tries = 0; tries < 40 && pts.length < stops; tries++) {
      const h = heads[(rnd() * heads.length) | 0];
      const p = [h.x + (rnd() - 0.5) * h.r, Math.min(h.top + lift, -0.45), h.z + (rnd() - 0.5) * h.r];
      const last = pts[pts.length - 1];
      const d = Math.hypot(p[0] - last[0], p[2] - last[2]);
      if (d < 3 || d > reach || !open(last, p, need)) continue;
      pts.push(p);
    }
    return pts;
  };
  const f = q.fish;
  // Over the coral: chromis hover above the branching heads, anemonefish keep to their anemone,
  // butterflyfish work the heads in pairs, angelfish and parrotfish range wider.
  let k = 0;
  for (const h of heads) {
    k++;
    if (h.branchy && rnd() < 0.8 * Math.min(1, f + 0.25)) school(0, (18 + rnd() * 24) * Math.min(f + 0.2, 1.3), [h.x, Math.min(h.top + 0.45, -0.5), h.z], 0.7 + h.r * 0.45, null, 0);
    if (h.anemone) school(1, 2 + rnd() * 2.4, h.anemone, 0.3, null, 0);
    if (k % 2 === 0 && rnd() < f + 0.2) school(2, 2, [h.x, Math.min(h.top + 0.3, -0.5), h.z], 0.45, tour(h, 26, 5, 0.9, 0.3), 9);
    if (k % 4 === 1 && rnd() < f + 0.2) school(3, rnd() < 0.4 ? 2 : 1, [h.x, Math.min(h.top + 0.4, -0.6), h.z], 0.7, tour(h, 34, 5, 1.1, 0.45), 7);
    if (k % 5 === 2 && rnd() < f + 0.2) school(4, 2 + rnd() * 2, [h.x, Math.min(h.top + 0.35, -0.6), h.z], 0.9, tour(h, 30, 6, 1.2, 0.3), 11);
  }
  // On the sand: gobies, each with a patch of its own.
  for (let i = 0; i + 2 < reef.sand.length && i < 3 * 46 * f; i += 3) {
    school(5, 1, [reef.sand[i], reef.sand[i + 1] + 0.01, reef.sand[i + 2]], 1.2, null, 0);
  }
  // Through the lagoon: trevally in twos and threes. Every other stop on their round is a pass
  // close by a coral head, which is where the small fish notice them.
  for (let i = 0; i < Math.round(2 * f + 1); i++) {
    const route = [];
    for (let j = 0; j < 80 && route.length < 7; j++) {
      let p = [55 + rnd() * 130, 0, (rnd() - 0.5) * 170];
      const h = heads[(rnd() * heads.length) | 0], a = rnd() * 6.2832;
      if (h && route.length % 2) p = [h.x + Math.cos(a) * (h.r + 0.7), 0, h.z + Math.sin(a) * (h.r + 0.7)];
      const b = bedAt(p[0], p[2]);
      if (b > -1.6) continue;
      p[1] = Math.min(b + 0.9 + rnd() * 0.5, -0.8);
      if (route.length && !open(route[route.length - 1], p, 1.3)) continue;
      route.push(p);
    }
    if (route.length > 2) school(6, 2 + rnd() * 1.6, route[0], 1.1, route, 0);
  }
  // Outside the reef: fusiliers travelling along its seaward face, and trevally further out.
  const ring = (rad, n, depth, y) => {
    // Round the island, each stop a short way on from the last, so no leg cuts across land.
    const pts = [], a0 = rnd() * 6.2832;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i + rnd() * 0.5) / n * 6.2832, r = rad * (0.85 + rnd() * 0.3);
      const p = [Math.cos(a) * r, y, Math.sin(a) * r];
      const b = bedAt(p[0], p[2]);
      if (b > -depth) continue;
      p[1] = Math.max(y, b + 1.2);
      pts.push(p);
    }
    return pts;
  };
  for (let i = 0; i < Math.round(2 * f + 0.3); i++) {
    const pts = [];
    for (let j = 0; j < 7; j++) {
      const z = -80 + j * 27 + rnd() * 10;
      let x = 222 + rnd() * 16;
      while (bedAt(x, z) > -3.2 && x < 300) x += 4;
      pts.push([x, -1.3 - rnd() * 1.3, z]);
    }
    if (i % 2) pts.reverse();
    school(7, (60 + rnd() * 40) * Math.min(f + 0.2, 1.4), pts[0], 2.4, pts, 0);
  }
  for (let i = 0; i < Math.round(2 * f); i++) {
    const pts = ring(300, 8, 5, -2.6);
    if (pts.length > 2) school(6, 3 + rnd() * 2.5, pts[0], 2, pts, 0);
  }
  // Deep water: a single large fish, far apart.
  for (let i = 0; i < Math.round(2 * f); i++) {
    const pts = ring(420, 9, 9, -5.5);
    if (pts.length > 2) { school(6, 1, pts[0], 1, pts, 0); S[S.length - 1].big = true; }
  }
  // Green turtles graze lagoon seagrass / shallow gardens.
  for (let i = 0; i < Math.round(1 + f); i++) {
    const h = heads[(rnd() * heads.length) | 0];
    if (!h) break;
    const home = [h.x + (rnd() - 0.5) * 8, Math.min(h.top + 0.2, -0.7), h.z + (rnd() - 0.5) * 8];
    if (bedAt(home[0], home[2]) > -1.0) continue;
    school(8, 1, home, 2.2, tour(h, 40, 4, 1.0, 0.2), 14);
  }
  // TideGlass Phase C: Ostional-class crawl on dark wet sand near the strand.
  for (let i = 0; i < Math.round(1 + 0.6 * f); i++) {
    let home = null;
    for (let tries = 0; tries < 28 && !home; tries++) {
      const x = 35 + rnd() * 95, z = -40 + rnd() * 110;
      const b = bedAt(x, z);
      if (b > -0.15 && b < 0.55) home = [x, Math.max(b + 0.04, 0.02), z];
    }
    if (!home) continue;
    school(8, 1, home, 3.2, null, 0);
    S[S.length - 1].crawl = true;
    S[S.length - 1].top_ = 0.02;
  }
  // Eagle rays cruise the mid shelf / wall face.
  for (let i = 0; i < Math.round(1 + 0.8 * f); i++) {
    const pts = [];
    for (let j = 0; j < 6; j++) {
      const p = [180 + rnd() * 90, -2.2 - rnd() * 2.5, -90 + rnd() * 160];
      if (bedAt(p[0], p[2]) > -2.0) continue;
      p[1] = Math.max(p[1], bedAt(p[0], p[2]) + 1.0);
      if (pts.length && !open(pts[pts.length - 1], p, 1.6)) continue;
      pts.push(p);
    }
    if (pts.length > 2) school(9, 2 + ((rnd() * 2) | 0), pts[0], 2.8, pts, 0);
  }
  // Reef blacktip patrols wreck / outer wall — feared by small fish.
  if (reef.wrecks && reef.wrecks.length) {
    const w = reef.wrecks[0];
    const route = [
      [w.x, Math.min(w.y + 1.2, -1.0), w.z],
      [w.x + 18, -2.4, w.z + 12],
      [w.x + 28, -3.2, w.z - 8],
      [w.x - 10, -2.0, w.z - 16]
    ].filter((p) => bedAt(p[0], p[2]) < -1.8);
    if (route.length > 2) school(10, 1, route[0], 2.5, route, 0);
  } else {
    const pts = ring(260, 7, 4, -2.8);
    if (pts.length > 2) school(10, 1, pts[0], 2.2, pts, 0);
  }
  if (globalThis.__wwSeedDeepSharks) globalThis.__wwSeedDeepSharks({ S: S, school: school, bedAt: bedAt, open: open, rnd: rnd, f: f, reef: reef });
  // Chromis / grazers colonising each wreck habitat.
  if (reef.wrecks) {
    for (const w of reef.wrecks) {
      if (w.ancient) {
        school(0, 20 + rnd() * 14, [w.x, w.y, w.z], 4.2, null, 0);
        school(4, 2, [w.x + 4, w.y - 2.4, w.z - 1], 2.6, null, 0);
        school(2, 3, [w.x - 6, w.y - 1.2, w.z + 2], 2.2, null, 0);
        continue;
      }
      school(0, (14 + rnd() * 16) * Math.min(f + 0.2, 1.3), [w.x, Math.min(w.y + 0.9, -0.6), w.z], 1.4, null, 0);
      school(2, 2, [w.x + 1.2, Math.min(w.y + 0.6, -0.55), w.z], 0.6, null, 0);
      // Extra soft-school around the deeper wreck.
      if (w.y < -3.5) school(7, (10 + rnd() * 12) * Math.min(f, 1.2), [w.x, Math.min(w.y + 1.4, -2.5), w.z], 1.8, null, 0);
    }
  }
  // Lanternfish schools in the abyss / deep midwater — biolum belly glow in fishSkin.
  for (let i = 0; i < Math.round(2 + 1.5 * f); i++) {
    const pts = [];
    for (let j = 0; j < 5; j++) {
      const p = [260 + rnd() * 100, -8 - rnd() * 6, -220 + rnd() * 160];
      const b = bedAt(p[0], p[2]);
      if (b > -10) continue;
      p[1] = Math.max(p[1], b + 1.5);
      p[1] = Math.min(p[1], -6.5);
      if (pts.length && !open(pts[pts.length - 1], p, 3.5)) continue;
      pts.push(p);
    }
    if (pts.length > 2) school(11, (28 + rnd() * 36) * Math.min(f + 0.15, 1.35), pts[0], 2.6, pts, 0);
  }
  if (globalThis.__wwSRT) globalThis.__wwSRT({ S: S, school: school, tour: tour, heads: heads, rnd: rnd, f: f });
  if (typeof spawnExtraMarineLife === 'function') spawnExtraMarineLife({ S: S, school: school, tour: tour, heads: heads, rnd: rnd, f: f }, world, reef, q);
  // Spinner dolphins: open-shelf pods that travel near the surface and breach.
  // Registered here (catalog tail) after deferred marine packs have claimed 12+.
  {
    const dsp = registerDolphinSpecies();
    this.dolphinSp = dsp;
    if (dsp >= 0) {
      for (let i = 0; i < Math.round(1.2 + f); i++) {
        const rad = 310 + i * 36 + rnd() * 18;
        const pts = ring(rad, 9, 5.5, -1.35);
        const deep = pts.filter((p) => bedAt(p[0], p[2]) < -4.5);
        if (deep.length > 3) school(dsp, 3 + ((rnd() * 3) | 0), deep[0], 3.8, deep, 5.5);
      }
    }
  }
  if (this.dolphinSp == null) this.dolphinSp = -1;
  // TideGlass Phase C: reef manta beside eagle rays; one humpback surface pass.
  {
    const mega = registerTideglassMega();
    this.mantaSp = mega.manta;
    this.whaleSp = mega.whale;
    if (mega.manta >= 0) {
      for (let i = 0; i < Math.round(1 + 0.7 * f); i++) {
        const pts = [];
        for (let j = 0; j < 7; j++) {
          const p = [170 + rnd() * 110, -2.0 - rnd() * 2.8, -100 + rnd() * 180];
          if (bedAt(p[0], p[2]) > -2.2) continue;
          p[1] = Math.max(p[1], bedAt(p[0], p[2]) + 1.2);
          if (pts.length && !open(pts[pts.length - 1], p, 1.8)) continue;
          pts.push(p);
        }
        if (pts.length > 2) school(mega.manta, 1 + ((rnd() * 1.6) | 0), pts[0], 4.2, pts, 0);
      }
    }
    if (mega.whale >= 0) {
      const pts = ring(380, 10, 8, -2.8);
      const deep = pts.filter((p) => bedAt(p[0], p[2]) < -6.5);
      if (deep.length > 3) {
        school(mega.whale, 1, deep[0], 7.5, deep, 8);
        S[S.length - 1].big = true;
      }
    }
  }
  if (this.mantaSp == null) this.mantaSp = -1;
  if (this.whaleSp == null) this.whaleSp = -1;
  // The rocky side: chromis and a few grazers around the submerged stacks.
  for (let i = 0; i + 3 < stacks.length; i += 4) {
    const x = stacks[i], y = stacks[i + 1], z = stacks[i + 2], r = stacks[i + 3];
    const b = bedAt(x + r * 1.6, z);
    if (b > -1.4) continue;
    const home = [x + r * 1.5, Math.min(Math.max(y, b + 0.8), -0.7), z];
    if (rnd() < 0.7) school(0, (9 + rnd() * 10) * Math.min(f, 1.2), home, 1.1, null, 0);
    else if (rnd() < 0.5) school(3, 1, home, 0.8, [home, [x - r * 1.5, home[1], z], [x, home[1], z + r * 1.6]].filter((p) => bedAt(p[0], p[2]) < -1.4), 8);
    else school(4, 2, home, 0.9, [home, [x, home[1], z - r * 1.6], [x - r * 1.5, home[1], z]].filter((p) => bedAt(p[0], p[2]) < -1.4), 10);
  }

  // Open-ocean floor and water column beyond the east coral garden.
  {
    const lifeRnd = seeded(3381);
    const trop = [];
    for (const id of [0, 2, 3, 4, 7, 12, 13, 21, 22, 23, 26, 29]) {
      if (FISH_SPECIES[id]) trop.push(id);
    }
    const nSchools = Math.round(22 + 16 * f);
    for (let i = 0; i < nSchools; i++) {
      const a = lifeRnd() * 6.2832;
      const rad = 145 + lifeRnd() * 290;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const b = bedAt(x, z);
      if (b > -1.45 || b < -24) continue;
      const sp = trop[(lifeRnd() * trop.length) | 0];
      if (sp == null) continue;
      const pts = [];
      for (let j = 0; j < 6; j++) {
        const aa = a + j * 0.38;
        const rr = rad + (lifeRnd() - 0.5) * 26;
        const px = Math.cos(aa) * rr, pz = Math.sin(aa) * rr, pb = bedAt(px, pz);
        if (pb > -1.35) continue;
        pts.push([px, Math.min(-0.7, pb + 0.95 + lifeRnd() * 1.7), pz]);
      }
      const schoolish = sp === 0 || sp === 7 || sp === 13 || sp === 21 || sp === 23 || sp === 29;
      const n = (schoolish ? 14 + lifeRnd() * 20 : 2 + lifeRnd() * 4) * Math.min(f + 0.12, 1.28);
      if (pts.length > 2) school(sp, n, pts[0], 2.1, pts, 0);
      else school(sp, Math.max(2, n * 0.55), [x, Math.min(-0.7, b + 1.1), z], 1.5, null, 0);
    }
    const crabSp = (typeof UW_SP0 === 'number' && UW_SP0 >= 0) ? UW_SP0 + 2 : -1;
    const starSp = crabSp >= 0 ? crabSp + 1 : -1;
    const urchSp = crabSp >= 0 ? crabSp + 2 : -1;
    for (let i = 0; i < Math.round(40 + 22 * f); i++) {
      const a = lifeRnd() * 6.2832;
      const rad = 120 + lifeRnd() * 300;
      const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
      const b = bedAt(x, z);
      if (b > -0.42 || b < -16) continue;
      if (crabSp >= 0 && lifeRnd() < 0.7) school(crabSp, 2 + ((lifeRnd() * 3) | 0), [x, b + 0.02, z], 2.0, null, 0);
      if (starSp >= 0 && lifeRnd() < 0.62) school(starSp, 2 + ((lifeRnd() * 3) | 0), [x + 1.2, b + 0.01, z - 0.8], 2.1, null, 0);
      if (urchSp >= 0 && lifeRnd() < 0.55) school(urchSp, 2 + ((lifeRnd() * 4) | 0), [x - 0.9, b + 0.01, z + 0.7], 1.5, null, 0);
    }
    // Shore / wet-sand crabs — existing benthic mesh, not a new land-animal system.
    if (crabSp >= 0) {
      for (let i = 0; i < Math.round(10 + 8 * f); i++) {
        const a = lifeRnd() * 6.2832;
        const rad = 95 + lifeRnd() * 55;
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
        const b = bedAt(x, z);
        if (b > 0.32 || b < -0.55) continue;
        school(crabSp, 1 + ((lifeRnd() * 2) | 0), [x, Math.max(b + 0.02, 0.01), z], 1.6, null, 0);
      }
    }
    // Extra blacktip patrols on the west and south shelves.
    for (let i = 0; i < Math.round(1 + f); i++) {
      const pts = ring(250 + i * 28, 8, 4.2, -2.6);
      if (pts.length > 2) school(10, 1, pts[0], 2.4, pts, 0);
    }
    if (this.dolphinSp >= 0) {
      const pts = ring(275, 9, 5.2, -1.4);
      const deep = pts.filter((p) => bedAt(p[0], p[2]) < -4.2);
      if (deep.length > 3) school(this.dolphinSp, 3 + ((lifeRnd() * 3) | 0), deep[0], 3.6, deep, 5.5);
    }
    if (FISH_SPECIES[8]) {
      for (let i = 0; i < Math.round(1 + 0.8 * f); i++) {
        const a = lifeRnd() * 6.2832, rad = 160 + lifeRnd() * 90;
        const x = Math.cos(a) * rad, z = Math.sin(a) * rad, b = bedAt(x, z);
        if (b > -1.1) continue;
        school(8, 1, [x, Math.min(b + 0.7, -0.8), z], 2.4, null, 0);
      }
    }
    if (FISH_SPECIES[9]) {
      const pts = ring(230, 8, 3.4, -2.1);
      if (pts.length > 2) school(9, 2, pts[0], 2.6, pts, 0);
    }
  }

  let N = 0;
  for (let si = 0; si < S.length; si++) { S[si].first = N; N += S[si].n; }
  this.n = N;
  const A = () => new Float32Array(N);
  this.px = A(); this.py = A(); this.pz = A(); this.vx = A(); this.vy = A(); this.vz = A();
  this.yaw = A(); this.pitch = A(); this.phase = A(); this.amp = A(); this.bend = A(); this.fin = A();
  this.len = A(); this.seed = A(); this.timer = A();
  this.breach = new Int8Array(N);
  for (let si = 0; si < S.length; si++) {
    const s = S[si];
    const sp = FISH_SPECIES[s.sp];
    for (let i = s.first; i < s.first + s.n; i++) {
      const a = rnd() * 6.2832, d = Math.sqrt(rnd()) * s.r;
      this.px[i] = s.cx + Math.cos(a) * d; this.pz[i] = s.cz + Math.sin(a) * d;
      this.py[i] = s.cy + (rnd() - 0.5) * s.r * 0.6;
      this.yaw[i] = s.face + (rnd() - 0.5);
      this.vx[i] = Math.cos(this.yaw[i]) * sp.cruise * 0.4; this.vz[i] = Math.sin(this.yaw[i]) * sp.cruise * 0.4;
      this.len[i] = (sp.len[0] + rnd() * (sp.len[1] - sp.len[0])) * (s.big ? 1.5 : 1);
      this.seed[i] = rnd();
      this.phase[i] = rnd() * 6.2832;
      this.amp[i] = 0.05;
      this.timer[i] = rnd() * 4;
      // Rare, staggered first breach — most of the time they just cruise.
      // Humpback pass (skin 97): much longer quiet surface cruise between soft breaches.
      if (sp.breach) this.timer[i] = sp.skinId === 97 ? 48 + rnd() * 60 : 18 + rnd() * 28;
      this.breach[i] = 0;
    }
  }
  // Things to swim around, in a grid of two-metre cells.
  const cells = this.cells = new Map();
  const B = this.blocks = reef.blocks.concat(stacks);
  for (let i = 0; i < B.length; i += 4) {
    const r = B[i + 3] + 0.5;
    for (let gx = Math.floor((B[i] - r) / 2); gx <= Math.floor((B[i] + r) / 2); gx++) {
      for (let gz = Math.floor((B[i + 2] - r) / 2); gz <= Math.floor((B[i + 2] + r) / 2); gz++) {
        const key = gx * 4096 + gz;
        let list = cells.get(key);
        if (!list) cells.set(key, list = []);
        list.push(i);
      }
    }
  }
  this.feared = [];
  this.frame = 0;
  // Slots follow unique shape LODs (see fishMeshes / FISH_SHAPE_SLOT).
  if (!FISH_SHAPE_SLOT) fishMeshes();
  this.slots = FISH_SHAPE_SLOT._n * 3;
  this.counts = new Int32Array(this.slots);
  this.starts = new Int32Array(this.slots);
  this.slotOf = new Int8Array(N);
  this.calm = false;
}

FishLife.prototype.update = function (dt, time, ex, ey, ez) {
  if (dt <= 0) return;
  this._splashT = time;
  if (typeof fieldHabitatAt === 'function') {
    const s0 = this.schools[0];
    this.place = fieldHabitatAt(s0 ? s0.cx : ex, s0 ? s0.cz : ez);
  }
  dt = Math.min(dt, 0.05);
  this.frame++;
  const S = this.schools, feared = this.feared;
  feared.length = 0;
  for (let si = 0; si < S.length; si++) {
    const s = S[si];
    if (FISH_SPECIES[s.sp].role === 4 && s.level < 2) {
      for (let i = s.first; i < s.first + s.n; i++) feared.push(this.px[i], this.py[i], this.pz[i]);
    }
  }
  for (let si = 0; si < S.length; si++) {
    const s = S[si];
    const sp = FISH_SPECIES[s.sp];
    // The school itself: hold station, or travel the route and linger at each stop.
    let mx = 0, my = 0, mz = 0;
    s.moving = false;
    s.feed = false;
    if (s.route && s.route.length > 1) {
      const t = s.route[s.ri];
      const dx = t[0] - s.cx, dy = t[1] - s.cy, dz = t[2] - s.cz, d = Math.hypot(dx, dy, dz);
      if (d < 0.5) {
        if (s.wait > 0) { s.wait -= dt; s.feed = true; }
        else { s.ri = (s.ri + 1) % s.route.length; s.wait = s.linger * (0.6 + 0.8 * Math.abs(Math.sin(s.id * 12.9 + s.ri * 4.1))); }
      } else {
        // Cetaceans travel the ring slower than reef fish of the same cruise number.
      const pace = sp.role === 6 ? 0.52 : 0.8;
      const v = sp.cruise * (s.alarm > 0 ? 1.5 : pace) * Math.min(1, d / 1.5 + 0.25) * dt / d;
      mx = dx * v; my = dy * v; mz = dz * v;
      s.moving = true;
      }
    } else {
      // A slow drift about home, so a hovering school is never parked.
      const w = time * 0.07 + s.id * 2.3;
      mx = s.hx + Math.sin(w) * s.r * 0.5 - s.cx;
      mz = s.hz + Math.cos(w * 1.31) * s.r * 0.5 - s.cz;
      my = s.hy + Math.sin(w * 0.77) * 0.12 - s.cy;
      s.face += Math.sin(time * 0.05 + s.id) * 0.02 * dt;
    }
    s.cx += mx; s.cy += my; s.cz += mz;
    // Rocky seafloor clearance for free-swimming schools only. Anemones / gobies keep seats;
    // shallow homes stay under the −0.5 cap; hy is never ratcheted (wwSchoolBedCy).
    {
      const bed = fieldSample(this.world, s.cx, s.cz);
      const ahead = fieldSample(this.world, s.cx + Math.cos(s.face || 0) * 1.2, s.cz + Math.sin(s.face || 0) * 1.2);
      s.cy = wwSchoolBedCy(s.cy, bed, ahead, sp.clear, s.r, sp.role, s.hy);
    }
    // A blow lays the surface schools down, the way it lays the seagrass. Anemones and gobies stay.
    const windSpeed = envSimHooks().speed;
    if (windSpeed > 9 && sp.role !== 1 && sp.role !== 3 && s.cy > -1.6) s.cy -= (windSpeed - 9) * 0.018 * dt;
    const dc = Math.hypot(s.cx - ex, s.cz - ez);
    const level = wwSimBand(dc, 24 + s.r, 52 + s.r);
    if (level === 2) {
      s.lx += mx; s.ly += my; s.lz += mz;
      s.level = 2;
      continue;
    }
    if (s.level === 2 && (s.lx || s.ly || s.lz)) {
      for (let i = s.first; i < s.first + s.n; i++) { this.px[i] += s.lx; this.py[i] += s.ly; this.pz[i] += s.lz; }
      s.lx = s.ly = s.lz = 0;
    }
    s.level = level;
    let step = dt;
    if (level === 1) {
      const scale = wwSimScale(this.frame, s.id, level);
      if (!scale) continue;
      step = dt * scale;
    }
    s.wind = envSimWindAt(s.cx, s.cz);
    // Phase B: traveling bait schools pulse a short alarm so the sheet whips without a predator.
    if (sp.baitBall && s.n > 20 && Math.sin(time * 0.17 + s.id * 3.1) > 0.97) {
      s.alarm = Math.max(s.alarm, 0.75);
      s.face += 2.4 * step;
    }
    if (s.alarm > 0 && sp.baitBall) s.face += 1.8 * step * Math.min(1, s.alarm);
    // The heading the school shares, for its fish to line up with.
    let ax = 0, az = 0;
    for (let i = s.first; i < s.first + s.n; i++) { ax += this.vx[i]; az += this.vz[i]; }
    s.ax = ax / s.n; s.az = az / s.n;
    if (sp.role === 3) for (let i = s.first; i < s.first + s.n; i++) this.stepBottom(i, s, sp, step, time, ex, ey, ez);
    else if (sp.role === 6) for (let i = s.first; i < s.first + s.n; i++) this.stepDolphin(i, s, sp, step, time, level, ex, ey, ez);
    else for (let i = s.first; i < s.first + s.n; i++) this.stepFish(i, s, sp, step, time, level, ex, ey, ez);
    s.alarm = Math.max(0, s.alarm - step);
  }
};

FishLife.prototype.splashAt = function (x, z, force, radius, delay) {
  const q = this.splashes;
  const slot = q.length >= 24 ? q.shift() : (this._splashPool && this._splashPool.pop()) || { x: 0, z: 0, s: 0, r: 0, ready: 0 };
  slot.x = x; slot.z = z; slot.s = force; slot.r = radius;
  slot.ready = (this._splashT || 0) + (delay || 0);
  q.push(slot);
};

// Exit peel / exit crown / reentry impact → ripple impulses + a GPU splash slot.
// Forces are deliberately strong: the 120 m ripple field needs a punch to read offshore.
FishLife.prototype.emitBreachSplash = function (x, z, kind, L, vx, vz) {
  const t = this._splashT || 0;
  const hs = Math.hypot(vx, vz) + 1e-5;
  const fx = vx / hs, fz = vz / hs;
  if (!this.splashEv) {
    this.splashEv = new Float32Array(32);
    this.splashEvI = 0;
  }
  const slot = (this.splashEvI++ % 8) * 4;
  if (kind === 'exitPeel') {
    const f = 0.95 + L * 0.22, r = 1.45 + L * 0.4;
    this.splashAt(x, z, f, r, 0);
    this.splashAt(x + fx * 0.45, z + fz * 0.45, f * 0.62, r * 1.25, 0.06);
    this.splashEv[slot] = x; this.splashEv[slot + 1] = t; this.splashEv[slot + 2] = z;
    this.splashEv[slot + 3] = -(f * 0.95);
    return;
  }
  if (kind === 'exit') {
    const f = 1.35 + L * 0.28, r = 1.7 + L * 0.5;
    this.splashAt(x, z, f, r, 0);
    this.splashAt(x + fx * 0.65, z + fz * 0.65, f * 0.7, r * 1.2, 0.08);
    this.splashAt(x, z, f * 0.48, r * 1.85, 0.18);
    this.splashEv[slot] = x; this.splashEv[slot + 1] = t; this.splashEv[slot + 2] = z;
    this.splashEv[slot + 3] = -f;
    return;
  }
  // reentry: softer than exit — a clean slip-in, not a hard slap.
  const f = 0.72 + L * 0.16, r = 1.35 + L * 0.35;
  this.splashAt(x, z, f, r * 0.9, 0);
  this.splashAt(x, z, f * 0.55, r * 1.35, 0.08);
  this.splashAt(x + fx * 0.55, z + fz * 0.55, f * 0.32, r * 1.2, 0.2);
  this.splashEv[slot] = x; this.splashEv[slot + 1] = t; this.splashEv[slot + 2] = z;
  this.splashEv[slot + 3] = f;
};

FishLife.prototype.takeSplash = function (now) {
  const q = this.splashes;
  if (!q || !q.length) return null;
  let best = -1;
  for (let i = 0; i < q.length; i++) {
    if ((q[i].ready || 0) <= now) { best = i; break; }
  }
  if (best < 0) return null;
  const slot = q.splice(best, 1)[0];
  const out = this._splashTake[this._splashTakeI++ & 1];
  out.x = slot.x; out.z = slot.z; out.s = slot.s; out.r = slot.r; out.ready = slot.ready;
  this._splashPool.push(slot);
  return out;
};

FishLife.prototype.stepFish = function (i, s, sp, dt, time, level, ex, ey, ez) {
  const world = this.world, px = this.px, py = this.py, pz = this.pz;
  const L = this.len[i], sd = this.seed[i];
  let x = px[i], y = py[i], z = pz[i], ux = this.vx[i], uy = this.vy[i], uz = this.vz[i];
  // Phase C Ostional crawl: flippers on dark wet sand when the school is marked crawl
  // or the animal has wandered onto the intertidal band.
  if (sp.shoreCrawl) {
    const bedNow = fieldSample(world, x, z);
    const onSand = (s.crawl || bedNow > -0.3) && bedNow < 0.75;
    if (onSand) {
      this.timer[i] -= dt;
      const along = Math.atan2(s.hz - z, s.hx - x) + Math.PI * 0.5 + Math.sin(time * 0.2 + sd * 9) * 0.35;
      if (this.timer[i] < 0 || Math.hypot(ux, uz) < 0.02) {
        const v = sp.cruise * (0.35 + 0.25 * sd);
        ux = Math.cos(along) * v; uz = Math.sin(along) * v; uy = 0;
        this.timer[i] = 1.2 + sd * 2.4;
      }
      x += ux * dt; z += uz * dt;
      const bed = fieldSample(world, x, z);
      y = Math.max(bed + 0.05, 0.02);
      ux *= Math.exp(-dt * 1.8); uz *= Math.exp(-dt * 1.8);
      px[i] = x; py[i] = y; pz[i] = z; this.vx[i] = ux; this.vy[i] = 0; this.vz[i] = uz;
      const nh = Math.hypot(ux, uz);
      if (nh > 0.04) this.yaw[i] += wwWrapAngle(Math.atan2(uz, ux) - this.yaw[i]) * Math.min(1, dt * 4);
      this.pitch[i] += (0.12 - this.pitch[i]) * Math.min(1, dt * 3);
      this.phase[i] = (this.phase[i] + 6.2832 * 1.4 * dt) % 6283.2;
      this.amp[i] = 0.04; this.fin[i] = 0.55; this.bend[i] *= Math.exp(-dt * 4);
      return;
    }
  }
  const spd = Math.hypot(ux, uy, uz) + 1e-5;
  const hs = Math.hypot(ux, uz) + 1e-5, hx = ux / hs, hz = uz / hs;
  const a0 = sp.cruise * 3 + 0.3;
  const alarmed = s.alarm > 0;
  let ax = 0, ay = 0, az = 0;

  // Its place in the school wanders, so the group never holds a formation.
  const R = s.r * (alarmed ? 0.5 : 1) * (s.feed ? 0.6 : 1);
  const w = time * (0.09 + 0.16 * sd) + sd * 50;
  const rr = 0.3 + 0.7 * ((sd * 7.77) % 1);
  let tx = s.cx + Math.sin(w + sd * 40) * R * rr;
  let ty = s.cy + Math.sin(w * 1.37 + sd * 17) * R * 0.4 * rr;
  let tz = s.cz + Math.cos(w * 0.71 + sd * 29) * R * rr;
  // Lean the slot downwind with the same trades that bend the weed. The school holds its home.
  if (s.wind && s.cy > -2.2) {
    const skin = Math.max(0, Math.min(1, (y + 2.2) / 2.2));
    const lean = (0.35 + 0.08 * s.wind) * 0.55 * skin;
    tx += env.wx0 * lean; tz += env.wz0 * lean;
  }
  if (sp.role === 1 && alarmed) ty -= 0.08;
  if (s.feed && sp.graze) ty -= 0.3 * sp.graze;
  const dx = tx - x, dy = ty - y, dz = tz - z, dd = Math.hypot(dx, dy, dz) + 1e-5;
  const pull = sp.coh * Math.min(dd / Math.max(R, 0.25), 3) * a0 / dd;
  ax += dx * pull; ay += dy * pull; az += dz * pull;

  if (level === 0 && s.n > 1) {
    // Keep a body length or so from every schoolmate, and turn with the school.
    const sep = sp.sep * (alarmed ? 0.7 : 1), sep2 = sep * sep;
    for (let j = s.first; j < s.first + s.n; j++) {
      if (j === i) continue;
      const qx = x - px[j], qy = y - py[j], qz = z - pz[j], d2 = qx * qx + qy * qy + qz * qz;
      if (d2 < sep2 && d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (1 - d / sep) * a0 * 5 / d;
        ax += qx * k; ay += qy * k; az += qz * k;
      }
    }
    const al = sp.ali * (alarmed ? 2.5 : 1) * 2;
    ax += (s.ax - ux) * al; az += (s.az - uz) * al;
  }

  // TideGlass Phase B bait-ball: spin tangentially around the school center under alarm.
  if (alarmed && sp.baitBall) {
    const ox = x - s.cx, oz = z - s.cz, ol = Math.hypot(ox, oz) + 1e-5;
    const spin = a0 * 2.8;
    ax += (-oz / ol) * spin; az += (ox / ol) * spin;
    ay += Math.sin(time * 8 + sd * 20) * a0 * 0.35;
  }

  // Its own mind: a restless sideways urge that differs for every fish.
  const wn = Math.sin(time * (0.7 + sd * 1.3) + sd * 90) + 0.6 * Math.sin(time * (1.9 + sd) + sd * 33);
  ax += -hz * wn * sp.wander * a0; az += hx * wn * sp.wander * a0;
  ay += Math.sin(time * (0.5 + sd) + sd * 12) * sp.wander * a0 * 0.25;

  // The bottom ahead and the surface above. Schools may loosen the ceiling for a wreck emerge.
  const look = 0.25 + spd * 0.9;
  const bedH = fieldSample(world, x, z), bedA = fieldSample(world, x + hx * look, z + hz * look);
  const clear = sp.clear + L * 0.45;
  const topClear = s.top_ != null ? s.top_ : sp.top_;
  const floor = Math.max(bedH, bedA) + clear, ceil = -(topClear + L * 0.35);
  if (ceil - floor < L * 0.6) {
    // Too shallow to swim in. Home is where the water was deep enough.
    const bx = s.hx - x, bz = s.hz - z, bl = Math.hypot(bx, bz) + 1e-5;
    ax += bx / bl * a0 * 6; az += bz / bl * a0 * 6;
  }
  if (y < floor) ay += (floor - y) * 16;
  if (y > ceil) ay -= (y - ceil) * 16;

  if (level === 0) {
    const list = this.cells.get(Math.floor(x / 2) * 4096 + Math.floor(z / 2));
    if (list) {
      const B = this.blocks, margin = 0.1 + L * 0.7;
      for (let k = 0; k < list.length; k++) {
        const o = list[k];
        const qx = x - B[o], qy = y - B[o + 1], qz = z - B[o + 2], d = Math.hypot(qx, qy, qz) + 1e-5, gap = d - B[o + 3];
        if (gap < margin) {
          const push = (1 - Math.max(gap, 0) / margin) * a0 * 7 / d;
          ax += qx * push; ay += qy * push; az += qz * push;
          if (gap < 0) { x -= qx / d * gap; y -= qy / d * gap; z -= qz / d * gap; }
        }
      }
    }
    // The viewer, when in the water with them, and the larger fish.
    if (!this.calm && ey < 0.5) {
      const qx = x - ex, qy = y - ey, qz = z - ez, d = Math.hypot(qx, qy, qz) + 1e-5;
      if (d < sp.shy) {
        const k = 1 - d / sp.shy;
        if (sp.role === 1) { s.alarm = Math.max(s.alarm, 1); }
        else { ax += qx / d * k * a0 * 6; ay += qy / d * k * a0 * 2; az += qz / d * k * a0 * 6; }
        if (k > 0.4) s.alarm = Math.max(s.alarm, 0.9);
      }
    }
    if (sp.prey) {
      const F = this.feared;
      for (let k = 0; k < F.length; k += 3) {
        const qx = x - F[k], qy = y - F[k + 1], qz = z - F[k + 2], d2 = qx * qx + qy * qy + qz * qz;
        if (d2 < 6.5) {
          const d = Math.sqrt(d2) + 1e-5, f = 1 - d / 2.55;
          ax += qx / d * f * a0 * 7; ay += (qy / d * f - 0.2 * f) * a0 * 3; az += qz / d * f * a0 * 7;
          s.alarm = Math.max(s.alarm, 1.6);
        }
      }
    }
  }

  // How fast it wants to go: a burst and a glide for the small ones, steady for the large.
  let want = sp.cruise * (s.moving ? 1 : sp.idle);
  if (L < 0.2) want *= 0.5 + 1.1 * Math.pow(Math.max(0, Math.sin(time * (1.3 + sd * 2.1) + sd * 77)), 2);
  if (dd > R * 1.3) want = Math.max(want, Math.min(sp.burst * 0.6, sp.cruise * (0.6 + dd / Math.max(R, 0.3))));
  if (alarmed) want = Math.max(want, sp.burst * 0.55);
  if (s.feed && sp.graze) want *= 0.5;
  ax += ux / spd * (want - spd) * 3; az += uz / spd * (want - spd) * 3;

  ux += ax * dt; uy += ay * dt; uz += az * dt;
  uy *= Math.exp(-dt * 2);
  const ns = Math.hypot(ux, uy, uz);
  if (ns > sp.burst) { ux *= sp.burst / ns; uy *= sp.burst / ns; uz *= sp.burst / ns; }
  x += ux * dt; y += uy * dt; z += uz * dt;
  const bedN = fieldSample(world, x, z);
  if (y < bedN + clear * 0.6) { y = bedN + clear * 0.6; if (uy < 0) uy = 0; }
  if (y > ceil + 0.06) { y = ceil + 0.06; if (uy > 0) uy = 0; }
  px[i] = x; py[i] = y; pz[i] = z; this.vx[i] = ux; this.vy[i] = uy; this.vz[i] = uz;

  // The body follows the path: it turns no faster than it can, bends into the turn,
  // beats faster the faster it goes, and stops beating to glide.
  const nh = Math.hypot(ux, uz);
  let yawT = this.yaw[i];
  if (nh > sp.cruise * 0.3) yawT = Math.atan2(uz, ux);
  else if (sp.role === 0) yawT = s.face + (sd - 0.5) * 1.1;
  let turn = yawT - this.yaw[i];
  turn = wwWrapAngle(turn);
  const lim = sp.turn * dt;
  const stepA = Math.max(-lim, Math.min(lim, turn * Math.min(1, dt * 7)));
  this.yaw[i] += stepA;
  const k5 = Math.min(1, dt * 5);
  this.bend[i] += (Math.max(-0.55, Math.min(0.55, stepA / dt * 0.14)) - this.bend[i]) * k5;
  let pitchT = Math.max(-0.45, Math.min(0.45, Math.atan2(uy, nh + 0.12)));
  if (s.feed && sp.graze && dd < R * 1.5) pitchT = -sp.graze + Math.sin(time * 5 + sd * 30) * 0.1;
  this.pitch[i] += (pitchT - this.pitch[i]) * Math.min(1, dt * 4);
  const beat = Math.max(1.1, Math.min(11, ns / (0.62 * L)));
  this.phase[i] = (this.phase[i] + 6.2832 * beat * dt) % 6283.2;
  const gliding = want < ns - 0.03;
  const ampT = (gliding ? 0.02 : 0.04 + 0.08 * Math.min(1, ns / (sp.cruise * 1.4))) * sp.wag;
  this.amp[i] += (ampT - this.amp[i]) * Math.min(1, dt * 6);
  this.fin[i] += ((1 - Math.min(1, ns / sp.cruise) * 0.75) * sp.scull - this.fin[i]) * k5;
};

// Cetacean: near-surface cruise with deterministic breach arcs (climb → air → reentry splash).
FishLife.prototype.stepDolphin = function (i, s, sp, dt, time, level, ex, ey, ez) {
  const world = this.world, L = this.len[i], sd = this.seed[i];
  let x = this.px[i], y = this.py[i], z = this.pz[i];
  let ux = this.vx[i], uy = this.vy[i], uz = this.vz[i];
  let br = this.breach[i];

  if (br === 2) {
    const surf = dolphinSurface(x, z, time);
    const st = this.breachSt || (this.breachSt = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 });
    st.x = x; st.y = y - surf; st.z = z; st.vx = ux; st.vy = uy; st.vz = uz;
    const hit = wwBreachBallistic(st, dt, 9.8);
    x = st.x; y = st.y + surf; z = st.z; ux = st.vx; uy = st.vy; uz = st.vz;
    if (hit.crossedUp) this.emitBreachSplash(x, z, 'exit', L, ux, uz);
    if (hit.crossedDown || (y < surf - 0.35 && uy < 0)) {
      this.emitBreachSplash(x, z, 'enter', L, ux, uz);
      this.breach[i] = 0;
      // Long quiet cruise between leaps.
      this.timer[i] = 26 + 34 * ((sd * 11.3 + i * 0.17) % 1);
      uy *= 0.35;
      if (y > surf - 0.35) y = surf - 0.55;
    }
    // Cap absurd hang time if the launch was too steep.
    if (y > surf + wwBreachPeak(sp.burst * 0.95, 9.8) + 0.8) uy = Math.min(uy, 0);
    const nh = Math.hypot(ux, uz);
    this.yaw[i] = Math.atan2(uz, ux);
    this.pitch[i] = Math.max(-1.15, Math.min(1.25, Math.atan2(uy, nh + 0.08)));
    this.bend[i] *= Math.exp(-dt * 3);
    this.phase[i] = (this.phase[i] + 6.2832 * 3.4 * dt) % 6283.2;
    this.amp[i] = 0.09;
    const turns = 0.55 + sd * 1.7;
    const airT = Math.max(0.65, 2 * (3.6 + 2.0 * sd) / 9.8);
    const dir = sd > 0.42 ? 1 : -1;
    this.fin[i] += dir * turns * 6.2832 / airT * dt;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = ux; this.vy[i] = uy; this.vz[i] = uz;
    return;
  }

  // Underwater / climb: flock toward the pod slot, stay clear of the bed.
  const a0 = sp.cruise * 1.8 + 0.25;
  let ax = 0, ay = 0, az = 0;
  const R = s.r * (s.feed ? 0.75 : 1);
  // Slow slot drift — the animal eases into place instead of orbiting nervously.
  const w = time * (0.032 + 0.05 * sd) + sd * 40;
  const rr = 0.4 + 0.55 * ((sd * 6.13) % 1);
  let tx = s.cx + Math.sin(w + sd * 33) * R * rr;
  let tz = s.cz + Math.cos(w * 0.81 + sd * 21) * R * rr;
  // Cruise depth breathes between ~0.6 m and ~1.6 m below the swell.
  const depthWave = 0.55 + 0.45 * Math.sin(time * (0.11 + 0.04 * sd) + sd * 9);
  let ty = Math.min(s.cy, -0.55 - L * 0.2 - depthWave);
  const dx = tx - x, dy = ty - y, dz = tz - z, dd = Math.hypot(dx, dy, dz) + 1e-5;
  const pull = sp.coh * Math.min(dd / Math.max(R, 0.5), 2.2) * a0 / dd;
  ax += dx * pull; ay += dy * pull * 0.7; az += dz * pull;
  if (level === 0 && s.n > 1) {
    const sep = sp.sep, sep2 = sep * sep;
    for (let j = s.first; j < s.first + s.n; j++) {
      if (j === i) continue;
      const qx = x - this.px[j], qy = y - this.py[j], qz = z - this.pz[j];
      const d2 = qx * qx + qy * qy + qz * qz;
      if (d2 < sep2 && d2 > 1e-8) {
        const d = Math.sqrt(d2), k = (1 - d / sep) * a0 * 3.2 / d;
        ax += qx * k; ay += qy * k * 0.5; az += qz * k;
      }
    }
    ax += (s.ax - ux) * sp.ali * 2.4; az += (s.az - uz) * sp.ali * 2.4;
  }
  const hs = Math.hypot(ux, uz) + 1e-5, hx = ux / hs, hz = uz / hs;
  const wn = Math.sin(time * (0.28 + 0.2 * sd) + sd * 70);
  ax += -hz * wn * sp.wander * a0; az += hx * wn * sp.wander * a0;

  const bedH = fieldSample(world, x, z), bedA = fieldSample(world, x + hx * 1.6, z + hz * 1.6);
  const floor = Math.max(bedH, bedA) + sp.clear + L * 0.4;
  const surf = dolphinSurface(x, z, time);
  if (y < floor) ay += (floor - y) * 12;
  // Soft surface ceiling while swimming; climb mode may pierce it.
  if (br !== 1 && y > surf - 0.55) ay -= (y - (surf - 0.55)) * 10;

  this.timer[i] -= dt;
  // Occasional breach only when the animal is already near the surface and the bed is deep.
  if (br === 0 && this.timer[i] < 0 && level < 2 && y > -1.8 && bedH < -4.5) {
    this.breach[i] = 1;
    br = 1;
    this.timer[i] = 0.55 + 0.45 * sd;
    uy = Math.max(uy, 0.55);
  }
  if (br === 1) {
    ay += 14;
    const boost = sp.burst * (0.72 + 0.14 * sd);
    ux = hx * boost; uz = hz * boost;
    this.pitch[i] = Math.min(1.05, this.pitch[i] + 1.8 * dt);
    if (y > surf - 0.05 || this.timer[i] < 0) {
      this.breach[i] = 2;
      const launch = 3.6 + 2.0 * sd;
      uy = Math.max(launch, uy * 0.35 + launch * 0.65);
      ux = hx * sp.burst * 0.68; uz = hz * sp.burst * 0.68;
      this.emitBreachSplash(x, z, 'exitPeel', L, ux, uz);
      this.fin[i] = 0;
      this.timer[i] = 0;
    }
  }

  // Stroke / coast: a slow surge then a longer glide, like a real fluke cycle group.
  const stroke = 0.5 + 0.5 * Math.sin(time * (0.55 + 0.12 * sd) + sd * 21);
  let want = sp.cruise * (s.moving ? 0.92 : sp.idle);
  want *= 0.62 + 0.5 * stroke;
  if (dd > R * 1.5) want = Math.max(want, Math.min(sp.burst * 0.45, sp.cruise * (0.65 + dd / Math.max(R, 0.5))));
  if (br === 1) want = sp.burst * 0.85;
  if (s.feed) want *= 0.55;
  const spd = Math.hypot(ux, uy, uz) + 1e-5;
  ax += ux / spd * (want - spd) * 1.7; az += uz / spd * (want - spd) * 1.7;

  ux += ax * dt; uy += ay * dt; uz += az * dt;
  if (br !== 1) uy *= Math.exp(-dt * 2.2);
  const ns = Math.hypot(ux, uy, uz);
  if (ns > sp.burst) { ux *= sp.burst / ns; uy *= sp.burst / ns; uz *= sp.burst / ns; }
  x += ux * dt; y += uy * dt; z += uz * dt;
  const bedN = fieldSample(world, x, z);
  const surfN = dolphinSurface(x, z, time);
  if (y < bedN + sp.clear * 0.7) { y = bedN + sp.clear * 0.7; if (uy < 0) uy = 0; }
  if (br === 0 && y > surfN - 0.22) { y = surfN - 0.22; if (uy > 0) uy = 0; }

  this.px[i] = x; this.py[i] = y; this.pz[i] = z;
  this.vx[i] = ux; this.vy[i] = uy; this.vz[i] = uz;
  const nh = Math.hypot(ux, uz);
  let yawT = this.yaw[i];
  if (nh > sp.cruise * 0.2) yawT = Math.atan2(uz, ux);
  let turn = wwWrapAngle(yawT - this.yaw[i]);
  const lim = sp.turn * dt;
  const stepA = Math.max(-lim, Math.min(lim, turn * Math.min(1, dt * 4.2)));
  this.yaw[i] += stepA;
  const k5 = Math.min(1, dt * 3.5);
  // Bank into the turn; ease pitch toward the path.
  this.bend[i] += (Math.max(-0.38, Math.min(0.38, stepA / Math.max(dt, 1e-4) * 0.16)) - this.bend[i]) * k5;
  let pitchT = Math.max(-0.4, Math.min(0.55, Math.atan2(uy, nh + 0.2)));
  if (br === 1) pitchT = Math.max(pitchT, 0.65);
  this.pitch[i] += (pitchT - this.pitch[i]) * Math.min(1, dt * 2.8);
  // Fluke ~0.7–1.4 Hz at cruise; stronger during the stroke, quieter on the coast.
  const beat = Math.max(0.55, Math.min(2.8, ns / (1.05 * L)));
  this.phase[i] = (this.phase[i] + 6.2832 * beat * dt) % 6283.2;
  const ampT = (0.03 + 0.09 * stroke * Math.min(1, ns / (sp.cruise * 1.15))) * sp.wag;
  this.amp[i] += (ampT - this.amp[i]) * Math.min(1, dt * 4);
  // Ease long-axis roll back upright after a leap; slight bank while turning.
  const bank = Math.max(-0.22, Math.min(0.22, stepA / Math.max(dt, 1e-4) * 0.08));
  this.fin[i] = this.fin[i] * Math.exp(-dt * 2.4) + bank * (1 - Math.exp(-dt * 2.4));
};

function dolphinSurface(x, z, time) {
  return Math.sin(x * 0.085 + time * 0.82) * 0.22 + Math.sin(z * 0.055 - time * 0.51 + x * 0.02) * 0.12;
}

// A goby rests on the sand, propped on its fins, and moves in short darts.
FishLife.prototype.stepBottom = function (i, s, sp, dt, time, ex, ey, ez) {
  const world = this.world, L = this.len[i], sd = this.seed[i];
  let x = this.px[i], z = this.pz[i], ux = this.vx[i], uz = this.vz[i];
  this.timer[i] -= dt;
  const qx = x - ex, qz = z - ez, dcam = Math.hypot(qx, this.py[i] - ey, qz);
  const startled = !this.calm && ((ey < 0.5 && dcam < sp.shy) || s.alarm > 0.5);
  const spd = Math.hypot(ux, uz);
  if ((this.timer[i] < 0 || startled) && spd < 0.02) {
    let a = Math.sin(time * 1.7 + sd * 99) * 3.2 + sd * 6.2832;
    const bx = s.hx - x, bz = s.hz - z;
    if (startled) a = Math.atan2(qz, qx) + (sd - 0.5);
    else if (Math.hypot(bx, bz) > s.r) a = Math.atan2(bz, bx);
    const v = sp.burst * (startled ? 1 : 0.45 + 0.4 * sd);
    ux = Math.cos(a) * v; uz = Math.sin(a) * v;
    this.timer[i] = 2 + 7 * ((sd * 13.7 + time * 0.13) % 1);
  }
  const drag = Math.exp(-dt * 5);
  ux *= drag; uz *= drag;
  const nx = x + ux * dt, nz = z + uz * dt, nb = fieldSample(world, nx, nz);
  const maxBed = sp.benthic ? 0.42 : -0.3;
  let bed;
  if (nb < maxBed && nb > (sp.benthic ? -14 : -4)) { x = nx; z = nz; bed = nb; }
  else { ux = 0; uz = 0; bed = fieldSample(world, x, z); }
  this.px[i] = x; this.pz[i] = z; this.py[i] = bed + (sp.benthic ? 0.008 : L * 0.075);
  this.vx[i] = ux; this.vz[i] = uz;
  const ns = Math.hypot(ux, uz);
  if (ns > 0.04) {
    // Crabs scuttle sideways (perpendicular to travel direction); gobies face forward.
    const moveYaw = Math.atan2(uz, ux) + (sp.benthic === 1 ? 1.5708 : 0);
    let turn = moveYaw - this.yaw[i];
    turn = wwWrapAngle(turn);
    this.yaw[i] += turn * Math.min(1, dt * 14);
  }
  this.pitch[i] += ((sp.benthic || ns > 0.05 ? 0 : 0.14) - this.pitch[i]) * Math.min(1, dt * 5);
  this.phase[i] += 6.2832 * Math.max(1.5, ns / (0.5 * L)) * dt * (ns > 0.03 ? 1 : 0.15);
  this.amp[i] += ((sp.benthic ? 0.0 : (ns > 0.05 ? 0.1 : 0.012)) - this.amp[i]) * Math.min(1, dt * 8);
  this.bend[i] *= Math.exp(-dt * 4);
  this.fin[i] = sp.benthic === 1 ? Math.min(1, ns * 4 + 0.15) : 0.25;
};

// Cull, pick a level of detail and group by mesh, like the plants. Returns the draws.
FishLife.prototype.collect = function (out, vp, ex, ey, ez, reach, ranges) {
  const counts = this.counts, starts = this.starts, slotOf = this.slotOf;
  counts.fill(0);
  slotOf.fill(-1);
  const schools = this.schools;
  for (let si = 0; si < schools.length; si++) {
    const s = schools[si];
    if (s.level === 2) continue;
    const cetacean = !!FISH_SPECIES[s.sp].breach;
    for (let i = s.first; i < s.first + s.n; i++) {
      const x = this.px[i], y = this.py[i], z = this.pz[i], L = this.len[i];
      const dist = Math.hypot(x - ex, y - ey, z - ez);
      // Airborne / near-surface breaches stay visible from farther above the water.
      const lim = cetacean && (y > -1.2 || this.breach[i] > 0) ? reach * 2.4 : reach;
      if (dist > lim || L < dist * 0.0012) continue;
      if (!wwInFrustum(vp, x, y, z, L * 2, L)) continue;
      const shape = FISH_SHAPE_SLOT[s.sp];
      const slot = shape * 3 + (L > dist * 0.045 ? 0 : L > dist * 0.011 ? 1 : 2);
      slotOf[i] = slot;
      counts[slot]++;
    }
  }
  const draws = wwBuildDraws(counts, starts, ranges, this._draws || (this._draws = []), counts.length);
  for (let si = 0; si < schools.length; si++) {
    const s = schools[si];
    if (s.level === 2) continue;
    for (let i = s.first; i < s.first + s.n; i++) {
      const k = slotOf[i];
      if (k < 0) continue;
      const t = starts[k]++ * 12;
      out[t] = this.px[i]; out[t + 1] = this.py[i]; out[t + 2] = this.pz[i]; out[t + 3] = this.yaw[i];
      out[t + 4] = this.len[i]; out[t + 5] = this.pitch[i]; out[t + 6] = this.phase[i]; out[t + 7] = this.amp[i];
      out[t + 8] = this.bend[i]; out[t + 9] = FISH_SPECIES[s.sp].skinId != null ? FISH_SPECIES[s.sp].skinId : s.sp; out[t + 10] = this.seed[i]; out[t + 11] = this.fin[i];
    }
  }
  return draws;
};

// The first fish of a species, for a camera that wants to look at one.
FishLife.prototype.find = function (sp, nth) {
  let seen = 0;
  const schools = this.schools;
  for (let i = 0; i < schools.length; i++) if (schools[i].sp === sp && seen++ === (nth || 0)) return schools[i];
  return null;
};

FishLife.prototype.findDolphin = function (nth) {
  return this.find(registerDolphinSpecies(), nth || 0);
};

function fishMeshes() {
  if (typeof registerExtraMarineSpecies === 'function') registerExtraMarineSpecies();
  registerDolphinSpecies();
  // Pack one LOD trio per unique shape; shapeOf twins share the same slot.
  const list = [];
  const slotOf = new Int32Array(FISH_SPECIES.length);
  const seen = new Map();
  for (let i = 0; i < FISH_SPECIES.length; i++) {
    const src = fishShapeSrc(i);
    if (!seen.has(src)) {
      seen.set(src, list.length / 3);
      const sp = FISH_SPECIES[src];
      for (let lod = 0; lod < 3; lod++) {
        list.push(sp.customMesh && typeof makeBenthicMesh === 'function' ? makeBenthicMesh(sp.customMesh, lod) : makeFish(sp, lod));
      }
    }
    slotOf[i] = seen.get(src);
  }
  FISH_SHAPE_SLOT = slotOf;
  FISH_SHAPE_SLOT._n = seen.size;
  return list;
}

// ---- Shading and swimming. An instance is: position and heading; length, pitch, tail-beat
// phase and amplitude; bend into the turn, species, a number of its own, fin sculling.
