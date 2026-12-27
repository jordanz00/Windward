const FISH_WGSL = `
struct FishV {
  @builtin(position) clip: vec4<f32>,
  @location(0) world: vec3<f32>,
  @location(1) nrm: vec3<f32>,
  @location(2) col: vec3<f32>,
  @location(3) kind: f32,
  @location(4) uv: vec2<f32>,
  @location(5) @interpolate(flat) who: vec3<f32>,
}
struct FishAt { p: vec3<f32>, n: vec3<f32> }
fn fishPlace(in: MeshIn) -> FishAt {
  var p = in.p;
  var n = in.n.xyz;
  let s = 0.5 - p.x;
  let seed = in.i2.z;
  let spId0 = i32(in.i2.y + 0.5);
  let finK = select(in.i2.w, 0.2, spId0 == 95);
  if (in.c.w > 0.0) {
    let ft = F.time * (4.0 + 5.0 * fract(seed * 7.3)) + seed * 40.0;
    let open = in.c.w * (0.035 + 0.05 * finK * (0.6 + 0.4 * sin(ft)));
    p.z += sign(p.z) * open;
    p.y += in.c.w * 0.03 * finK * cos(ft);
    p.x += in.c.w * 0.02 * finK * sin(ft);
  }
  // A wave runs from the head to the tail, growing as it goes. Benthic creatures keep solid shells.
  // Dolphins (skin 95) beat the fluke in the vertical plane instead of a lateral fish wag.
  let spId = spId0;
  if (spId >= 92 && spId <= 94) {
    // Subtle crab leg gait / urchin spine wave without fish-tail wagging
    let gait = sin(F.time * 7.0 + seed * 31.0 + p.x * 16.0) * in.c.w * 0.045 * (0.3 + in.i2.w);
    p.y += gait;
    p.x += cos(F.time * 7.0 + seed * 31.0 + p.z * 14.0) * in.c.w * 0.03 * in.i2.w;
  } else if (spId == 95) {
    let amp = in.i1.w;
    let k = 4.6;
    let ang = k * s - in.i1.z;
    let env = amp * (0.12 + 0.88 * s * s);
    let lift = env * sin(ang) + in.i2.x * s * s * 0.15;
    let slope = amp * 1.6 * s * sin(ang) + env * k * cos(ang);
    p.y += lift;
    n = normalize(vec3<f32>(n.x + slope * n.y, n.y, n.z));
    let sr = sin(in.i2.w);
    let cr = cos(in.i2.w);
    let y1 = p.y * cr - p.z * sr;
    let z1 = p.y * sr + p.z * cr;
    p.y = y1;
    p.z = z1;
    let ny = n.y * cr - n.z * sr;
    let nz = n.y * sr + n.z * cr;
    n.y = ny;
    n.z = nz;
  } else {
    let amp = in.i1.w;
    let k = select(5.6, 4.2, spId >= 16 && spId < 90);
    let ang = k * s - in.i1.z;
    let env = amp * (0.1 + 0.9 * s * s);
    let lat = env * sin(ang) + in.i2.x * s * s * 0.4;
    let slope = amp * 1.8 * s * sin(ang) + env * k * cos(ang) + in.i2.x * 0.8 * s;
    p.z += lat;
    n = normalize(vec3<f32>(n.x + slope * n.z, n.y, n.z));
  }
  p *= in.i1.x;
  let sp = sin(in.i1.y); let cp = cos(in.i1.y);
  p = vec3<f32>(p.x * cp - p.y * sp, p.x * sp + p.y * cp, p.z);
  n = vec3<f32>(n.x * cp - n.y * sp, n.x * sp + n.y * cp, n.z);
  let sy = sin(in.i0.w); let cy = cos(in.i0.w);
  var o: FishAt;
  o.p = vec3<f32>(p.x * cy - p.z * sy, p.y, p.x * sy + p.z * cy) + in.i0.xyz;
  o.n = vec3<f32>(n.x * cy - n.z * sy, n.y, n.x * sy + n.z * cy);
  return o;
}
@vertex fn vsFish(in: MeshIn) -> FishV {
  let at = fishPlace(in);
  var o: FishV;
  o.world = at.p;
  o.nrm = at.n;
  o.col = in.c.rgb;
  o.kind = in.n.w;
  o.uv = in.uv;
  o.who = vec3<f32>(in.i2.y, in.i2.z, in.i1.x);
  o.clip = F.viewProj * vec4<f32>(at.p, 1.0);
  return o;
}
@vertex fn vsShadowFish(in: MeshIn) -> ShadowV {
  var o: ShadowV;
  o.clip = F.shadowVP * vec4<f32>(fishPlace(in).p, 1.0);
  return o;
}

// Colour of the flank at u along the body (0 snout, 1 tail stalk) and v up it (-1 belly, 1 back).
// rgb, and in a how much of a mirror the scales are.
fn fishSkin(sp0: i32, u: f32, v: f32, seed: f32) -> vec4<f32> {
  // Paint ids 90+ stay literal. Reef twins 12–15 and families 21–89 remap onto critical skins;
  // deep sharks 16–20 keep their own mesh-linked palette (blacktip / 10).
  let twin = sp0 >= 12 && sp0 < 90 && (sp0 < 16 || sp0 > 20);
  let sp = select(select(sp0, 10, sp0 >= 16 && sp0 <= 20), array<i32, 8>(3, 0, 2, 7, 1, 4, 3, 6)[(sp0 + 4) % 8], twin);
  let back = smoothstep(0.1, 0.95, v);
  let belly = smoothstep(-0.1, -0.9, v);
  var c = vec3<f32>(0.5);
  var silver = 0.0;
  if (sp == 0) {
    c = mix(vec3<f32>(0.14, 0.46, 0.50), vec3<f32>(0.05, 0.22, 0.32), back);
    c = mix(c, vec3<f32>(0.60, 0.72, 0.60), belly);
    c = mix(c, vec3<f32>(0.03, 0.08, 0.10), smoothstep(0.9, 1.0, u) * 0.6);
    silver = 0.3;
  } else if (sp == 1) {
    c = mix(vec3<f32>(0.66, 0.19, 0.03), vec3<f32>(0.24, 0.045, 0.02), smoothstep(-0.3, 0.9, v) * smoothstep(0.3, 0.85, u));
    c = mix(c, vec3<f32>(0.78, 0.36, 0.07), belly * 0.55);
    let bar = abs(u - 0.275 - v * v * 0.035);
    c = mix(c, vec3<f32>(0.03, 0.012, 0.01), smoothstep(0.062, 0.045, bar) * 0.8);
    c = mix(c, vec3<f32>(0.84, 0.86, 0.82), smoothstep(0.04, 0.028, bar));
    c = mix(c, vec3<f32>(0.80, 0.66, 0.36), smoothstep(0.9, 0.99, u) * 0.7);
  } else if (sp == 2) {
    c = mix(vec3<f32>(0.84, 0.82, 0.68), vec3<f32>(0.86, 0.62, 0.07), smoothstep(0.5, 0.9, u + back * 0.3));
    let ln = abs(fract((u - v * 0.3) * 13.0) - 0.5);
    c = mix(c, c * 0.5, smoothstep(0.13, 0.05, ln) * smoothstep(0.2, 0.32, u) * smoothstep(0.95, 0.8, u) * 0.55);
    c = mix(c, vec3<f32>(0.025, 0.025, 0.03), smoothstep(0.042, 0.028, abs(u - 0.125 + v * 0.015)));
    let d = length(vec2<f32>(u - 0.76, (v - 0.6) * 0.3));
    c = mix(c, vec3<f32>(0.9, 0.9, 0.84), smoothstep(0.1, 0.085, d));
    c = mix(c, vec3<f32>(0.025), smoothstep(0.075, 0.062, d));
  } else if (sp == 3) {
    c = mix(vec3<f32>(0.40, 0.31, 0.05), vec3<f32>(0.025, 0.06, 0.22), smoothstep(0.18, 0.55, u));
    let ln = abs(fract((u + v * v * 0.09) * 8.0) - 0.5);
    c = mix(c, vec3<f32>(0.42, 0.58, 0.74), smoothstep(0.1, 0.045, ln) * smoothstep(0.3, 0.42, u) * 0.85);
    c = mix(c, vec3<f32>(0.08, 0.13, 0.36), smoothstep(0.2, 0.08, u));
    c = mix(c, vec3<f32>(0.6, 0.66, 0.7), smoothstep(0.05, 0.0, u) * 0.6);
  } else if (sp == 4) {
    c = mix(vec3<f32>(0.05, 0.40, 0.38), vec3<f32>(0.035, 0.25, 0.33), back);
    c = mix(c, vec3<f32>(0.70, 0.40, 0.33), belly * 0.5);
    c = mix(c, vec3<f32>(0.74, 0.36, 0.28), smoothstep(0.07, 0.03, abs(v + 0.02 - u * 0.55)) * smoothstep(0.34, 0.12, u) * 0.85);
    silver = 0.08;
  } else if (sp == 5) {
    let fleck = n2(vec2<f32>(u * 30.0 + seed * 9.0, v * 8.0));
    c = mix(vec3<f32>(0.60, 0.53, 0.40), vec3<f32>(0.32, 0.25, 0.16), smoothstep(0.5, 0.75, fleck));
    c = mix(c, vec3<f32>(0.28, 0.21, 0.13), smoothstep(0.3, 0.9, sin(u * 24.0 + seed * 6.0)) * back * 0.55);
    c = mix(c, vec3<f32>(0.74, 0.69, 0.58), belly * 0.7);
  } else if (sp == 6) {
    c = mix(vec3<f32>(0.60, 0.64, 0.66), vec3<f32>(0.13, 0.21, 0.26), smoothstep(0.3, 0.95, v));
    c = mix(c, vec3<f32>(0.80, 0.81, 0.78), belly);
    c = mix(c, vec3<f32>(0.04), smoothstep(0.03, 0.018, length(vec2<f32>(u - 0.24, (v - 0.3) * 0.16))) * 0.8);
    silver = 0.8;
  } else if (sp == 7) {
    c = mix(vec3<f32>(0.62, 0.72, 0.78), vec3<f32>(0.14, 0.34, 0.56), smoothstep(-0.05, 0.3, v));
    c = mix(c, vec3<f32>(0.82, 0.66, 0.09), smoothstep(0.14, 0.07, abs(v - 0.44 + u * 0.08)) * smoothstep(0.12, 0.2, u));
    c = mix(c, vec3<f32>(0.07, 0.19, 0.40), smoothstep(0.66, 0.92, v));
    c = mix(c, vec3<f32>(0.84, 0.85, 0.83), belly);
    silver = 0.55;
  } else if (sp == 8) {
    // Green turtle — olive carapace, pale plastron.
    c = mix(vec3<f32>(0.42, 0.48, 0.22), vec3<f32>(0.18, 0.28, 0.14), back);
    c = mix(c, vec3<f32>(0.72, 0.68, 0.48), belly);
    let scute = abs(fract((u + v * 0.2) * 6.0) - 0.5);
    c = mix(c, c * 0.72, smoothstep(0.12, 0.04, scute) * back * 0.55);
  } else if (sp == 9) {
    // Spotted eagle ray — dark dorsum with pale spots.
    c = mix(vec3<f32>(0.22, 0.18, 0.16), vec3<f32>(0.08, 0.07, 0.08), back);
    c = mix(c, vec3<f32>(0.78, 0.74, 0.68), belly);
    let spot = n2(vec2<f32>(u * 18.0 + seed * 4.0, v * 10.0));
    c = mix(c, vec3<f32>(0.72, 0.68, 0.58), smoothstep(0.62, 0.78, spot) * back * 0.85);
  } else if (sp == 10) {
    // Reef blacktip — grey countershade, dark fin tips.
    c = mix(vec3<f32>(0.55, 0.58, 0.60), vec3<f32>(0.22, 0.24, 0.28), back);
    c = mix(c, vec3<f32>(0.82, 0.82, 0.80), belly);
    c = mix(c, vec3<f32>(0.05), smoothstep(0.82, 0.95, u) * 0.7);
    silver = 0.35;
  } else if (sp == 11) {
    // Lanternfish — dark midwater body; silver rides high so photophore glow reads in fsFish.
    c = mix(vec3<f32>(0.08, 0.12, 0.18), vec3<f32>(0.03, 0.05, 0.09), back);
    c = mix(c, vec3<f32>(0.18, 0.28, 0.32), belly * 0.55);
    let row = smoothstep(0.05, 0.02, abs(v + 0.55 - u * 0.08));
    c = mix(c, vec3<f32>(0.25, 0.85, 0.95), row * belly * 0.85);
    silver = 0.15 + 0.55 * row;
  } else if (sp == 90) {
    // Yellow Tang — sunlit lemon-gold disc with a crisp ivory tail spine
    c = mix(vec3<f32>(0.92, 0.78, 0.08), vec3<f32>(0.84, 0.62, 0.04), back * 0.6);
    c = mix(c, vec3<f32>(0.98, 0.92, 0.32), belly * 0.45);
    c = mix(c, vec3<f32>(0.96, 0.96, 0.92), smoothstep(0.05, 0.015, length(vec2<f32>(u - 0.74, v * 0.25))) * 0.9);
    silver = 0.12;
  } else if (sp == 91) {
    // Reef Anthias — luminous coral-orange & sunset-magenta flanks
    c = mix(vec3<f32>(0.94, 0.38, 0.16), vec3<f32>(0.84, 0.18, 0.44), smoothstep(-0.2, 0.8, v) * 0.65);
    c = mix(c, vec3<f32>(0.98, 0.68, 0.34), belly * 0.55);
    silver = 0.22;
  } else if (sp == 92) {
    // Reef Crab — mottled crimson-terracotta & cream carapace
    let mott = n2(vec2<f32>(u * 14.0 + seed * 9.0, v * 12.0));
    c = mix(vec3<f32>(0.68, 0.20, 0.11), vec3<f32>(0.86, 0.40, 0.20), mott);
    c = mix(c, vec3<f32>(0.82, 0.72, 0.54), belly * 0.7);
    silver = 0.04;
  } else if (sp == 93) {
    // Reef Starfish — vermilion-orange, coral-crimson, or cobalt-blue per individual seed
    let hue = fract(seed * 7.31);
    var baseS = vec3<f32>(0.90, 0.32, 0.12);
    if (hue > 0.68) { baseS = vec3<f32>(0.14, 0.44, 0.84); }
    else if (hue > 0.36) { baseS = vec3<f32>(0.84, 0.18, 0.28); }
    let bump = n2(vec2<f32>(u * 22.0 + seed * 5.0, v * 22.0));
    c = baseS * (0.76 + 0.36 * bump);
    silver = 0.02;
  } else if (sp == 94) {
    // Purple-obsidian Sea Urchin
    c = mix(vec3<f32>(0.12, 0.05, 0.22), vec3<f32>(0.28, 0.12, 0.42), sat(v * 0.5 + 0.5));
    silver = 0.08;
  } else if (sp == 95) {
    // Spinner dolphin — slate dorsum, pale ventral blaze, soft flank stripe.
    c = mix(vec3<f32>(0.72, 0.74, 0.76), vec3<f32>(0.22, 0.26, 0.30), back);
    c = mix(c, vec3<f32>(0.88, 0.88, 0.86), belly);
    let stripe = smoothstep(0.12, 0.04, abs(v + 0.08 - u * 0.05));
    c = mix(c, vec3<f32>(0.42, 0.46, 0.50), stripe * 0.55);
    c = mix(c, vec3<f32>(0.08), smoothstep(0.03, 0.012, length(vec2<f32>(u - 0.18, (v - 0.12) * 0.2))) * 0.35);
    silver = 0.42;
  } else if (sp == 96) {
    // Reef manta — near-black dorsum, pale ventral, soft chevron.
    c = mix(vec3<f32>(0.12, 0.12, 0.14), vec3<f32>(0.04, 0.04, 0.05), back);
    c = mix(c, vec3<f32>(0.86, 0.84, 0.80), belly);
    let chev = smoothstep(0.1, 0.02, abs(v + 0.15 - abs(u - 0.35) * 0.4));
    c = mix(c, vec3<f32>(0.55, 0.55, 0.58), chev * back * 0.45);
    silver = 0.18;
  } else if (sp == 97) {
    // Humpback pass — dark charcoal with pale ventral blaze (silhouette, not documentary paint).
    c = mix(vec3<f32>(0.55, 0.56, 0.58), vec3<f32>(0.14, 0.15, 0.17), back);
    c = mix(c, vec3<f32>(0.78, 0.76, 0.72), belly);
    let scar = n2(vec2<f32>(u * 8.0 + seed * 3.0, v * 5.0));
    c = mix(c, c * 0.82, smoothstep(0.55, 0.8, scar) * back * 0.35);
    silver = 0.28;
  } else {
    c = mix(vec3<f32>(0.32, 0.25, 0.19), vec3<f32>(0.13, 0.1, 0.08), back);
    c = mix(c, vec3<f32>(0.5, 0.44, 0.38), belly);
    silver = 0.06;
  }
  return vec4<f32>(c, silver);
}

@fragment fn fsFish(in: FishV) -> @location(0) vec4<f32> {
  let lit = sunShadow(in.world) * cloudShade(in.world.xz, in.world.y);
  if (F.clipBelow > 0.5) { discard; }
  let kind = i32(in.kind + 0.5);
  let sp = i32(in.who.x + 0.5);
  let seed = in.who.y;
  let V = normalize(F.camPos - in.world);
  let dist = length(F.camPos - in.world);
  let pix = dist * F.tanHalf * 2.0 / max(F.res.y, 1.0);
  var n = normalize(in.nrm);
  var alb = vec3<f32>(0.5);
  var silver = 0.0;
  var shine = 0.25;
  var through = 0.0;
  if (kind == 5) {
    let u = in.uv.x;
    let v = in.uv.y;
    let skin = fishSkin(sp, u, v, seed);
    alb = skin.rgb * (0.88 + 0.24 * fract(seed * 5.3));
    silver = skin.a;
    // Scales: rows of overlapping plates, each catching the light at its own tilt. Parrotfish
    // scales are large enough to count; the others only show close up.
    let counts = array<f32, 12>(46., 40., 58., 62., 17., 70., 90., 60., 22., 28., 70., 52.);
    let nu = counts[min(sp, 11)];
    let cell = vec2<f32>(u * nu, v * nu * 0.34);
    let row = floor(cell.y);
    let q = vec2<f32>(fract(cell.x + 0.5 * (row - 2.0 * floor(row * 0.5))), fract(cell.y));
    let body = smoothstep(0.2, 0.3, u) * smoothstep(1.0, 0.94, u);
    let show = body * sat(in.who.z / nu / max(pix, 1e-5) * 0.35 - 0.7);
    let edge = smoothstep(0.34, 0.56, length(q - vec2<f32>(0.28, 0.5)));
    alb *= 1.0 - 0.17 * edge * show;
    if (sp == 4) { alb = mix(alb, vec3<f32>(0.62, 0.40, 0.36), edge * show * 0.3); }
    let along = normalize(cross(n, vec3<f32>(0.0, 1.0, 0.0)) + vec3<f32>(1e-4, 0.0, 0.0));
    n = normalize(n + along * (q.x - 0.4) * 0.32 * show + vec3<f32>(0.0, (q.y - 0.5) * 0.2 * show, 0.0));
    // The head is smooth skin and bone: a gill cover with a dark edge, a mouth, a line along the flank.
    let gill = abs(u - 0.2 - (1.0 - v * v) * 0.045);
    alb *= 1.0 - 0.4 * smoothstep(0.014, 0.004, gill) * smoothstep(0.95, 0.6, abs(v));
    alb *= 1.0 - 0.4 * smoothstep(0.02, 0.006, abs(v + 0.12 + u * 1.5)) * smoothstep(0.055, 0.025, u);
    alb *= 1.0 - 0.12 * smoothstep(0.03, 0.01, abs(v - 0.22 + (u - 0.5) * 0.1)) * body;
    shine = 0.3 + 0.9 * silver;
    let hue = 0.5 + 0.5 * cos(6.2831853 * (dot(n, V) * 1.3 + q.x * 0.1 * show) + vec3<f32>(0.0, 2.1, 4.2));
    let irid = array<f32, 12>(0.3, 0.04, 0.05, 0.1, 0.22, 0., 0.12, 0.22, 0.02, 0.05, 0.18, 0.08);
    alb = mix(alb, alb * (0.6 + 0.8 * hue), irid[min(sp, 11)]);
  } else if (kind == 6) {
    if (dot(n, V) < 0.0) { n = -n; }
    alb = in.col * (0.9 + 0.2 * fract(seed * 5.3));
    // Rays with thin membrane between them. The membrane lets light and the water behind through.
    // Spinner pectorals are solid (mesh sway ≠ 1); never treat skin 95 fins as clear film —
    // leap roll in i2.w would otherwise sparkle them multicolored via screen-space discard.
    let clear = in.uv.x > 1.5 && sp != 95 && sp != 97;
    let fu = in.uv.x - select(0.0, 2.0, clear);
    let ray = smoothstep(0.2, 0.08, abs(fract(fu * 21.0) - 0.5));
    alb *= 0.86 + 0.2 * ray;
    through = (1.0 - ray * 0.5) * (0.35 + 0.45 * in.uv.y);
    if (sp == 95 || sp == 97) {
      // Fleshy cetacean flipper: keep the vertex slate, light membrane only.
      through = 0.08 + 0.12 * in.uv.y;
      shine = 0.22;
    } else if (clear) {
      // The fins a fish rows with are clear film on fine rays: mostly you see through them.
      let keep = mix(0.08, 0.42, ray) * (1.0 - 0.3 * in.uv.y);
      if (hash22(floor(in.clip.xy)).x > keep) { discard; }
      alb *= 0.8;
      through = 0.6;
      shine = 0.1;
    } else {
      shine = 0.1;
    }
  } else {
    // An eye: dark pupil, a bright iris ring, a wet highlight.
    let r = in.uv.x;
    let iris = array<vec3<f32>, 12>(vec3<f32>(0.55, 0.60, 0.50), vec3<f32>(0.50, 0.24, 0.08), vec3<f32>(0.06, 0.05, 0.04), vec3<f32>(0.55, 0.42, 0.12),
      vec3<f32>(0.62, 0.42, 0.20), vec3<f32>(0.45, 0.38, 0.22), vec3<f32>(0.62, 0.62, 0.56), vec3<f32>(0.60, 0.58, 0.45),
      vec3<f32>(0.35, 0.42, 0.22), vec3<f32>(0.55, 0.48, 0.30), vec3<f32>(0.50, 0.52, 0.48), vec3<f32>(0.35, 0.55, 0.62));
    // A wide pupil, a thin bright ring round it, and an iris the colour of the head it is set in.
    alb = mix(vec3<f32>(0.012), iris[min(sp, 11)] * 0.4, smoothstep(0.6, 0.7, r));
    alb += iris[min(sp, 11)] * 0.35 * smoothstep(0.1, 0.0, abs(r - 0.72));
    alb *= 1.0 - 0.5 * smoothstep(0.86, 1.0, r);
    shine = 2.2;
  }
  // Light under water: the sun loses its red on the way down, the ripples gather it into
  // moving lines, and the rest comes from the bright water above and the pale sand below.
  // Airborne breaches (y > 0) ease out of the water column so the leap reads in air light.
  let airK = sat(in.world.y * 1.6);
  let depth = max(-in.world.y, 0.0);
  let absorb = mix(exp(-depth * vec3<f32>(0.19, 0.06, 0.05)), vec3<f32>(1.0), airK);
  let ukF = mix(underK(), 0.0, airK);
  var tint = mix(vec3<f32>(1.0), vec3<f32>(0.8, 0.92, 0.94), ukF);
  let sun = F.sunCol * lit * absorb * tint;
  let nl = dot(n, F.sunDir);
  let causRGB = caustic(in.world, length(F.camPos - in.world) * 0.0012);
  if (F.uwDebug > 0.5 && F.uwDebug < 1.5) { return vec4<f32>(causRGB * (0.4 + 0.6 * lit), 1.0); }
  if (F.uwDebug > 2.5 && F.uwDebug < 3.5) { return vec4<f32>(absorb * exp(-dist * vec3<f32>(0.11, 0.02, 0.012)), 1.0); }
  let ripple = causRGB * (2.4 * smoothstep(-0.3, 0.5, n.y));
  let hemi = n.y * 0.5 + 0.5;
  let above = in.world.y - sampleField(in.world.xz).x;
  let amb = (F.amb.rgb * 0.7 * mix(0.3, 1.0, hemi)
    + vec3<f32>(0.42, 0.40, 0.30) * (1.0 - hemi) * 0.5 * exp(-max(above, 0.0) * 0.6)) * absorb * tint
    + waterFill(depth) * (0.7 + 0.3 * hemi);
  var col = alb * (sun * (max(nl, 0.0) * 1.2 + ripple) + amb);
  col += alb * sun * max(-nl, 0.0) * through * 1.4;
  let H = normalize(V + F.sunDir);
  let ndv = max(dot(n, V), 0.0);
  let fr = pow(sat(1.0 - ndv), 3.0);
  // Silver flanks mirror the water around them, which is what hides the fish in open water.
  let R = reflect(-V, n);
  let env = mix(vec3<f32>(0.012, 0.085, 0.11), vec3<f32>(0.20, 0.50, 0.55), sat(R.y * 0.65 + 0.45)) * absorb * (0.5 + 0.5 * lit);
  col = mix(col, env * (0.75 + 0.5 * alb), silver * (0.3 + 0.7 * fr));
  col += sun * pow(max(dot(n, H), 0.0), mix(28.0, 150.0, silver)) * step(0.0, nl) * shine * 0.5;
  col = mix(col, waterHaze(-V.y) * 0.8 + col * 0.4, through * 0.55);
  // Lanternfish photophores — self-lit belly row, only meaningful deeper than the reef.
  if (sp == 11 && kind == 5) {
    let photo = smoothstep(0.05, 0.015, abs(in.uv.y + 0.55 - in.uv.x * 0.08)) * sat((-in.world.y - 6.0) / 5.0);
    let pulse = 0.65 + 0.35 * sin(F.time * 2.4 + seed * 17.0 + in.world.x * 0.3);
    col += vec3<f32>(0.12, 0.55, 0.72) * photo * pulse * (0.45 + 0.55 * underK());
  }
  // Seen through water, red goes first and everything drifts toward the colour of the water.
  col *= mix(vec3<f32>(1.0), exp(-dist * vec3<f32>(0.11, 0.02, 0.012)), ukF);
  return vec4<f32>(applyFog(col, in.world), 1.0);
}
`;
