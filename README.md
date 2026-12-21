# DhoopGhadi (धूपघड़ी), a heat-safe work clock

**Live:** https://shushant-kharate.github.io/dhoopghadi/
**Demo scenario (hot May day):** https://shushant-kharate.github.io/dhoopghadi/?demo=1

DhoopGhadi ("sun clock") turns a free hourly weather forecast into **work X min / rest Y min for every hour of the day**, for outdoor workers in Mumbai and Navi Mumbai: delivery riders, construction workers and site supervisors. The advice depends on how heavy the work is, whether it is done in sun or shade, and whether the worker is used to the heat. It works in English, Hindi and Marathi, needs no account and no server, and keeps working offline from the last saved forecast.

Prototype for VERSEHACK 1.0 (Round 1), by Shushant Kharate.

> **Estimate only, not medical advice.** WBGT is estimated from a forecast, not measured. If someone shows danger signs of heat illness, call **108**.

## Features

1. **Location:** a list of Mumbai / Navi Mumbai / Thane areas, or the phone's location.
2. **Forecast:** hourly data from [Open-Meteo](https://open-meteo.com/) (free, no key): `temperature_2m`, `relative_humidity_2m`, `wind_speed_10m`, `shortwave_radiation`, `wet_bulb_temperature_2m`. The last forecast is saved in `localStorage` together with the place it is for; if you are offline and pick a different area, the app says "Offline: showing saved forecast for <that place>" and labels everything with the place the data really belongs to. If there is no network and nothing saved, a bundled real forecast for Mumbai (21 Dec 2026) is used.
3. **Heat stress estimate:** WBGT per hour in shade and in sun (see *Method*).
4. **Work/rest per hour:** from the ACGIH TLV / Action Limit screening table, for light, moderate or heavy work, acclimatised or new to the heat.
5. **24-hour colour clock** (SVG) and an hour-by-hour list, with the **best time to work** and the **most dangerous hours**. If even the best hours are not low risk, they are shown as "least risky hours (still High / Very high)" in amber or red, and the app says plainly when no hour is workable.
6. **Symptom checklist** (based on NDMA and MoHFW/NCDC heat advisories) that ends in **Call 108**.
7. **Heat-hours diary** kept only on the phone, with **CSV export**.
8. **Poster** (PNG, drawn on a canvas) of the day's plan for a WhatsApp group, in the chosen language.
9. **EN / हिंदी / मराठी** switch; mobile-first (works at 360 px wide); installable PWA with a service worker.

A clearly labelled **demo scenario** ("hot May day", made-up but plausible values for a humid pre-monsoon day) shows the app under real heat, because December forecasts in Mumbai are mild. It is marked as a demo everywhere it appears, including on the poster.

## How to run

No build step. Serve the folder with any static web server, for example:

```sh
npx serve .            # or: python -m http.server 8000
```

then open the printed address. (Opening `index.html` directly from disk will not work because the app uses ES modules and `fetch`.)

Tests use Node's built-in test runner (Node 20 or newer):

```sh
node --test
```

`tools/make-demo.mjs` regenerates `data/demo-hot-may-day.json`.

## Method

| Step | What the app does | Source |
|---|---|---|
| Wet-bulb | Open-Meteo `wet_bulb_temperature_2m`; if missing, Stull (2011) from temperature and humidity | Stull, J. Appl. Meteor. Climatol. 50:2267-2269 |
| WBGT in shade | `0.7·Tw + 0.3·Tg` with globe temperature = air temperature | ISO 7243:2017 (no solar load form) |
| WBGT in sun | `0.7·Tw + 0.2·Tg + 0.1·Ta`, globe temperature from a simplified heat balance of a 150 mm black globe using `shortwave_radiation` and wind (convection `6.3·v^0.6/D^0.4`) | ISO 7243:2017; ISO 7726:1998 |
| Work/rest | Largest work share per hour whose WBGT limit is not exceeded: 60/0, 45/15, 30/30, 15/45 min, or stop | ACGIH TLV for Heat Stress (acclimatised) and Action Limit (unacclimatised), as reproduced in the [OSHA Technical Manual, Sec. III Ch. 4](https://www.osha.gov/otm/section-3-health-hazards/chapter-4); consistent with [NIOSH 2016-106](https://www.cdc.gov/niosh/docs/2016-106/) REL/RAL |
| Water | About 1 cup every 15-20 minutes during work in heat | NIOSH 2016-106 |
| Symptoms | Warning signs → stop, shade, water/ORS, cool; danger signs → call 108 now and cool the person | [NDMA heat wave guidelines](https://ndma.gov.in/sites/default/files/PDF/Guidelines/heatwaveguidelines.pdf); [MoHFW/NCDC advisory](https://ncdc.mohfw.gov.in/uploads/pdf/5.%20Public%20Health%20Advisory_Extreme%20HeatHeatwave.pdf) |

All heat logic is in [`js/heat.js`](js/heat.js) (pure functions, with sources in comments) and is covered by tests in [`test/`](test/).

## Limits

- The WBGT is an **unvalidated estimate**: the method has not been checked against WBGT measured at Mumbai work sites, and it **may read low in full sun** (simplified globe model, no sun-angle term, psychrometric instead of natural wet-bulb). Treat it as a lower bound, not a safe limit.
- It is an **estimate from an area forecast**, not a measurement at the work site. Hot roofs, machinery, enclosed spaces, reflective surfaces and protective clothing can make conditions much worse.
- Using the forecast (psychrometric) wet-bulb in place of natural wet-bulb, and the 10 m wind without a height correction, can **under-estimate** heat stress in still air. The sun model ignores sun angle.
- The ACGIH/NIOSH criteria assume healthy workers in light summer clothing with water and shade. They do not cover illness, medicines, pregnancy, age or alcohol.
- The demo scenario uses made-up values. The bundled December sample is a real forecast but shows little heat.
- Hindi and Marathi text was written for this prototype and should be reviewed by native speakers and health workers before real use.

## Privacy

No account, no analytics, no server of our own. Settings, the last forecast and the diary are stored only in the browser's `localStorage`. The only network request is to Open-Meteo with the chosen coordinates (rounded to 3 decimals).

## Credits

- Weather data: [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0.
- Author: Shushant Kharate.
- Built with AI assistance (Claude).

## License

[MIT](LICENSE)
