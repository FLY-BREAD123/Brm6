// 작전 글 맨 위에 붙는 지도. 작전마다 지형이 다르다.
import { INK, createCanvas, curve, drawMap, grease, loop, peaks, put, rng, terrain, webp } from './paint.js';

export async function opCard({ no, name, mode, place, date, time, seed }) {
  const W = 1200; const H = 440; const c = createCanvas(W, H); const x = c.getContext('2d'); const r = rng(`${seed}op`);
  // 목표가 바다 한가운데 찍히지 않게, 오른쪽에 땅이 있는 지형이 나올 때까지 고른다.
  let t; let g;
  for (let n = 0; n < 8; n++) {
    t = terrain(`${seed}.${n}`, W, H); g = { s: -9 };
    for (let i = 0; i < 120; i++) { const q = { x: 700 + r() * 390, y: 98 + r() * 108 }; const v = Math.min(t.at(q.x, q.y), t.at(q.x - 45, q.y), t.at(q.x + 45, q.y), t.at(q.x, q.y + 38)); const s = v < 0.03 ? v - 2 : -Math.abs(v - 0.22); if (s > g.s) g = { ...q, s }; }
    if (g.s > -1) break;
  }
  drawMap(x, seed, W, H, { t });
  for (const p of peaks(t, 7)) {
    if (p.x < 40 || p.x > W - 80 || p.y < 40 || p.y > 262 || (Math.abs(p.x + 20 - g.x) < 120 && Math.abs(p.y - g.y) < 70)) continue;
    x.fillStyle = '#8a78b3'; x.beginPath(); x.moveTo(p.x, p.y - 6); x.lineTo(p.x + 6, p.y + 5); x.lineTo(p.x - 6, p.y + 5); x.fill();
    put(x, String(Math.round(p.v * 620)), p.x + 10, p.y + 6, { f: 'JbM', size: 15, color: '#8a78b3' });
  }
  const from = [g.x - 330 - r() * 90, g.y + 95 + r() * 40]; const mid = [g.x - 220, g.y - 40 - r() * 40]; const tip = [g.x - 74, g.y - 6 + r() * 14];
  const way = curve(from, mid, tip); grease(x, way, 11, INK.cyan, `${seed}a`);
  const [bx, by] = way.at(-6); const a = Math.atan2(tip[1] - by, tip[0] - bx);
  grease(x, [[tip[0] - Math.cos(a - 0.62) * 34, tip[1] - Math.sin(a - 0.62) * 34], tip, [tip[0] - Math.cos(a + 0.55) * 36, tip[1] - Math.sin(a + 0.55) * 36]], 11, INK.cyan, `${seed}b`);
  grease(x, loop(g.x, g.y, 58, 46, `${seed}c`), 12, INK.violet, `${seed}d`);
  grease(x, [[g.x - 13, g.y - 14], [g.x + 14, g.y + 13]], 10, INK.violet, `${seed}e`); grease(x, [[g.x + 13, g.y - 15], [g.x - 13, g.y + 14]], 10, INK.violet, `${seed}f`);

  // 아래쪽 글자 자리. 지도 여백처럼 단색으로 비워 둔다.
  const M = 288; x.fillStyle = INK.void; x.fillRect(0, M, W, H - M); x.fillStyle = INK.rule; x.fillRect(0, M, W, 2);
  put(x, time, W - 44, M + 88, { f: 'JbX', size: 68, align: 'right' }); put(x, date, W - 46, M + 126, { f: 'PreM', size: 27, color: INK.soft, align: 'right' });
  put(x, name, 42, M + 82, { f: 'PreK', size: 60, max: W - 380 });
  const n = put(x, `${no}호`, 44, M + 126, { f: 'PreB', size: 27, color: INK.violet });
  put(x, place ? `${mode}, ${place}` : mode, 44 + n + 16, M + 126, { f: 'PreM', size: 27, color: INK.soft, max: W - 420 - n });
  return webp(c);
}
