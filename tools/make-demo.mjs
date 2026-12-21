// Generates data/demo-hot-may-day.json: a DEMO SCENARIO in Open-Meteo response format.
// The values are hand-picked to look like a hot, humid pre-monsoon day in Mumbai. They are NOT a real
// forecast or observation. Wet-bulb is derived with Stull (2011) from the made-up temperature and humidity.
// Run: node tools/make-demo.mjs
import { writeFileSync } from 'node:fs';
import { stullWetBulb } from '../js/heat.js';

const temp = [29.2, 29.0, 28.8, 28.6, 28.5, 28.4, 28.6, 29.4, 30.5, 31.6, 32.6, 33.4, 34.0, 34.4, 34.5, 34.2, 33.6, 32.8, 31.8, 31.0, 30.4, 30.0, 29.7, 29.4];
const rh = [80, 81, 82, 83, 84, 84, 83, 79, 74, 69, 65, 62, 60, 58, 57, 58, 61, 65, 70, 74, 76, 78, 79, 80];
const wind = [8, 7, 7, 6, 6, 6, 7, 8, 10, 12, 14, 16, 18, 19, 19, 18, 16, 14, 12, 10, 9, 9, 8, 8];
const rad = [0, 0, 0, 0, 0, 0, 0, 40, 190, 370, 550, 700, 820, 880, 860, 780, 650, 480, 290, 90, 5, 0, 0, 0];

const days = ['2026-05-20', '2026-05-21'];
const hourly = { time: [], temperature_2m: [], relative_humidity_2m: [], wind_speed_10m: [], shortwave_radiation: [], wet_bulb_temperature_2m: [] };
days.forEach((d, di) => {
  for (let h = 0; h < 24; h++) {
    const t = +(temp[h] + di * 0.4).toFixed(1);
    hourly.time.push(`${d}T${String(h).padStart(2, '0')}:00`);
    hourly.temperature_2m.push(t);
    hourly.relative_humidity_2m.push(rh[h]);
    hourly.wind_speed_10m.push(wind[h]);
    hourly.shortwave_radiation.push(rad[h]);
    hourly.wet_bulb_temperature_2m.push(+stullWetBulb(t, rh[h]).toFixed(1));
  }
});

const out = {
  _demo: 'DEMO SCENARIO - made-up values for a hot, humid pre-monsoon day in Mumbai. Not a forecast or a measurement.',
  latitude: 19.07,
  longitude: 72.88,
  utc_offset_seconds: 19800,
  timezone: 'Asia/Kolkata',
  hourly_units: { time: 'iso8601', temperature_2m: '°C', relative_humidity_2m: '%', wind_speed_10m: 'km/h', shortwave_radiation: 'W/m²', wet_bulb_temperature_2m: '°C' },
  hourly,
};
writeFileSync(new URL('../data/demo-hot-may-day.json', import.meta.url), JSON.stringify(out));
console.log('wrote demo-hot-may-day.json', hourly.time.length, 'hours');
