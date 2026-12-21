// 24-hour colour clock as an SVG string. Midnight at the top, noon at the bottom, clockwise.
import { LEVEL_COLOURS } from './heat.js';

const R_OUT = 140;
const R_IN = 92;
const C = 160;

function polar(r, angleDeg) {
  const a = ((angleDeg - 90) * Math.PI) / 180;
  return [C + r * Math.cos(a), C + r * Math.sin(a)];
}

function segmentPath(hour) {
  const a0 = hour * 15 + 0.8;
  const a1 = (hour + 1) * 15 - 0.8;
  const [x0, y0] = polar(R_OUT, a0);
  const [x1, y1] = polar(R_OUT, a1);
  const [x2, y2] = polar(R_IN, a1);
  const [x3, y3] = polar(R_IN, a0);
  const f = (n) => n.toFixed(2);
  return `M${f(x0)} ${f(y0)}A${R_OUT} ${R_OUT} 0 0 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${R_IN} ${R_IN} 0 0 0 ${f(x3)} ${f(y3)}Z`;
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

/**
 * rows: assessed hours of ONE day (any subset of 0..23).
 * opts: { selected, nowHour, centreTop, centreMid, centreBottom, label(hour,row) }
 */
export function clockSvg(rows, opts = {}) {
  const byHour = new Map(rows.map((r) => [r.hour, r]));
  const parts = [];
  parts.push(`<svg viewBox="0 0 320 320" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${esc(opts.title || '24-hour heat clock')}">`);
  for (let h = 0; h < 24; h++) {
    const r = byHour.get(h);
    const fill = r ? LEVEL_COLOURS[r.level] : '#c9c9c9';
    const sel = opts.selected === h;
    const aria = r && opts.label ? ` aria-label="${esc(opts.label(h, r))}"` : '';
    parts.push(
      `<path class="seg${sel ? ' sel' : ''}" data-hour="${h}" d="${segmentPath(h)}" fill="${fill}" tabindex="0" role="button"${aria}>` +
        (r && opts.label ? `<title>${esc(opts.label(h, r))}</title>` : '') +
        `</path>`,
    );
  }
  for (let h = 0; h < 24; h += 3) {
    const [x, y] = polar(R_OUT + 12, h * 15);
    parts.push(`<text class="tick" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle">${h}</text>`);
  }
  if (Number.isInteger(opts.nowHour)) {
    const [x0, y0] = polar(R_IN - 6, opts.nowHour * 15 + 7.5);
    const [x1, y1] = polar(R_OUT + 3, opts.nowHour * 15 + 7.5);
    parts.push(`<line class="now" x1="${x0.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${y1.toFixed(1)}"/>`);
  }
  if (opts.centreTop) parts.push(`<text class="c-top" x="160" y="132" text-anchor="middle">${esc(opts.centreTop)}</text>`);
  if (opts.centreMid) {
    // Shrink long labels so they stay inside the inner circle (diameter 184).
    const size = Math.min(26, Math.floor(320 / Math.max(1, String(opts.centreMid).length)));
    parts.push(`<text class="c-mid" x="160" y="166" text-anchor="middle" style="font-size:${size}px">${esc(opts.centreMid)}</text>`);
  }
  if (opts.centreBottom) parts.push(`<text class="c-bot" x="160" y="194" text-anchor="middle">${esc(opts.centreBottom)}</text>`);
  parts.push('</svg>');
  return parts.join('');
}
