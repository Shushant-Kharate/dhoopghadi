import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  vapourPressure,
  stullWetBulb,
  abmWbgt,
  wbgtShade,
  globeExcess,
  wbgtSun,
  workRest,
  assessHours,
  bestWindow,
  riskSpan,
  TLV_ACCLIMATISED,
  ACTION_LIMIT_UNACCLIMATISED,
  WORKLOADS,
} from '../js/heat.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);

test('vapour pressure: 100 % RH at 20 degC is about 23.4 hPa', () => {
  near(vapourPressure(20, 100), 23.4, 0.1);
});

test('Stull wet-bulb matches the paper example (20 degC, 50 % -> 13.7 degC)', () => {
  near(stullWetBulb(20, 50), 13.7, 0.1);
});

test('Stull wet-bulb is close to Open-Meteo wet_bulb_temperature_2m for every hour of the bundled Mumbai sample', async () => {
  const { readFileSync } = await import('node:fs');
  const j = JSON.parse(readFileSync(new URL('../data/sample-mumbai-2026-12-21.json', import.meta.url)));
  const h = j.hourly;
  for (let i = 0; i < h.time.length; i++) {
    near(stullWetBulb(h.temperature_2m[i], h.relative_humidity_2m[i]), h.wet_bulb_temperature_2m[i], 1.0, h.time[i]);
  }
});

test('wet-bulb equals air temperature at saturation (within Stull error)', () => {
  near(stullWetBulb(30, 99), 30, 0.4);
});

test('ABM WBGT cross-check value is in the expected range', () => {
  // 30 degC, 70 % RH: e = 29.7 hPa -> 0.567*30 + 0.393*29.7 + 3.94 = 32.6
  near(abmWbgt(30, 70), 32.6, 0.1);
});

test('shade WBGT is the ISO 7243 indoor form with Tg = Ta', () => {
  assert.equal(wbgtShade(30, 25), 0.7 * 25 + 0.3 * 30);
});

test('globe excess: zero at night, positive in sun, falls with wind', () => {
  assert.equal(globeExcess(0, 10), 0);
  assert.equal(globeExcess(null, 10), 0);
  const calm = globeExcess(800, 3);
  const windy = globeExcess(800, 30);
  assert.ok(calm > windy && windy > 0);
  // plausible range for full sun (field Tg - Ta is typically several to ~15 K)
  assert.ok(calm > 6 && calm < 20, `calm excess ${calm}`);
});

test('sun WBGT >= shade WBGT and equal at night', () => {
  assert.equal(wbgtSun(28, 25, 0, 5), wbgtShade(28, 25));
  assert.ok(wbgtSun(33, 27, 850, 10) > wbgtShade(33, 27));
  // adds about 1-3 degC at strong sun
  const d = wbgtSun(33, 27, 850, 10) - wbgtShade(33, 27);
  assert.ok(d > 1 && d < 3.5, `sun adds ${d}`);
});

test('ACGIH tables: limits rise as work share falls; Action Limit is stricter than TLV', () => {
  for (const w of WORKLOADS) {
    const tlv = TLV_ACCLIMATISED[w];
    const al = ACTION_LIMIT_UNACCLIMATISED[w];
    const nums = (a) => a.filter((x) => x !== null);
    for (const arr of [tlv, al]) {
      const n = nums(arr);
      for (let i = 1; i < n.length; i++) assert.ok(n[i] >= n[i - 1], `${w} monotone`);
    }
    tlv.forEach((v, i) => {
      if (v !== null) assert.ok(al[i] < v, `${w}[${i}] AL < TLV`);
    });
  }
});

test('workRest: exact table look-ups (acclimatised, moderate)', () => {
  assert.deepEqual(
    [27.9, 28.0, 28.5, 29.5, 31.0, 31.5, 31.6].map((w) => workRest(w, 'moderate', true).level),
    [0, 0, 1, 2, 3, 3, 4],
  );
  const r = workRest(29.5, 'moderate', true);
  assert.equal(r.work, 30);
  assert.equal(r.rest, 30);
});

test('workRest: heavy work is never continuous', () => {
  assert.equal(workRest(15, 'heavy', true).level, 1);
  assert.equal(workRest(15, 'heavy', true).work, 45);
  assert.equal(workRest(31, 'heavy', true).level, 4);
  assert.equal(workRest(31, 'heavy', true).work, 0);
});

test('workRest: not acclimatised is stricter for the same WBGT', () => {
  for (const w of WORKLOADS) {
    for (let wbgt = 20; wbgt <= 34; wbgt += 0.5) {
      assert.ok(workRest(wbgt, w, false).level >= workRest(wbgt, w, true).level, `${w} ${wbgt}`);
    }
  }
});

test('workRest: heavier work never gets a lower level', () => {
  for (const acc of [true, false]) {
    for (let wbgt = 20; wbgt <= 34; wbgt += 0.5) {
      const [l, m, h] = WORKLOADS.map((w) => workRest(wbgt, w, acc).level);
      assert.ok(l <= m && m <= h, `${wbgt} ${acc}`);
    }
  }
});

test('workRest: minutes always add up to 60', () => {
  for (const w of WORKLOADS) for (let x = 15; x < 36; x += 0.25) {
    const r = workRest(x, w, true);
    assert.equal(r.work + r.rest, 60);
  }
});

test('workRest rejects an unknown workload', () => {
  assert.throws(() => workRest(25, 'extreme'));
});

const mkRows = (levels, date = '2026-05-20') =>
  levels.map((level, hour) => ({ hour, level, date, time: `${date}T${String(hour).padStart(2, '0')}:00` }));

test('bestWindow: longest run at the lowest level inside working hours', () => {
  //            0 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23
  const lv = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(bestWindow(mkRows(lv)), { start: 17, end: 20, level: 0 });
  assert.deepEqual(bestWindow(mkRows(lv), 5, 22), { start: 17, end: 22, level: 0 });
});

test('bestWindow: ties go to the earliest run; empty input gives null', () => {
  const lv = new Array(24).fill(2);
  lv[7] = 1; lv[8] = 1; lv[15] = 1; lv[16] = 1;
  assert.deepEqual(bestWindow(mkRows(lv)), { start: 7, end: 9, level: 1 });
  assert.equal(bestWindow([]), null);
});

test('riskSpan finds first and last very-high hour', () => {
  const lv = [0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 4, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0];
  assert.deepEqual(riskSpan(mkRows(lv)), { start: 10, end: 15, count: 5, peak: 4 });
  assert.equal(riskSpan(mkRows(new Array(24).fill(1))), null);
});

test('assessHours uses Stull when wet-bulb is missing and picks sun/shade', () => {
  const fc = { time: ['2026-05-20T13:00'], temp: [34], rh: [58], wind: [18], rad: [880], wetBulb: null };
  const [sun] = assessHours(fc, { workload: 'moderate', acclimatised: true, sun: true });
  const [shade] = assessHours(fc, { workload: 'moderate', acclimatised: true, sun: false });
  near(sun.wetBulb, stullWetBulb(34, 58), 1e-9);
  assert.equal(sun.hour, 13);
  assert.ok(sun.wbgt > shade.wbgt);
  assert.equal(shade.wbgt, shade.wbgtShade);
});
