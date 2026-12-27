// Deferred: TideGlass Phase D enterable sea cave — rock chamber with oculus ceiling
// and a seaward arch. Direct-eval'd from app.js so Mesh / ROCK / faceNormals / fieldSample
// stay in scope. Heightfield alone cannot overhang; this mesh + camera volume is the pocket.
(function (g) {
  const ROCK = 4;
  // East-shore pocket — aligned with island.js lip (~210) / oculus (~204.5).
  // Local +X faces seaward (open ocean / reef wall). Mouth world X ≈ CX + MOUTH_X ≈ 210.2.
  const CX = 202;
  const CZ = 55;
  const YAW = 0; // world +X = seaward
  const HALF_W = 7.2; // alongshore (local Z)
  const DEPTH = 16.5; // inland from mouth (local -X)
  const MOUTH_X = 8.2; // local X of entrance plane (seaward)
  const INNER_X = MOUTH_X - DEPTH;
  const CEIL_Y = 7.4;
  const FLOOR_Y = -1.65;
  const THROAT = 2.85; // thick arch depth (seaward → interior)
  const TAG_FLOOR = 40;
  const TAG_WALL = 41;
  const TAG_CEIL = 42;
  const TAG_RIM = 43;

  // Main oculus is the hero skylight — wide enough to pour day into the chamber.
  const OCULI = [
    { x: MOUTH_X - 5.5, z: 0.0, r: 2.45 },
    { x: MOUTH_X - 9.8, z: -2.4, r: 1.35 },
    { x: MOUTH_X - 9.2, z: 2.6, r: 1.25 }
  ];

  function rockCol(seed) {
    const t = 0.72 + 0.28 * seed;
    return [0.36 * t, 0.32 * t, 0.28 * t];
  }

  function tagUV(tag, u, v) {
    const fu = Math.max(0, Math.min(0.999, u - Math.floor(u)));
    return [tag + fu, v];
  }

  function worldXZ(x, z, yaw, lx, lz) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return [x + lx * c - lz * s, z + lx * s + lz * c];
  }

  // Cheap deterministic rock jitter (no external noise deps in deferred eval).
  function rockJitter(x, y, z, amp) {
    const s = Math.sin(x * 1.7 + z * 2.3) * Math.cos(y * 1.1 + x * 0.9);
    const t = Math.sin(x * 3.1 - z * 2.7 + y * 0.6);
    return (s * 0.65 + t * 0.35) * amp;
  }

  function addQuad(m, a, b, c, d, n, col, tag, uvScale) {
    const us = uvScale || 1;
    const ids = [];
    const pts = [a, b, c, d];
    for (let i = 0; i < 4; i++) {
      const p = pts[i];
      const u0 = (p[0] * 0.18 + p[2] * 0.12) * us;
      const v0 = (p[1] * 0.22 + p[0] * 0.05) * us;
      const uv = tagUV(tag, u0, v0);
      ids.push(m.v(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], 0, ROCK, uv[0], uv[1]));
    }
    m.tri(ids[0], ids[1], ids[2]);
    m.tri(ids[0], ids[2], ids[3]);
  }

  // Elliptical arch ring on the YZ plane at fixed local X (upper half).
  function archRing(x, ry, rz, nSeg, y0) {
    const pts = [];
    for (let i = 0; i <= nSeg; i++) {
      const a = (i / nSeg) * Math.PI;
      const y = y0 + Math.sin(a) * ry;
      const z = Math.cos(a) * rz;
      pts.push([x, y, z]);
    }
    return pts;
  }

  function makeCaveShell(lod) {
    const m = new Mesh();
    const seg = lod ? 8 : 18;
    const wallSeg = lod ? 6 : 14;
    const col = rockCol(0.55);
    const colDark = rockCol(0.35);
    const colWet = [0.22, 0.24, 0.26];
    const jAmp = lod ? 0.08 : 0.16;

    // Floor bowl: wet rock / sand trough from mouth to back.
    {
      const nx = lod ? 6 : 12, nz = lod ? 6 : 10;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const u0 = ix / nx, u1 = (ix + 1) / nx;
          const v0 = iz / nz, v1 = (iz + 1) / nz;
          const x0 = MOUTH_X - u0 * DEPTH, x1 = MOUTH_X - u1 * DEPTH;
          const z0 = -HALF_W + v0 * 2 * HALF_W, z1 = -HALF_W + v1 * 2 * HALF_W;
          const bowl = (x, z) => {
            const along = (MOUTH_X - x) / DEPTH;
            const side = Math.abs(z) / HALF_W;
            return FLOOR_Y * (0.35 + 0.65 * along) * (1 - side * side * 0.35) + side * side * 0.15;
          };
          const a = [x0, bowl(x0, z0), z0];
          const b = [x1, bowl(x1, z0), z0];
          const c = [x1, bowl(x1, z1), z1];
          const d = [x0, bowl(x0, z1), z1];
          addQuad(m, a, b, c, d, [0, 1, 0], colWet, TAG_FLOOR, 1.4);
        }
      }
    }

    // Side walls + rear wall (leave seaward mouth open). Rock jitter kills flat crate walls.
    function wallStrip(zSign) {
      for (let i = 0; i < wallSeg; i++) {
        const t0 = i / wallSeg, t1 = (i + 1) / wallSeg;
        const x0 = MOUTH_X - t0 * DEPTH, x1 = MOUTH_X - t1 * DEPTH;
        const zBase = zSign * (HALF_W - 0.15);
        const j0 = rockJitter(x0, 2, zBase, jAmp);
        const j1 = rockJitter(x1, 2, zBase, jAmp);
        const z0 = zBase + j0 * zSign;
        const z1 = zBase + j1 * zSign;
        const lean = 0.35 + 0.25 * Math.sin(t0 * 2.4);
        const yB0 = FLOOR_Y * 0.4, yB1 = FLOOR_Y * 0.55;
        const yT = CEIL_Y * (0.82 + 0.12 * Math.sin(t0 * 3.1));
        const n = [0, 0, -zSign];
        addQuad(m,
          [x0 + lean * 0.15, yB0, z0], [x1 + lean * 0.15, yB1, z1],
          [x1 - lean * 0.55, yT, z1], [x0 - lean * 0.55, yT, z0],
          n, col, TAG_WALL, 1.1);
      }
    }
    wallStrip(1);
    wallStrip(-1);
    // Rear wall (inland).
    {
      const x = INNER_X + 0.2;
      for (let i = 0; i < wallSeg; i++) {
        const t0 = i / wallSeg, t1 = (i + 1) / wallSeg;
        const z0 = -HALF_W + t0 * 2 * HALF_W, z1 = -HALF_W + t1 * 2 * HALF_W;
        const j0 = rockJitter(x, 3, z0, jAmp * 0.8);
        const j1 = rockJitter(x, 3, z1, jAmp * 0.8);
        addQuad(m,
          [x + j0, FLOOR_Y * 0.7, z0], [x + j1, FLOOR_Y * 0.7, z1],
          [x + j1 * 0.5, CEIL_Y * 0.9, z1], [x + j0 * 0.5, CEIL_Y * 0.9, z0],
          [-1, 0, 0], colDark, TAG_WALL, 1.0);
      }
    }

    // Ceiling vault with oculus holes (skip quads that fall inside apertures).
    function inOculus(x, z) {
      for (let i = 0; i < OCULI.length; i++) {
        const o = OCULI[i];
        if ((x - o.x) * (x - o.x) + (z - o.z) * (z - o.z) < o.r * o.r) return true;
      }
      return false;
    }
    function vaultY(x, z) {
      const along = (MOUTH_X - x) / DEPTH;
      const side = Math.abs(z) / HALF_W;
      return CEIL_Y * (0.88 + 0.1 * Math.sin(along * 2.2)) - side * side * 1.1;
    }
    {
      const nx = lod ? 8 : 16, nz = lod ? 8 : 14;
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const u0 = ix / nx, u1 = (ix + 1) / nx;
          const v0 = iz / nz, v1 = (iz + 1) / nz;
          const x0 = MOUTH_X - 0.4 - u0 * (DEPTH - 1.2);
          const x1 = MOUTH_X - 0.4 - u1 * (DEPTH - 1.2);
          const z0 = -HALF_W * 0.92 + v0 * 2 * HALF_W * 0.92;
          const z1 = -HALF_W * 0.92 + v1 * 2 * HALF_W * 0.92;
          const cx = (x0 + x1) * 0.5, cz = (z0 + z1) * 0.5;
          if (inOculus(cx, cz)) continue;
          addQuad(m,
            [x0, vaultY(x0, z0), z0], [x0, vaultY(x0, z1), z1],
            [x1, vaultY(x1, z1), z1], [x1, vaultY(x1, z0), z0],
            [0, -1, 0], colDark, TAG_CEIL, 1.2);
        }
      }
    }

    // Oculus rims + short vertical light tubes (catch skylight on tube walls).
    for (let oi = 0; oi < OCULI.length; oi++) {
      const o = OCULI[oi];
      const ring = lod ? 8 : 16;
      const tubeH = lod ? 0.55 : 0.95;
      const yLip = vaultY(o.x, o.z);
      for (let i = 0; i < ring; i++) {
        const a0 = (i / ring) * 6.2832, a1 = ((i + 1) / ring) * 6.2832;
        const r0 = o.r * 0.92, r1 = o.r * 1.18;
        const y0 = yLip - 0.05, y1 = yLip + 0.22;
        const p00 = [o.x + Math.cos(a0) * r0, y0, o.z + Math.sin(a0) * r0];
        const p10 = [o.x + Math.cos(a1) * r0, y0, o.z + Math.sin(a1) * r0];
        const p11 = [o.x + Math.cos(a1) * r1, y1, o.z + Math.sin(a1) * r1];
        const p01 = [o.x + Math.cos(a0) * r1, y1, o.z + Math.sin(a0) * r1];
        addQuad(m, p00, p10, p11, p01, [0, 1, 0], rockCol(0.7), TAG_RIM, 0.8);
        // Inward tube wall (faces chamber).
        const ti0 = [o.x + Math.cos(a0) * r0, y0, o.z + Math.sin(a0) * r0];
        const ti1 = [o.x + Math.cos(a1) * r0, y0, o.z + Math.sin(a1) * r0];
        const ti2 = [o.x + Math.cos(a1) * r0, y0 - tubeH, o.z + Math.sin(a1) * r0];
        const ti3 = [o.x + Math.cos(a0) * r0, y0 - tubeH, o.z + Math.sin(a0) * r0];
        const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
        addQuad(m, ti0, ti1, ti2, ti3, [-nx, 0, -nz], rockCol(0.62), TAG_RIM, 0.9);
      }
    }

    // Thick entrance throat — outer facade + inner arch + soffit (lit opening).
    {
      const mouthHalf = HALF_W * 0.72;
      const mouthH = CEIL_Y * 0.78;
      const xOut = MOUTH_X + 0.12;
      const xIn = MOUTH_X - THROAT;
      const frame = lod ? 8 : 14;
      // Outer left/right jambs.
      addQuad(m,
        [xOut, FLOOR_Y * 0.2, -HALF_W], [xOut, FLOOR_Y * 0.2, -mouthHalf],
        [xOut, mouthH, -mouthHalf], [xOut, CEIL_Y, -HALF_W],
        [1, 0, 0], col, TAG_RIM, 1.0);
      addQuad(m,
        [xOut, FLOOR_Y * 0.2, mouthHalf], [xOut, FLOOR_Y * 0.2, HALF_W],
        [xOut, CEIL_Y, HALF_W], [xOut, mouthH, mouthHalf],
        [1, 0, 0], col, TAG_RIM, 1.0);
      // Outer arch crown.
      for (let i = 0; i < frame; i++) {
        const t0 = i / frame, t1 = (i + 1) / frame;
        const a0 = Math.PI * t0, a1 = Math.PI * t1;
        const z0 = -mouthHalf * Math.cos(a0), z1 = -mouthHalf * Math.cos(a1);
        const y0 = mouthH * Math.sin(a0), y1 = mouthH * Math.sin(a1);
        addQuad(m,
          [xOut, y0, z0], [xOut, y1, z1], [xOut, CEIL_Y, z1], [xOut, CEIL_Y, z0],
          [1, 0, 0], colDark, TAG_RIM, 0.9);
      }
      // Inner arch ring (chamber side) + soffit connecting outer→inner.
      const outer = archRing(xOut, mouthH, mouthHalf, frame, 0);
      const inner = archRing(xIn, mouthH * 0.94, mouthHalf * 0.9, frame, 0.05);
      for (let i = 0; i < frame; i++) {
        const o0 = outer[i], o1 = outer[i + 1];
        const n0 = inner[i], n1 = inner[i + 1];
        // Soffit (underside of thick throat) — faces down/in.
        addQuad(m, o0, o1, n1, n0, [0, -1, 0], rockCol(0.48), TAG_RIM, 1.05);
        // Outer crown already drawn; add inner crown face.
        addQuad(m,
          [n0[0], n0[1], n0[2]], [n1[0], n1[1], n1[2]],
          [n1[0], CEIL_Y * 0.95, n1[2]], [n0[0], CEIL_Y * 0.95, n0[2]],
          [-1, 0, 0], colDark, TAG_RIM, 0.95);
      }
      // Throat side walls (left/right) linking outer jambs to interior.
      addQuad(m,
        [xOut, FLOOR_Y * 0.25, -mouthHalf], [xIn, FLOOR_Y * 0.35, -mouthHalf * 0.9],
        [xIn, mouthH * 0.94, -mouthHalf * 0.9], [xOut, mouthH, -mouthHalf],
        [0, 0, 1], col, TAG_WALL, 1.05);
      addQuad(m,
        [xOut, FLOOR_Y * 0.25, mouthHalf], [xOut, mouthH, mouthHalf],
        [xIn, mouthH * 0.94, mouthHalf * 0.9], [xIn, FLOOR_Y * 0.35, mouthHalf * 0.9],
        [0, 0, -1], col, TAG_WALL, 1.05);
      // Soft threshold lip into the wash (seaward apron).
      addQuad(m,
        [xOut + 0.6, 0.05, -mouthHalf * 1.05], [xOut + 2.6, -0.18, -mouthHalf * 1.08],
        [xOut + 2.6, -0.18, mouthHalf * 1.08], [xOut + 0.6, 0.05, mouthHalf * 1.05],
        [0, 1, 0], colWet, TAG_FLOOR, 1.3);
      // Interior threshold step under the throat.
      addQuad(m,
        [xIn + 0.2, FLOOR_Y * 0.15, -mouthHalf * 0.88],
        [xOut - 0.4, FLOOR_Y * 0.05, -mouthHalf],
        [xOut - 0.4, FLOOR_Y * 0.05, mouthHalf],
        [xIn + 0.2, FLOOR_Y * 0.15, mouthHalf * 0.88],
        [0, 1, 0], colWet, TAG_FLOOR, 1.25);
    }

    if (typeof faceNormals === 'function') faceNormals(m);
    m.radius = Math.hypot(DEPTH, HALF_W, CEIL_Y) + 2;
    return m;
  }

  function floorAtLocal(lx, lz) {
    const along = (MOUTH_X - lx) / DEPTH;
    const side = Math.abs(lz) / HALF_W;
    if (along < -0.05 || along > 1.08 || side > 1.05) return null;
    return FLOOR_Y * (0.35 + 0.65 * Math.max(0, Math.min(1, along))) * (1 - side * side * 0.35) + side * side * 0.15;
  }

  function ceilAtLocal(lx, lz) {
    const along = (MOUTH_X - lx) / DEPTH;
    const side = Math.abs(lz) / HALF_W;
    if (along < -0.05 || along > 1.05 || side > 1.02) return null;
    return CEIL_Y * (0.88 + 0.1 * Math.sin(along * 2.2)) - side * side * 1.1;
  }

  g.__wwSeaCave = function (ctx) {
    const site = ctx.site || {};
    const x = site.x != null ? site.x : CX;
    const z = site.z != null ? site.z : CZ;
    const yaw = site.yaw != null ? site.yaw : YAW;
    const fine = makeCaveShell(0);
    const far = makeCaveShell(1);
    const id = ctx.scatter.proto([fine, far], fine.radius, [120, 280]);
    const ground = fieldSample(ctx.world, x, z);
    // Seat so the mouth threshold sits near MSL / wash.
    const y = Math.min(ground, 0.05) - 0.02;
    ctx.scatter.add(id, x, y, z, yaw, 1, [1, 1, 1], 1, 0);

    // Keep trunks out of the chamber; soft hit rings at the rock jambs only.
    if (ctx.walkHits) {
      const jambs = [
        [MOUTH_X - 0.5, -HALF_W + 0.6], [MOUTH_X - 0.5, HALF_W - 0.6],
        [INNER_X + 1.5, -HALF_W + 0.8], [INNER_X + 1.5, HALF_W - 0.8]
      ];
      for (let i = 0; i < jambs.length; i++) {
        const w = worldXZ(x, z, yaw, jambs[i][0], jambs[i][1]);
        ctx.walkHits.push(w[0], w[1], 0.85);
      }
    }

    const mouthWorld = worldXZ(x, z, yaw, MOUTH_X + 3.5, 0);
    const beautyWorld = worldXZ(x, z, yaw, MOUTH_X + 1.15, 0.35);
    const insideWorld = worldXZ(x, z, yaw, MOUTH_X - 6.5, 0);
    const oculusSplash = worldXZ(x, z, yaw, OCULI[0].x, OCULI[0].z);
    const approach = {
      x: mouthWorld[0],
      z: mouthWorld[1],
      yaw: yaw + Math.PI, // look into the mouth
      pitch: -0.06
    };
    // Places key 9 / beauty snap: apron in the wash, arch framing the chamber,
    // main oculus ahead and slightly up — splash reads in the lower third.
    const beauty = {
      x: beautyWorld[0],
      z: beautyWorld[1],
      yaw: yaw + Math.PI + 0.08,
      pitch: 0.22
    };
    const interior = {
      x: insideWorld[0],
      z: insideWorld[1],
      yaw: yaw + Math.PI * 0.15,
      pitch: 0.18
    };

    const c = Math.cos(yaw), s = Math.sin(yaw);
    let locX = 0, locZ = 0;
    function toLocal(wx, wz) {
      const dx = wx - x, dz = wz - z;
      locX = dx * c + dz * s;
      locZ = -dx * s + dz * c;
    }

    g.__seaCave = {
      x: x, y: y, z: z, yaw: yaw, ground: ground,
      halfW: HALF_W, depth: DEPTH, mouthX: MOUTH_X, ceilY: CEIL_Y, floorY: FLOOR_Y,
      throat: THROAT,
      approach: approach, beauty: beauty, interior: interior,
      oculi: (function () {
        const list = [];
        for (let i = 0; i < OCULI.length; i++) list.push({ x: OCULI[i].x, z: OCULI[i].z, r: OCULI[i].r });
        return list;
      })(),
      splash: { x: mouthWorld[0], z: mouthWorld[1], r: 5.4 },
      interiorSplash: { x: oculusSplash[0], z: oculusSplash[1], r: 3.4 },
      contains: function (wx, wz) {
        toLocal(wx, wz);
        return floorAtLocal(locX, locZ) != null;
      },
      floorAt: function (wx, wz) {
        toLocal(wx, wz);
        const f = floorAtLocal(locX, locZ);
        return f == null ? null : y + f;
      },
      ceilAt: function (wx, wz) {
        toLocal(wx, wz);
        const cY = ceilAtLocal(locX, locZ);
        return cY == null ? null : y + cY;
      },
      inMouthWash: function (wx, wz) {
        toLocal(wx, wz);
        return locX > MOUTH_X - THROAT - 0.5 && locX < MOUTH_X + 5 && Math.abs(locZ) < HALF_W * 0.85;
      }
    };
    return g.__seaCave;
  };

  g.__wwSeaCaveSite = { x: CX, z: CZ, yaw: YAW, clear: 24 };
})(typeof globalThis !== 'undefined' ? globalThis : this);
