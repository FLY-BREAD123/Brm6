// 대원 기록과 계급. 여러 기능이 같이 쓴다.
import { RANKS, rankAt, rankOf } from '../config.js';
import { em } from '../core/emoji.js';
import { headshot, profileUrl } from '../core/roblox.js';
import { TINT } from '../theme.js';
import { box, btn, GREEN, line, msg, row, side, text, thumb } from './ui.js';
import { clip, josa, log, num, plain } from './util.js';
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

/** 계급을 바꾸고 역할, 별명, 인사명령까지 한 번에 처리한다. */
export async function setRank(bot, v, member, key, { by, why, quiet = false } = {}) {
  const { data: db } = v; const { guild } = member; const p = person(db, member.id); const from = p.rank;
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
  try {
    if ([...roles].sort().join() !== before) await member.roles.set([...roles], `상황실: ${key ? rankName(guild, db, key) : '전역'}${why ? ` (${why})` : ''}`);
  } catch (e) { p.rank = from; p.log.shift(); v.touch(); throw e; }
  const warn = await fixNick(member, v).catch((e) => { log.warn('별명', e.message); return '별명은 못 바꿨습니다.'; });
  if (!quiet) await postOrder(v, member, { from, to: key, by, why }).catch((e) => log.warn('인사명령', e.message));
  return { from, to: key, up, warn };
}

/** 인사명령 번호는 해마다 1호부터 다시 센다. */
export function orderNo(db) {
  const y = year() % 100;
  if (db.seq.orderYear !== y) { db.seq.orderYear = y; db.seq.order = 0; }
  db.seq.order += 1;
  return `${y}-${String(db.seq.order).padStart(3, '0')}`;
}

async function postOrder(v, member, { from, to, by, why }) {
  const { data: db } = v; const { guild } = member;
  const ch = guild.channels.cache.get(db.cfg.ch.orders);
  if (!ch) return;
  const p = person(db, member.id); const up = rankAt(to) > rankAt(from);
  const first = rankOf(to)?.tier === 'e' ? '입대' : '임관'; // 부사관과 장교는 입대가 아니라 임관이다
  const act = !to ? '전역' : !from ? first : up ? '진급' : '강등';
  const face = p.rb ? await headshot(p.rb.id, 150) : null;
  const as = (key) => `${em(`r_${key}`)} ${josa(rankName(guild, db, key), '으로/로')}`.trim();
  const body = !to ? `${as(from)} 복무를 마쳤습니다.` : !from ? `${as(to)} ${first}했습니다.` : `${rankTag(guild, db, from)} → **${rankTag(guild, db, to)}**`;
  await ch.send(msg(box(!to || (from && !up) ? TINT.mute : TINT.main,
    side([
      `### ${act} 명령 ${orderNo(db)}호`,
      `<@${member.id}>${p.rb && !db.cfg.on.nick ? `  [@${p.rb.name}](${profileUrl(p.rb.id)})` : ''}`,
      body,
      why && `사유: ${plain(why)}`,
    ], face && thumb(face, p.rb?.name)),
    text(`-# ${T(Date.now(), 'D')}, 발령 ${plain(by ?? '상황실')}`)), { users: [member.id] }));
  v.touch();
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
