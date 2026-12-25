// 계급장. 작대기(병), 갈매기(부사관), 마름모와 꽃(장교). 이모지와 카드가 같은 그림을 쓴다.
import { INK } from './paint.js';

const N = { e: '#e4deef', n: '#5fe3f0', o: '#c79bff' };

export function insignia(ctx, key, cx, cy, size, alpha = 1) {
  const s = size / 100; ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s); ctx.globalAlpha *= alpha;
  const kind = key[0]; const n = Number(key[1]) || 0; const col = N[kind === 't' ? 'e' : kind]; ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineJoin = 'miter';
  if (kind === 't') { ctx.lineWidth = 6; ctx.strokeRect(-38, -9, 76, 18); }
  if (kind === 'e') { const h = 15; const g = 9; const H = n * h + (n - 1) * g; for (let i = 0; i < n; i++) ctx.fillRect(-42, -H / 2 + i * (h + g), 84, h); }
  if (kind === 'n') {
    const c = Math.min(n, 3); const g = n === 4 ? 18 : 21; const top = -((c - 1) * g + 40) / 2 + (n === 4 ? 12 : 0); ctx.lineWidth = n === 4 ? 11 : 13;
    for (let i = 0; i < c; i++) { const y = top + i * g; ctx.beginPath(); ctx.moveTo(-41, y + 33); ctx.lineTo(0, y + 6); ctx.lineTo(41, y + 33); ctx.stroke(); }
    if (n === 4) star(ctx, 0, top - 11, 15);
  }
  if (kind === 'o') {
    const m = n > 3 ? n - 3 : n; const w = m === 3 ? 30 : m === 2 ? 40 : 52; const g = m === 3 ? 4 : 7; const W = m * w + (m - 1) * g;
    for (let i = 0; i < m; i++) { const X = -W / 2 + w / 2 + i * (w + g); n > 3 ? flower(ctx, X, 0, w / 2) : gem(ctx, X, 0, w / 2, w * 0.72); }
  }
  ctx.restore();
}
function gem(c, x, y, a, b) { c.beginPath(); c.moveTo(x, y - b); c.lineTo(x + a, y); c.lineTo(x, y + b); c.lineTo(x - a, y); c.closePath(); c.fill(); c.fillStyle = 'rgba(11,9,16,.38)'; c.beginPath(); c.moveTo(x, y - b * 0.5); c.lineTo(x + a * 0.5, y); c.lineTo(x, y + b * 0.5); c.lineTo(x - a * 0.5, y); c.closePath(); c.fill(); c.fillStyle = N.o; }
function flower(c, x, y, r) { for (let i = 0; i < 9; i++) { c.save(); c.translate(x, y); c.rotate((i * Math.PI * 2) / 9); c.beginPath(); c.moveTo(-r * 0.2, -r * 0.25); c.lineTo(-r * 0.25, -r * 0.72); c.lineTo(0, -r * 1.08); c.lineTo(r * 0.25, -r * 0.72); c.lineTo(r * 0.2, -r * 0.25); c.fill(); c.restore(); } c.beginPath(); c.arc(x, y, r * 0.44, 0, 7); c.fill(); c.fillStyle = INK.void; c.beginPath(); c.arc(x, y, r * 0.2, 0, 7); c.fill(); c.fillStyle = N.o; }
function star(c, x, y, r) { c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5; const q = i % 2 ? r * 0.42 : r; c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.closePath(); c.fill(); }
