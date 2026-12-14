// Bed levels for the island's own sound. Place × weather × time-of-day.
// Chill ambient island ear — follows env.sea / rain / gust like the picture.
// Soft highs, quieter night, louder weather sea, location-aware ocean bed.

function wwTradeSea(cover, rain, wind, gust) {
  const boost = 0.55 + 0.45 * Math.min(1.05, 1.5) + 0.15 * rain + 0.1 * gust;
  const speed = wind * boost;
  const storm = cover * (0.35 + 0.65 * rain);
  const stormSea = storm < 1 ? storm : 1;
  return (0.72 + 0.28 * (speed / 4.5)) * (1 + 0.75 * stormSea);
}

const WW_SEA_REF = wwTradeSea(0.08, 0, 4.5, 0.35);
function wwSeaRef() { return WW_SEA_REF; }

function wwNum(x, d) {
  return typeof x === 'number' && x === x && x !== Infinity && x !== -Infinity ? x : d;
}

function wwClamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

// s: muted, shore, near, wood, under, uw, rain, sea, gust, alt, land, dark, dawn, cover, hour.
function wwAudioMix(s) {
  const m = s.muted ? 0 : 1;
  const shore = wwNum(s.shore, 0);
  const near = wwNum(s.near, 0);
  const woodIn = wwNum(s.wood, 0);
  const wood = woodIn < 0 ? 0 : woodIn > 1 ? 1 : woodIn;
  const uw = wwNum(s.uw, 0);
  const rain = wwNum(s.rain, 0);
  const gust = wwNum(s.gust, 0);
  const alt = wwNum(s.alt, 0);
  const land = wwNum(s.land, 0);
  const dark = wwClamp01(wwNum(s.dark, 0));
  const dawn = wwClamp01(wwNum(s.dawn, 0));
  const cover = wwClamp01(wwNum(s.cover, 0));
  const hour = wwNum(s.hour, 12);
  const seaIn = wwNum(s.sea, WW_SEA_REF);
  const seaN = seaIn / WW_SEA_REF;
  const seaC = seaN < 0.55 ? 0.55 : seaN > 2.8 ? 2.8 : seaN;
  const seaHear = Math.pow(seaC, 0.52);
  const openSky = 1 - wood * 0.72;
  const rainSea = rain * openSky * (0.35 + 0.65 * near) * (1 - 0.92 * uw);
  const wet = 1 - 0.78 * uw;
  const beachK = wwClamp01(near * 0.55 + shore * 0.45);
  const inland = wwClamp01((land - 1.5) / 8);
  const locOcean = (0.28 + 0.72 * beachK) * (1 - 0.55 * wood) * (1 - 0.35 * inland) * (1 - Math.min(0.4, alt / 120));
  const oceanBed = 0.38 + 0.62 * locOcean;
  const underK = s.under ? 0.15 : 1;
  const underP = s.under ? 0.3 : 1;
  const nightHush = 1 - 0.48 * dark;
  const lifeTod = (0.22 + 0.78 * (1 - dark)) * (0.75 + 0.55 * dawn) * (1 - 0.25 * cover);
  const oceanTod = 0.62 + 0.38 * nightHush;
  const chill = 0.82;
  const waveDyn = 0.72 + 0.55 * (seaHear - 1);
  const waveDynC = waveDyn < 0.55 ? 0.55 : waveDyn > 1.85 ? 1.85 : waveDyn;
  return {
    seaHear: seaHear,
    openSky: openSky,
    rainSea: rainSea,
    nightHush: nightHush,
    lifeTod: lifeTod,
    oceanTod: oceanTod,
    oceanBright: wwClamp01((0.35 + 0.45 * seaHear + 0.25 * rain - 0.35 * dark) * (0.55 + 0.45 * near)),
    swell: m * chill * 0.175 * oceanBed * (0.55 + 0.7 * near) * wet * seaHear * oceanTod * waveDynC,
    surf: m * chill * 0.145 * oceanBed * (0.65 + 0.7 * near) * wet * (0.85 + 0.2 * seaHear) * oceanTod * waveDynC,
    body: m * chill * 0.095 * oceanBed * (0.4 + 0.9 * near) * (1 - 0.88 * uw) * (0.8 + 0.25 * seaHear) * oceanTod,
    hiss: m * chill * 0.018 * near * (0.7 + 0.5 * shore) * (1 - 0.92 * uw) * (1 + 1.35 * rainSea) * (0.7 + 0.3 * nightHush) * (1 - 0.4 * wood),
    rainOpen: m * chill * 0.07 * rain * openSky * underK * (0.85 + 0.15 * nightHush),
    patter: m * chill * 0.065 * rain * rain * (0.28 + 0.72 * wood) * underP,
    wind: m * chill * 0.022 * (0.3 + Math.min(alt, 80) / 80) * (1 - 0.95 * uw) * (land > 8 ? 1.15 : 0.85) * (0.3 + 0.7 * gust * gust / 22) * nightHush,
    insect: m * chill * 0.009 * Math.max(0, Math.min(1, (land - 0.8) / 5)) * (1 - uw) * lifeTod * (1 - Math.min(1, rain * 2)) * (1 - 0.4 * Math.min(1, gust / 10)) * (0.35 + 0.65 * wood + 0.2 * (1 - wood) * near),
    nightLife: m * chill * 0.011 * dark * (1 - uw) * (1 - Math.min(1, rain * 1.6)) * (0.4 + 0.6 * wood) * (1 - 0.3 * Math.min(1, gust / 10)),
    hour: hour
  };
}
