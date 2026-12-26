// 경고와 제재
import { PermissionFlagsBits as P } from 'discord.js';
import { WARN_STEPS } from '../config.js';
import { TINT } from '../theme.js';
import { Stop, clip, log, plain, quote } from '../lib/util.js';
import { T, parseSpan, span } from '../lib/time.js';
import { cantTouch, dm, isAdmin, say, think } from '../lib/act.js';
import { box, field, form, info, input, line, no, ok, text } from '../lib/ui.js';

const WHO = { type: 6, name: '대원', description: '누구', required: true };
const WHY = (must) => ({ type: 3, name: '사유', description: must ? '본인에게도 그대로 보입니다' : '안 적어도 됩니다', required: must, max_length: 300 });

const active = (db, id) => (db.warns[id] ?? []).filter((w) => !w.off);
const ACT = { timeout: (s) => `${span(s.min * 60e3)} 타임아웃`, kick: () => '추방', ban: () => '차단' };
export const stepText = (s) => `${s.at}회 ${ACT[s.act](s)}`;
export const stepsOf = (db) => db.cfg.steps ?? WARN_STEPS;

/** 경고를 주고, 쌓인 횟수에 맞는 제재까지 한다. */
export async function warn(bot, v, guild, user, { by, why, proof }) {
  const { data: db } = v; const n = ++db.seq.warn;
  (db.warns[user.id] ??= []).push({ n, at: Date.now(), by: by?.id ?? null, why, off: false }); v.touch();
  const count = active(db, user.id).length;
  const step = [...stepsOf(db)].sort((a, b) => b.at - a.at).find((s) => count === s.at);
  const member = await guild.members.fetch(user.id).catch(() => null);
  await dm(user, box(TINT.warn, text(`### ${plain(guild.name)}에서 경고를 받았습니다`, `사유: ${plain(why)}`, `누적 ${count}회${step ? `라서 **${ACT[step.act](step)}** 처리됩니다.` : ''}`, '-# 잘못된 경고라고 생각하면 문의방을 열어 주세요.')));
  let done = null;
  if (step && member) {
    const tag = `상황실: 경고 ${count}회`;
    try {
      if (step.act === 'timeout') await member.timeout(step.min * 60e3, tag);
      if (step.act === 'kick') await member.kick(tag);
      if (step.act === 'ban') await member.ban({ reason: tag });
      done = ACT[step.act](step);
    } catch (e) { done = `${ACT[step.act](step)} 실패 (봇보다 역할이 높음)`; log.warn('자동 제재', e.message); }
  }
  bot.record(v, TINT.warn, [`### 경고 ${n}번`, `<@${user.id}> (${plain(user.username)}), 누적 ${count}회${done ? `, **${done}**` : ''}`, `사유: ${plain(why)}`, `-# ${by ? `준 사람 <@${by.id}>` : '자동'}`],
    proof ? { more: [line(), text('경고한 메시지', quote(clip(proof, 900)))] } : {});
  return { n, count, done };
}

const target = async (i, v, need) => {
  const user = i.options.getUser('대원'); const member = i.options.getMember('대원');
  if (user.bot) throw new Stop('봇에게는 할 수 없습니다.');
  if (need && !i.member.permissions.has(need[0])) throw new Stop(`${need[1]} 권한이 있는 사람만 할 수 있습니다.`);
  const bad = member?.roles && cantTouch(i.member, member, v.data);
  if (bad) throw new Stop(bad);
  return { user, member: member?.roles ? member : null };
};
const here = (m) => { if (!m) throw new Stop('서버에 없는 사람입니다.'); return m; };

export default (bot) => {
  bot.command({
    name: '경고', description: '경고를 주거나, 보거나, 취소합니다', staff: true,
    options: [
      { type: 1, name: '주기', description: '경고를 줍니다. 쌓이면 자동으로 제재합니다', options: [WHO, WHY(true)] },
      { type: 1, name: '목록', description: '받은 경고를 봅니다', options: [WHO] },
      { type: 1, name: '취소', description: '경고 하나를 취소합니다', options: [WHO, { type: 4, name: '번호', description: '목록에 나오는 경고 번호', required: true, min_value: 1, autocomplete: true }] },
    ],
    complete: (i, v) => active(v.data, i.options.get('대원')?.value).reverse().map((w) => ({ name: clip(`${w.n}번 ${w.why}`, 100), value: w.n })),
    run: async (i, v) => {
      await think(i); const sub = i.options.getSubcommand(); const { data: db } = v;
      if (sub === '주기') {
        const { user } = await target(i, v); const r = await warn(bot, v, i.guild, user, { by: i.member, why: i.options.getString('사유') });
        return say(i, ok(`<@${user.id}>에게 경고를 줬습니다. 누적 ${r.count}회${r.done ? `, **${r.done}**` : ''}`));
      }
      const user = i.options.getUser('대원'); const all = db.warns[user.id] ?? [];
      if (sub === '목록') {
        if (!all.length) return say(i, info(`<@${user.id}> 받은 경고가 없습니다.`));
        return say(i, box(TINT.warn, text(`### 경고 ${active(db, user.id).length}회`, `<@${user.id}>`), line(),
          text(all.slice(-15).reverse().map((w) => { const s = `**${w.n}번** ${T(w.at, 'd')} ${plain(clip(w.why, 120))}${w.by ? ` (<@${w.by}>)` : ' (자동)'}`; return w.off ? `~~${s}~~` : s; })),
          text(`-# 자동 제재: ${stepsOf(db).map(stepText).join(', ')}`)));
      }
      if (user.id === i.user.id && !isAdmin(i.member)) throw new Stop('자기 경고는 다른 지휘부에게 부탁해 주세요.');
      const w = all.find((x) => x.n === i.options.getInteger('번호') && !x.off);
      if (!w) throw new Stop('그 번호의 경고가 없습니다. `/경고 목록`에서 번호를 확인해 주세요.');
      w.off = true; w.offBy = i.user.id; v.touch();
      bot.record(v, TINT.mute, [`**경고 ${w.n}번 취소**  <@${user.id}>`, `-# 한 사람 <@${i.user.id}>`]);
      return say(i, ok(`경고 ${w.n}번을 취소했습니다. 남은 경고 ${active(db, user.id).length}회`));
    },
  });

  bot.command({
    name: '제재', description: '타임아웃, 추방, 차단', staff: true,
    options: [
      { type: 1, name: '타임아웃', description: '정한 시간 동안 채팅과 음성을 막습니다', options: [WHO, { type: 3, name: '시간', description: '예: 30분, 2시간, 1일', required: true, autocomplete: true }, WHY(false)] },
      { type: 1, name: '타임아웃해제', description: '타임아웃을 풉니다', options: [WHO] },
      { type: 1, name: '추방', description: '서버에서 내보냅니다. 다시 들어올 수 있습니다', options: [WHO, WHY(true)] },
      { type: 1, name: '차단', description: '내보내고 다시 못 들어오게 합니다', options: [WHO, WHY(true), { type: 4, name: '메시지삭제', description: '최근에 쓴 메시지도 지울지', choices: [{ name: '안 지움', value: 0 }, { name: '1시간', value: 3600 }, { name: '하루', value: 86400 }, { name: '일주일', value: 604800 }] }] },
      { type: 1, name: '차단해제', description: '차단을 풉니다', options: [{ type: 3, name: '아이디', description: '차단한 사람', required: true, autocomplete: true }] },
    ],
    complete: async (i) => {
      const q = i.options.getFocused().trim();
      if (i.options.getSubcommand() === '차단해제') {
        const bans = await i.guild.bans.fetch({ limit: 200 });
        return bans.filter((b) => !q || b.user.username.includes(q) || b.user.id.startsWith(q)).map((b) => ({ name: clip(`${b.user.username} (${b.reason ?? '사유 없음'})`, 100), value: b.user.id })).slice(0, 25);
      }
      const m = parseSpan(q);
      const l = m && m <= 40320 ? [m] : [10, 30, 60, 180, 720, 1440, 4320, 10080];
      return l.map((x) => ({ name: span(x * 60e3), value: span(x * 60e3) }));
    },
    run: async (i, v) => {
      await think(i); const sub = i.options.getSubcommand(); const why = i.options.getString('사유') ?? '적지 않음';
      const by = `-# 한 사람 <@${i.user.id}>`; const tag = clip(`${i.user.username}: ${why}`, 400);
      if (sub === '차단해제') {
        if (!i.member.permissions.has(P.BanMembers)) throw new Stop('멤버 차단 권한이 있는 사람만 할 수 있습니다.');
        const id = i.options.getString('아이디');
        const u = await i.guild.bans.remove(id, tag).catch((e) => { if (e.code === 10026 || e.code === 50035) throw new Stop('차단 목록에 없는 사람입니다.'); throw e; });
        bot.record(v, TINT.good, [`**차단 해제**  ${plain(u?.username ?? id)}`, by]);
        return say(i, ok(`${plain(u?.username ?? id)} 차단을 풀었습니다.`));
      }
      const need = { 추방: [P.KickMembers, '멤버 추방'], 차단: [P.BanMembers, '멤버 차단'] }[sub];
      const { user, member } = await target(i, v, need);
      const bye = (word) => dm(user, no(`**${plain(i.guild.name)}**에서 ${word}됐습니다.`, `사유: ${plain(why)}`));
      if (sub === '타임아웃') {
        const min = parseSpan(i.options.getString('시간'));
        if (!min || min > 40320) throw new Stop('시간은 1분에서 28일 사이로 적어 주세요. 예: 30분, 2시간, 1일');
        await here(member).timeout(min * 60e3, tag);
        await dm(user, box(TINT.warn, text(`**${plain(i.guild.name)}**에서 ${span(min * 60e3)} 동안 채팅이 막혔습니다.`, `사유: ${plain(why)}`)));
        bot.record(v, TINT.warn, [`### 타임아웃 ${span(min * 60e3)}`, `<@${user.id}> (${plain(user.username)})`, `사유: ${plain(why)}`, by]);
        return say(i, ok(`<@${user.id}> ${span(min * 60e3)} 타임아웃. ${T(Date.now() + min * 60e3, 'R')} 풀립니다.`));
      }
      if (sub === '타임아웃해제') {
        if (!here(member).isCommunicationDisabled()) throw new Stop('타임아웃 중이 아닙니다.');
        await member.timeout(null, tag);
        bot.record(v, TINT.good, [`**타임아웃 해제**  <@${user.id}>`, by]);
        return say(i, ok(`<@${user.id}> 타임아웃을 풀었습니다.`));
      }
      if (sub === '추방') {
        if (!here(member).kickable) throw new Stop('봇보다 역할이 높은 사람은 추방할 수 없습니다.');
        await bye('추방'); await member.kick(tag);
      } else {
        if (member && !member.bannable) throw new Stop('봇보다 역할이 높은 사람은 차단할 수 없습니다.');
        if (member) await bye('차단');
        await i.guild.bans.create(user.id, { reason: tag, deleteMessageSeconds: i.options.getInteger('메시지삭제') ?? 0 });
      }
      bot.record(v, TINT.bad, [`### ${sub}`, `<@${user.id}> (${plain(user.username)}, \`${user.id}\`)`, `사유: ${plain(why)}`, by]);
      return say(i, ok(`${plain(user.username)} ${sub} 처리했습니다.`));
    },
  });

  bot.command({
    name: '청소', description: '이 채널의 메시지를 한꺼번에 지웁니다', staff: true,
    options: [{ type: 4, name: '개수', description: '최근 몇 개', required: true, min_value: 1, max_value: 100 }, { ...WHO, required: false, description: '이 사람이 쓴 것만' }],
    run: async (i, v) => {
      if (!i.channel.permissionsFor(i.member).has(P.ManageMessages)) throw new Stop('이 채널에서 메시지 관리 권한이 있어야 합니다.');
      await think(i);
      const n = i.options.getInteger('개수'); const who = i.options.getUser('대원');
      let got = await i.channel.messages.fetch({ limit: who ? 100 : n });
      got = got.filter((m) => !m.pinned && (!who || m.author.id === who.id)).first(n);
      const gone = got.length ? await i.channel.bulkDelete(got, true) : { size: 0 };
      if (gone.size) bot.record(v, TINT.mute, [`**메시지 ${gone.size}개 청소**  <#${i.channelId}>${who ? `에서 <@${who.id}> 것만` : ''}`, `-# 한 사람 <@${i.user.id}>`]);
      return say(i, gone.size ? ok(`${gone.size}개를 지웠습니다.${gone.size < got.length ? ' 2주가 지난 메시지는 디스코드가 못 지우게 합니다.' : ''}`) : info('지울 메시지가 없습니다.'));
    },
  });

  bot.command({
    name: '채널', description: '이 채널을 잠그거나 천천히 말하게 합니다', staff: true,
    options: [
      { type: 1, name: '잠금', description: '지휘부 말고는 말을 못 하게 합니다', options: [WHY(false)] },
      { type: 1, name: '열기', description: '잠근 채널을 다시 엽니다' },
      { type: 1, name: '저속', description: '한 번 말하고 기다리는 시간. 0이면 끕니다', options: [{ type: 4, name: '초', description: '0 ~ 21600', required: true, min_value: 0, max_value: 21600 }] },
    ],
    run: async (i, v) => {
      if (!i.channel.permissionsFor(i.member).has(P.ManageMessages)) throw new Stop('이 채널에서 메시지 관리 권한이 있어야 합니다.');
      await think(i, true); const sub = i.options.getSubcommand(); const { staff } = v.data.cfg.role;
      const ch = i.channel.isThread() ? i.channel.parent : i.channel;
      if (sub === '저속') {
        const s = i.options.getInteger('초'); await i.channel.setRateLimitPerUser(s, `상황실: ${i.user.username}`);
        return say(i, info(s ? `이제 ${s >= 60 ? span(s * 1e3) : `${s}초`}에 한 번씩 말할 수 있습니다.` : '저속 모드를 껐습니다.'));
      }
      const lock = sub === '잠금'; const reason = `상황실: ${i.user.username}`;
      await ch.permissionOverwrites.edit(i.guild.id, { SendMessages: lock ? false : null, SendMessagesInThreads: lock ? false : null }, { reason });
      if (staff && i.guild.roles.cache.has(staff)) await ch.permissionOverwrites.edit(staff, { SendMessages: lock ? true : null, SendMessagesInThreads: lock ? true : null }, { reason });
      bot.record(v, TINT.mute, [`**채널 ${lock ? '잠금' : '열기'}**  <#${ch.id}>`, `-# 한 사람 <@${i.user.id}>`]);
      const why = i.options.getString('사유');
      return say(i, lock ? box(TINT.warn, text('채널을 잠갔습니다.', why && `사유: ${plain(why)}`)) : ok('채널을 다시 열었습니다.'));
    },
  });

  // 사람이나 메시지를 오른쪽 클릭 → 앱
  const whyForm = (id, title) => form(id, title, field('사유', input('why', { long: true, max: 300 }), '본인에게도 그대로 보입니다'));
  bot.command({
    name: '경고 주기', type: 2, staff: true,
    run: (i, v) => {
      const bad = i.targetUser.bot ? '봇에게는 할 수 없습니다.' : i.targetMember?.roles && cantTouch(i.member, i.targetMember, v.data);
      if (bad) throw new Stop(bad);
      return i.showModal(whyForm(`warn.user:${i.targetId}`, clip(`${i.targetUser.displayName} 경고`, 45)));
    },
  });
  bot.part('warn.user', async (i, v, id) => {
    await think(i);
    const r = await warn(bot, v, i.guild, await i.client.users.fetch(id), { by: i.member, why: i.fields.getTextInputValue('why') });
    return say(i, ok(`<@${id}>에게 경고를 줬습니다. 누적 ${r.count}회${r.done ? `, **${r.done}**` : ''}`));
  }, { staff: true });
  bot.command({
    name: '지우고 경고', type: 3, staff: true,
    run: async (i, v) => {
      const m = i.targetMessage;
      const who = await i.guild.members.fetch(m.author.id).catch(() => null);
      const bad = m.author.bot ? '봇 메시지에는 할 수 없습니다.' : who && cantTouch(i.member, who, v.data);
      if (bad) throw new Stop(bad);
      return i.showModal(whyForm(`warn.msg:${m.channelId}:${m.id}:${m.author.id}`, clip(`메시지 지우고 ${m.author.displayName} 경고`, 45)));
    },
  });
  bot.part('warn.msg', async (i, v, ch, mid, uid) => {
    await think(i);
    const m = await i.guild.channels.cache.get(ch)?.messages.fetch(mid).catch(() => null);
    const proof = m ? [m.content, ...m.attachments.map((a) => `[첨부 ${a.name}]`)].filter(Boolean).join('\n') || '(글 없음)' : null;
    if (m) { bot.quiet.add(m.id); await m.delete().catch(() => {}); }
    const r = await warn(bot, v, i.guild, await i.client.users.fetch(uid), { by: i.member, why: i.fields.getTextInputValue('why'), proof });
    return say(i, ok(`메시지를 지우고 <@${uid}>에게 경고를 줬습니다. 누적 ${r.count}회${r.done ? `, **${r.done}**` : ''}`));
  }, { staff: true });
};
