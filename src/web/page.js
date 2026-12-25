import { hm } from '../lib/time.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n0 = (n) => Number(n).toLocaleString('ko-KR');
const lasted = (ms) => { const m = Math.floor(ms / 60e3); const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60); return [d && `${d}일`, h && `${h}시간`, !d && m % 60 && `${m % 60}분`].filter(Boolean).join(' '); };

// 지금 상태를 한 마디와 설명으로 바꾼다.
function word(s) {
  const wait = s.retryAt ? `${hm(s.retryAt)}에 저절로 다시 접속합니다.` : '';
  return {
    live: ['근무 중', s.guilds ? `디스코드 서버 ${n0(s.guilds)}곳에서 일하고 있습니다. ${Date.now() - s.since < 60e3 ? '방금 켜졌습니다.' : `켜진 지 ${lasted(Date.now() - s.since)}째입니다.`}` : '아직 들어가 있는 디스코드 서버가 없습니다. 아래에서 초대하세요.'],
    start: ['준비 중', '곧 접속합니다.'], connecting: ['준비 중', wait || '디스코드에 접속하고 있습니다.'], boot: ['준비 중', '기록을 불러오고 있습니다. 몇 초면 됩니다.'], stopping: ['교대 중', '새 버전으로 바뀌고 있습니다.'],
    standby: ['교대 중', '같은 봇이 다른 곳에서 켜져서 이쪽은 쉬고 있습니다. 그쪽이 꺼지면 몇 분 안에 다시 일합니다.'],
    'no-token': ['토큰 없음', '렌더의 Environment에 DISCORD_TOKEN을 넣으세요. 저장하면 저절로 다시 켜집니다.'],
    'bad-token': ['토큰 틀림', '개발자 포털의 Bot 화면에서 Reset Token을 누르고, 새 토큰을 렌더의 DISCORD_TOKEN에 넣으세요.'],
    blocked: ['접속 막힘', `렌더는 여러 사람이 같은 IP를 씁니다. 그 IP로 디스코드에 요청이 몰려서 잠깐 막혔습니다. ${wait} 몇 시간이 지나도 이러면 render.yaml의 region을 바꿔서 새로 만드세요.`],
  }[s.phase] ?? ['준비 중', ''];
}

function graph(g) {
  const end = g.at; const from = end - 24 * 3600e3; const p = [...g.hist.filter(([t]) => t > from && t < end), [end, g.playing]]; if (p.length < 6) return '';
  const top = Math.max(...p.map((x) => x[1])) * 1.08; const X = (t) => (((t - from) / 86400e3) * 640).toFixed(1); const Y = (v) => (120 - (v / top) * 116).toFixed(1); let d = ''; let last = 0;
  for (const [t, v] of p) { d += `${t - last < 45 * 60e3 ? 'L' : 'M'}${X(t)} ${Y(v)}`; last = t; }
  return `<svg viewBox="0 0 640 122" role="img" aria-label="최근 24시간 접속자. 지금 ${n0(g.playing)}명" preserveAspectRatio="none"><path d="M0 120.5H640" class="base"/><path d="${d}" class="run"/></svg><p class="axis"><span>어제 ${hm(from)}</span><span>${hm(end)}</span></p>`;
}

export function page(s) {
  const [w, why] = word(s); const bad = ['no-token', 'bad-token', 'blocked'].includes(s.phase); const on = s.phase === 'live';
  const next = on && !s.ready ? `<section><h2>이제 할 일</h2><ol>${s.guilds ? '' : '<li><b>서버에 초대</b>를 눌러 내 디스코드 서버에 봇을 넣습니다.</li>'}<li>디스코드에서 <code>/설치</code>를 칩니다. 무엇을 만들지 먼저 보여 주고 물어봅니다.</li><li>같이 운영할 사람에게 지휘부 역할을 줍니다.</li></ol></section>` : '';
  const notes = s.notes.length ? `<section><h2>손봐야 할 것</h2><ul>${s.notes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>` : '';
  const game = s.game ? `<section class="game"><h2>BRM5에 지금 <b>${n0(s.game.playing)}</b>명</h2>${graph(s.game)}</section>` : '';
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(s.name ?? 'BRM5 상황실')}: ${w}</title><meta name="robots" content="noindex"><meta name="theme-color" content="#0b0910"><link rel="icon" href="/icon.png">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>
:root{--void:#0b0910;--rule:#352b4b;--dim:#a399ba;--pale:#efeaf8;--violet:#b478ff;--cyan:#5fe3f0;--bad:#ff8a97}
*{box-sizing:border-box;margin:0}
body{background:var(--void);color:var(--pale);font:500 17px/1.6 "Pretendard Variable",Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;min-height:100dvh;display:flex;flex-direction:column;word-break:keep-all}
header{position:relative;overflow:hidden;background:var(--void) url(/map.webp) 50% 50%/cover;border-bottom:2px solid var(--rule);display:grid;place-items:center;min-height:min(54vh,470px);padding:56px 20px}
.state{position:relative;padding:34px 62px;text-align:center}
.state h1{font-size:clamp(46px,11vw,104px);font-weight:900;line-height:1.05;letter-spacing:-.035em;position:relative;text-shadow:0 0 26px var(--void),0 0 10px var(--void),0 0 4px var(--void)}
.state img{position:absolute;inset:-14px -6px;width:calc(100% + 12px);height:calc(100% + 28px)}
.state.bad h1{color:var(--bad)}
main{width:min(720px,100%);margin:0 auto;padding:34px 20px 60px;display:grid;gap:40px}
.why{font-size:20px;line-height:1.55;max-width:34em}
.go{display:inline-block;margin-top:20px;background:var(--violet);color:#160b26;font-weight:800;font-size:18px;padding:13px 26px;border-radius:4px;text-decoration:none}
.go:hover{background:#c799ff}.go:focus-visible,a:focus-visible{outline:3px solid var(--cyan);outline-offset:3px}
h2{font-size:21px;font-weight:800;letter-spacing:-.01em;margin-bottom:12px}h2 b{color:var(--cyan);font-weight:800}
ol,ul{padding-left:1.35em;display:grid;gap:7px}li::marker{color:var(--violet);font-weight:800}
code{font:700 .94em "JetBrains Mono",ui-monospace,Consolas,monospace;color:var(--violet)}
svg{display:block;width:100%;height:122px}.run{fill:none;stroke:var(--violet);stroke-width:2.5;vector-effect:non-scaling-stroke;stroke-linejoin:round}.base{stroke:var(--rule);vector-effect:non-scaling-stroke}
.axis{display:flex;justify-content:space-between;color:var(--dim);font-size:14px;margin-top:6px}
footer{margin-top:auto;padding:22px 20px 30px;color:var(--dim);font-size:14px;text-align:center}
@media(max-width:560px){.state{padding:26px 38px}header{min-height:300px;padding:40px 12px}}
</style></head><body>
<header><div class="state${bad ? ' bad' : ''}">${on ? '<img src="/ring.webp" alt="">' : ''}<h1 id="w">${w}</h1></div></header>
<main><section><p class="why" id="y">${esc(why)}</p>${s.invite ? '<a class="go" href="/invite">서버에 초대</a>' : ''}</section>${notes}${next}${game}</main>
<footer>BRM5를 좋아하는 사람들이 만든 비공식 봇입니다. PLATINUM FIVE, Roblox와 관계없습니다.</footer>
<script>
// 상태가 바뀌면 페이지를 새로 그린다
const was=${JSON.stringify(s.phase + s.guilds + s.ready + s.notes.length)};
setInterval(async()=>{if(document.hidden)return;try{const s=await(await fetch('/status.json')).json();if(s.phase+s.guilds+s.ready+s.notes.length!==was)location.reload()}catch{}},8000);
</script></body></html>`;
}
