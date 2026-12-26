// 복무기록표. 칸이 나뉜 서류 한 장.
import { CLASSES, RANKS, medalOf, rankAt } from '../config.js';
import { INK, createCanvas, drawable, image, put, rng, webp } from './paint.js';
import { insignia } from './insignia.js';

const cell = (x, label, X, Y) => put(x, label, X, Y, { f: 'PreM', size: 19, color: INK.dim });

export async function serviceCard(d) {
  const W = 1200; const H = 700; const c = createCanvas(W, H); const x = c.getContext('2d'); const M = 40;
  x.fillStyle = INK.void; x.fillRect(0, 0, W, H);
  const line = (x1, y1, x2, y2, w = 1.5, color = INK.rule) => { x.strokeStyle = color; x.lineWidth = w; x.beginPath(); x.moveTo(x1, y1); x.lineTo(x2, y2); x.stroke(); };

  put(x, '복무기록', M - 2, 82, { f: 'PreK', size: 50 });
  put(x, d.guild, W - M, 58, { f: 'PreB', size: 24, align: 'right', max: 560 });
  put(x, `${d.issued} 발급`, W - M, 86, { f: 'PreM', size: 19, color: INK.dim, align: 'right' });
  line(M, 108, W - M, 108, 3, INK.violet);

  // 사진
  const PW = 262; const PH = 300; const PY = 132;
  x.fillStyle = '#2b2240'; x.fillRect(M, PY, PW, PH);
  const face = await image(d.face);
  if (face) { x.save(); x.beginPath(); x.rect(M, PY, PW, PH); x.clip(); const s = Math.max(PW / face.width, PH / face.height) * 1.02; x.drawImage(face, M + (PW - face.width * s) / 2, PY + PH - face.height * s, face.width * s, face.height * s); x.restore(); }
  else { x.save(); x.beginPath(); x.rect(M, PY, PW, PH); x.clip(); x.fillStyle = '#4a3c6b'; x.beginPath(); x.roundRect(M + 81, PY + 78, 100, 104, 30); x.fill(); x.beginPath(); x.roundRect(M + 36, PY + 204, 190, 140, 40); x.fill(); x.restore(); }
  x.strokeStyle = INK.rule; x.lineWidth = 1.5; x.strokeRect(M, PY, PW, PH);
  if (d.rank) { insignia(x, d.rank, M + 34, PY + PH + 48, 58); put(x, d.rankName, M + 78, PY + PH + 61, { f: 'PreK', size: 36, max: PW - 80 }); } else put(x, d.rankName, M, PY + PH + 61, { f: 'PreK', size: 34, color: INK.soft });

  // 표
  const L = M + PW + 34; const R = W - M; const row = (y) => line(L, y, R, y);
  cell(x, '이름', L, 156); put(x, d.name, L, 200, { f: 'PreB', size: 38, max: 440 });
  // 팀이 있는 서버면 군번을 한 칸 밀고 소속을 넣는다
  if (d.team) { cell(x, '소속', L + 480, 156); put(x, d.team, L + 480, 198, { f: 'PreB', size: 32, max: 165 }); cell(x, '군번', L + 660, 156); put(x, d.serial, L + 660, 197, { f: 'JbM', size: 28, max: R - L - 660 }); } else { cell(x, '군번', L + 480, 156); put(x, d.serial, L + 480, 198, { f: 'JbM', size: 32 }); }
  row(222);
  const four = [['입대일', d.since ?? '-'], ['복무', d.days ?? '-'], ['작전', `${d.ops}회`], ['출석률', d.rate ?? '-']];
  four.forEach(([k, v], i) => { const X = L + [0, 250, 480, 660][i]; cell(x, k, X, 252); put(x, v, X, 288, { f: 'PreB', size: 28 }); }); row(310);

  // 공적 자: 눈금마다 그 계급의 기준 점수
  cell(x, '공적', L, 340); const mw = put(x, `${d.merit}`, L, 384, { f: 'JbX', size: 40 }); put(x, '점', L + mw + 8, 382, { f: 'PreB', size: 24, color: INK.soft });
  const X0 = L + 214; const X1 = R - 6; const steps = RANKS.filter((r) => r.need != null); const at = rankAt(d.rank); const officer = d.rank && RANKS[at].need == null;
  const cut = Math.min(Math.max(at - 1, 0), steps.length - 5); const view = officer || at < 0 ? steps.slice(0, 5) : steps.slice(cut, cut + 5);
  if (officer) { put(x, '장교는 공적과 상관없이 임명으로 진급합니다', X0, 376, { f: 'PreM', size: 23, color: INK.soft }); } else {
    const n = view.length - 1; const pos = (m) => { let i = 0; while (i < n - 1 && m >= view[i + 1].need) i++; const a = view[i].need; const b = view[i + 1].need; return X0 + ((X1 - X0) * (i + Math.min(1, Math.max(0, (m - a) / (b - a))))) / n; };
    x.fillStyle = '#231b36'; x.fillRect(X0, 358, X1 - X0, 12); x.fillStyle = INK.violet; x.fillRect(X0, 358, Math.max(3, pos(d.merit) - X0), 12);
    view.forEach((r, i) => { const X = X0 + ((X1 - X0) * i) / n; const got = d.merit >= r.need; x.fillStyle = got ? INK.violet : '#5a4b7d'; x.fillRect(X - 1.5, 350, 3, 28); insignia(x, r.key, i === n ? X - 15 : i === 0 ? X + 15 : X, 330, 30, got ? 1 : 0.45); put(x, String(r.need), X, 402, { f: 'JbM', size: 18, color: got ? INK.soft : INK.dim, align: i === n ? 'right' : i === 0 ? 'left' : 'center' }); });
  }
  row(424);

  cell(x, '주로 맡는 병과', L, 454);
  const cls = Object.entries(d.cls ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (!cls.length) put(x, '아직 없음', L, 492, { f: 'PreM', size: 25, color: INK.dim });
  let X = L; for (const [k, n] of cls) { X += put(x, CLASSES.find((q) => q.key === k)?.name ?? k, X, 492, { f: 'PreB', size: 27 }) + 8; X += put(x, `${n}`, X, 491, { f: 'JbM', size: 22, color: INK.violet }) + 30; }
  cell(x, '담당한 작전', L + 480, 454); put(x, `${d.host}회`, L + 480, 492, { f: 'PreB', size: 27 }); cell(x, 'MVP', L + 660, 454); put(x, `${d.mvp}회`, L + 660, 492, { f: 'PreB', size: 27 }); row(516);

  // 약장
  cell(x, '훈장', L, 546);
  const med = d.medals ?? []; const kinds = [...new Set(med.map((m) => m.k))].map((k) => [medalOf(k), med.filter((m) => m.k === k).length]).filter(([m]) => m);
  if (!kinds.length) put(x, '아직 없음', L, 584, { f: 'PreM', size: 25, color: INK.dim });
  kinds.slice(0, 7).forEach(([m, n], i) => {
    const w = 104; const h = 30; const px = L + (i % 5) * (w + 10); const py = 562 + Math.floor(i / 5) * (h + 34); const bw = w / m.bars.length;
    m.bars.forEach((col, k) => { x.fillStyle = col; x.fillRect(px + k * bw, py, bw + 0.6, h); });
    x.fillStyle = 'rgba(0,0,0,.13)'; for (let q = 0; q < w; q += 3) x.fillRect(px + q, py, 1, h); // 골지 천
    if (n > 1) { x.fillStyle = INK.void; x.fillRect(px + w / 2 - 12, py + 5, 24, 20); put(x, String(n), px + w / 2, py + 22, { f: 'JbX', size: 18, align: 'center' }); }
    put(x, m.name, px, py + h + 20, { f: 'PreM', size: 16, color: INK.soft, max: w + 6 });
  });

  seal(x, d.guild, W - M - 62, H - 84, d.guild);
  if (d.warns) put(x, `누적 경고 ${d.warns}회`, M, H - 40, { f: 'PreB', size: 21, color: '#e0808c' });
  return webp(c, 90);
}

// 부대 직인. 도장밥이 덜 묻은 자리가 남는다.
function seal(ctx, guild, cx, cy, seed) {
  const words = drawable(guild).split(/[\s|,()[\]{}·\-~]+/).map((w) => w.replace(/[^가-힣A-Za-z0-9]/g, '')).filter(Boolean).slice(0, 3); if (!words.length) words.push('상황실');
  const s = 122; const c = createCanvas(s + 20, s + 20); const g = c.getContext('2d'); const r = rng(seed);
  g.translate(s / 2 + 10, s / 2 + 10); g.rotate((r() - 0.5) * 0.12); g.strokeStyle = INK.violet; g.fillStyle = INK.violet;
  g.lineWidth = 6; g.strokeRect(-s / 2 + 5, -s / 2 + 5, s - 10, s - 10);
  // 단어마다 한 줄. 글자 크기를 달리해서 네모를 꽉 채운다.
  g.font = '100px PreK'; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  let size = words.map((w) => Math.min(56, (92 / g.measureText(w).width) * 100)); const tall = size.reduce((q, z) => q + z * 0.94, 0); if (tall > 92) size = size.map((z) => (z * 92) / tall);
  let y = -size.reduce((q, z) => q + z * 0.94, 0) / 2; words.forEach((w, i) => { y += size[i] * 0.94; g.font = `${size[i]}px PreK`; g.fillText(w, 0, y - size[i] * 0.15); });
  g.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 420; i++) { g.globalAlpha = 0.25 + r() * 0.6; const a = r() * 1.9; g.beginPath(); g.arc((r() - 0.5) * s, (r() - 0.5) * s, a, 0, 7); g.fill(); }
  ctx.globalAlpha = 0.92; ctx.drawImage(c, cx - s / 2 - 10, cy - s / 2 - 10); ctx.globalAlpha = 1;
}
