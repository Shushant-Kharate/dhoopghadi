import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalise, forecastUrl, localNow, forecastDates, fetchLive, saveCache, loadCache, HOURLY_FIELDS } from '../js/forecast.js';
import { STRINGS, makeT, adviceText, adviceShort, pad2 } from '../js/i18n.js';
import { toCsv, csvCell, addEntry, loadDiary, clearDiary, CSV_COLUMNS } from '../js/diary.js';
import { clockSvg } from '../js/clock.js';
import { assessHours, bestWindow } from '../js/heat.js';

const readJson = (name) => JSON.parse(readFileSync(new URL(`../data/${name}`, import.meta.url)));
const memStore = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

// ---------- forecast ----------
test('forecast URL asks only for verified Open-Meteo fields, no key', () => {
  const u = new URL(forecastUrl(19.07, 72.88));
  assert.equal(u.host, 'api.open-meteo.com');
  assert.deepEqual(u.searchParams.get('hourly').split(','), HOURLY_FIELDS);
  assert.equal(u.searchParams.get('forecast_days'), '2');
  assert.ok(!u.search.includes('apikey'));
});

test('bundled real sample normalises to 48 hours with all fields', () => {
  const fc = normalise(readJson('sample-mumbai-2026-12-21.json'));
  assert.equal(fc.time.length, 48);
  for (const k of ['temp', 'rh', 'wind', 'rad', 'wetBulb']) assert.equal(fc[k].length, 48, k);
  assert.equal(fc.utcOffsetSeconds, 19800);
  assert.deepEqual(forecastDates(fc), ['2026-12-21', '2026-12-22']);
});

test('demo scenario is clearly labelled and shows dangerous midday heat', () => {
  const json = readJson('demo-hot-may-day.json');
  assert.match(json._demo, /DEMO SCENARIO/);
  const fc = normalise(json);
  const rows = assessHours(fc, { workload: 'heavy', acclimatised: true, sun: true }).filter((r) => r.date === '2026-05-20');
  assert.equal(rows.find((r) => r.hour === 13).level, 4);
  assert.ok(rows.find((r) => r.hour === 7).level <= 1);
  assert.ok(bestWindow(rows).start <= 8);
});

test('normalise rejects broken data and drops null hours', () => {
  assert.throws(() => normalise({}));
  assert.throws(() => normalise({ hourly: { time: ['a'], temperature_2m: [1] } }));
  const fc = normalise({
    hourly: {
      time: ['2026-01-01T00:00', '2026-01-01T01:00'],
      temperature_2m: [25, null],
      relative_humidity_2m: [60, 60],
      wind_speed_10m: [5, 5],
      shortwave_radiation: [0, 0],
    },
  });
  assert.equal(fc.time.length, 1);
  assert.equal(fc.wetBulb, null);
});

test('localNow uses the forecast UTC offset (IST)', () => {
  // 2026-12-21 20:00 UTC = 22 Dec 01:30 IST
  assert.deepEqual(localNow(19800, Date.UTC(2026, 11, 21, 20, 0)), { date: '2026-12-22', hour: 1 });
});

test('fetchLive validates the response and reports HTTP errors', async () => {
  const sample = readJson('sample-mumbai-2026-12-21.json');
  const ok = await fetchLive(19, 72, async () => ({ ok: true, json: async () => sample }));
  assert.equal(ok, sample);
  await assert.rejects(fetchLive(19, 72, async () => ({ ok: false, status: 429 })), /429/);
  await assert.rejects(fetchLive(19, 72, async () => ({ ok: true, json: async () => ({}) })), /hourly/);
});

test('forecast cache round-trips through storage', () => {
  const s = memStore();
  assert.equal(loadCache(s), null);
  saveCache(s, 'kurla', { a: 1 });
  const c = loadCache(s);
  assert.equal(c.placeId, 'kurla');
  assert.deepEqual(c.json, { a: 1 });
});

// ---------- i18n ----------
test('every language has every English key, with the same placeholders', () => {
  const en = STRINGS.en;
  for (const lang of ['hi', 'mr']) {
    for (const k of Object.keys(en)) {
      assert.ok(typeof STRINGS[lang][k] === 'string' && STRINGS[lang][k].length > 0, `${lang}.${k}`);
      const ph = (s) => (s.match(/\{\w+\}/g) || []).sort().join();
      assert.equal(ph(STRINGS[lang][k]), ph(en[k]), `${lang}.${k} placeholders`);
    }
    assert.deepEqual(Object.keys(STRINGS[lang]).sort(), Object.keys(en).sort(), `${lang} has no extra keys`);
  }
});

test('Hindi and Marathi strings are in Devanagari (no untranslated English sentences)', () => {
  const allowLatin = new Set(['footerAi']);
  for (const lang of ['hi', 'mr']) {
    for (const [k, v] of Object.entries(STRINGS[lang])) {
      if (allowLatin.has(k)) continue;
      assert.match(v, /[\u0900-\u097F]/, `${lang}.${k} should contain Devanagari`);
    }
  }
});

test('symptom advice ends in a call to 108 in every language', () => {
  for (const lang of ['en', 'hi', 'mr']) {
    const t = makeT(lang);
    assert.match(t('adviceDanger'), /108/);
    assert.match(t('adviceWarn'), /108/);
    assert.match(t('call108'), /108/);
    assert.match(t('disclaimer'), /108/);
  }
});

test('t() fills placeholders and falls back to English', () => {
  const t = makeT('hi');
  assert.equal(t('workRest', { w: 30, r: 30 }), 'हर घंटे 30 मिनट काम, 30 मिनट आराम');
  assert.equal(makeT('xx')('today'), 'Today');
  assert.equal(makeT('en')('no-such-key'), 'no-such-key');
});

test('advice text covers normal, work/rest and stop', () => {
  const t = makeT('en');
  assert.equal(adviceText(t, { level: 0, work: 60, rest: 0 }), 'Normal work, with usual short breaks');
  assert.equal(adviceText(t, { level: 2, work: 30, rest: 30 }), 'Work 30 min, rest 30 min every hour');
  assert.equal(adviceText(t, { level: 4, work: 0, rest: 60 }), 'Stop work in this heat. Rest in shade.');
  assert.equal(adviceShort(t, { level: 1, work: 45, rest: 15 }), 'Work 45 / Rest 15');
  assert.equal(pad2(7), '07:00');
  assert.equal(pad2(24), '00:00');
});

// ---------- diary ----------
test('CSV escaping: quotes, commas, newlines and formula injection', () => {
  assert.equal(csvCell('plain'), 'plain');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('line1\nline2'), '"line1\nline2"');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell('-3.5'), '-3.5');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell(0), '0');
});

test('diary entries persist, sort by date, export and clear', () => {
  const s = memStore();
  addEntry(s, { date: '2026-05-21', place: 'Kurla', hours_worked: 8, felt_unwell: 'no', note: 'ok' });
  addEntry(s, { date: '2026-05-20', place: 'Vashi', hours_worked: 6, felt_unwell: 'yes', note: 'dizzy, rested' });
  const entries = loadDiary(s);
  assert.deepEqual(entries.map((e) => e.date), ['2026-05-20', '2026-05-21']);
  const csv = toCsv(entries).trim().split('\r\n');
  assert.equal(csv[0], CSV_COLUMNS.join(','));
  assert.equal(csv.length, 3);
  assert.ok(csv[1].includes('"dizzy, rested"'));
  clearDiary(s);
  assert.deepEqual(loadDiary(s), []);
});

test('diary survives corrupted storage', () => {
  const s = memStore();
  s.setItem('dg.diary.v1', '{not json');
  assert.deepEqual(loadDiary(s), []);
});

// ---------- clock ----------
test('clock SVG has 24 segments, colours by level, escapes labels', () => {
  const rows = Array.from({ length: 24 }, (_, h) => ({ hour: h, level: h === 13 ? 4 : 0 }));
  const svg = clockSvg(rows, { selected: 13, nowHour: 9, centreMid: '<b>', label: (h) => `h${h} & co` });
  assert.equal((svg.match(/class="seg/g) || []).length, 24);
  assert.match(svg, /data-hour="13" d="[^"]+" fill="#7a1240"/);
  assert.match(svg, /class="seg sel" data-hour="13"/);
  assert.match(svg, /class="now"/);
  assert.ok(svg.includes('&lt;b&gt;'));
  assert.ok(svg.includes('h5 &amp; co'));
});
