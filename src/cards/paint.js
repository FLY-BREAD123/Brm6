// 그림 도구. 등고선 지도, 유성펜 자국, 글자.
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';

const font = (f, name) => GlobalFonts.registerFromPath(fileURLToPath(new URL(`../../assets/fonts/${f}`, import.meta.url)), name);
font('Pretendard-Medium.otf', 'PreM'); font('Pretendard-Bold.otf', 'PreB'); font('Pretendard-Black.otf', 'PreK');
font('JetBrainsMono_500Medium.ttf', 'JbM'); font('JetBrainsMono_800ExtraBold.ttf', 'JbX');

export const INK = { void: '#0b0910', deep: '#120e1b', rule: '#352b4b', dim: '#8f86a6', soft: '#c3bbd6', pale: '#efeaf8', violet: '#b478ff', cyan: '#5fe3f0' };

// ── 씨앗이 같으면 늘 같은 그림이 나온다 ──
export function rng(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = (h + 0x6d2b79f5) | 0; let t = Math.imul(h ^ (h >>> 15), 1 | h); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function noise2(rand) {
  const p = new Uint8Array(512); for (let i = 0; i < 256; i++) p[i] = i;
  for (let i = 255; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  p.copyWithin(256, 0, 256);
  const g = (h, x, y) => { const a = (h & 7) * 0.7853981634; return Math.cos(a) * x + Math.sin(a) * y; };
  const f = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x, y) => {
    const X = Math.floor(x); const Y = Math.floor(y); const u = x - X; const v = y - Y; const i = X & 255; const j = Y & 255;
    const a = p[p[i] + j]; const b = p[p[i + 1] + j]; const c = p[p[i] + j + 1]; const d = p[p[i + 1] + j + 1]; const s = f(u); const t = f(v);
    const top = g(a, u, v) * (1 - s) + g(b, u - 1, v) * s; const bot = g(c, u, v - 1) * (1 - s) + g(d, u - 1, v - 1) * s;
    return (top * (1 - t) + bot * t) * 1.5;
  };
}

/** 높이 0 아래는 바다인 지형. 산줄기와 골짜기가 생기도록 좌표를 한 번 비튼다. */
export function terrain(seed, w, h, { step = 5, sea = 0.32, scale = 380 } = {}) {
  const r = rng(seed); const n = noise2(r); const gw = Math.ceil(w / step) + 1; const gh = Math.ceil(h / step) + 1; const z = new Float32Array(gw * gh);
  const dir = r() * Math.PI * 2; const cx = Math.cos(dir); const sy = Math.sin(dir); const ox = r() * 90; const oy = r() * 90;
  for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
    const x = (i * step) / scale + ox; const y = (j * step) / scale + oy;
    const wx = x + n(x * 1.3 + 7, y * 1.3) * 0.45; const wy = y + n(x * 1.3, y * 1.3 + 19) * 0.45;
    let v = 0; let amp = 0.62; let fr = 1;
    for (let o = 0; o < 5; o++) { const q = n(wx * fr, wy * fr); v += (o === 1 ? 0.45 - Math.abs(q) * 1.3 : q) * amp; amp *= 0.47; fr *= 2.03; }
    const tilt = ((i / gw - 0.5) * cx + (j / gh - 0.5) * sy) * 0.9;
    z[j * gw + i] = v + tilt + 0.42 - sea;
  }
  return { z, gw, gh, step, at: (x, y) => z[Math.min(gh - 1, Math.max(0, Math.round(y / step))) * gw + Math.min(gw - 1, Math.max(0, Math.round(x / step)))] };
}

function contour(ctx, t, level) {
  const { z, gw, gh, step: s } = t; ctx.beginPath();
  for (let j = 0; j < gh - 1; j++) for (let i = 0; i < gw - 1; i++) {
    const k = j * gw + i; const a = z[k] - level; const b = z[k + 1] - level; const c = z[k + gw + 1] - level; const d = z[k + gw] - level;
    const m = (a > 0) | ((b > 0) << 1) | ((c > 0) << 2) | ((d > 0) << 3);
    if (m === 0 || m === 15) continue;
    const x = i * s; const y = j * s;
    const T = [x + (a / (a - b)) * s, y]; const R = [x + s, y + (b / (b - c)) * s]; const B = [x + (d / (d - c)) * s, y + s]; const L = [x, y + (a / (a - d)) * s];
    const seg = (p, q) => { ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); };
    switch (m) {
      case 1: case 14: seg(L, T); break; case 2: case 13: seg(T, R); break; case 4: case 11: seg(R, B); break; case 8: case 7: seg(B, L); break;
      case 3: case 12: seg(L, R); break; case 6: case 9: seg(T, B); break;
      case 5: seg(L, T); seg(R, B); break; default: seg(T, R); seg(B, L);
    }
  }
  ctx.stroke();
}

/** 군용 지도처럼 등고선, 해안선, 좌표 눈금, 산꼭대기 높이를 그린다. */
export function drawMap(ctx, seed, w, h, { grid = 120, dim = 1, labels = true, sea, t = terrain(seed, w, h, { sea }) } = {}) {
  const r = rng(`${seed}map`);
  ctx.fillStyle = INK.void; ctx.fillRect(0, 0, w, h);
  ctx.lineCap = 'round'; ctx.globalAlpha = dim;
  ctx.strokeStyle = '#24404f'; ctx.lineWidth = 1.2; for (const l of [-0.012, -0.03, -0.055, -0.09]) { ctx.globalAlpha = dim * (1 + l * 7); contour(ctx, t, l); }
  ctx.globalAlpha = dim;
  ctx.strokeStyle = '#5a93a8'; ctx.lineWidth = 2.2; contour(ctx, t, 0);
  for (let i = 1; i <= 26; i++) { ctx.strokeStyle = i % 5 ? '#3b2f59' : '#6b529f'; ctx.lineWidth = i % 5 ? 1.2 : 2; contour(ctx, t, i * 0.045); }
  const gx = grid * (0.3 + r() * 0.5); const gy = grid * (0.3 + r() * 0.5); const ex = 20 + ((r() * 60) | 0); const ny = 20 + ((r() * 60) | 0);
  ctx.strokeStyle = '#281f3d'; ctx.lineWidth = 1; ctx.beginPath();
  for (let x = gx; x < w; x += grid) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = gy; y < h; y += grid) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  ctx.stroke();
  if (labels) {
    ctx.font = '15px JbM'; ctx.fillStyle = '#6a5b8c'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    for (let x = gx, i = 0; x < w - 30; x += grid, i++) ctx.fillText(String((ex + i) % 100).padStart(2, '0'), x + 5, 19);
    for (let y = gy, i = 0; y < h - 10; y += grid, i++) if (y > 34) ctx.fillText(String((ny + 60 - i) % 100).padStart(2, '0'), 8, y - 6);
  }
  ctx.globalAlpha = 1;
  return t;
}
export function peaks(t, n, gap = 170) {
  const c = []; const { z, gw, gh, step } = t;
  for (let j = 3; j < gh - 3; j += 1) for (let i = 3; i < gw - 3; i += 1) {
    const v = z[j * gw + i]; if (v < 0.2) continue; let top = true;
    for (let b = -3; b <= 3 && top; b++) for (let a = -3; a <= 3; a++) if (z[(j + b) * gw + i + a] > v) { top = false; break; }
    if (top) c.push({ x: i * step, y: j * step, v });
  }
  c.sort((a, b) => b.v - a.v); const out = [];
  for (const p of c) { if (out.length >= n) break; if (out.every((q) => Math.hypot(q.x - p.x, q.y - p.y) > gap)) out.push(p); }
  return out;
}

// ── 유성펜 ── 비닐 덮은 지도에 손으로 그은 자국. 끝이 갈라지고 중간중간 덜 묻는다.
export function grease(ctx, pts, width, color, seed) {
  const r = rng(seed); const pad = width * 3; const xs = pts.map((p) => p[0]); const ys = pts.map((p) => p[1]);
  const x0 = Math.floor(Math.min(...xs) - pad); const y0 = Math.floor(Math.min(...ys) - pad); const w = Math.ceil(Math.max(...xs) + pad - x0); const h = Math.ceil(Math.max(...ys) + pad - y0);
  const c = createCanvas(w, h); const g = c.getContext('2d'); g.translate(-x0, -y0); g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
  const path = []; // 고르게 다시 나눈 점들
  for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1]; const [bx, by] = pts[i]; const n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / 3)); for (let k = 0; k < n; k++) path.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); }
  path.push(pts.at(-1));
  const hairs = 9; const N = path.length;
  for (let q = 0; q < hairs; q++) {
    const edge = Math.abs(q - 4) > 2; const off = ((q + 0.5) / hairs - 0.5) * width * 0.92; let wob = 0; let dry = 0; let left = 0; let on = false;
    const end = () => { if (on) g.stroke(); on = false; };
    for (let i = 1; i < N; i++) {
      const [ax, ay] = path[i - 1]; const [bx, by] = path[Math.min(N - 1, i + 1)]; const L = Math.hypot(bx - ax, by - ay) || 1; const u = i / N; const press = Math.min(1, u * 14 + 0.45) * Math.min(1, (1 - u) * 9 + 0.25);
      wob = (wob + (r() - 0.5) * 0.5) * 0.96;
      if (dry > 0) { dry--; continue; }
      if (r() < (edge ? 0.045 : 0.006)) { end(); dry = 1 + ((r() * (edge ? 9 : 3)) | 0); continue; }
      const o = off * press + wob; const X = path[i][0] - ((by - ay) / L) * o; const Y = path[i][1] + ((bx - ax) / L) * o;
      if (!on || left-- <= 0) { if (on) { g.lineTo(X, Y); end(); } g.globalAlpha = 0.8 + 0.2 * r(); g.lineWidth = (width / hairs) * (1.7 + 1.3 * r()) * (0.6 + 0.4 * press); g.beginPath(); g.moveTo(X, Y); on = true; left = u < 0.06 || u > 0.9 ? 2 : 9 + ((r() * 26) | 0); } else g.lineTo(X, Y);
    }
    end();
  }
  ctx.drawImage(c, x0, y0);
}
/** 한 번에 휙 돌린 동그라미. 시작과 끝이 딱 맞지 않는다. */
export function loop(cx, cy, rx, ry, seed) {
  const r = rng(seed); const a0 = -2.2 + r() * 0.7; const turn = Math.PI * 2 + 0.35 + r() * 0.3; const e = (r() - 0.5) * 0.12; const out = [];
  for (let i = 0; i <= 64; i++) { const u = i / 64; const a = a0 + turn * u; const k = 1 + e * Math.sin(a * 2) + (u - 0.5) * 0.09; out.push([cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k]); }
  return out;
}
export function curve(p0, p1, p2, n = 40) { return Array.from({ length: n + 1 }, (_, i) => { const t = i / n; const a = (1 - t) ** 2; const b = 2 * t * (1 - t); const c = t * t; return [a * p0[0] + b * p1[0] + c * p2[0], a * p0[1] + b * p1[1] + c * p2[1]]; }); }

// ── 글자 ──
export function put(ctx, s, x, y, { f = 'PreB', size = 24, color = INK.pale, align = 'left', max } = {}) {
  let px = size; ctx.font = `${px}px ${f}`; s = drawable(s);
  if (max) { while (px > size * 0.55 && ctx.measureText(s).width > max) { px -= 1; ctx.font = `${px}px ${f}`; } while (s.length > 1 && ctx.measureText(s).width > max) s = `${s.slice(0, -2)}…`; }
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(s, x, y);
  return ctx.measureText(s).width;
}
// 글꼴에 없는 글자(이모지 등)는 네모로 깨지니 미리 뺀다.
export const drawable = (s) => String(s ?? '').replace(/[^\u0020-\u007e\u00a0-\u024f\u2010-\u2027\u2030-\u205e\u20a9\u2190-\u2193\u2212\u3000-\u3017\u3131-\u318e\uac00-\ud7a3\uff01-\uff5e]/gu, '').replace(/\s{2,}/g, ' ').trim();

const seen = new Map();
export async function image(url) {
  if (!url) return null;
  if (seen.has(url)) return seen.get(url);
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000) }); if (!r.ok) return null;
    const im = await loadImage(Buffer.from(await r.arrayBuffer())); seen.set(url, im); if (seen.size > 60) seen.delete(seen.keys().next().value); return im;
  } catch { return null; }
}
export const webp = (c, q = 88) => c.encode('webp', q);
export { createCanvas, loadImage };
