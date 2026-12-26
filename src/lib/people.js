// 대원 기록과 계급. 여러 기능이 같이 쓴다.
import { RANKS, rankAt, rankOf, teamOf } from '../config.js';
import { em } from '../core/emoji.js';
import { headshot, profileUrl } from '../core/roblox.js';
import { TINT } from '../theme.js';
import { box, btn, GREEN, line, msg, row, side, text, thumb } from './ui.js';
import { Stop, clip, josa, log, num, plain } from './util.js';
import { heldTeam, teamName, teamTag, teamsOf, tooHigh } from './teams.js';
import { T, year } from './time.js';

export function person(db, id) {
  return (db.people[id] ??= { rb: null, rank: null, since: null, merit: 0, ops: 0, miss: 0, host: 0, mvp: 0, cls: {}, medals: [], log: [] });
}
export function jot(p, kind, memo) {
  p.log.unshift({ at: Date.now(), kind, memo });
  p.log.length = Math.min(p.log.length, 30);
}

/** 역할 이름을 바꾸면 계급 이름도 그대로 따라간다. */
export const rankName = (guild, db, key) => (key ? guild.roles.cache.get(db.cfg.rank[key])?.name ?? rankOf(key)?.name ?? '?' : '계급 없음');
export const rankTag = (guild, db, key) => (key ? `${em(`r_${key}`)} ${rankName(guild, db, key)}`.trim() : '계급 없음');

export function heldRank(member, db) {
  for (let i = RANKS.length - 1; i >= 0; i--) { const r = db.cfg.rank[RANKS[i].key]; if (r && member.roles.cache.has(r)) return RANKS[i].key; }
  return null;
}
/** 공적으로 올라갈 수 있는 다음 계급 */
export function nextRank(p) {
  if (!p.rank) return null;
  const n = RANKS[rankAt(p.rank) + 1];
  return n && n.need != null ? n : null;
}

export async function fixNick(member, v) {
  const { data: db } = v; const p = db.people[member.id];
  if (!db.cfg.on.nick || !p || (!p.rank && !p.rb)) return null;
  const base = p.rb?.name ?? (member.nickname ?? member.user.displayName).replace(/^\[[^\]]{1,10}\]\s*/, '');
  const want = clip(p.rank ? `[${rankName(member.guild, db, p.rank)}] ${base}` : base, 32);
  if (member.nickname === want || (!member.nickname && member.user.displayName === want)) return null;
  if (!member.manageable) return member.id === member.guild.ownerId ? '서버 주인의 별명은 봇이 못 바꿉니다.' : '봇보다 역할이 높아서 별명은 못 바꿨습니다.';
  await member.setNickname(want, '상황실: 계급·로블록스 아이디 표시');
  return null;
}

// 가질 역할 목록에서 팀 역할을 key 하나로 바꾼다. 봇이 못 건드리는 팀 역할이 끼면 그대로 두고 이유를 돌려준다.
function swapTeam(member, db, roles, key) {
  const all = teamsOf(member.guild, db); const to = all.find((t) => t.key === key); const out = all.filter((t) => t !== to && roles.has(t.r.id));
  if (key && !to) return `${teamName(key)} 역할이 이 서버에 없어서 팀은 못 정했습니다.`;
  const bad = tooHigh(member.guild, to && !roles.has(to.r.id) ? [...out, to] : out);
  if (bad) return bad;
  for (const t of out) roles.delete(t.r.id);
  if (to) roles.add(to.r.id);
  return null;
}

/** 계급을 바꾸고 역할, 별명, 인사명령까지 한 번에 처리한다. team 을 주면 그 팀에 같이 넣는다. */
export async function setRank(bot, v, member, key, { by, why, quiet = false, team = null } = {}) {
  const { data: db } = v; const { guild } = member; const p = person(db, member.id); const from = p.rank; const oldTeam = p.team ?? null; const had = heldTeam(member, db);
  if (key && !guild.roles.cache.has(db.cfg.rank[key])) {
    const same = guild.roles.cache.find((r) => r.name === rankOf(key).name && r.editable);
    const { name, color } = rankOf(key);
    db.cfg.rank[key] = (same ?? (await guild.roles.create({ name, colors: { primaryColor: color }, hoist: true, permissions: [], reason: '상황실: 지워진 계급 역할 다시 만들기' }))).id;
  }
  // 기록을 먼저 바꿔 둬야 역할 변경 알림이 왔을 때 또 처리하지 않는다.
  p.rank = key; p.asked = null;
  if (key && !p.since) p.since = Date.now();
  if (key && !p.sn) p.sn = `${year() % 100}-${String((db.seq.sn = (db.seq.sn ?? 0) + 1)).padStart(5, '0')}`;
  if (!key) p.since = null;
  const up = rankAt(key) > rankAt(from);
  jot(p, key ? (from ? (up ? '진급' : '강등') : '입대') : '전역', `${rankName(guild, db, from)} → ${rankName(guild, db, key)}${why ? `, ${why}` : ''}`);
  v.touch();

  const ranks = new Set(Object.values(db.cfg.rank)); const roles = new Set(member.roles.cache.keys());
  roles.delete(guild.id);
  const before = [...roles].sort().join();
  for (const id of ranks) roles.delete(id);
  if (key && guild.roles.cache.has(db.cfg.rank[key])) roles.add(db.cfg.rank[key]);
  const crew = db.cfg.role.member;
  if (crew && guild.roles.cache.has(crew)) key ? roles.add(crew) : roles.delete(crew);
  const stuck = team || !key ? swapTeam(member, db, roles, key ? team : null) : null; // 전역하면 팀에서도 뺀다
  if ((team || !key) && !stuck) p.team = key ? team : null;
  try {
    if ([...roles].sort().join() !== before) await member.roles.set([...roles], `상황실: ${key ? rankName(guild, db, key) : '전역'}${why ? ` (${why})` : ''}`);
  } catch (e) { p.rank = from; p.team = oldTeam; p.log.shift(); v.touch(); throw e; }
  const nick = await fixNick(member, v).catch((e) => { log.warn('별명', e.message); return '별명은 못 바꿨습니다.'; });
  if (!quiet) await postOrder(v, member, { from, to: key, by, why, team: stuck ? null : team }).catch((e) => log.warn('인사명령', e.message));
  const now = teamsOf(guild, db).find((t) => roles.has(t.r.id))?.key ?? null;
  if (now !== had) { jot(p, '소속', `${teamName(had)} → ${teamName(now)}`); v.touch(); await bot.teamMoved?.(guild, v, member.id, now); }
  return { from, to: key, up, team: now, warn: [nick, stuck].filter(Boolean).join('\n') || null };
}

/** 팀을 옮긴다. 봇으로 옮기면 한 사람은 한 팀에만 있게 된다. */
export async function setTeam(bot, v, member, key, { by, why } = {}) {
  const { data: db } = v; const { guild } = member; const p = person(db, member.id); const was = p.team ?? null;
  const held = teamsOf(guild, db).filter((t) => member.roles.cache.has(t.r.id)).map((t) => t.key); const from = held.find((k) => k !== key) ?? null;
  if (!from && held.length === (key ? 1 : 0)) throw new Stop(key ? `이미 ${teamName(key)} 소속입니다.` : '소속된 팀이 없는 사람입니다.');
  const roles = new Set(member.roles.cache.keys()); roles.delete(guild.id);
  const stuck = swapTeam(member, db, roles, key); if (stuck) throw new Stop(stuck);
  p.team = key; jot(p, '소속', `${teamName(from)} → ${teamName(key)}${why ? `, ${why}` : ''}`); v.touch();
  try { await member.roles.set([...roles], `상황실: ${teamName(key)}${why ? ` (${why})` : ''}`); } catch (e) { p.team = was; p.log.shift(); v.touch(); throw e; }
  await paper(v, member, {
    act: !key ? '소속 해제' : from ? '전속' : '배치', color: key ? TINT.main : TINT.mute, by, why,
    body: [!key ? `${teamTag(from)}에서 뺐습니다.` : from ? `${teamTag(from)} → **${teamTag(key)}**` : `**${teamTag(key)}**에 배치했습니다.`, key && `맡은 일  ${teamOf(key).duty}`],
  }).catch((e) => log.warn('인사명령', e.message));
  await bot.teamMoved?.(guild, v, member.id, key);
  return { from, to: key };
}

/** 인사명령 번호는 해마다 1호부터 다시 센다. */
export function orderNo(db) {
  const y = year() % 100;
  if (db.seq.orderYear !== y) { db.seq.orderYear = y; db.seq.order = 0; }
  db.seq.order += 1;
  return `${y}-${String(db.seq.order).padStart(3, '0')}`;
}

// 인사명령 한 장
async function paper(v, member, { act, color, body, why, by }) {
  const { data: db } = v; const ch = member.guild.channels.cache.get(db.cfg.ch.orders);
  if (!ch) return;
  const p = person(db, member.id); const face = p.rb ? await headshot(p.rb.id, 150) : null;
  await ch.send(msg(box(color,
    side([`### ${act} 명령 ${orderNo(db)}호`, `<@${member.id}>${p.rb && !db.cfg.on.nick ? `  [@${p.rb.name}](${profileUrl(p.rb.id)})` : ''}`, body, why && `사유: ${plain(why)}`], face && thumb(face, p.rb?.name)),
    text(`-# ${T(Date.now(), 'D')}, 발령 ${plain(by ?? '상황실')}`)), { users: [member.id] }));
  v.touch();
}

async function postOrder(v, member, { from, to, by, why, team }) {
  const { data: db } = v; const { guild } = member; const up = rankAt(to) > rankAt(from);
  const first = rankOf(to)?.tier === 'e' ? '입대' : '임관'; // 부사관과 장교는 입대가 아니라 임관이다
  const act = !to ? '전역' : !from ? first : up ? '진급' : '강등';
  const as = (key) => `${em(`r_${key}`)} ${josa(rankName(guild, db, key), '으로/로')}`.trim();
  const body = !to ? `${as(from)} 복무를 마쳤습니다.` : !from ? `${as(to)} ${first}했습니다.` : `${rankTag(guild, db, from)} → **${rankTag(guild, db, to)}**`;
  await paper(v, member, { act, color: !to || (from && !up) ? TINT.mute : TINT.main, body: [body, team && `소속  ${teamTag(team)}`], why, by });
}

/** 공적을 주거나 깎는다. 진급 기준을 넘으면 병 계급은 바로, 부사관부터는 심사로 올린다. */
export async function addMerit(bot, v, guild, userId, n, why, batch) {
  const p = person(v.data, userId);
  p.merit = Math.max(0, p.merit + n);
  jot(p, '공적', `${n > 0 ? '+' : ''}${n}점${why ? `, ${why}` : ''}`);
  v.touch();
  if (n > 0) await rise(bot, v, guild, userId, batch);
}

async function rise(bot, v, guild, userId, batch) {
  const { data: db } = v; const p = person(db, userId);
  if (!p.rank) return;
  let i = rankAt(p.rank); let to = null; let ask = null;
  while (RANKS[i + 1]?.need != null && p.merit >= RANKS[i + 1].need) {
    const n = RANKS[++i];
    if (n.tier !== 'e' || !db.cfg.on.autoRank) { ask = n; break; }
    to = n;
  }
  if (to) {
    const member = await guild.members.fetch(userId).catch(() => null);
    if (!member) return;
    const r = await setRank(bot, v, member, to.key, { by: '자동 진급', why: `공적 ${num(p.merit)}점`, quiet: !!batch });
    batch?.push({ id: userId, from: r.from, to: r.to });
  }
  if (!ask || p.asked === ask.key) return;
  const ch = guild.channels.cache.get(db.cfg.ch.review);
  if (!ch) return;
  p.asked = ask.key; v.touch();
  await ch.send(msg(box(TINT.warn,
    text('### 진급 심사', `<@${userId}>  ${rankTag(guild, db, p.rank)} → **${rankTag(guild, db, ask.key)}**`, `공적 ${num(p.merit)}점 (기준 ${num(ask.need)}점), 작전 ${p.ops}회`),
    line(), row(btn(`rise.ok:${userId}:${ask.key}`, '진급시키기', GREEN), btn(`rise.no:${userId}:${ask.key}`, '보류')))));
}

/** 작전 한 번에 여럿이 진급하면 명령서 한 장으로 묶는다. */
export async function postPromotions(v, guild, list, why) {
  const { data: db } = v; const ch = guild.channels.cache.get(db.cfg.ch.orders);
  if (!ch || !list.length) return;
  await ch.send(msg(box(TINT.main,
    text(`### 진급 명령 ${orderNo(db)}호`, list.map((x) => `<@${x.id}>  ${rankTag(guild, db, x.from)} → **${rankTag(guild, db, x.to)}**`)),
    text(`-# ${T(Date.now(), 'D')}, ${plain(why)}`)), { users: list.map((x) => x.id) })).catch((e) => log.warn('인사명령', e.message));
  v.touch();
}
