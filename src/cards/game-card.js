// BRM5 접속자 그래프. 최근 24시간.
import { INK, createCanvas, put, webp } from './paint.js';
import { hm } from '../lib/time.js';

const HOUR = 3600e3; const n0 = (v) => Math.round(v).toLocaleString('ko-KR');

export async function gameCard(hist, now) {
  const W = 1200; const H = 430; const c = createCanvas(W, H); const x = c.getContext('2d'); x.fillStyle = INK.void; x.fillRect(0, 0, W, H);
  const t1 = now.at; const t0 = t1 - 24 * HOUR; const pts = [...hist.filter(([t]) => t >= t0 && t < t1), [t1, now.playing]];
  const max = Math.max(...pts.map((p) => p[1]), 100); const unit = [100, 200, 500, 1000, 2000, 2500, 5000, 10000, 20000, 50000].find((u) => max / u <= 4) ?? 1e5; const top = Math.ceil((max * 1.04) / unit) * unit;
  const L = 86; const R = W - 218; const T = 84; const B = H - 58; const X = (t) => L + ((t - t0) / (t1 - t0)) * (R - L); const Y = (v) => B - (v / top) * (B - T);

  put(x, 'BRM5 접속자', 38, 50, { f: 'PreB', size: 27 }); put(x, '최근 24시간', 38 + 158, 50, { f: 'PreM', size: 21, color: INK.dim });
  for (let v = 0; v <= top; v += unit) { x.fillStyle = v ? '#231b36' : INK.rule; x.fillRect(L, Math.round(Y(v)), R - L, 1.5); put(x, n0(v), L - 14, Y(v) + 6, { f: 'JbM', size: 17, color: INK.dim, align: 'right' }); }
  for (let t = Math.ceil((t0 + 9 * HOUR) / (6 * HOUR)) * 6 * HOUR - 9 * HOUR; t < t1; t += 6 * HOUR) { x.fillStyle = INK.rule; x.fillRect(X(t), B, 1.5, 9); put(x, `${+hm(t).slice(0, 2)}시`, X(t), B + 34, { f: 'PreM', size: 19, color: INK.dim, align: 'center' }); }

  // 봇이 꺼져 있던 동안은 선을 잇지 않는다
  const runs = []; for (const p of pts) { const last = runs.at(-1); if (last && p[0] - last.at(-1)[0] < 0.75 * HOUR) last.push(p); else runs.push([p]); }
  for (const r of runs) {
    if (r.length > 1) {
      x.beginPath(); r.forEach((p, i) => (i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])))); x.lineTo(X(r.at(-1)[0]), B); x.lineTo(X(r[0][0]), B); x.closePath(); x.fillStyle = 'rgba(180,120,255,.13)'; x.fill();
      x.beginPath(); r.forEach((p, i) => (i ? x.lineTo(X(p[0]), Y(p[1])) : x.moveTo(X(p[0]), Y(p[1])))); x.strokeStyle = INK.violet; x.lineWidth = 3; x.lineJoin = 'round'; x.lineCap = 'round'; x.stroke();
    } else if (r[0] !== pts.at(-1)) { x.fillStyle = INK.violet; x.beginPath(); x.arc(X(r[0][0]), Y(r[0][1]), 3, 0, 7); x.fill(); }
  }
  const hi = pts.slice(0, -1).reduce((a, p) => (p[1] > (a?.[1] ?? 0) ? p : a), null);
  if (hi && pts.length > 12 && t1 - hi[0] > 2.2 * HOUR) { const hx = Math.min(Math.max(X(hi[0]), L + 60), R - 60); x.fillStyle = INK.pale; x.beginPath(); x.arc(X(hi[0]), Y(hi[1]), 4.5, 0, 7); x.fill(); put(x, `최고 ${n0(hi[1])}`, hx, Y(hi[1]) - 14, { f: 'PreB', size: 19, color: INK.soft, align: 'center' }); }
  const ey = Y(now.playing); x.fillStyle = INK.void; x.beginPath(); x.arc(R, ey, 11, 0, 7); x.fill(); x.fillStyle = INK.cyan; x.beginPath(); x.arc(R, ey, 7.5, 0, 7); x.fill();
  const ly = Math.min(Math.max(ey, T + 30), B - 34); put(x, n0(now.playing), R + 24, ly + 15, { f: 'JbX', size: 46, max: W - R - 40 }); put(x, '지금', R + 26, ly + 44, { f: 'PreM', size: 20, color: INK.soft });
  if (pts.length < 4) put(x, '기록이 쌓이면 여기에 선이 그려집니다', (L + R) / 2, (T + B) / 2, { f: 'PreM', size: 23, color: INK.dim, align: 'center' });
  return webp(c, 90);
}
