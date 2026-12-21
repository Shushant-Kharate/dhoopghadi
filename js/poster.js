// Shareable PNG poster drawn on a canvas (1080 x 1350, a size that previews well in WhatsApp).
import { LEVEL_COLOURS } from './heat.js';

const FONT = '"Noto Sans Devanagari","Nirmala UI","Mangal",system-ui,"Segoe UI",Roboto,sans-serif';

function wrap(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(/\s+/);
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = w;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineH;
}

/**
 * p: { t, rows (one day), title, place, dateLabel, settingsLabel, bestLine, riskLine, demo (bool), sourceLine, url, levelName(i) }
 */
export function drawPoster(canvas, p) {
  const W = 1080;
  const H = 1350;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff8ec';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#b33a00';
  ctx.fillRect(0, 0, W, 170);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 64px ${FONT}`;
  ctx.fillText(p.title, 60, 95);
  ctx.font = `400 32px ${FONT}`;
  ctx.fillText(p.tagline, 60, 145);

  let y = 230;
  ctx.fillStyle = '#2b1a0e';
  ctx.font = `700 40px ${FONT}`;
  ctx.fillText(`${p.place} · ${p.dateLabel}`, 60, y);
  y += 48;
  ctx.font = `400 30px ${FONT}`;
  ctx.fillText(p.settingsLabel, 60, y);
  if (p.demo) {
    y += 50;
    ctx.fillStyle = '#7a1240';
    ctx.font = `700 30px ${FONT}`;
    y = wrap(ctx, p.sourceLine, 60, y, W - 120, 38) - 38;
  }

  // Clock ring
  const cx = W / 2;
  const cy = y + 275;
  const rOut = 225;
  const rIn = 140;
  const byHour = new Map(p.rows.map((r) => [r.hour, r]));
  for (let h = 0; h < 24; h++) {
    const r = byHour.get(h);
    const a0 = ((h * 15 - 90 + 0.8) * Math.PI) / 180;
    const a1 = (((h + 1) * 15 - 90 - 0.8) * Math.PI) / 180;
    ctx.beginPath();
    ctx.arc(cx, cy, rOut, a0, a1);
    ctx.arc(cx, cy, rIn, a1, a0, true);
    ctx.closePath();
    ctx.fillStyle = r ? LEVEL_COLOURS[r.level] : '#cccccc';
    ctx.fill();
  }
  ctx.fillStyle = '#2b1a0e';
  ctx.font = `600 28px ${FONT}`;
  ctx.textAlign = 'center';
  for (let h = 0; h < 24; h += 3) {
    const a = ((h * 15 - 90) * Math.PI) / 180;
    ctx.fillText(String(h), cx + (rOut + 30) * Math.cos(a), cy + (rOut + 30) * Math.sin(a) + 10);
  }
  ctx.font = `700 34px ${FONT}`;
  ctx.fillText('24h', cx, cy + 12);
  ctx.textAlign = 'left';

  // Legend
  y = cy + rOut + 80;
  const lw = (W - 120) / 5;
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = LEVEL_COLOURS[i];
    ctx.fillRect(60 + i * lw, y - 26, 30, 30);
    ctx.fillStyle = '#2b1a0e';
    ctx.font = `400 26px ${FONT}`;
    ctx.fillText(p.levelName(i), 60 + i * lw + 38, y);
  }

  y += 70;
  ctx.font = `700 38px ${FONT}`;
  // Green only when the best window is really low risk; amber/red otherwise (see windowTone in heat.js).
  ctx.fillStyle = { safe: '#1d6b3c', warn: '#9a5a00' }[p.bestTone] || '#a51f14';
  y = wrap(ctx, `${p.bestTone === 'safe' ? '✔' : '⚠'} ${p.bestLine}`, 60, y, W - 120, 48);
  ctx.fillStyle = '#a51f14';
  y = wrap(ctx, p.riskLine, 60, y, W - 120, 48);
  ctx.fillStyle = '#2b1a0e';
  ctx.font = `400 32px ${FONT}`;
  y = wrap(ctx, p.water, 60, y + 6, W - 120, 42);

  // Call 108 band
  ctx.fillStyle = '#a51f14';
  ctx.fillRect(0, H - 200, W, 110);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 46px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(`☎ ${p.call108}`, W / 2, H - 128);
  ctx.fillStyle = '#2b1a0e';
  ctx.font = `400 24px ${FONT}`;
  ctx.fillText(p.footer, W / 2, H - 52);
  ctx.fillText(p.url, W / 2, H - 20);
  ctx.textAlign = 'left';
  return canvas;
}
