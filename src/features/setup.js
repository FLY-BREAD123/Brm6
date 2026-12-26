// /설치 — 역할, 채널, 안내판, 기본 차단 규칙을 한 번에 만든다. 다시 실행하면 빠진 것만 채운다.
import { AutoModerationActionType as Act, AutoModerationRuleTriggerType as Trig, ChannelType as Ch, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { RANKS, TEAMS } from '../config.js';
import { TINT } from '../theme.js';
import { log } from '../lib/util.js';
import { teamsOf, tooHigh } from '../lib/teams.js';
import { hold, say, swap } from '../lib/act.js';
import { GREEN, box, btn, line, link, menu, msg, row, text } from '../lib/ui.js';

const PACKS = [
  { value: 'gate', label: '신원확인과 입대', description: '입대-안내, 인사명령, 심사 채널' },
  { value: 'ops', label: '작전', description: '작전-게시판 채널' },
  { value: 'news', label: 'BRM5 현황과 업데이트 알림', description: 'brm5-현황 채널' },
  { value: 'help', label: '문의', description: '문의 채널. 누르면 본인과 지휘부만 보는 방이 열림' },
  { value: 'guard', label: '기본 차단 규칙', description: '초대 링크, 공짜 로벅스 사기, 멘션 도배' },
];

const roleList = (db) => [
  { at: ['role', 'staff'], name: '지휘부', color: TINT.main, hoist: true, perms: [P.ModerateMembers, P.KickMembers, P.ManageMessages, P.ManageNicknames, P.MoveMembers, P.ViewAuditLog] },
  ...[...RANKS].reverse().map((r) => ({ at: ['rank', r.key], name: r.name, color: r.color, hoist: true })),
  ...TEAMS.filter((t) => db.cfg.team[t.key] !== null).map((t) => ({ at: ['team', t.key], name: t.role, color: t.color })),
  { at: ['role', 'member'], name: '대원' },
  { at: ['role', 'verified'], name: '신원확인' },
  { at: ['role', 'pingOps'], name: '작전 알림' },
  { at: ['role', 'pingNews'], name: '업데이트 알림' },
];

const chanList = (packs) => [
  { key: 'cat', name: '상황실', type: Ch.GuildCategory },
  packs.has('gate') && { key: 'gate', name: '입대-안내', in: 'cat', topic: '로블록스 계정 확인과 입대 신청' },
  packs.has('gate') && { key: 'orders', name: '인사명령', in: 'cat', topic: '입대, 진급, 훈장 소식' },
  packs.has('ops') && { key: 'ops', name: '작전-게시판', in: 'cat', topic: '작전 참가 신청은 여기서 합니다. 이야기는 작전마다 열리는 스레드에서.' },
  packs.has('news') && { key: 'news', name: 'brm5-현황', in: 'cat', topic: 'BRM5 접속자 수와 업데이트 소식' },
  packs.has('help') && { key: 'help', name: '문의', in: 'cat', topic: '지휘부에게 따로 할 말이 있을 때' },
  { key: 'staffCat', name: '지휘부', type: Ch.GuildCategory, staff: true },
  { key: 'review', name: '심사', in: 'staffCat', staff: true, topic: '신원확인, 입대, 진급 심사' },
  { key: 'log', name: '상황일지', in: 'staffCat', staff: true, topic: '입장, 퇴장, 제재, 지워진 메시지 기록' },
].filter(Boolean);

const find = (guild, v, kind, key) => (kind === 'team' ? teamsOf(guild, v.data).find((t) => t.key === key)?.r ?? null : guild[kind === 'ch' ? 'channels' : 'roles'].cache.get(v.data.cfg[kind][key]) ?? null);
const sameRole = (guild, name) => guild.roles.cache.find((r) => r.name === name && r.editable && !r.managed) ?? null;

export default (bot) => {
  bot.command({
    name: '설치', description: '역할, 채널, 안내판을 한 번에 만듭니다', admin: true,
    run: async (i, v) => {
      const miss = bot.missing(i.guild);
      if (miss.length) {
        return say(i, box(TINT.warn,
          text('### 권한이 모자랍니다', '아래 버튼으로 봇을 다시 초대하면 빠진 권한이 채워집니다. 기록은 그대로 남습니다.', `-# 빠진 권한: ${miss.join(', ')}`),
          row(link(bot.inviteTo(i.guildId), '봇 다시 초대'))));
      }
      return say(i, preview(i.guild, v, new Set(PACKS.map((p) => p.value))));
    },
  });

  bot.part('setup.packs', async (i, v) => swap(i, preview(i.guild, v, new Set(i.values))), { admin: true });
  bot.part('setup.cancel', async (i) => swap(i, box(TINT.mute, text('설치를 취소했습니다. 만든 것은 없습니다.'))), { admin: true });
  bot.part('setup.go', async (i, v, packed) => {
    await hold(i);
    const packs = new Set(packed.split(','));
    let last = 0;
    const step = (s, force) => { if (force || Date.now() - last > 1500) { last = Date.now(); return swap(i, box(TINT.main, text('### 설치하는 중', s))).catch(() => {}); } };
    await step('역할부터 만듭니다.', true);
    const done = await install(bot, i.guild, v, packs, step);
    const { ch } = v.data.cfg; const high = tooHigh(i.guild, teamsOf(i.guild, v.data));
    await swap(i, box(TINT.good,
      text('### 설치를 마쳤습니다', `역할 ${done.roles}개, 채널 ${done.chans}개를 새로 만들었습니다.`, done.kept && `이미 있던 ${done.kept}개는 그대로 씁니다.`),
      line(),
      text('**이제 할 일**',
        [high, `같이 운영할 사람에게 <@&${v.data.cfg.role.staff}> 역할을 주세요.`,
          ch.gate && packs.has('gate') && `<#${ch.gate}>에서 신원확인을 직접 한 번 해 보세요.`,
          packs.has('ops') && '`/작전 등록`으로 첫 작전을 올려 보세요.'].filter(Boolean).map((s, n) => `${n + 1}. ${s}`),
        '-# 계급 이름을 바꾸고 싶으면 서버 설정에서 역할 이름만 고치세요. 봇이 따라갑니다.'),
      done.skip.length > 0 && text(`-# 건너뜀: ${done.skip.join(' / ')}`)));
  }, { admin: true });

  bot.greet = async (g) => {
    const ch = g.systemChannel;
    if (!ch?.permissionsFor(g.members.me)?.has(P.SendMessages)) return;
    await ch.send(msg(box(TINT.main, text('### 상황실 봇이 도착했습니다', '서버 관리자가 `/설치`를 치면 역할과 채널을 한 번에 만듭니다. 무엇을 만드는지 먼저 보여 주고 물어봅니다.'))));
  };
};

function preview(guild, v, packs) {
  const roles = roleList(v.data).map((r) => { const old = find(guild, v, ...r.at) ?? sameRole(guild, r.name); return [old?.name ?? r.name, !!old]; });
  const chans = chanList(packs).filter((c) => c.type !== Ch.GuildCategory).map((c) => [`#${c.name}`, !!find(guild, v, 'ch', c.key)]);
  const show = (l) => l.map(([n, had]) => (had ? `~~${n}~~` : n)).join(', ');
  return box(TINT.main,
    text('### 이렇게 만들겠습니다', `**역할 ${roles.length}개**`, show(roles), `**채널 ${chans.length}개**`, show(chans),
      packs.has('guard') && '**차단 규칙** 초대 링크, 공짜 로벅스·니트로 사기 문구, 멘션 도배',
      [...roles, ...chans].some((x) => x[1]) && '-# 줄 그은 것은 이미 있어서 새로 만들지 않습니다.'),
    row(menu('setup.packs', '만들 것 고르기', PACKS.map((p) => ({ ...p, default: packs.has(p.value) })), { max: PACKS.length })),
    line(),
    text('-# 지휘부 역할에는 타임아웃, 추방, 메시지·별명 관리 권한이 들어갑니다. 아무에게도 자동으로 주지 않습니다.'),
    row(btn(`setup.go:${[...packs].join(',')}`, '이대로 설치', GREEN), btn('setup.cancel', '취소')));
}

async function install(bot, guild, v, packs, step) {
  const { cfg } = v.data; const me = guild.client.user.id;
  const done = { roles: 0, chans: 0, kept: 0, skip: [] };
  const why = '상황실 봇 설치';

  const roles = roleList(v.data);
  for (const [n, r] of roles.entries()) {
    const old = find(guild, v, ...r.at) ?? sameRole(guild, r.name);
    if (old) { cfg[r.at[0]][r.at[1]] = old.id; done.kept++; continue; }
    const made = await guild.roles.create({
      name: r.name, colors: { primaryColor: r.color ?? 0 }, hoist: !!r.hoist, mentionable: false,
      permissions: new PermissionsBitField(r.perms ?? []), reason: why,
    });
    cfg[r.at[0]][r.at[1]] = made.id; done.roles++; v.touch();
    step(`역할 ${n + 1} / ${roles.length}`);
  }

  const chans = chanList(packs);
  const botAllow = { id: me, allow: [P.ViewChannel, P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.ManageThreads, P.ManageMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory] };
  for (const [n, c] of chans.entries()) {
    if (find(guild, v, 'ch', c.key)) { if (c.type !== Ch.GuildCategory) done.kept++; continue; }
    const rules = c.staff
      ? [{ id: guild.id, deny: [P.ViewChannel] }, { id: cfg.role.staff, allow: [P.ViewChannel] }, botAllow]
      : c.type === Ch.GuildCategory ? undefined
        : [{ id: guild.id, deny: [P.SendMessages, P.CreatePublicThreads, P.CreatePrivateThreads] }, botAllow];
    const made = await guild.channels.create({ name: c.name, type: c.type ?? Ch.GuildText, topic: c.topic, parent: c.in ? cfg.ch[c.in] : undefined, permissionOverwrites: rules, reason: why });
    cfg.ch[c.key] = made.id; if (c.type !== Ch.GuildCategory) done.chans++; v.touch();
    step(`채널 ${n + 1} / ${chans.length}`);
  }
  if (packs.has('guard')) done.skip.push(...await guard(guild, cfg));

  await step('안내판을 올립니다.', true);
  for (const make of bot.panels) await make(guild, v, packs).catch((e) => { log.warn('안내판', e.message); done.skip.push(`안내판 (${e.message})`); });
  await v.flush();
  const box2 = v.channel; // 설치가 오래 걸리면 기록 채널이 카테고리보다 먼저 생기기도 한다
  if (box2 && box2.parentId !== cfg.ch.staffCat) await box2.edit({ parent: cfg.ch.staffCat }).catch((e) => log.warn('기록 채널 옮기기', e.message));
  return done;
}

// 디스코드에 원래 있는 자동 차단 기능을 쓴다. 봇이 꺼져 있어도 막힌다.
async function guard(guild, cfg) {
  const skip = []; const have = await guild.autoModerationRules.fetch();
  const tell = cfg.ch.log ? [{ type: Act.SendAlertMessage, metadata: { channel: cfg.ch.log } }] : [];
  const block = (customMessage) => ({ type: Act.BlockMessage, metadata: { customMessage } });
  const rules = [
    { name: '상황실: 초대 링크', triggerType: Trig.Keyword, triggerMetadata: { regexPatterns: ['(?i)(discord\\.gg|discord(app)?\\.com/invite)/[a-z0-9-]+'] }, actions: [block('다른 서버 초대 링크는 지휘부만 올릴 수 있습니다.'), ...tell] },
    {
      name: '상황실: 사기 문구', triggerType: Trig.Keyword,
      triggerMetadata: { keywordFilter: ['*free robux*', '*robux generator*', '*free nitro*', '*무료 로벅*', '*로벅스 무료*', '*공짜 로벅*', '*무료 니트로*', '*공짜 니트로*'] },
      actions: [block('사기 글에 자주 나오는 말이라서 막았습니다.'), ...tell],
    },
    { name: '상황실: 멘션 도배', triggerType: Trig.MentionSpam, triggerMetadata: { mentionTotalLimit: 8, mentionRaidProtectionEnabled: true }, actions: [block('한 번에 너무 많은 사람을 불렀습니다.'), { type: Act.Timeout, metadata: { durationSeconds: 600 } }, ...tell] },
    { name: '상황실: 스팸 의심', triggerType: Trig.Spam, actions: [block('스팸으로 의심돼서 막았습니다.'), ...tell] },
  ];
  for (const r of rules) {
    if (have.some((h) => h.name === r.name)) continue;
    const one = r.triggerType !== Trig.Keyword && have.find((h) => h.triggerType === r.triggerType);
    if (one) { skip.push(`${r.name} (같은 종류의 규칙 "${one.name}"이 이미 있음)`); continue; }
    await guild.autoModerationRules.create({ ...r, eventType: 1, enabled: true, exemptRoles: cfg.role.staff ? [cfg.role.staff] : [], reason: '상황실 봇 설치' })
      .catch((e) => skip.push(`${r.name} (${e.message})`));
  }
  return skip;
}

/** 안내판을 올리거나, 이미 있으면 새 내용으로 고친다. fixOnly 면 있는 것만 고치고 새로 올리지는 않는다. */
export async function putPanel(guild, v, key, channelId, body, fixOnly = false) {
  const ch = guild.channels.cache.get(channelId);
  if (!ch) return null;
  const old = v.data.cfg.panel[key];
  if (old?.ch === channelId) {
    const m = await ch.messages.edit(old.id, { ...body, flags: body.flags, attachments: body.files ? [] : undefined }).catch((e) => (e.code === 10008 ? null : Promise.reject(e)));
    if (m) return m;
  }
  if (fixOnly) return null;
  const m = await ch.send(body);
  v.data.cfg.panel[key] = { ch: channelId, id: m.id }; v.touch();
  return m;
}
