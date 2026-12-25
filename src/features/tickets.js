// 문의방 — 신청한 사람과 지휘부만 보이는 채널을 연다.
import { fileURLToPath } from 'node:url';
import { AttachmentBuilder, ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { TINT } from '../theme.js';
import { Stop, log, sleep } from '../lib/util.js';
import { T, hm, ymd } from '../lib/time.js';
import { editPic, hold, isStaff, picId, say, swap, think } from '../lib/act.js';
import { RED, box, btn, line, menu, msg, ok, picture, row, text } from '../lib/ui.js';
import { putPanel } from './setup.js';

const HEAD = fileURLToPath(new URL('../../assets/brand/help.png', import.meta.url));
const KINDS = {
  ask: { name: '문의', hint: '궁금한 것, 역할이나 기록이 잘못됐을 때', open: '무슨 일인지 적어 주세요. 스크린샷이 있으면 같이 올려 주세요.' },
  report: { name: '신고', hint: '핵, 욕설, 팀킬처럼 지휘부가 봐야 할 일', open: '누가, 언제, 무엇을 했는지 적어 주세요. 영상이나 스크린샷이 있으면 처리가 빠릅니다.' },
  ally: { name: '부대 교류', hint: '다른 부대와 합동 작전이나 친선전', open: '부대 이름, 인원, 하고 싶은 것과 날짜를 적어 주세요.' },
  talk: { name: '면담', hint: '', open: '입대 신청을 보고 몇 가지 물어보려고 연 방입니다.' },
};

export async function openRoom(bot, v, member, kind, { by } = {}) {
  const { data: db } = v; const { guild } = member; const { ch, role } = db.cfg;
  for (const id of Object.keys(db.tickets)) if (!guild.channels.cache.has(id)) delete db.tickets[id];
  const mine = Object.entries(db.tickets).filter(([, t]) => t.who === member.id);
  const same = mine.find(([, t]) => t.kind === kind);
  if (same) { if (by) return guild.channels.cache.get(same[0]); throw new Stop(`이미 열려 있는 방이 있습니다. <#${same[0]}>`); }
  if (mine.length >= 3 && !by) throw new Stop('열어 둔 방이 너무 많습니다. 끝난 방부터 닫아 주세요.');
  const k = KINDS[kind]; const no = String(++db.seq.ticket).padStart(3, '0');
  const see = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const room = await guild.channels.create({
    name: `${k.name}-${no}-${member.user.username}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: guild.channels.cache.has(ch.cat) ? ch.cat : undefined,
    permissionOverwrites: [
      { id: guild.id, deny: [P.ViewChannel] },
      { id: member.id, allow: see },
      ...(role.staff && guild.roles.cache.has(role.staff) ? [{ id: role.staff, allow: see }] : []),
      { id: guild.client.user.id, allow: [...see, P.ManageMessages] },
    ],
    reason: `상황실: ${k.name} (${member.user.tag})`,
  });
  db.tickets[room.id] = { no, kind, who: member.id, at: Date.now(), by: by?.id ?? null }; v.touch();
  await room.send(msg(box(TINT.main,
    text(`### ${k.name} ${no}번`, `<@${member.id}> ${k.open}`, role.staff && !by && `-# <@&${role.staff}>`),
    row(btn('room.close', '방 닫기', RED))), { users: [member.id], roles: role.staff && !by ? [role.staff] : [] }));
  return room;
}

export default (bot) => {
  const desk = () => box(TINT.main,
    picture('attachment://help.png', '문의'),
    text('고르면 나와 지휘부만 보이는 방이 열립니다. 끝나면 닫아 주세요.'),
    row(menu('room.open', '무슨 일인가요', ['ask', 'report', 'ally'].map((k) => ({ label: KINDS[k].name, value: k, description: KINDS[k].hint })))));
  bot.panels.push(async (guild, v, packs) => { if (packs.has('help')) await putPanel(guild, v, 'help', v.data.cfg.ch.help, msg(desk(), { files: [HEAD] })); });

  bot.part('room.open', async (i, v) => {
    await think(i);
    const room = await openRoom(bot, v, i.member, i.values[0]);
    // 고른 게 남아 있으면 같은 걸 다시 못 고르니 메뉴를 처음 상태로 돌린다.
    editPic((b) => i.message.edit(b), () => msg(desk()), picId(i.message), () => HEAD).catch((e) => log.warn('문의 안내판', e.message));
    return say(i, ok(`<#${room.id}> 방을 열었습니다.`));
  });

  bot.part('room.close', async (i, v) => {
    const t = v.data.tickets[i.channelId];
    if (!t) throw new Stop('이 채널은 문의방이 아닙니다.');
    if (t.who !== i.user.id && !isStaff(i.member, v.data)) throw new Stop('방을 연 사람이나 지휘부만 닫을 수 있습니다.');
    return say(i, box(TINT.warn, text('방을 닫으면 채널이 지워집니다. 대화 내용은 상황일지에 파일로 남습니다.'), row(btn('room.close2', '닫기', RED))));
  });
  bot.part('room.close2', async (i, v) => {
    await hold(i);
    const t = v.data.tickets[i.channelId];
    if (!t) return;
    delete v.data.tickets[i.channelId]; v.touch();
    await swap(i, box(TINT.mute, text('대화를 저장하고 5초 뒤에 닫습니다.')));
    const room = i.channel; const lines = await transcript(room).catch((e) => { log.warn('문의 저장', e.message); return []; });
    const k = KINDS[t.kind];
    const name = `${ymd()}-room-${t.no}.txt`;
    await bot.record(v, TINT.mute, [`### ${k.name} ${t.no}번 닫힘`, `연 사람 <@${t.who}>, 닫은 사람 <@${i.user.id}>`, `${T(t.at)}부터 메시지 ${lines.length}개`],
      { files: [new AttachmentBuilder(Buffer.from(`${k.name} ${t.no}번\n\n${lines.join('\n')}\n`), { name })], more: [line(), { type: 13, file: { url: `attachment://${name}` } }] });
    await sleep(5000);
    await room.delete('상황실: 문의방 닫기').catch((e) => log.warn('문의방 삭제', e.message));
  });
};

async function transcript(ch) {
  const all = []; let before;
  while (all.length < 1000) {
    const got = await ch.messages.fetch({ limit: 100, before });
    if (!got.size) break;
    all.push(...got.values()); before = got.last().id;
    if (got.size < 100) break;
  }
  return all.reverse().filter((m) => !m.author.bot || m.content).map((m) => {
    const files = m.attachments.map((a) => `[첨부 ${a.name}] ${a.url}`).join(' ');
    return `[${ymd(m.createdTimestamp).slice(5)} ${hm(m.createdTimestamp)}] ${m.member?.displayName ?? m.author.displayName}: ${[m.cleanContent, files].filter(Boolean).join(' ')}`;
  });
}
