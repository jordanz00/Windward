// Walk collision and step.
function walkBuild() {
  const B = reefBlocks || [], nc = walkHits.length / 3, n = nc + B.length / 4;
  walkC = new Float32Array(n * 5);
  for (let i = 0; i < nc; i++) walkC.set([walkHits[i * 3], walkHits[i * 3 + 1], walkHits[i * 3 + 2], 0, 0], i * 5);
  for (let i = 0; i < B.length / 4; i++) walkC.set([B[i * 4], B[i * 4 + 2], B[i * 4 + 3], B[i * 4 + 1], 1], (nc + i) * 5);
  // Two columns too close to walk between are one obstacle: the gap is closed by a link from
  // one to the other, so the pair is walked round like a wall and has no notch to stop in.
  // A link is the two circles and the straight sides that touch both; its last number is
  // the slant of those sides, which is how far along the link the nearest side leans.
  const L = [], linked = new Uint8Array(n);
  for (let i = 0; i < nc * 3; i += 3) {
    for (let j = i + 3; j < nc * 3; j += 3) {
      const dx = walkHits[j] - walkHits[i];
      if (Math.abs(dx) > 7) continue;
      const ri = walkHits[i + 2], rj = walkHits[j + 2], d = Math.hypot(dx, walkHits[j + 1] - walkHits[i + 1]);
      if (d >= ri + rj + WALK_PAD * 2 + 0.15) continue;
      // A column standing wholly within another adds nothing to it.
      if (d <= Math.abs(ri - rj)) { linked[(ri < rj ? i : j) / 3] = 1; continue; }
      const s = (ri - rj) / d;
      linked[i / 3] = linked[j / 3] = 1;
      L.push(walkHits[i], walkHits[i + 1], walkHits[j], walkHits[j + 1], ri, rj, s / Math.sqrt(1 - s * s));
    }
  }
  walkL = new Float32Array(L);
  // Everything is listed in every cell it reaches into, so a step reads one cell. Links are
  // listed as -1 - their offset. A link's ends are its columns, which are then not listed
  // themselves: the two would push a walker different ways where they meet.
  walkGrid = new Map();
  const list = (id, xa, xb, za, zb) => {
    const x1 = Math.floor(xb / WALK_CELL), z1 = Math.floor(zb / WALK_CELL);
    for (let cz = Math.floor(za / WALK_CELL); cz <= z1; cz++) {
      for (let cx = Math.floor(xa / WALK_CELL); cx <= x1; cx++) {
        const key = (cx + 512) * 1024 + cz + 512, cell = walkGrid.get(key);
        if (cell) cell.push(id); else walkGrid.set(key, [id]);
      }
    }
  };
  for (let i = 0; i < n * 5; i += 5) {
    const r = walkC[i + 2] + WALK_PAD;
    if (!linked[i / 5]) list(i, walkC[i] - r, walkC[i] + r, walkC[i + 1] - r, walkC[i + 1] + r);
  }
  for (let j = 0; j < L.length; j += 7) {
    const r = Math.max(L[j + 4], L[j + 5]) + WALK_PAD;
    list(-1 - j, Math.min(L[j], L[j + 2]) - r, Math.max(L[j], L[j + 2]) + r, Math.min(L[j + 1], L[j + 3]) - r, Math.max(L[j + 1], L[j + 3]) + r);
  }
}
// Moves a point out of whatever it stands in, to the nearest edge: walking into a trunk
// slides round it, and an eye set down inside one is put beside it, never held there.
// Returns 0 if the point stood free, 1 if it was moved and came to rest, 2 if it was still
// being moved after six rounds, as it is in a nook where two obstacles meet at a sharp angle.
function walkFree(x, z, y) {
  let pass = 0;
  for (; pass < 6 && walkGrid; pass++) {
    const cell = walkGrid.get((Math.floor(x / WALK_CELL) + 512) * 1024 + Math.floor(z / WALK_CELL) + 512);
    if (!cell) break;
    let hit = false;
    for (let k = 0; k < cell.length; k++) {
      const i = cell[k];
      let ox, oz, R;
      if (i < 0) {
        // The circle of a link that the point is nearest to: found along the slant of the
        // link's side, not straight across, or the wider end would stand out of its link.
        const j = -1 - i, bx = walkL[j + 2] - walkL[j], bz = walkL[j + 3] - walkL[j + 1], px = x - walkL[j], pz = z - walkL[j + 1];
        const t = Math.max(0, Math.min(1, (px * bx + pz * bz - Math.abs(px * bz - pz * bx) * walkL[j + 6]) / (bx * bx + bz * bz)));
        ox = walkL[j] + bx * t; oz = walkL[j + 1] + bz * t; R = walkL[j + 4] + (walkL[j + 5] - walkL[j + 4]) * t + WALK_PAD;
      } else {
        ox = walkC[i]; oz = walkC[i + 1]; R = walkC[i + 2] + WALK_PAD;
        // Coral and sea stacks are domes: straight-sided below their middle, so there is
        // no going in under one, and round above it, where an eye higher up passes closer.
        const dy = y - walkC[i + 3];
        if (walkC[i + 4] && dy > 0) {
          R = R * R - dy * dy;
          if (R <= 0) continue;
          R = Math.sqrt(R);
        }
      }
      // A point put on an edge is out of it, whichever side of the edge rounding leaves it.
      const dx = x - ox, dz = z - oz, d2 = dx * dx + dz * dz;
      if (d2 >= R * (R - 2e-6)) continue;
      const d = Math.sqrt(d2);
      if (d > 1e-4) { x = ox + dx / d * R; z = oz + dz / d * R; } else x = ox + R;
      hit = true;
    }
    if (!hit) break;
  }
  walkOut[0] = x; walkOut[1] = z;
  return pass > 5 ? 2 : pass ? 1 : 0;
}
// The top of the coral or sea stack under a point. It is a floor to the eye: a diver comes
// to rest on a dome and does not sink into it from above.
function walkTop(x, z) {
  const cell = walkGrid && walkGrid.get((Math.floor(x / WALK_CELL) + 512) * 1024 + Math.floor(z / WALK_CELL) + 512);
  let top = -1e9;
  for (let k = 0; cell && k < cell.length; k++) {
    const i = cell[k];
    if (i < 0 || !walkC[i + 4]) continue;
    const R = walkC[i + 2] + WALK_PAD, dx = x - walkC[i], dz = z - walkC[i + 1], h2 = R * R - dx * dx - dz * dz;
    if (h2 > 0) top = Math.max(top, walkC[i + 3] + Math.sqrt(h2));
  }
  return top;
}
// One walking step of dt seconds at the velocity held in velX, velZ.
function walkStep(dt, time) {
  const speed = Math.hypot(velX, velZ);
  let held = false;
  if (speed * dt > 1e-5) {
    const x0 = camX, z0 = camZ;
    // Short steps: a run at a low frame rate neither passes through a trunk nor steps over a bank.
    const n = Math.ceil(speed * dt / 0.12), h = dt / n, e = 0.4;
    const wl = waveY(world, camX, camZ, time) - 0.25;
    for (let s = 0; s < n; s++) {
      let mx = velX * h, mz = velZ * h;
      // Ground too steep to climb takes the climb out of a step and leaves the rest, so a
      // cliff is walked along and never holds the walker. Water counts as level.
      const gx = (Math.max(fieldSample(world, camX + e, camZ), wl) - Math.max(fieldSample(world, camX - e, camZ), wl)) / (2 * e);
      const gz = (Math.max(fieldSample(world, camX, camZ + e), wl) - Math.max(fieldSample(world, camX, camZ - e), wl)) / (2 * e);
      const g2 = gx * gx + gz * gz;
      if (g2 > 1.21) {
        const up = mx * gx + mz * gz;
        if (up > 0) { const k = Math.min(1, (Math.sqrt(g2) - 1.1) / 0.9) * up / g2; mx -= gx * k; mz -= gz * k; }
      }
      // A step that does not come to rest, that ends further off than it set out to go
      // (thrown across an obstacle out of a nook) or that ends behind where it began is
      // not taken. The walker stays, and is moved only if that place is itself inside something.
      // Rocks are met at the lower of where the eye is and where it is settling to: they
      // are as wide or wider lower down, so neither is ever inside one.
      const y = Math.min(walkEye, camY), met = walkFree(camX + mx, camZ + mz, y), ax = walkOut[0] - camX, az = walkOut[1] - camZ;
      if (met > 1 || ax * mx + az * mz < 0 || Math.hypot(ax, az) > Math.hypot(mx, mz) * 1.5 + 0.01) walkFree(camX, camZ, y);
      camX = walkOut[0]; camZ = walkOut[1];
      if (met) held = true;
    }
    held = held && Math.hypot(camX - x0, camZ - z0) < speed * dt * 0.5;
    // What is left of the velocity is what the ground allowed. Being moved out of a trunk adds none.
    const vx = (camX - x0) / dt, vz = (camZ - z0) / dt, k = Math.min(1, speed / (Math.hypot(vx, vz) || 1));
    velX = vx * k; velZ = vz * k;
  }
  let gh = fieldSample(world, camX, camZ);
  const wh = waveY(world, camX, camZ, time);
  // Enterable sea cave: use chamber floor/ceiling so the heightfield lip does not eject the eye.
  const cave = globalThis.__seaCave;
  let caveCeil = null;
  if (cave && cave.contains(camX, camZ)) {
    const cf = cave.floorAt(camX, camZ);
    caveCeil = cave.ceilAt(camX, camZ);
    if (cf != null) gh = Math.min(gh, cf);
  }
  const nowWet = gh < wh - 0.25;
  if (nowWet !== wet) { wet = nowWet; paintDepthButtons(); }
  if (nowWet) {
    const down = !!(K.KeyQ || touchDive > 0);
    const up = !!(K.KeyE || K.Space || touchDive < 0);
    dive = wwDive(dive, dt, down, up);
    // A diver pressing on against coral floats up until the way is clear over it. A hollow
    // among the coral heads, sunk into from above, is left the same way and holds nobody.
    if (held && !down) dive = Math.max(0, Math.min(dive, wh + 0.42 - camY) - dt * 1.5);
  } else {
    dive = Math.max(0, Math.min(dive, 0.7) - dt * 3.5);
  }
  // One height from dry land through wading to swimming and diving: the eye stands over the
  // ground or floats on calm MSL, whichever is higher, and a dive lowers both. waveY still
  // drives swim/collision above; camera height ignores displacement so the view does not
  // bob or toss with the ocean. A rock is a floor too: a trough under a swimmer over one
  // leaves the eye resting on it, where a wall at the lower height would have pushed off.
  const top = walkTop(camX, camZ);
  let eye = walkEye = Math.max(gh + 1.65 - 1.2 * Math.min(1, dive / 0.7), 0.42 - dive, top);
  if (caveCeil != null) eye = Math.min(eye, caveCeil - 0.45);
  // Space on dry ground is a hop. It lifts the eye and nothing else: what the walker meets
  // is still met at standing height, so a hop carries nobody over a rock or into one.
  if (hop > 0 || hopV > 0) { hopV -= 13 * dt; hop = Math.max(0, hop + hopV * dt); if (hop === 0) hopV = 0; }
  else if (K.Space && gh >= wh - 0.25) hopV = 4.3;
  camY += (eye + hop - camY) * ((qstr.has('shot') || env.jump) ? 1 : 1 - Math.exp(-dt * 14));
  // The easing is for comfort; it is never allowed to leave the eye in the ground or the coral.
  camY = Math.max(camY, gh + 0.3, top);
  if (caveCeil != null) camY = Math.min(camY, caveCeil - 0.35);
}
