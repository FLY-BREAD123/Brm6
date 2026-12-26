// 역할팀. 서버에 있는 팀 역할이 곧 소속이다. 봇은 누가 그 역할을 갖고 있는지 읽고, 배정할 때는 그 역할을 바꿔 준다.
import { TEAMS, teamOf } from '../config.js';
import { em } from '../core/emoji.js';
import { log } from './util.js';

// [Team Alpha] 든 team alpha 든 꾸민 글꼴이든 같은 이름으로 본다.
const bare = (s) => String(s).normalize('NFKC').toLowerCase().replace(/[^a-z0-9가-힣]/g, '');

function byName(guild, t) {
  const want = [t.role, t.name].map(bare); const all = [...guild.roles.cache.values()].filter((r) => !r.managed && r.id !== guild.id);
  const same = all.find((r) => want.includes(bare(r.name))); if (same) return same;
  const near = all.filter((r) => want.some((w) => bare(r.name).includes(w)));
  return near.length === 1 ? near[0] : null; // 비슷한 게 여럿이면 넘겨짚지 않는다. /설정 에서 고르면 된다
}

/** 이 서버에 있는 팀들. r 이 디스코드 역할이다. */
export function teamsOf(guild, db) {
  const set = db.cfg.team;
  return TEAMS.map((t) => {
    if (set[t.key] === null) return null; // 설정에서 비워 둔 팀
    const r = guild.roles.cache.get(set[t.key]) ?? byName(guild, t);
    if (!r) return null;
    set[t.key] = r.id; // 한 번 찾으면 역할 이름을 바꿔도 계속 알아본다
    return { ...t, r };
  }).filter(Boolean);
}

/** 이 사람이 있는 팀. 팀 역할이 둘이면 기록에 적힌 쪽을 먼저 본다. */
export function heldTeam(member, db) {
  const l = teamsOf(member.guild, db).filter((t) => member.roles.cache.has(t.r.id));
  return (l.find((t) => t.key === db.people[member.id]?.team) ?? l[0])?.key ?? null;
}
/** 번호만 알 때. 서버에 있으면 지금 역할로, 모르면 마지막 기록으로 */
export function teamById(guild, db, id) {
  const m = guild.members.cache.get(id);
  return m && !m.partial ? heldTeam(m, db) : db.people[id]?.team ?? null;
}

export const teamName = (key) => teamOf(key)?.name ?? '소속 없음';
export const teamTag = (key) => (key ? `${em(`t_${key}`)} ${teamName(key)}`.trim() : '소속 없음');

/** 봇이 줄 수 없는 팀 역할이 있으면 어떻게 고치는지 알려 준다. */
export function tooHigh(guild, teams) {
  const l = teams.filter((t) => !t.r.editable); if (!l.length) return null;
  const me = guild.members.me.roles.botRole;
  return `봇 역할이 ${l.map((t) => `<@&${t.r.id}>`).join(', ')}보다 아래에 있어서 봇이 이 역할을 주거나 뺄 수 없습니다. 서버 설정 → 역할에서 ${me ? `<@&${me.id}>` : '봇 역할'}을 그 위로 끌어 올려 주세요.`;
}

// 디스코드는 처음에 사람 목록을 다 주지 않는다. 팀별 명단을 보려면 한 번은 전부 받아 와야 한다. 그다음은 바뀔 때마다 알려 준다.
const seen = new WeakMap();
export function everyone(guild) {
  if (!seen.has(guild)) {
    const job = (async () => { let after; for (let n = 0; n < 30; n++) { const l = await guild.members.list({ limit: 1000, after }); if (l.size < 1000) return; after = l.lastKey(); } })();
    seen.set(guild, job); job.catch((e) => { seen.delete(guild); log.warn('사람 목록', e.message); });
  }
  return seen.get(guild);
}
