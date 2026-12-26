// 도배와 단체 난입 막기, 그리고 상황일지 기록
import { AuditLogEvent, PermissionFlagsBits as P } from 'discord.js';
import { TINT } from '../theme.js';
import { clip, log, plain, quote } from '../lib/util.js';
import { T, span } from '../lib/time.js';
import { isStaff } from '../lib/act.js';
import { fixNick, heldRank, jot, person, rankName } from '../lib/people.js';
import { everyone, heldTeam, teamName, teamsOf } from '../lib/teams.js';
import { box, line, msg, text } from '../lib/ui.js';

const FLOOD = { n: 7, ms: 5000, same: 4, sameMs: 20e3, mute: 5 * 60e3 };
const RAID = { n: 10, ms: 30e3, close: 3600e3 };

export default (bot) => {
  bot.quiet = new Set(); // 봇이 직접 지운 메시지는 "지워짐" 기록에서 뺀다
  const talk = new Map(); const joins = new Map();

  bot.on('messageCreate', async (m) => {
    if (!m.inGuild() || m.author.bot || !m.member || !bot.store.has(m.guildId)) return;
    const v = bot.store.of(m.guildId);
    if (!v.data.cfg.on.flood || v.data.tickets[m.channelId] || isStaff(m.member, v.data) || m.channel.permissionsFor(m.member)?.has(P.ManageMessages)) return;
    const key = `${m.guildId}.${m.author.id}`; const now = Date.now();
    const list = (talk.get(key) ?? []).filter((x) => now - x.at < FLOOD.sameMs);
    list.push({ at: now, id: m.id, ch: m.channel, s: m.content }); talk.set(key, list);
    if (talk.size > 3000) talk.delete(talk.keys().next().value);
    const fast = list.filter((x) => now - x.at < FLOOD.ms); const same = m.content.length > 1 ? list.filter((x) => x.s === m.content) : [];
    const hit = fast.length >= FLOOD.n ? fast : same.length >= FLOOD.same ? same : null;
    if (!hit) return;
    talk.delete(key);
    await m.member.timeout(FLOOD.mute, '상황실: 도배').catch((e) => log.warn('도배 타임아웃', e.message));
    for (const ch of new Set(hit.map((x) => x.ch))) {
      const ids = hit.filter((x) => x.ch === ch).map((x) => x.id); ids.forEach((id) => bot.quiet.add(id));
      await ch.bulkDelete(ids, true).catch(() => {});
    }
    await m.channel.send(msg(box(TINT.warn, text(`<@${m.author.id}> 도배로 ${span(FLOOD.mute)} 동안 채팅이 막혔습니다.`)))).then((x) => setTimeout(() => { bot.quiet.add(x.id); x.delete().catch(() => {}); }, 15e3).unref()).catch(() => {});
    bot.record(v, TINT.warn, [`### 도배 차단`, `<@${m.author.id}> (${plain(m.author.username)}), <#${m.channelId}>에서 메시지 ${hit.length}개를 지우고 ${span(FLOOD.mute)} 타임아웃`], m.content ? { more: [line(), text(quote(clip(m.content, 400)))] } : {});
  });

  bot.on('guildMemberAdd', async (m) => {
    const v = bot.store.of(m.guild.id); const { data: db } = v; const now = Date.now();
    const age = now - m.user.createdTimestamp; const p = db.people[m.id];
    bot.record(v, TINT.mute, [`**입장**  <@${m.id}> (${plain(m.user.username)}), ${m.guild.memberCount}번째`, `-# 디스코드 가입 ${T(m.user.createdTimestamp, 'D')}${age < 7 * 86400e3 ? `, **만든 지 ${span(age)}밖에 안 된 계정**` : ''}${p?.rank ? `, 나가기 전 계급 ${rankName(m.guild, db, p.rank)}` : ''}${p?.team ? `, 소속 ${teamName(p.team)}` : ''}`]);
    if (m.user.bot) return;

    // 나갔다가 돌아온 사람은 신원확인, 계급, 팀을 되돌려 준다.
    if (p?.rb || p?.rank || p?.team) {
      const team = teamsOf(m.guild, db).find((t) => t.key === p.team && t.r.editable)?.r.id;
      const back = [p.rb && db.cfg.role.verified, p.rank && db.cfg.rank[p.rank], p.rank && db.cfg.role.member, team].filter((id) => id && m.guild.roles.cache.has(id));
      if (back.length) await m.roles.add(back, '상황실: 돌아온 대원').catch((e) => log.warn('복귀 역할', e.message));
      await fixNick(m, v).catch(() => {});
    } else {
      const ch = m.guild.channels.cache.get(db.cfg.ch.welcome); const { gate } = db.cfg.ch;
      if (ch) await ch.send(msg(text(`<@${m.id}> 어서 오세요.${gate ? ` 신원확인과 입대 신청은 <#${gate}>에서 합니다.` : ''}`), { users: [m.id] })).catch(() => {});
    }

    const list = (joins.get(m.guild.id) ?? []).filter((t) => now - t < RAID.ms); list.push(now); joins.set(m.guild.id, list);
    if (!db.cfg.on.raid || list.length < RAID.n) return;
    joins.set(m.guild.id, []);
    const shut = await m.guild.setIncidentActions({ invitesDisabledUntil: new Date(now + RAID.close) }).then(() => true).catch((e) => { log.warn('초대 막기', e.message); return false; });
    const ch = m.guild.channels.cache.get(db.cfg.ch.log); const { staff } = db.cfg.role;
    await ch?.send(msg(box(TINT.bad, text(`### 30초 사이에 ${list.length}명이 들어왔습니다`, shut ? `단체 난입일 수 있어서 ${span(RAID.close)} 동안 초대를 막아 두었습니다. 괜찮으면 서버 설정 → 보안 조치에서 풀면 됩니다.` : '단체 난입일 수 있습니다. 초대를 막지는 못했으니 직접 확인해 주세요.', staff && `<@&${staff}>`)), { roles: staff ? [staff] : [] }));
  });

  bot.on('guildMemberRemove', async (m) => {
    const v = bot.store.of(m.guild.id); const { data: db } = v; const team = m.partial ? null : heldTeam(m, db);
    if (team || (!m.partial && db.people[m.id])) person(db, m.id).team = team; // 돌아오면 되돌려 주려고 나갈 때 팀을 적어 둔다
    const p = db.people[m.id];
    if (p?.rank) jot(p, '퇴장', '서버에서 나감');
    if (p) v.touch();
    const kick = await m.guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 3 }).then((a) => a.entries.find((e) => e.targetId === m.id && Date.now() - e.createdTimestamp < 10e3)).catch(() => null);
    if (kick?.executorId === bot.client.user.id) return; // /제재 추방에서 이미 적었다
    bot.record(v, TINT.mute, [`**${kick ? '추방' : '퇴장'}**  <@${m.id}> (${plain(m.user.username)})${p?.rank ? `, ${rankName(m.guild, db, p.rank)}` : ''}${m.joinedTimestamp ? `, ${span(Date.now() - m.joinedTimestamp)} 있었음` : ''}`, kick?.reason && `사유: ${plain(kick.reason)}`, kick && `-# 한 사람 <@${kick.executorId}>`]);
  });

  // 서버 설정에서 계급이나 팀 역할을 손으로 바꿔도 기록이 따라간다.
  bot.on('guildMemberUpdate', async (old, m) => {
    const v = bot.store.of(m.guild.id); const { data: db } = v;
    await teamMoved(old, m, v); await rankMoved(m, v, db);
  });
  async function teamMoved(old, m, v) {
    const { data: db } = v; const now = heldTeam(m, db); const p = db.people[m.id];
    if ((p?.team ?? null) !== now) {
      const was = old.partial ? undefined : heldTeam(old, db); const q = person(db, m.id); q.team = now; v.touch();
      if (was !== undefined && was !== now) { // 전부터 팀 역할이 있던 사람을 이제 알아본 것이면 조용히 적기만 한다
        jot(q, '소속', `${teamName(was)} → ${teamName(now)} (역할 변경)`);
        bot.record(v, TINT.mute, [`**팀 역할이 바뀜**  <@${m.id}>  ${teamName(was)} → ${teamName(now)}`, '-# 서버 설정에서 역할을 바꿔서 기록도 맞췄습니다.']);
      }
    }
    await bot.teamMoved?.(m.guild, v, m.id, now);
  }
  async function rankMoved(m, v, db) {
    const now = heldRank(m, db); const p = db.people[m.id];
    if ((p?.rank ?? null) === now) return;
    if (p?.rank && !m.guild.roles.cache.has(db.cfg.rank[p.rank])) return; // 계급 역할 자체가 지워진 것이다. 기록은 그대로 둔다
    const was = p?.rank ?? null; const q = person(db, m.id);
    q.rank = now; q.asked = null; if (now && !q.since) q.since = Date.now(); if (!now) q.since = null;
    jot(q, '역할 변경', `${rankName(m.guild, db, was)} → ${rankName(m.guild, db, now)}`); v.touch();
    bot.record(v, TINT.mute, [`**계급 역할이 바뀜**  <@${m.id}>  ${rankName(m.guild, db, was)} → ${rankName(m.guild, db, now)}`, '-# 서버 설정에서 역할을 바꿔서 기록도 맞췄습니다.']);
    await fixNick(m, v).catch(() => {});
  }
  // 팀이 있는 서버는 켤 때 사람 목록을 한 번 받아 둔다. 그래야 누가 어느 팀인지, 나간 사람이 어느 팀이었는지 안다.
  bot.onStart(() => { for (const v of bot.store.list()) if (teamsOf(v.guild, v.data).length) everyone(v.guild).catch(() => {}); });

  const skip = (m) => !m.guildId || !bot.store.has(m.guildId) || bot.quiet.delete(m.id) || m.author?.bot;
  bot.on('messageDelete', (m) => {
    if (skip(m) || !m.author) return;
    const v = bot.store.of(m.guildId);
    if (m.channelId === v.data.cfg.ch.log) return;
    const files = m.attachments.map((a) => `[첨부] ${plain(a.name)}`);
    if (!m.content && !files.length) return;
    return bot.record(v, TINT.mute, `**메시지 삭제**  <@${m.author.id}>, <#${m.channelId}>`, { more: [line(), text(m.content && quote(clip(m.content, 1500)), files)] });
  });
  bot.on('messageUpdate', (a, b) => {
    if (skip(b) || a.partial || !b.author || !a.content || !b.content || a.content === b.content) return;
    return bot.record(bot.store.of(b.guildId), TINT.mute, `**메시지 수정**  <@${b.author.id}>, ${b.url}`, { more: [line(), text('**전**', quote(clip(a.content, 900)), '**후**', quote(clip(b.content, 900)))] });
  });
  bot.on('guildBanAdd', async (b) => {
    const e = await b.guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 3 }).then((a) => a.entries.find((x) => x.targetId === b.user.id)).catch(() => null);
    if (e?.executorId === bot.client.user.id) return;
    return bot.record(bot.store.of(b.guild.id), TINT.bad, [`**차단**  ${plain(b.user.username)} (\`${b.user.id}\`)`, e?.reason && `사유: ${plain(e.reason)}`, e && `-# 한 사람 <@${e.executorId}>`]);
  });

  // 봇이 쓰는 채널을 실수로 지웠을 때
  bot.on('channelDelete', (ch) => {
    if (!ch.guildId || !bot.store.has(ch.guildId)) return;
    const v = bot.store.of(ch.guildId); const { cfg } = v.data;
    if (ch.id === cfg.ch.data) { cfg.ch.data = null; v.touch(500); return; } // 메모리에 있는 기록으로 바로 다시 만든다
    const key = Object.keys(cfg.ch).find((k) => cfg.ch[k] === ch.id);
    if (!key) return;
    cfg.ch[key] = null; v.touch();
    return bot.record(v, TINT.warn, `봇이 쓰던 채널 **#${plain(ch.name)}**이 지워졌습니다. \`/설치\`를 다시 하면 그 채널만 새로 만듭니다.`);
  });
};
