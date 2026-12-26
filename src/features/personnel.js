// 인사 — 복무기록, 계급, 팀, 공적, 훈장, 전역, 순위
import { MEDALS, RANKS, TEAMS, medalOf, rankAt } from '../config.js';
import { TINT } from '../theme.js';
import { em } from '../core/emoji.js';
import { headshot, profileUrl } from '../core/roblox.js';
import { serviceCard } from '../cards/studio.js';
import { Stop, josa, num, plain, sleep } from '../lib/util.js';
import { T, ymd } from '../lib/time.js';
import { cantTouch, hold, isAdmin, isStaff, say, swap, think } from '../lib/act.js';
import { addMerit, jot, orderNo, person, rankName, rankTag, setRank, setTeam } from '../lib/people.js';
import { everyone, teamById, teamName, teamTag, teamsOf } from '../lib/teams.js';
import { box, info, line, link, msg, ok, picture, row, text } from '../lib/ui.js';

const WHO = (must = true) => ({ type: 6, name: '대원', description: must ? '누구' : '비우면 내 기록', required: must });
const WHY = (must) => ({ type: 3, name: '사유', description: must ? '인사명령에 그대로 나갑니다' : '적으면 인사명령에 같이 나갑니다', required: must, max_length: 200 });

const blank = (p) => !p || (!p.rank && !p.rb && !p.ops && !p.merit);

async function sheet(guild, v, user, { warns = false } = {}) {
  const { data: db } = v; const p = db.people[user.id];
  if (blank(p)) return null;
  const all = p.ops + p.miss; const [y, m, d] = ymd().split('-').map(Number); const team = teamById(guild, db, user.id);
  return {
    attachment: await serviceCard({
      guild: guild.name, issued: `${y}년 ${m}월 ${d}일`, face: p.rb ? await headshot(p.rb.id) : null, name: p.rb?.name ?? user.displayName, serial: p.sn ?? '-', team: teamsOf(guild, db).length ? (team ? teamName(team) : '-') : null,
      since: p.since ? ymd(p.since) : null, days: p.since ? `${num(Math.floor((Date.now() - p.since) / 86400e3) + 1)}일` : null, ops: p.ops, rate: all ? `${Math.round((100 * p.ops) / all)}%` : null,
      merit: p.merit, cls: p.cls, host: p.host, mvp: p.mvp, medals: p.medals, rank: p.rank, rankName: rankName(guild, db, p.rank), warns: warns ? (db.warns[user.id] ?? []).filter((w) => !w.off).length : 0,
    }), name: 'record.webp',
  };
}

export default (bot) => {
  const show = async (i, v, user, secret) => {
    const p = v.data.people[user.id];
    if (blank(p)) throw new Stop(user.id === i.user.id ? '아직 기록이 없습니다. 신원확인과 입대 신청을 먼저 해 주세요.' : '아직 기록이 없는 사람입니다.');
    await think(i, !secret); const staff = isStaff(i.member, v.data); const file = await sheet(i.guild, v, user, { warns: secret && staff });
    return say(i, box(TINT.main, picture('attachment://record.webp', `${user.displayName} 복무기록`),
      secret && staff && p.log.length > 0 && text('**최근 기록**', p.log.slice(0, 8).map((l) => `${T(l.at, 'd')} ${l.kind}  ${plain(l.memo)}`)),
      p.rb && row(link(profileUrl(p.rb.id), '로블록스 프로필'))), { files: [file], eph: secret });
  };
  bot.command({ name: '복무기록', description: '계급, 공적, 작전 기록을 카드로 봅니다', options: [WHO(false)], run: (i, v) => show(i, v, i.options.getUser('대원') ?? i.user, false) });
  bot.command({ name: '복무기록 보기', type: 2, run: (i, v) => show(i, v, i.targetUser, true) });

  const target = async (i, v) => {
    const m = i.options.getMember('대원');
    if (!m?.roles) throw new Stop('서버에 없는 사람입니다.');
    if (m.user.bot) throw new Stop('봇에게는 할 수 없습니다.');
    const bad = cantTouch(i.member, m, v.data, { self: isAdmin(i.member) }); if (bad) throw new Stop(bad); // 서버 주인도 계급은 있어야 한다
    return m;
  };

  bot.command({
    name: '계급', description: '계급을 바꿉니다. 역할, 별명, 인사명령까지 같이 처리합니다', staff: true,
    options: [WHO(), { type: 3, name: '계급', description: '새 계급', required: true, autocomplete: true }, WHY(false)],
    complete: (i, v) => { const q = i.options.getFocused().trim(); return RANKS.map((r) => ({ name: rankName(i.guild, v.data, r.key), value: r.key })).filter((r) => r.name.includes(q)); },
    run: async (i, v) => {
      await think(i); const m = await target(i, v); const raw = i.options.getString('계급');
      const key = RANKS.find((r) => r.key === raw || rankName(i.guild, v.data, r.key) === raw)?.key;
      if (!key) throw new Stop('없는 계급입니다. 목록에서 골라 주세요.');
      if (v.data.people[m.id]?.rank === key) throw new Stop(`이미 ${rankName(i.guild, v.data, key)}입니다.`);
      const r = await setRank(bot, v, m, key, { by: i.member.displayName, why: i.options.getString('사유') });
      return say(i, ok(`<@${m.id}>  ${rankTag(i.guild, v.data, r.from)} → **${rankTag(i.guild, v.data, key)}**`, r.warn && `-# ${r.warn}`));
    },
  });
  // ── 팀 ──
  const NONE = 'none';
  bot.command({
    name: '팀', description: '팀별 인원을 보거나 대원을 팀에 넣습니다',
    options: [
      { type: 1, name: '현황', description: '팀마다 맡은 일과 인원을 봅니다', options: [{ type: 3, name: '팀', description: '고르면 그 팀 사람을 전부 봅니다', choices: TEAMS.map((t) => ({ name: t.name, value: t.key })) }] },
      { type: 1, name: '배정', description: '대원을 팀에 넣거나 다른 팀으로 옮깁니다 (지휘부)', options: [WHO(), { type: 3, name: '팀', description: '옮기면 원래 팀 역할은 빠집니다', required: true, choices: [...TEAMS.map((t) => ({ name: `${t.name}. ${t.duty}`, value: t.key })), { name: '팀에서 빼기', value: NONE }] }, WHY(false)] },
    ],
    run: async (i, v) => {
      const { data: db } = v; const teams = teamsOf(i.guild, db); const pick = i.options.getString('팀');
      const lost = (k) => new Stop(`이 서버에서 ${teamName(k)} 역할을 못 찾았습니다. 서버 관리자가 \`/설정\` → **채널이나 역할 바꾸기**에서 어느 역할인지 골라 주면 됩니다.`);
      if (i.options.getSubcommand() === '배정') {
        if (!isStaff(i.member, db)) throw new Stop('지휘부만 쓸 수 있습니다.');
        const m = i.options.getMember('대원'); const key = pick === NONE ? null : pick;
        if (!m?.roles) throw new Stop('서버에 없는 사람입니다.');
        if (m.user.bot) throw new Stop('봇에게는 할 수 없습니다.');
        if (key && !teams.some((t) => t.key === key)) throw lost(key);
        await think(i); const r = await setTeam(bot, v, m, key, { by: i.member.displayName, why: i.options.getString('사유') });
        return say(i, ok(key ? `<@${m.id}>  ${r.from ? `${teamTag(r.from)} → ` : ''}**${teamTag(key)}**` : `<@${m.id}> ${teamTag(r.from)}에서 뺐습니다.`));
      }
      if (!teams.length) throw new Stop('이 서버에서 팀 역할을 못 찾았습니다. 서버 관리자가 `/설치`를 하거나 `/설정`에서 팀 역할을 골라 주면 됩니다.');
      if (pick && !teams.some((t) => t.key === pick)) throw lost(pick);
      await think(i, true); await Promise.race([everyone(i.guild).catch(() => {}), sleep(8000)]);
      const all = [...i.guild.members.cache.values()].filter((m) => !m.user.bot).sort((a, b) => rankAt(db.people[b.id]?.rank) - rankAt(db.people[a.id]?.rank) || a.displayName.localeCompare(b.displayName, 'ko'));
      const show = pick ? teams.filter((t) => t.key === pick) : teams; const max = pick ? 140 : Math.floor(100 / show.length); // 디스코드 메시지 한 통은 4000자까지
      const names = (l) => (l.length ? l.slice(0, max).map((m) => `<@${m.id}>`).join(' ') + (l.length > max ? ` 외 ${l.length - max}명` : '') : '-# 아직 없음');
      const loose = pick ? [] : all.filter((m) => db.people[m.id]?.rank && !teams.some((t) => m.roles.cache.has(t.r.id)));
      return say(i, box(TINT.main,
        text(pick ? `### ${teamName(pick)}` : '### 팀 편성'),
        show.map((t, n) => { const l = all.filter((m) => m.roles.cache.has(t.r.id)); return [n > 0 && line(), text(`${em(`t_${t.key}`)} **${t.name}** <@&${t.r.id}>  **${l.length}명**`, `-# ${t.duty}`, names(l))]; }),
        loose.length > 0 && line(), loose.length > 0 && text(`**소속 없는 대원 ${loose.length}명**`, names(loose))), { eph: false });
    },
  });
  bot.command({
    name: '전역', description: '계급, 팀, 대원 역할을 뺍니다. 기록은 남습니다', staff: true, options: [WHO(), WHY(false)],
    run: async (i, v) => {
      await think(i); const m = await target(i, v);
      if (!v.data.people[m.id]?.rank) throw new Stop('계급이 없는 사람입니다.');
      const r = await setRank(bot, v, m, null, { by: i.member.displayName, why: i.options.getString('사유') });
      return say(i, ok(`<@${m.id}> 전역 처리했습니다. 다시 받으려면 \`/계급\`으로 계급을 주면 됩니다.`, r.warn && `-# ${r.warn}`));
    },
  });
  bot.command({
    name: '공적', description: '공적을 주거나 깎습니다', staff: true,
    options: [WHO(), { type: 4, name: '점수', description: '깎을 때는 -를 붙입니다', required: true, min_value: -500, max_value: 500 }, { ...WHY(true), description: '기록에 남습니다' }],
    run: async (i, v) => {
      await think(i); const m = await target(i, v); const n = i.options.getInteger('점수');
      if (!n) throw new Stop('0점은 줄 수 없습니다.');
      const before = person(v.data, m.id).rank;
      await addMerit(bot, v, i.guild, m.id, n, `${i.options.getString('사유')} (${i.member.displayName})`);
      const p = person(v.data, m.id);
      return say(i, ok(`<@${m.id}> 공적 ${n > 0 ? '+' : ''}${n}점. 이제 **${num(p.merit)}점**입니다.`, p.rank !== before && `${em(`r_${p.rank}`)} ${josa(rankName(i.guild, v.data, p.rank), '으로/로')} 진급했습니다.`));
    },
  });
  bot.command({
    name: '훈장', description: '훈장을 줍니다', staff: true,
    options: [WHO(), { type: 3, name: '훈장', description: '무엇을', required: true, choices: MEDALS.map((m) => ({ name: `${m.name}. ${m.desc}`, value: m.key })) }, WHY(true)],
    run: async (i, v) => {
      await think(i); const m = await target(i, v); const { data: db } = v; const k = i.options.getString('훈장'); const why = i.options.getString('사유');
      const p = person(db, m.id); p.medals.push({ k, at: Date.now(), by: i.user.id, why }); jot(p, '훈장', `${medalOf(k).name}: ${why}`); v.touch();
      const ch = i.guild.channels.cache.get(db.cfg.ch.orders); const file = await sheet(i.guild, v, m.user);
      if (ch) {
        await ch.send(msg(box(TINT.main, text(`### 훈장 수여 명령 ${orderNo(db)}호`, `<@${m.id}>에게 **${medalOf(k).name}**을 수여합니다.`, `사유: ${plain(why)}`), file && picture('attachment://record.webp', '복무기록'), text(`-# ${T(Date.now(), 'D')}, 발령 ${plain(i.member.displayName)}`)), { users: [m.id], files: file ? [file] : undefined }));
      }
      return say(i, ok(`<@${m.id}>에게 ${medalOf(k).name}을 줬습니다.`));
    },
  });
  bot.command({
    name: '순위', description: '우리 부대 순위', options: [{ type: 3, name: '기준', description: '비우면 공적', choices: [{ name: '공적', value: 'merit' }, { name: '작전 출석', value: 'ops' }, { name: 'MVP', value: 'mvp' }] }],
    run: async (i, v) => {
      const by = i.options.getString('기준') ?? 'merit'; const unit = { merit: '점', ops: '회', mvp: '회' }[by];
      const l = Object.entries(v.data.people).filter(([, p]) => p.rank && p[by] > 0).sort((a, b) => b[1][by] - a[1][by] || rankAt(b[1].rank) - rankAt(a[1].rank));
      if (!l.length) throw new Stop('아직 기록이 없습니다. 작전 결과를 보고하면 여기에 쌓입니다.');
      const put = ([id, p], n) => `**${n + 1}**  ${em(`r_${p.rank}`)} <@${id}>  ${num(p[by])}${unit}`; const me = l.findIndex(([id]) => id === i.user.id);
      return say(i, box(TINT.main, text(`### ${{ merit: '공적', ops: '작전 출석', mvp: 'MVP' }[by]} 순위`), text(l.slice(0, 15).map(put)), me >= 15 && line(), me >= 15 && text(put(l[me], me))), { eph: false });
    },
  });

  // 진급 심사 버튼
  bot.part('rise.ok', async (i, v, id, key) => {
    await hold(i); const m = await i.guild.members.fetch(id).catch(() => null); const p = v.data.people[id];
    if (!m || !p?.rank || rankAt(p.rank) >= rankAt(key)) return swap(i, info(`<@${id}> 진급은 이미 처리됐거나 서버에 없는 사람입니다.`));
    const bad = cantTouch(i.member, m, v.data); if (bad) throw new Stop(bad);
    const r = await setRank(bot, v, m, key, { by: i.member.displayName, why: `공적 ${num(p.merit)}점` });
    return swap(i, box(TINT.good, text(`<@${id}>  ${rankTag(i.guild, v.data, r.from)} → **${rankTag(i.guild, v.data, key)}** 진급`, `-# ${plain(i.member.displayName)}, ${T(Date.now())}`)));
  }, { staff: true });
  bot.part('rise.no', async (i, v, id, key) => { await hold(i); return swap(i, box(TINT.mute, text(`<@${id}> ${rankName(i.guild, v.data, key)} 진급 보류`, `-# ${plain(i.member.displayName)}, ${T(Date.now())}. 올리려면 \`/계급\`을 쓰면 됩니다.`))); }, { staff: true });
};
