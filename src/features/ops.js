// 작전 — 등록, 병과별 참가와 팀별 편성, 30분 전 호출, 음성방, 출석과 결과 보고
import { ChannelType } from 'discord.js';
import { CLASSES, MERIT, MODES, PLACES, TEAMS, classOf, modeOf, rankOf } from '../config.js';
import { TINT } from '../theme.js';
import { em, eo } from '../core/emoji.js';
import { opCard } from '../cards/studio.js';
import { Stop, clip, josa, log, plain, quote, sleep } from '../lib/util.js';
import { T, hm, readWhen, shortDate, span, usualTimes, when } from '../lib/time.js';
import { editPic, hold, isStaff, picId, say, swap, think } from '../lib/act.js';
import { addMerit, person, postPromotions } from '../lib/people.js';
import { heldTeam, teamById, teamName, teamTag, teamsOf } from '../lib/teams.js';
import { BLUE, GREEN, RED, box, btn, choose, field, form, info, input, line, link, menu, msg, ok, picture, row, text } from '../lib/ui.js';

const MIN = 60e3; const HOUR = 3600e3;
const LINK = /^https:\/\/(?:[a-z]+\.)?roblox\.com\/\S+$/i;
const RESULT = { win: '성공', half: '일부 성공', lose: '실패' };

const who = (op, s) => Object.entries(op.who).filter(([, x]) => x.s === s).sort((a, b) => a[1].at - b[1].at).map(([id, x]) => ({ id, ...x }));
const pings = (l) => l.map((x) => `<@${x.id ?? x}>`).join(' ');
const canHost = (m, db) => isStaff(m, db) || ['n', 'o'].includes(rankOf(db.people[m.id]?.rank)?.tier);
const canRun = (m, db, op) => op.host === m.id || isStaff(m, db);
const jump = (g, op) => `https://discord.com/channels/${g.id}/${op.ch}/${op.msg}`;

function get(v, id) {
  const op = v.data.ops[id];
  if (!op) throw new Stop('기록에 없는 작전입니다.');
  return op;
}
const mine = (i, v, id) => { const op = get(v, id); if (!canRun(i.member, v.data, op)) throw new Stop('작전 담당자나 지휘부만 할 수 있습니다.'); return op; };
const alive = (op) => { if (op.state !== 'open' && op.state !== 'live') throw new Stop('이미 끝난 작전입니다.'); return op; };

// ── 팀 ──
// op.teams 가 비어 있으면 모든 팀이 가는 작전, 적혀 있으면 그 팀만 가는 작전이다. 담당자와 지휘부는 어디든 들어간다.
const called = (guild, db, op) => teamsOf(guild, db).filter((t) => op.teams?.includes(t.key));
const only = (guild, db, op) => { const l = called(guild, db, op); return l.length ? `${l.map((t) => t.name).join(', ')}만` : null; };
function mayJoin(m, db, op) {
  const l = called(m.guild, db, op);
  if (l.length && !canRun(m, db, op) && !l.some((t) => m.roles.cache.has(t.r.id))) throw new Stop(`${only(m.guild, db, op)} 참가하는 작전입니다.`);
}
const sideOf = (m, db, op) => called(m.guild, db, op).find((t) => m.roles.cache.has(t.r.id))?.key ?? heldTeam(m, db);

/** 사람들을 팀별로 묶는다. 팀 역할이 없는 서버면 null */
function squads(guild, db, op, ids) {
  const teams = teamsOf(guild, db); if (!teams.length) return null;
  const at = new Map(ids.map((id) => [id, op.who[id]?.t !== undefined ? op.who[id].t : teamById(guild, db, id)]));
  const want = called(guild, db, op).map((t) => t.key); // 안 부른 팀은 그 팀 사람이 있을 때만 보여 준다
  const l = teams.map((t) => ({ t, ids: ids.filter((id) => at.get(id) === t.key) })).filter((s) => s.ids.length || !want.length || want.includes(s.t.key));
  const rest = ids.filter((id) => !teams.some((t) => t.key === at.get(id)));
  return rest.length ? [...l, { t: null, ids: rest }] : l;
}

// ── 게시판에 올라가는 작전 글 ──
let book = null; // 기록 보관소
function board(guild, op) {
  const { data: db } = book.of(guild.id); const inn = who(op, 'in'); const wait = who(op, 'wait'); const maybe = who(op, 'maybe'); const out = who(op, 'no');
  const open = op.state === 'open' || op.state === 'live';
  const classes = CLASSES.filter((c) => c.key in op.limits); const nth = (id) => CLASSES.findIndex((c) => c.key === op.who[id].c);
  const count = (c) => `${inn.filter((x) => x.c === c.key).length}${op.limits[c.key] ? `/${op.limits[c.key]}` : ''}`;
  const groups = squads(guild, db, op, inn.map((x) => x.id));
  // 팀이 있는 서버는 팀별로 누가 무슨 병과로 가는지, 없는 서버는 병과별로 보여 준다.
  const seats = groups
    ? groups.map(({ t, ids }) => text(t ? `${em(`t_${t.key}`)} **${t.name}** ${ids.length}명, ${t.duty}` : `**소속 없음** ${ids.length}명`,
      ids.length > 0 && ids.sort((a, b) => nth(a) - nth(b)).map((id) => `${em(`c_${op.who[id].c}`)} <@${id}>`.trim()).join('  ')))
    : null;
  const byClass = groups
    ? [classes.slice(0, 4), classes.slice(4)].filter((l) => l.length).map((l) => `-# ${l.map((c) => `${em(`c_${c.key}`)} ${c.name} ${count(c)}`.trim()).join('  ')}`)
    : classes.map((c) => { const l = inn.filter((x) => x.c === c.key); return `${em(`c_${c.key}`)} **${c.name}** ${count(c)}${l.length ? `  ${pings(l)}` : ''}`; });
  const tally = [`참가 **${inn.length}** / ${op.cap}`, wait.length && `예비 ${wait.length}`, maybe.length && `미정 ${maybe.length}`, out.length && `불참 ${out.length}`].filter(Boolean).join(', ');
  const r = op.result;
  return box({ open: TINT.main, live: TINT.live, done: TINT.mute, off: TINT.mute }[op.state],
    picture('attachment://op.webp', `작전 ${op.no}호 ${op.name}`),
    text(
      op.state === 'open' && `### ${T(op.at, 'F')}  ${T(op.at, 'R')}`,
      op.state === 'live' && `### 진행 중  ${T(op.at, 't')}에 시작했습니다`,
      open && only(guild, db, op) && `**${only(guild, db, op)} 참가합니다**`,
      op.state === 'done' && `작전 ${op.no}호  ${T(op.at, 'D')}  ${r ? `**${RESULT[r.r]}**, 출석 ${r.came.length}명${r.mvp.length ? `, MVP ${pings(r.mvp)}` : ''}` : '결과 보고 없이 닫힘'}`,
      op.state === 'off' && `작전 ${op.no}호는 취소됐습니다.${op.why ? ` 사유: ${plain(op.why)}` : ''}`,
      op.memo && open && quote(op.memo)),
    open && line(),
    open && seats, open && seats && line(),
    open && text(byClass, wait.length > 0 && `예비  ${pings(wait)}`, `-# ${tally}. 담당 <@${op.host}>`),
    open && row(menu(`op.pick:${op.id}`, '병과를 고르면 참가됩니다', CLASSES.filter((c) => c.key in op.limits).map((c) => {
      const n = inn.filter((x) => x.c === c.key).length; const cap = op.limits[c.key]; const full = inn.length >= op.cap || (cap != null && n >= cap);
      return { label: c.name, value: c.key, emoji: eo(`c_${c.key}`), description: full ? '자리 없음. 고르면 예비로 들어갑니다' : cap ? `${cap - n}자리 남음. ${c.hint}` : c.hint };
    }))),
    open && row(btn(`op.say:${op.id}:maybe`, '미정'), btn(`op.say:${op.id}:no`, '불참'), btn(`op.in:${op.id}`, '서버 입장', BLUE), op.voice && link(`https://discord.com/channels/${guild.id}/${op.voice}`, '음성방'), btn(`op.mgr:${op.id}`, '관리')));
}

const picOf = (op, guild) => opCard({ no: op.no, name: op.name, mode: modeOf(op.mode).name, place: op.place, date: shortDate(op.at), time: hm(op.at), seed: `${guild.id}${op.id}`, map: modeOf(op.mode).map });

const drawn = new Map(); // 방금 그린 지도 몇 장은 들고 있는다
async function fileOf(guild, op) {
  const key = [guild.id, op.id, op.name, op.place, op.at].join('|'); let pic = drawn.get(key);
  if (!pic) { pic = await picOf(op, guild); drawn.set(key, pic); if (drawn.size > 12) drawn.delete(drawn.keys().next().value); }
  return { attachment: pic, name: 'op.webp' };
}

// 게시판 글을 지금 상태로 다시 그린다. 여러 명이 한꺼번에 누르면 고치는 요청이 뒤섞여서 옛 내용이 남을 수 있으니,
// 작전마다 한 번에 하나씩만 고치고 그사이 바뀐 것은 모아서 마지막에 한 번 더 고친다.
const easel = new Map();
function paint(guild, op, { fresh = false } = {}) {
  const key = `${guild.id}.${op.id}`; if (!easel.has(key)) easel.set(key, { run: null, next: null, fresh: false });
  const w = easel.get(key); w.fresh ||= fresh;
  const go = () => { w.run = draw(guild, op, w).finally(() => { w.run = null; if (!w.next) easel.delete(key); }); return w.run; };
  return w.run ? (w.next ??= w.run.then(() => { w.next = null; return go(); })) : go();
}
async function draw(guild, op, w) {
  const ch = guild.channels.cache.get(op.ch); if (!ch) return;
  const fresh = w.fresh; w.fresh = false;
  const m = await editPic((b) => ch.messages.edit(op.msg, b), () => msg(board(guild, op)), fresh ? null : op.pic, () => fileOf(guild, op)).catch((e) => log.warn('작전 글 고치기', e.message));
  op.pic = picId(m) ?? op.pic;
}
const thread = (guild, op) => guild.channels.fetch(op.msg).catch(() => null); // 메시지에서 연 스레드는 번호가 메시지와 같다
async function tellThread(guild, op, parts, users = []) {
  const t = await thread(guild, op) ?? guild.channels.cache.get(op.ch);
  await t?.send(msg(parts, { users: users.slice(0, 100) })).catch((e) => log.warn('작전 스레드', e.message));
}

// 자리가 나면 먼저 기다린 사람부터 넣는다.
const fits = (op, c) => { const inn = who(op, 'in'); return inn.length < op.cap && (op.limits[c] == null || inn.filter((x) => x.c === c).length < op.limits[c]); };
async function pullUp(guild, op) {
  for (const w of who(op, 'wait')) {
    if (!fits(op, w.c)) continue;
    op.who[w.id].s = 'in';
    await tellThread(guild, op, info(`<@${w.id}> 자리가 나서 ${josa(classOf(w.c).name, '으로/로')} 들어갔습니다.`), [w.id]);
  }
}

export default (bot) => {
  book = bot.store;
  // 팀을 옮긴 사람이 참가 중인 작전은 글을 다시 그린다.
  bot.teamMoved = async (guild, v, id, key) => {
    for (const op of Object.values(v.data.ops)) {
      const x = op.who[id]; if (!x || (op.state !== 'open' && op.state !== 'live')) continue;
      const m = guild.members.cache.get(id); const t = op.teams?.length && m && !m.partial ? sideOf(m, v.data, op) : key;
      if ((x.t ?? null) === t) continue;
      x.t = t; v.touch(); if (x.s === 'in') await paint(guild, op);
    }
  };
  const modeChoices = MODES.map((m) => ({ name: `${m.name} (${m.cap}명)`, value: m.key }));
  bot.command({
    name: '작전', description: '작전을 올리거나 목록을 봅니다',
    options: [
      {
        type: 1, name: '등록', description: '새 작전을 올립니다', options: [
          { type: 3, name: '이름', description: '예: 통신기지 탈환', required: true, max_length: 40 },
          { type: 3, name: '시간', description: '예: 오늘 9시, 토요일 저녁 8시 반, 12/31 21:00', required: true, autocomplete: true },
          { type: 3, name: '모드', description: 'BRM5 게임 모드', required: true, choices: modeChoices },
          { type: 3, name: '장소', description: '목록에 없는 곳은 그냥 적으면 됩니다', autocomplete: true, max_length: 60 },
          { type: 3, name: '팀', description: '고르면 그 팀만 부르고 그 팀만 참가합니다. 비우면 모든 팀', choices: TEAMS.map((t) => ({ name: `${t.name}. ${t.duty}`, value: t.key })) },
          { type: 3, name: '설명', description: '준비물, 집결 방법 등', max_length: 500 },
          { type: 3, name: '서버링크', description: '개인 서버 링크. 참가한 사람에게만 보입니다', max_length: 300 },
          { type: 4, name: '정원', description: '비우면 모드에 맞춰 정합니다', min_value: 2, max_value: 25 },
        ],
      },
      { type: 1, name: '목록', description: '예정된 작전을 봅니다' },
    ],
    complete: (i) => {
      const f = i.options.getFocused(true); const now = Date.now();
      if (f.name === '시간') return (f.value.trim() ? readWhen(f.value, now) : usualTimes(now)).map((ms) => ({ name: `${when(ms, now)}  (${span(ms - now)} 뒤)`, value: String(ms) }));
      const map = modeOf(i.options.getString('모드') ?? 'ronograd').map;
      const all = map ? [...PLACES[map], ...Object.entries(PLACES).filter(([k]) => k !== map).flatMap(([, x]) => x)] : Object.values(PLACES).flat();
      const q = f.value.replace(/\s/g, '').toLowerCase();
      return all.filter((p) => p.replace(/\s/g, '').toLowerCase().includes(q)).map((p) => ({ name: p, value: p }));
    },
    run: async (i, v) => {
      await think(i); const { data: db } = v; const o = i.options;
      if (o.getSubcommand() === '목록') {
        const l = Object.values(db.ops).filter((x) => x.state === 'open' || x.state === 'live').sort((a, b) => a.at - b.at);
        if (!l.length) return say(i, info('예정된 작전이 없습니다.', canHost(i.member, db) && '`/작전 등록`으로 올릴 수 있습니다.'));
        return say(i, box(TINT.main, text('### 예정된 작전'), line(), text(l.slice(0, 12).map((x) => `**[${x.no}호 ${plain(x.name)}](${jump(i.guild, x)})**\n${T(x.at, 'f')} ${T(x.at, 'R')}\n${modeOf(x.mode).name}, 참가 ${who(x, 'in').length}/${x.cap}명${only(i.guild, db, x) ? `, ${only(i.guild, db, x)}` : ''}`))));
      }
      if (!canHost(i.member, db)) throw new Stop('작전 등록은 지휘부와 부사관부터 할 수 있습니다.');
      const ch = i.guild.channels.cache.get(db.cfg.ch.ops);
      if (!ch) throw new Stop('작전 게시판이 없습니다. `/설치`를 하거나 `/설정`에서 작전 채널을 정해 주세요.');
      const raw = o.getString('시간'); const at = /^\d{13}$/.test(raw) ? +raw : readWhen(raw)[0];
      if (!at) throw new Stop('시간을 못 알아들었습니다. `오늘 9시`, `토요일 저녁 8시 반`, `12/31 21:00`처럼 적어 주세요.');
      if (at < Date.now() - 5 * MIN) throw new Stop('이미 지난 시간입니다.');
      if (at > Date.now() + 90 * 24 * HOUR) throw new Stop('석 달 안에 있는 날짜로 정해 주세요.');
      const url = o.getString('서버링크')?.trim() || null;
      if (url && !LINK.test(url)) throw new Stop('서버 링크는 roblox.com 주소여야 합니다.');
      const team = o.getString('팀'); if (team && !teamsOf(i.guild, db).some((t) => t.key === team)) throw new Stop(`이 서버에서 ${teamName(team)} 역할을 못 찾았습니다. 서버 관리자가 \`/설정\`에서 골라 주면 됩니다.`);
      const m = modeOf(o.getString('모드')); const no = ++db.seq.op; const id = String(no);
      const op = { id, no, name: o.getString('이름').trim(), mode: m.key, place: o.getString('장소')?.trim() || null, memo: o.getString('설명')?.trim() || null, at, cap: o.getInteger('정원') ?? m.cap, limits: { ...m.limits }, teams: team ? [team] : [], url, host: i.user.id, made: Date.now(), state: 'open', who: {}, seen: [], ch: ch.id, msg: null, voice: null };
      const { pingOps } = db.cfg.role; const call = team ? called(i.guild, db, op).map((t) => t.r.id) : [pingOps].filter((r) => r && i.guild.roles.cache.has(r));
      const sent = await ch.send(msg([call.length > 0 && text(`${call.map((r) => `<@&${r}>`).join(' ')} 새 작전이 올라왔습니다.`), board(i.guild, op)], { roles: call, files: [await fileOf(i.guild, op)] }));
      op.msg = sent.id; op.pic = picId(sent); db.ops[id] = op; v.touch(1500);
      await sent.startThread({ name: clip(`${no}호 ${op.name}`, 95), autoArchiveDuration: 1440, reason: '작전 이야기방' })
        .then((t) => t.send(msg(info('브리핑과 이야기는 여기서 하면 됩니다. 시작 30분 전에 참가자를 이 방에서 부릅니다.'))))
        .catch((e) => log.warn('스레드', e.message));
      return say(i, box(TINT.good, text(`작전 ${no}호를 올렸습니다. ${jump(i.guild, op)}`, !url && '서버 링크는 나중에 **관리 → 내용 고치기**에서 넣으면 됩니다.'), row(btn(`op.mgr:${id}`, '관리'))));
    },
  });

  // ── 참가 ──
  bot.part('op.pick', async (i, v, id) => {
    const op = alive(get(v, id)); const { data: db } = v; const c = i.values[0];
    if (db.cfg.on.needVerify && !db.people[i.user.id]?.rb) return say(i, box(TINT.warn, text('로블록스 신원확인을 먼저 해 주세요. 1분이면 됩니다.'), row(btn('gate.check', '신원확인', BLUE))));
    mayJoin(i.member, db, op); const t = sideOf(i.member, db, op);
    await hold(i); alive(op);
    if (op.who[i.user.id]?.s === 'in' && op.who[i.user.id].c === c) return say(i, info(`이미 ${classOf(c).name} 자리에 있습니다.`));
    const me = op.who[i.user.id]; const old = me && { ...me }; if (me) me.s = 'no';
    if (fits(op, c)) {
      op.who[i.user.id] = { c, t, s: 'in', at: old?.s === 'in' ? old.at : Date.now() };
    } else if (old?.s === 'in') {
      op.who[i.user.id] = old;
      return say(i, info(`${classOf(c).name} 자리가 없습니다. 지금 자리(${classOf(old.c).name})는 그대로 두었습니다.`));
    } else op.who[i.user.id] = { c, t, s: 'wait', at: old?.s === 'wait' && old.c === c ? old.at : Date.now() };
    if (old?.s === 'in') await pullUp(i.guild, op);
    v.touch();
    await paint(i.guild, op);
    const now = op.who[i.user.id];
    return say(i, now.s === 'in'
      ? ok(`**${classOf(c).name}** 자리에 넣었습니다.`, op.state === 'open' && `시작 30분 전에 스레드에서 부릅니다.`)
      : info(`${classOf(c).name} 자리가 없어서 예비 ${who(op, 'wait').findIndex((x) => x.id === i.user.id) + 1}번으로 넣었습니다. 자리가 나면 알아서 들어갑니다.`));
  });

  bot.part('op.say', async (i, v, id, s) => {
    const op = alive(get(v, id)); if (!op.who[i.user.id]) mayJoin(i.member, v.data, op);
    await hold(i);
    const old = op.who[i.user.id]; const again = old?.s === s;
    if (again) delete op.who[i.user.id]; else op.who[i.user.id] = { c: old?.c ?? 'rifle', t: sideOf(i.member, v.data, op), s, at: Date.now() };
    if (old?.s === 'in') await pullUp(i.guild, op);
    v.touch();
    await paint(i.guild, op);
    if (old?.s === 'in' && op.at - Date.now() < HOUR) await tellThread(i.guild, op, info(`<@${i.user.id}> 참가를 취소했습니다. (${classOf(old.c).name})`));
  });

  bot.part('op.in', async (i, v, id) => {
    const op = alive(get(v, id)); const s = op.who[i.user.id]?.s;
    if (s !== 'in' && s !== 'wait' && !canRun(i.member, v.data, op)) throw new Stop('참가 신청한 사람에게만 서버 링크를 보여 줍니다. 병과부터 골라 주세요.');
    if (!op.url) throw new Stop('아직 서버 링크가 없습니다. 담당자가 올리면 이 버튼으로 들어갈 수 있습니다.');
    return say(i, box(TINT.live, text('이 링크는 참가자에게만 보입니다. 밖에 올리지 마세요.'), row(link(op.url, '로블록스 서버 열기'))));
  });

  // ── 담당자 관리판 ──
  const desk = (guild, v, op) => {
    const inn = who(op, 'in'); const names = inn.map((x) => v.data.people[x.id]?.rb?.name).filter(Boolean);
    const on = op.state === 'open' || op.state === 'live';
    return box(on ? TINT.main : TINT.mute,
      text(`### 작전 ${op.no}호 관리`, `${T(op.at, 'f')}, 참가 ${inn.length}/${op.cap}명, 서버 링크 ${op.url ? '있음' : '**없음**'}`, only(guild, v.data, op) && `${only(guild, v.data, op)} 참가하는 작전`),
      names.length > 0 && text('참가자 로블록스 아이디', '```', names.join(', '), '```'),
      on && row(btn(`op.call:${op.id}`, '지금 부르기', BLUE), btn(`op.end:${op.id}`, '결과 보고', GREEN), btn(`op.edit:${op.id}`, '내용 고치기'), btn(`op.time:${op.id}`, '시간 바꾸기'), btn(`op.off:${op.id}`, '취소', RED)));
  };
  bot.part('op.mgr', async (i, v, id) => say(i, desk(i.guild, v, mine(i, v, id))));

  bot.part('op.call', async (i, v, id) => {
    const op = alive(mine(i, v, id)); await hold(i); const l = who(op, 'in');
    if (!l.length) throw new Stop('아직 참가한 사람이 없습니다.');
    if (op.called && Date.now() - op.called < 3 * MIN) throw new Stop('방금 불렀습니다. 3분은 기다려 주세요.');
    op.called = Date.now(); v.touch();
    await tellThread(i.guild, op, [text(pings(l)), box(TINT.live, text(`**집결** ${plain(i.member.displayName)} 호출`, op.url ? '작전 글에서 **서버 입장**을 누르세요.' : '서버 링크는 곧 올라옵니다.'))], l.map((x) => x.id));
    return say(i, ok(`${l.length}명을 불렀습니다.`));
  });

  bot.part('op.edit', (i, v, id) => {
    const op = alive(mine(i, v, id)); const teams = teamsOf(i.guild, v.data);
    return i.showModal(form(`op.edit2:${id}`, `작전 ${op.no}호 고치기`,
      field('서버 링크', input('url', { need: false, max: 300, value: op.url, hint: 'https://www.roblox.com/share?code=...' }), '참가한 사람에게만 보입니다'),
      field('이름', input('name', { max: 40, value: op.name })),
      field('장소', input('place', { need: false, max: 60, value: op.place })),
      field('설명', input('memo', { long: true, need: false, max: 500, value: op.memo })),
      teams.length > 0 && field('참가 팀', choose('teams', teams.map((t) => ({ label: t.name, value: t.key, description: t.duty, emoji: eo(`t_${t.key}`), default: !!op.teams?.includes(t.key) })), { need: false, max: teams.length, hint: '모든 팀' }), '비우면 모든 팀이 참가합니다. 여러 팀을 골라도 됩니다')));
  });
  bot.part('op.edit2', async (i, v, id) => {
    const op = alive(mine(i, v, id)); const f = i.fields; const url = f.getTextInputValue('url').trim() || null;
    if (url && !LINK.test(url)) throw new Stop('서버 링크는 roblox.com 주소여야 합니다. 나머지도 저장하지 않았습니다.');
    await hold(i); const had = op.url;
    Object.assign(op, { url, name: f.getTextInputValue('name').trim() || op.name, place: f.getTextInputValue('place').trim() || null, memo: f.getTextInputValue('memo').trim() || null });
    if (f.fields.has('teams')) op.teams = [...f.getStringSelectValues('teams')];
    v.touch(); await paint(i.guild, op, { fresh: true });
    await swap(i, desk(i.guild, v, op));
    if (url && url !== had && (op.state === 'live' || op.f30)) await tellThread(i.guild, op, [text(pings(who(op, 'in'))), box(TINT.live, text('서버 링크가 올라왔습니다. 작전 글에서 **서버 입장**을 누르세요.'))], who(op, 'in').map((x) => x.id));
  });

  bot.part('op.time', (i, v, id) => { const op = alive(mine(i, v, id)); return i.showModal(form(`op.time2:${id}`, `작전 ${op.no}호 시간`, field('새 시간', input('at', { max: 40, value: `${shortDate(op.at).replace(/\(.\)/, '')} ${hm(op.at)}` }), '예: 내일 저녁 9시, 12/31 21:00'))); });
  bot.part('op.time2', async (i, v, id) => {
    const op = alive(mine(i, v, id)); const at = readWhen(i.fields.getTextInputValue('at'))[0];
    if (!at || at < Date.now()) throw new Stop('시간을 못 알아들었거나 이미 지난 시간입니다. `내일 저녁 9시`처럼 적어 주세요.');
    await hold(i); const old = op.at; op.at = at; op.f30 = false; op.state = 'open'; v.touch();
    await paint(i.guild, op, { fresh: true }); await swap(i, desk(i.guild, v, op));
    const l = [...who(op, 'in'), ...who(op, 'wait'), ...who(op, 'maybe')];
    await tellThread(i.guild, op, [l.length && text(pings(l)), box(TINT.warn, text(`**시간이 바뀌었습니다**`, `~~${T(old, 'f')}~~ → ${T(at, 'F')} ${T(at, 'R')}`))], l.map((x) => x.id));
  });

  bot.part('op.off', (i, v, id) => { const op = alive(mine(i, v, id)); return i.showModal(form(`op.off2:${id}`, `작전 ${op.no}호 취소`, field('사유', input('why', { need: false, max: 150, hint: '예: 인원 부족' })))); });
  bot.part('op.off2', async (i, v, id) => {
    const op = alive(mine(i, v, id)); await hold(i); alive(op);
    op.state = 'off'; op.why = i.fields.getTextInputValue('why').trim(); v.touch();
    const l = [...who(op, 'in'), ...who(op, 'wait'), ...who(op, 'maybe')];
    await tellThread(i.guild, op, [l.length && text(pings(l)), box(TINT.bad, text(`**작전 ${op.no}호가 취소됐습니다**`, op.why && `사유: ${plain(op.why)}`))], l.map((x) => x.id));
    await paint(i.guild, op); await dropVoice(i.guild, op); await swap(i, desk(i.guild, v, op));
  });

  // ── 결과 보고 ──
  bot.part('op.end', async (i, v, id) => {
    const op = alive(mine(i, v, id));
    if (op.at - Date.now() > 30 * MIN) throw new Stop('아직 시작도 안 한 작전입니다. 안 하기로 했으면 **취소**를 눌러 주세요.');
    const all = [...who(op, 'in'), ...who(op, 'wait'), ...who(op, 'maybe')].slice(0, 25);
    for (const s of op.seen) if (!all.some((x) => x.id === s) && all.length < 25) all.push({ id: s, c: 'rifle', s: 'seen' });
    await Promise.race([i.guild.members.fetch({ user: all.map((x) => x.id) }).catch(() => {}), sleep(1500)]);
    const label = (x) => clip(i.guild.members.cache.get(x.id)?.displayName ?? v.data.people[x.id]?.rb?.name ?? x.id, 100);
    const came = (x) => (op.seen.length ? op.seen.includes(x.id) : x.s === 'in');
    return i.showModal(form(`op.end2:${id}`, `작전 ${op.no}호 결과 보고`,
      field('결과', choose('r', Object.entries(RESULT).map(([value, l]) => ({ label: l, value })), { hint: '고르기' })),
      all.length > 0 && field('나온 사람', choose('came', all.map((x) => ({ label: label(x), value: x.id, description: x.s === 'seen' ? '신청은 안 했지만 음성방에 있었음' : [x.t && teamName(x.t), classOf(x.c).name].filter(Boolean).join(', '), default: came(x) })), { need: false, min: 0, max: all.length }), op.seen.length ? '음성방에 들어왔던 사람을 미리 골라 두었습니다' : '안 온 사람만 빼 주세요'),
      all.length > 0 && field('MVP', choose('mvp', all.map((x) => ({ label: label(x), value: x.id })), { need: false, max: Math.min(3, all.length) }), '세 명까지. 없으면 비워 두세요'),
      field('총평', input('memo', { long: true, need: false, max: 700 }))));
  });
  bot.part('op.end2', async (i, v, id) => {
    const op = alive(mine(i, v, id)); await hold(i); alive(op); const { data: db } = v; const f = i.fields; // 그사이 다른 사람이 보고했을 수도 있다
    const pick = (k) => (f.fields.has(k) ? [...f.getStringSelectValues(k)] : []);
    const came = pick('came'); const mvp = pick('mvp').filter((x) => came.includes(x));
    const gone = who(op, 'in').map((x) => x.id).filter((x) => !came.includes(x));
    op.result = { r: pick('r')[0], came, mvp, gone, memo: f.getTextInputValue('memo').trim(), by: i.user.id, at: Date.now() };
    op.state = 'done'; v.touch();
    await swap(i, info(`작전 ${op.no}호를 정리하고 있습니다.`));

    for (const u of came) { const p = person(db, u); p.ops++; const c = op.who[u]?.c ?? 'rifle'; p.cls[c] = (p.cls[c] ?? 0) + 1; if (mvp.includes(u)) p.mvp++; }
    for (const u of gone) person(db, u).miss++;
    person(db, op.host).host++;
    const res = op.result; const groups = squads(i.guild, db, op, came)?.filter((s) => s.ids.length); const board2 = i.guild.channels.cache.get(op.ch);
    await board2?.send(msg(box({ win: TINT.good, half: TINT.warn, lose: TINT.bad }[res.r],
      text(`### 작전 ${op.no}호 ${RESULT[res.r]}`, `[${plain(op.name)}](${jump(i.guild, op)}), ${modeOf(op.mode).name}${op.place ? `, ${plain(op.place)}` : ''}`),
      res.memo && text(quote(res.memo)), line(),
      text(`**출석 ${came.length}명**${came.length && !groups ? `  ${pings(came)}` : ''}`, groups?.map(({ t, ids }) => `${teamTag(t?.key)} ${ids.length}명  ${pings(ids)}`), mvp.length > 0 && `**MVP**  ${pings(mvp)}`, gone.length > 0 && `**안 옴 ${gone.length}명**  ${pings(gone)}`),
      text(`-# 공적: 출석 +${MERIT.attend}, 담당 +${MERIT.host}, MVP +${MERIT.mvp}, 말없이 안 오면 ${MERIT.noshow}. 보고 ${plain(i.member.displayName)}`)))).catch((e) => log.warn('결과 보고', e.message));
    await paint(i.guild, op);
    const why = `작전 ${op.no}호`; const up = [];
    for (const u of new Set([...came, op.host])) await addMerit(bot, v, i.guild, u, (came.includes(u) ? MERIT.attend : 0) + (u === op.host ? MERIT.host : 0) + (mvp.includes(u) ? MERIT.mvp : 0), why, up);
    for (const u of gone) await addMerit(bot, v, i.guild, u, MERIT.noshow, `${why} 불참`);
    await postPromotions(v, i.guild, up, `${why} 결과에 따름`);
    await dropVoice(i.guild, op);
    await swap(i, ok(`작전 ${op.no}호 보고를 올렸습니다. 출석 ${came.length}명에게 공적을 줬습니다.`));
  });

  // ── 음성방 ──
  async function openVoice(guild, v, op) {
    if (!v.data.cfg.on.voice || op.voice) return;
    const cat = guild.channels.cache.get(v.data.cfg.ch.cat);
    const c = await guild.channels.create({ name: clip(`${op.no}호 ${op.name}`, 95), type: ChannelType.GuildVoice, parent: cat?.id, permissionOverwrites: cat ? [...cat.permissionOverwrites.cache.values()] : undefined, reason: '작전 음성방. 끝나면 지웁니다' })
      .catch((e) => { log.warn('음성방', e.message); return null; });
    if (c) { op.voice = c.id; v.touch(); }
  }
  async function dropVoice(guild, op) {
    const c = guild.channels.cache.get(op.voice);
    if (!c) { op.voice = null; return; }
    if (c.members.size) return; // 아직 이야기 중이면 다 나간 뒤에 지운다
    op.voice = null; await c.delete('작전 끝').catch((e) => log.warn('음성방 삭제', e.message));
  }
  bot.on('voiceStateUpdate', async (a, b) => {
    const v = bot.store.of(b.guild.id);
    for (const op of Object.values(v.data.ops)) {
      if (!op.voice) continue;
      if (b.channelId === op.voice && !b.member?.user.bot && op.state !== 'done' && !op.seen.includes(b.id)) { op.seen.push(b.id); v.touch(); }
      if (a.channelId === op.voice && b.channelId !== op.voice && (op.state === 'done' || op.state === 'off')) { await dropVoice(b.guild, op); v.touch(); }
    }
  });

  // ── 시계 ──
  async function tick() {
    const now = Date.now();
    for (const v of bot.store.list()) {
      const { guild } = v;
      for (const op of Object.values(v.data.ops)) {
        const left = op.at - now;
        if (op.state === 'open' && !op.f30 && left <= 30 * MIN) {
          op.f30 = true; v.touch();
          if (left < 3 * MIN) continue; // 방금 급하게 올린 작전은 시작 호출만 한다
          await openVoice(guild, v, op); await paint(guild, op);
          const l = [...who(op, 'in'), ...who(op, 'maybe')];
          await tellThread(guild, op, [l.length && text(pings(l)), box(TINT.main, text(`**${span(left)} 뒤에 시작합니다**`, `참가 ${who(op, 'in').length}/${op.cap}명${op.voice ? `, 음성방 <#${op.voice}>` : ''}`, !op.url && `<@${op.host}> 서버 링크가 아직 없습니다. **관리 → 내용 고치기**에서 넣어 주세요.`))], [...l.map((x) => x.id), ...(op.url ? [] : [op.host])]);
        } else if (op.state === 'open' && left <= 0) {
          op.state = 'live'; v.touch(1500);
          await openVoice(guild, v, op); await paint(guild, op);
          const l = who(op, 'in');
          if (-left < 20 * MIN) await tellThread(guild, op, [l.length && text(pings(l)), box(TINT.live, text(`**작전 시작**`, op.url ? '작전 글에서 **서버 입장**을 누르세요.' : '서버 링크는 담당자가 올리면 작전 글에서 열립니다.', op.voice && `음성방 <#${op.voice}>`))], l.map((x) => x.id));
        } else if (op.state === 'live' && !op.nag && -left > 2.5 * HOUR) {
          op.nag = true; v.touch();
          await tellThread(guild, op, [text(`<@${op.host}>`), box(TINT.warn, text('작전이 끝났으면 결과를 보고해 주세요. 보고해야 출석과 공적이 기록됩니다.'), row(btn(`op.end:${op.id}`, '결과 보고', GREEN)))], [op.host]);
        } else if (op.state === 'live' && -left > 24 * HOUR) {
          op.state = 'done'; v.touch(); await paint(guild, op); await dropVoice(guild, op);
        } else if ((op.state === 'done' || op.state === 'off') && op.voice) {
          await dropVoice(guild, op); if (!op.voice) v.touch();
        }
        if ((op.state === 'done' || op.state === 'off') && -left > 60 * 24 * HOUR) { delete v.data.ops[op.id]; v.touch(); }
      }
    }
  }
  bot.every(20e3, tick);
  bot.onStart(tick);
  bot.opsTick = tick;
};
