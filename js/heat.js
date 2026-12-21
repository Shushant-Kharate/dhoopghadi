// DhoopGhadi heat logic. Pure functions only (no DOM, no network) so they can be unit-tested with Node.
//
// IMPORTANT: everything here is an ESTIMATE from forecast data. It is not a measured WBGT and not medical advice.
//
// Sources
// [ISO7243]  ISO 7243:2017 "Ergonomics of the thermal environment - Assessment of heat stress using the WBGT index".
//            WBGT (no solar load)   = 0.7*Tnwb + 0.3*Tg
//            WBGT (with solar load) = 0.7*Tnwb + 0.2*Tg + 0.1*Ta
// [ISO7726]  ISO 7726:1998 "Instruments for measuring physical quantities", Annex on the globe thermometer:
//            forced-convection coefficient of a globe  hcg = 6.3 * v^0.6 / D^0.4  (W/m2K, v in m/s, D in m).
// [STULL]    Stull, R. (2011) "Wet-Bulb Temperature from Relative Humidity and Air Temperature",
//            J. Appl. Meteor. Climatol. 50, 2267-2269. Used only when the forecast has no wet-bulb field.
// [ABM]      Australian Bureau of Meteorology simplified WBGT: 0.567*Ta + 0.393*e + 3.94 (e in hPa).
//            Kept as a cross-check value; see Lemke & Kjellstrom (2012) Industrial Health 50:267-278.
// [ACGIH]    ACGIH TLV for Heat Stress and Strain: screening criteria table (WBGT in degC) for
//            acclimatised workers (TLV) and the Action Limit for unacclimatised workers, by work/rest
//            allocation and metabolic rate (light / moderate / heavy). Same values as reproduced in the
//            OSHA Technical Manual, Section III Chapter 4 (Heat Stress).
// [NIOSH]    NIOSH (2016) Criteria for a Recommended Standard: Occupational Exposure to Heat and Hot
//            Environments, DHHS (NIOSH) Publication 2016-106. REL (acclimatised) / RAL (unacclimatised);
//            hydration advice of about 1 cup (240 mL) every 15-20 minutes during work in heat.

/** Actual vapour pressure in hPa from air temperature (degC) and relative humidity (%). Magnus form used by [ABM]. */
export function vapourPressure(tC, rh) {
  return (rh / 100) * 6.105 * Math.exp((17.27 * tC) / (237.7 + tC));
}

/** [STULL] psychrometric wet-bulb temperature (degC). Valid roughly for RH 5-99 %, T -20..50 degC. */
export function stullWetBulb(tC, rh) {
  return (
    tC * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
    Math.atan(tC + rh) -
    Math.atan(rh - 1.676331) +
    0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) -
    4.686035
  );
}

/** [ABM] simplified WBGT, for cross-checking only. */
export function abmWbgt(tC, rh) {
  return 0.567 * tC + 0.393 * vapourPressure(tC, rh) + 3.94;
}

/**
 * Shade WBGT estimate: [ISO7243] no-solar-load form with globe temperature taken as air temperature
 * and the forecast (psychrometric) wet-bulb temperature standing in for natural wet-bulb.
 * In still air the natural wet-bulb is usually a little higher, so this can under-estimate.
 */
export function wbgtShade(tC, wetBulbC) {
  return 0.7 * wetBulbC + 0.3 * tC;
}

// Constants for the simplified globe energy balance (150 mm black globe).
const GLOBE_D = 0.15; // m
const GLOBE_ABSORPTIVITY = 0.95;
const H_RAD = 6.0; // W/m2K, linearised long-wave coefficient 4*eps*sigma*T^3 near 30 degC
const DIRECT_FRACTION = 0.8; // share of global horizontal radiation that is direct beam on a clear day
const GROUND_ALBEDO = 0.2;

/**
 * Estimated globe-minus-air temperature (K) in full sun, from global horizontal shortwave radiation
 * (W/m2) and 10 m wind speed (km/h). Simplified steady-state balance:
 *   absorbed = a * (S_direct/4 + S_diffuse/2 + albedo*S/2)   (sphere sees beam on 1/4 of its area,
 *                                                             sky and ground on about half each)
 *   lost     = (hcg + hrad) * (Tg - Ta),  hcg from [ISO7726]
 * This ignores sun angle and the 10 m -> 2 m wind reduction; it is a rough estimate, not Liljegren's model.
 */
export function globeExcess(radiationWm2, windKmh) {
  if (!(radiationWm2 > 0)) return 0;
  const v = Math.max((windKmh || 0) / 3.6, 0.5); // m/s; floor stands in for natural convection
  const hcg = (6.3 * Math.pow(v, 0.6)) / Math.pow(GLOBE_D, 0.4);
  const s = radiationWm2;
  const absorbed =
    GLOBE_ABSORPTIVITY * ((DIRECT_FRACTION * s) / 4 + ((1 - DIRECT_FRACTION) * s) / 2 + (GROUND_ALBEDO * s) / 2);
  return absorbed / (hcg + H_RAD);
}

/** Sun WBGT estimate: [ISO7243] solar-load form = shade WBGT + 0.2*(Tg - Ta). */
export function wbgtSun(tC, wetBulbC, radiationWm2, windKmh) {
  return wbgtShade(tC, wetBulbC) + 0.2 * globeExcess(radiationWm2, windKmh);
}

export const WORKLOADS = ['light', 'moderate', 'heavy'];

// Work/rest allocations, most work first. Minutes are the upper end of each ACGIH band
// (the classic "continuous / 75-25 / 50-50 / 25-75 per hour" layout).
export const ALLOCATIONS = [
  { band: '75-100%', work: 60, rest: 0 },
  { band: '50-75%', work: 45, rest: 15 },
  { band: '25-50%', work: 30, rest: 30 },
  { band: '0-25%', work: 15, rest: 45 },
];

// [ACGIH] screening criteria, WBGT degC. null = "not recommended" (heavy work cannot be continuous).
export const TLV_ACCLIMATISED = {
  light: [31.0, 31.0, 32.0, 32.5],
  moderate: [28.0, 29.0, 30.0, 31.5],
  heavy: [null, 27.5, 29.0, 30.5],
};
export const ACTION_LIMIT_UNACCLIMATISED = {
  light: [28.0, 28.5, 29.5, 30.0],
  moderate: [25.0, 26.0, 27.0, 29.0],
  heavy: [null, 24.0, 25.5, 28.0],
};

export const STOP_LEVEL = 4;

/**
 * Work/rest advice for one hour.
 * Returns { level 0..4, work, rest, band, limit }. level 4 = above the 0-25 % limit: stop work in this heat.
 */
export function workRest(wbgt, workload = 'moderate', acclimatised = true) {
  const table = acclimatised ? TLV_ACCLIMATISED : ACTION_LIMIT_UNACCLIMATISED;
  const limits = table[workload];
  if (!limits) throw new Error(`unknown workload: ${workload}`);
  for (let i = 0; i < ALLOCATIONS.length; i++) {
    const limit = limits[i];
    if (limit !== null && wbgt <= limit) {
      return { level: i, work: ALLOCATIONS[i].work, rest: ALLOCATIONS[i].rest, band: ALLOCATIONS[i].band, limit };
    }
  }
  return { level: STOP_LEVEL, work: 0, rest: 60, band: 'stop', limit: limits[limits.length - 1] };
}

/**
 * Build per-hour rows from a normalised forecast ({time[], temp[], rh[], wind[], rad[], wetBulb[]}).
 */
export function assessHours(fc, { workload = 'moderate', acclimatised = true, sun = true } = {}) {
  return fc.time.map((time, i) => {
    const t = fc.temp[i];
    const rh = fc.rh[i];
    const tw = fc.wetBulb && Number.isFinite(fc.wetBulb[i]) ? fc.wetBulb[i] : stullWetBulb(t, rh);
    const shade = wbgtShade(t, tw);
    const sunW = wbgtSun(t, tw, fc.rad[i], fc.wind[i]);
    const wbgt = sun ? sunW : shade;
    return {
      time,
      hour: Number(time.slice(11, 13)),
      date: time.slice(0, 10),
      temp: t,
      rh,
      wind: fc.wind[i],
      rad: fc.rad[i],
      wetBulb: tw,
      wbgtShade: shade,
      wbgtSun: sunW,
      wbgt,
      ...workRest(wbgt, workload, acclimatised),
    };
  });
}

/**
 * Best shift window inside working hours [from, to) for one day of rows:
 * the longest run of consecutive hours at the lowest level reached in that range (earliest wins ties).
 * Returns { start, end, level } with end exclusive (hours), or null.
 */
export function bestWindow(rows, from = 6, to = 20) {
  const day = rows.filter((r) => r.hour >= from && r.hour < to);
  if (!day.length) return null;
  const minLevel = Math.min(...day.map((r) => r.level));
  let best = null;
  let cur = null;
  for (const r of day) {
    if (r.level !== minLevel) cur = null;
    else if (cur && r.hour === cur.end) cur.end += 1;
    else cur = { start: r.hour, end: r.hour + 1, level: minLevel };
    if (cur && (!best || cur.end - cur.start > best.end - best.start)) best = { ...cur };
  }
  return best;
}

/**
 * How to present a best window honestly.
 *  'safe'    level 0 (normal work): show as "Best time to work" (green)
 *  'warn'    level 1-2: "Least risky hours ... (still Caution/High)" (amber)
 *  'bad'     level 3: "Least risky hours ... (still Very high)" (red)
 *  'none'    no window, or even the best hours are "stop": no workable hour (red)
 */
export function windowTone(best) {
  if (!best || best.level >= STOP_LEVEL) return 'none';
  if (best.level === 0) return 'safe';
  return best.level >= 3 ? 'bad' : 'warn';
}

/** First-to-last hour of the day with level >= minLevel (default 3 = 15 min work per hour or worse). */
export function riskSpan(rows, minLevel = 3) {
  const hot = rows.filter((r) => r.level >= minLevel);
  if (!hot.length) return null;
  return { start: hot[0].hour, end: hot[hot.length - 1].hour + 1, count: hot.length, peak: Math.max(...hot.map((r) => r.level)) };
}

export const LEVEL_COLOURS = ['#2e9e5b', '#e0b000', '#f07c00', '#d62d20', '#7a1240'];
