// DhoopGhadi UI. Vanilla ES modules, no build step.
import { assessHours, bestWindow, riskSpan, windowTone, LEVEL_COLOURS } from './heat.js';
import { normalise, localNow, forecastDates, fetchLive, saveCache, loadCache, cacheMatches, loadBundled } from './forecast.js';
import { STRINGS, LANGS, makeT, adviceText, adviceShort, bestWindowLine, pad2, padEnd } from './i18n.js';
import { clockSvg } from './clock.js';
import { loadDiary, addEntry, clearDiary, toCsv } from './diary.js';
import { drawPoster } from './poster.js';
import { PLACES } from './places.js';

const $ = (s) => document.querySelector(s);
const SETTINGS_KEY = 'dg.settings.v1';
const SITE_URL = 'shushant-kharate.github.io/dhoopghadi';
const store = (() => {
  try {
    const k = '__dg_test';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return localStorage;
  } catch {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
  }
})();

const defaults = { lang: 'en', placeId: 'kurla', geo: null, workload: 'moderate', exposure: 'sun', acclim: 'yes', mode: 'live' };
const browserLang = (navigator.language || 'en').slice(0, 2);
let settings = { ...defaults, lang: LANGS[browserLang] ? browserLang : 'en' };
try {
  settings = { ...settings, ...JSON.parse(store.getItem(SETTINGS_KEY) || '{}') };
} catch {
  /* ignore bad settings */
}
const urlLang = new URLSearchParams(location.search).get('lang');
if (urlLang && LANGS[urlLang]) settings.lang = urlLang;
if (new URLSearchParams(location.search).get('demo') === '1') settings.mode = 'demo';

// dataPlace = the place the shown forecast is really for; otherPlace = it differs from the chosen place.
const state = { json: null, source: null, fetchedAt: null, dataPlace: null, otherPlace: false, dayIndex: 0, selected: null, note: '', loading: false };
const SAMPLE_PLACE = { id: 'kurla', name: 'Kurla', lat: 19.07, lon: 72.88 };
const DEMO_PLACE = { id: 'demo', name: 'Mumbai (demo)', lat: 19.07, lon: 72.88 };
let t = makeT(settings.lang);

const saveSettings = () => store.setItem(SETTINGS_KEY, JSON.stringify(settings));
const locale = () => ({ en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' })[settings.lang] + '-u-nu-latn';
const fmtTime = (ms) => new Intl.DateTimeFormat(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
const fmtDate = (ymd) => new Intl.DateTimeFormat(locale(), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${ymd}T00:00:00Z`));
const levelName = (i) => t(`level${i}`);

/** Display name for the place the shown data is actually for. */
function placeLabel(p) {
  if (!p) return '';
  if (p.id === 'geo') return `${t('myLocationName')} (${p.lat}, ${p.lon})`;
  return p.name;
}

function currentPlace() {
  if (settings.placeId === 'geo' && settings.geo) return { id: 'geo', name: t('myLocationName'), lat: settings.geo.lat, lon: settings.geo.lon };
  return PLACES.find((p) => p.id === settings.placeId) || PLACES[3];
}

// ---------- static text ----------
function applyLang() {
  t = makeT(settings.lang);
  document.documentElement.lang = settings.lang;
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === settings.lang)));
  document.title = `${t('appName')}: ${t('tagline')}`;
  buildPlaceSelect();
  buildLegend();
  buildSymptoms();
}

function buildPlaceSelect() {
  const sel = $('#place');
  sel.innerHTML = '';
  if (settings.geo) sel.add(new Option(`📍 ${t('myLocationName')}`, 'geo'));
  for (const p of PLACES) sel.add(new Option(p.name, p.id));
  sel.value = settings.placeId === 'geo' && !settings.geo ? 'kurla' : settings.placeId;
}

function buildLegend() {
  $('#legend').innerHTML = LEVEL_COLOURS.map((c, i) => `<li><i style="background:${c}"></i>${levelName(i)}</li>`).join('');
}

const SYMPTOMS = { warn: ['s1', 's2', 's3', 's4'], danger: ['d1', 'd2', 'd3', 'd4', 'd5'] };
function buildSymptoms() {
  const checked = new Set([...document.querySelectorAll('#sym-list input:checked')].map((i) => i.value));
  const group = (cls, title, keys) =>
    `<fieldset class="${cls}"><legend>${t(title)}</legend>` +
    keys.map((k) => `<label><input type="checkbox" value="${k}"${checked.has(k) ? ' checked' : ''}><span>${t(k)}</span></label>`).join('') +
    `</fieldset>`;
  $('#sym-list').innerHTML = group('warn', 'warnGroup', SYMPTOMS.warn) + group('danger-g', 'dangerGroup', SYMPTOMS.danger);
  updateSymptomAdvice();
}

function updateSymptomAdvice() {
  const on = [...document.querySelectorAll('#sym-list input:checked')].map((i) => i.value);
  const box = $('#sym-advice');
  const danger = on.some((k) => k.startsWith('d'));
  box.className = `advice${danger ? ' danger' : on.length ? ' warn' : ''}`;
  box.textContent = danger ? t('adviceDanger') : on.length ? t('adviceWarn') : t('adviceNone');
}

// ---------- data ----------
async function loadData() {
  state.loading = true;
  state.note = '';
  renderSource();
  if (settings.mode === 'demo') {
    state.json = await loadBundled('demo-hot-may-day.json');
    state.source = 'demo';
    state.fetchedAt = null;
    state.dataPlace = DEMO_PLACE;
    state.otherPlace = false;
  } else {
    const place = currentPlace();
    try {
      state.json = await fetchLive(place.lat, place.lon);
      state.source = 'live';
      state.fetchedAt = Date.now();
      state.dataPlace = place;
      state.otherPlace = false;
      saveCache(store, place, state.json);
    } catch (err) {
      console.warn('Live forecast failed, using fallback:', err.message);
      const cached = loadCache(store);
      if (cached && cached.json) {
        state.json = cached.json;
        state.source = 'cache';
        state.fetchedAt = cached.savedAt;
        // Old cache entries have no place: label them honestly as unknown.
        state.dataPlace = cached.place || { id: 'unknown', name: '?', lat: NaN, lon: NaN };
        state.otherPlace = !cacheMatches(cached, place);
      } else {
        state.json = await loadBundled('sample-mumbai-2026-12-21.json');
        state.source = 'sample';
        state.fetchedAt = null;
        state.dataPlace = SAMPLE_PLACE;
        state.otherPlace = place.id !== SAMPLE_PLACE.id;
      }
      state.note = t('offlineNote');
    }
  }
  state.loading = false;
  state.selected = null;
  state.dayIndex = Math.min(state.dayIndex, 1);
  render();
}

// ---------- rendering ----------
function renderSource() {
  const box = $('#source');
  box.classList.toggle('demo', settings.mode === 'demo' && !state.loading);
  let text;
  if (state.loading) text = t('loading');
  else if (state.source === 'live') text = t('srcLive', { t: fmtTime(state.fetchedAt) });
  else if (state.source === 'cache') text = t('srcCache', { t: fmtTime(state.fetchedAt) });
  else if (state.source === 'sample') text = t('srcSample');
  else if (state.source === 'demo') text = t('srcDemo');
  const notes = [];
  if (!state.loading && state.note) notes.push(state.note);
  if (!state.loading && state.otherPlace) notes.push(t('offlineOther', { p: placeLabel(state.dataPlace) }));
  $('#source-text').textContent = [...notes, text].join(' ');
  box.classList.toggle('other-place', !state.loading && state.otherPlace);
  $('#demo-btn').textContent = settings.mode === 'demo' ? t('liveBtn') : t('demoBtn');
}

function compute() {
  const fc = normalise(state.json);
  const rows = assessHours(fc, { workload: settings.workload, acclimatised: settings.acclim === 'yes', sun: settings.exposure === 'sun' });
  const dates = forecastDates(fc);
  const now = localNow(fc.utcOffsetSeconds);
  const dayIndex = Math.min(state.dayIndex, dates.length - 1);
  const day = dates[dayIndex];
  const dayRows = rows.filter((r) => r.date === day);
  const isToday = day === now.date;
  return { fc, rows, dates, now, day, dayRows, isToday, dayIndex };
}

function dayLabel(dates, i, now) {
  if (dates[0] === now.date) return i === 0 ? t('today') : t('tomorrow');
  return fmtDate(dates[i]);
}

function render() {
  renderSource();
  if (!state.json) return;
  const c = compute();
  const { dayRows, isToday, now } = c;

  // Day tabs
  $('#days').innerHTML = c.dates
    .map((d, i) => `<button type="button" role="tab" data-day="${i}" aria-selected="${i === c.dayIndex}">${dayLabel(c.dates, i, now)}</button>`)
    .join('');

  // Which hour to feature: chosen > now (if today) > hottest hour
  const hottest = dayRows.reduce((a, b) => (b.wbgt > a.wbgt ? b : a), dayRows[0]);
  const focusHour = state.selected ?? (isToday ? now.hour : hottest.hour);
  const focus = dayRows.find((r) => r.hour === focusHour) || hottest;
  const focusLabel = isToday && focus.hour === now.hour ? t('now') : t('hourAt', { h: pad2(focus.hour) });

  const best = bestWindow(dayRows);
  const risk = riskSpan(dayRows);
  const bestTone = windowTone(best);
  const bestLine = bestWindowLine(t, best, bestTone);
  const riskLine = risk ? t('risk', { a: pad2(risk.start), b: padEnd(risk.end) }) : t('noRisk');
  const anyCaution = dayRows.some((r) => r.level >= 1);

  $('#summary').innerHTML = `
    <div class="now-box">
      <div class="badge" style="background:${LEVEL_COLOURS[focus.level]}">${esc(levelName(focus.level))}<span class="w">${esc(adviceShort(t, focus))}</span></div>
      <div class="now-text"><b>${esc(focusLabel)}: ${esc(adviceText(t, focus))}</b>
        <span>${esc(t('wbgt'))}: ${focus.wbgt.toFixed(1)} °C · ${esc(t('temp'))} ${focus.temp.toFixed(1)} °C · ${esc(t('humidity'))} ${Math.round(focus.rh)}%</span></div>
    </div>
    <ul class="lines">
      <li class="place">📍 ${esc(t('dataFor', { p: placeLabel(state.dataPlace) }))}</li>
      <li class="${bestTone === 'safe' ? 'good' : bestTone === 'warn' ? 'warn' : 'bad'}">${bestTone === 'safe' ? '✔' : '⚠'} ${esc(bestLine)}</li>
      <li class="${risk ? 'bad' : ''}">${risk ? '✖ ' : ''}${esc(riskLine)}</li>
      ${anyCaution ? `<li>💧 ${esc(t('water'))}</li>` : ''}
    </ul>`;

  // Clock
  $('#clock').innerHTML = clockSvg(dayRows, {
    title: t('clockTitle'),
    selected: focus.hour,
    nowHour: isToday ? now.hour : undefined,
    centreTop: focusLabel,
    centreMid: adviceShort(t, focus),
    centreBottom: `WBGT ${focus.wbgt.toFixed(1)} °C`,
    label: (h, r) => `${pad2(h)} ${levelName(r.level)}: ${adviceText(t, r)}`,
  });

  // Hour detail
  $('#hour-detail').innerHTML = `
    <b>${esc(pad2(focus.hour))}–${esc(pad2(focus.hour + 1))} · ${esc(levelName(focus.level))}</b> · ${esc(adviceText(t, focus))}
    <dl>
      <div><dt>${esc(t('wbgt'))} ☀</dt><dd>${focus.wbgtSun.toFixed(1)} °C</dd></div>
      <div><dt>${esc(t('wbgt'))} ⛱</dt><dd>${focus.wbgtShade.toFixed(1)} °C</dd></div>
      <div><dt>${esc(t('temp'))}</dt><dd>${focus.temp.toFixed(1)} °C</dd></div>
      <div><dt>${esc(t('humidity'))}</dt><dd>${Math.round(focus.rh)}%</dd></div>
      <div><dt>${esc(t('wind'))}</dt><dd>${Math.round(focus.wind)} km/h</dd></div>
      <div><dt>${esc(t('sunlight'))}</dt><dd>${Math.round(focus.rad)} W/m²</dd></div>
    </dl>`;

  // List
  const showAll = $('#show-all').checked;
  $('#hours').innerHTML = dayRows
    .filter((r) => showAll || (r.hour >= 5 && r.hour <= 21))
    .map(
      (r) => `<li class="${isToday && r.hour === now.hour ? 'now' : ''}">
        <span class="t">${pad2(r.hour)}</span><span class="dot" style="background:${LEVEL_COLOURS[r.level]}"></span>
        <span><b>${esc(adviceShort(t, r))}</b></span><span class="w">${r.wbgt.toFixed(1)} °C</span></li>`,
    )
    .join('');

  renderDiary(c);
  renderPoster(c, bestLine, bestTone, riskLine);
}

const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

function settingsLabel() {
  return `${t(settings.workload)} · ${t(settings.exposure === 'sun' ? 'sun' : 'shade')} · ${t(settings.acclim === 'yes' ? 'acclimatised' : 'notAcclimatised')}`;
}

function renderPoster(c, bestLine, bestTone, riskLine) {
  const placeName = placeLabel(state.dataPlace);
  drawPoster($('#poster'), {
    rows: c.dayRows,
    title: t('appName'),
    tagline: t('tagline'),
    place: placeName,
    dateLabel: fmtDate(c.day),
    settingsLabel: settingsLabel(),
    demo: state.source === 'demo',
    sourceLine: t('srcDemo'),
    bestLine,
    bestTone,
    riskLine,
    water: t('water'),
    call108: t('call108'),
    footer: t('posterFooter'),
    url: SITE_URL,
    levelName,
  });
}

// ---------- diary ----------
function renderDiary() {
  const entries = loadDiary(store);
  const table = $('#diary-table');
  table.innerHTML = '';
  if (!entries.length) {
    const row = table.insertRow();
    row.insertCell().textContent = t('noEntries');
    return;
  }
  const head = table.createTHead().insertRow();
  for (const k of ['date', 'hoursWorked', 'breaksTaken', 'feltUnwell', 'wbgt', 'note']) {
    const th = document.createElement('th');
    th.textContent = t(k);
    head.appendChild(th);
  }
  const body = table.createTBody();
  for (const e of entries.slice(-30).reverse()) {
    const r = body.insertRow();
    [e.date, e.hours_worked, e.breaks_taken, e.felt_unwell === 'yes' ? t('yes') : t('no'), e.peak_wbgt_est_c, e.note].forEach((v) => {
      r.insertCell().textContent = v ?? '';
    });
  }
}

function onDiarySubmit(ev) {
  ev.preventDefault();
  const f = ev.target;
  const date = f.date.value;
  let peak = '';
  let high = '';
  if (state.json) {
    const c = compute();
    const rows = c.rows.filter((r) => r.date === date);
    if (rows.length) {
      peak = Math.max(...rows.map((r) => r.wbgt)).toFixed(1);
      high = rows.filter((r) => r.level >= 3).length;
    }
  }
  addEntry(store, {
    date,
    place: state.source === 'demo' ? 'demo scenario' : placeLabel(state.dataPlace),
    workload: settings.workload,
    sun_or_shade: settings.exposure,
    acclimatised: settings.acclim,
    hours_worked: f.hours.value,
    breaks_taken: f.breaks.value,
    felt_unwell: f.unwell.checked ? 'yes' : 'no',
    peak_wbgt_est_c: peak,
    hours_at_very_high_or_extreme: high,
    note: f.note.value.trim(),
  });
  f.note.value = '';
  f.unwell.checked = false;
  $('#diary-msg').textContent = t('saved');
  renderDiary();
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- events ----------
function bind() {
  document.querySelectorAll('[data-lang]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.lang = b.dataset.lang;
      saveSettings();
      applyLang();
      render();
    }),
  );

  $('#place').addEventListener('change', (e) => {
    settings.placeId = e.target.value;
    if (settings.mode === 'demo') settings.mode = 'live';
    saveSettings();
    loadData();
  });

  $('#geo').addEventListener('click', () => {
    if (!navigator.geolocation) {
      state.note = t('geoFailed');
      renderSource();
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        settings.geo = { lat: +pos.coords.latitude.toFixed(3), lon: +pos.coords.longitude.toFixed(3) };
        settings.placeId = 'geo';
        settings.mode = 'live';
        saveSettings();
        buildPlaceSelect();
        loadData();
      },
      () => {
        state.note = t('geoFailed');
        $('#source-text').textContent = t('geoFailed');
      },
      { timeout: 10000, maximumAge: 600000 },
    );
  });

  for (const [name, key] of [['workload', 'workload'], ['exposure', 'exposure'], ['acclim', 'acclim']]) {
    document.querySelectorAll(`input[name="${name}"]`).forEach((inp) => {
      inp.checked = inp.value === settings[key];
      inp.addEventListener('change', () => {
        settings[key] = inp.value;
        saveSettings();
        render();
      });
    });
  }

  $('#days').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    state.dayIndex = Number(b.dataset.day);
    state.selected = null;
    render();
  });

  const pick = (e) => {
    const seg = e.target.closest('.seg');
    if (!seg) return;
    state.selected = Number(seg.dataset.hour);
    render();
  };
  $('#clock').addEventListener('click', pick);
  $('#clock').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pick(e);
      const h = state.selected;
      requestAnimationFrame(() => document.querySelector(`#clock .seg[data-hour="${h}"]`)?.focus());
    }
  });

  $('#show-all').addEventListener('change', render);

  $('#demo-btn').addEventListener('click', () => {
    settings.mode = settings.mode === 'demo' ? 'live' : 'demo';
    state.dayIndex = 0;
    saveSettings();
    loadData();
  });

  $('#sym-list').addEventListener('change', updateSymptomAdvice);

  const form = $('#diary-form');
  form.date.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  form.addEventListener('submit', onDiarySubmit);
  $('#csv-btn').addEventListener('click', () => {
    download(new Blob(['\ufeff' + toCsv(loadDiary(store))], { type: 'text/csv;charset=utf-8' }), 'dhoopghadi-diary.csv');
  });
  $('#clear-btn').addEventListener('click', () => {
    if (confirm(t('confirmClear'))) {
      clearDiary(store);
      renderDiary();
    }
  });

  $('#poster-btn').addEventListener('click', () => {
    const cv = $('#poster');
    cv.toBlob((blob) => blob && download(blob, `dhoopghadi-poster-${settings.lang}.png`), 'image/png');
  });
}

// ---------- start ----------
applyLang();
bind();
loadData().catch((err) => {
  console.error(err);
  $('#source-text').textContent = String(err.message || err);
});

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker
    .register('sw.js')
    .then(() => (document.documentElement.dataset.sw = 'registered'))
    .catch((e) => {
      document.documentElement.dataset.sw = 'unavailable';
      console.warn('Offline mode unavailable (service worker not registered):', e.message);
    });
}

// Exposed for quick checks in the console.
window.__dg = { settings, state, STRINGS };
