// 신원확인 — 디스코드 사람과 로블록스 계정을 묶는다.
// 예전 인증봇은 프로필 소개글에 코드를 적게 했지만, 2026년 8월부터 로블록스가 소개글을 밖으로 안 보여준다.
// 대신 아바타는 누구나 볼 수 있다. 그래서 "지금 쓰고 있는 이 모자를 잠깐 벗어 보라"고 하고 정말 벗었는지 본다.
// 계정 주인이 아니면 남의 아바타를 바꿀 수 없다. 아바타를 못 읽거나 안 되는 사람은 지휘부가 보고 확인한다.
import { TINT } from '../theme.js';
import { findUser, headshot, profileUrl, wearing } from '../core/roblox.js';
import { Stop, clip, log, plain } from '../lib/util.js';
import { T } from '../lib/time.js';
import { dm, hold, say, swap, think } from '../lib/act.js';
import { fixNick, jot, person } from '../lib/people.js';
import { GREEN, RED, box, btn, field, form, info, input, line, link, msg, no, ok, row, side, text, thumb } from '../lib/ui.js';

// 벗어 보라고 할 만한 것. 앞에 있는 묶음부터 고른다.
const KIND = { 8: '모자', 42: '얼굴 장식', 43: '목 장식', 44: '어깨 장식', 45: '앞 장식', 46: '등 장식', 47: '허리 장식', 41: '머리', 67: '재킷', 68: '스웨터', 65: '셔츠', 64: '티셔츠', 66: '바지', 69: '반바지', 72: '치마', 2: '클래식 티셔츠', 11: '클래식 셔츠', 12: '클래식 바지' };
const ORDER = [[8, 42, 43, 44, 45, 46, 47], [41, 64, 65, 66, 67, 68, 69, 72], [2, 11, 12]];
const LIFE = 20 * 60e3;

/** 지금 입은 것을 보고 숙제를 낸다. 벗을 게 없으면 아무거나 하나 입게 한다. */
async function homework(id) {
  const on = (await wearing(id)).filter((a) => KIND[a.type]);
  for (const g of ORDER) { const l = on.filter((a) => g.includes(a.type)); if (l.length) { const a = l[Math.floor(Math.random() * l.length)]; return { off: a.id, name: a.name, kind: KIND[a.type], at: Date.now() }; } }
  return { had: on.map((a) => a.id), at: Date.now() };
}
async function passed(c) {
  const on = (await wearing(c.id)).filter((a) => KIND[a.type]);
  return c.task.off ? !on.some((a) => a.id === c.task.off) : on.some((a) => !c.task.had.includes(a.id));
}

const nameForm = () => form('check.name', '로블록스 계정 등록', field('로블록스 아이디', input('name', { hint: '예: cheonho_brm5', min: 3, max: 30 }), '표시 이름 말고 프로필에서 @ 뒤에 있는 아이디'));

async function card(c, warn) {
  const face = await headshot(c.id); const t = c.task;
  return box(warn ? TINT.warn : TINT.main,
    side([`### ${plain(c.nick)}`, `[@${c.name}](${profileUrl(c.id)})`, c.made && `로블록스 가입 ${T(c.made, 'D')} (${T(c.made, 'R')})`], face && thumb(face, c.name)),
    line(),
    !t && text('지휘부가 본인인지 보고 확인해 줍니다. 이 계정이 맞나요?'),
    t?.off && text('본인 계정이 맞는지 아바타로 확인합니다. 지금 하고 있는 것 중에', `**${plain(clip(t.name, 80))}** (${t.kind})`, '하나만 잠깐 벗고 **벗었음**을 누르세요. 확인되면 바로 다시 입어도 됩니다.'),
    t && !t.off && text('본인 계정이 맞는지 아바타로 확인합니다. 모자나 옷을 아무거나 하나 새로 입고 **입었음**을 누르세요.'),
    warn && text(`**${warn}**`),
    t ? row(btn('check.look', t.off ? '벗었음' : '입었음', GREEN), link('https://www.roblox.com/my/avatar', '아바타 바꾸러 가기'), btn('check.ask', '잘 안 됨'), btn('check.again', '다른 계정'))
      : row(btn('check.ask', '맞음, 확인 요청', GREEN), btn('check.again', '다른 계정')));
}

export default (bot) => {
  bot.part('gate.check', async (i, v) => {
    const p = v.data.people[i.user.id];
    if (!p?.rb) return i.showModal(nameForm());
    return say(i, box(TINT.good, text('### 이미 등록된 계정이 있습니다', `[@${p.rb.name}](${profileUrl(p.rb.id)}), ${T(p.rb.at, 'D')} 확인`),
      row(btn('check.again', '다른 계정으로 바꾸기'), btn('check.nick', '별명 다시 맞추기'))));
  });
  bot.part('check.again', (i) => i.showModal(nameForm()));
  bot.part('check.nick', async (i, v) => {
    await think(i);
    const warn = await fixNick(i.member, v);
    return say(i, warn ? no(warn) : ok('별명을 맞춰 두었습니다.'));
  });

  bot.part('check.name', async (i, v) => {
    await think(i);
    const { data: db } = v; const u = await findUser(i.fields.getTextInputValue('name'));
    if (u.banned) throw new Stop('로블록스에서 정지된 계정은 등록할 수 없습니다.');
    if (db.people[i.user.id]?.rb?.id === u.id) throw new Stop('지금 등록된 계정과 같습니다.');
    const task = db.cfg.on.autoCheck ? await homework(u.id).catch((e) => { log.warn('아바타 읽기', e.message); return null; }) : null;
    const c = (db.checks[i.user.id] = { ...u, at: Date.now(), asked: null, task }); v.touch();
    return say(i, await card(c));
  });

  bot.part('check.look', async (i, v) => {
    const c = v.data.checks[i.user.id];
    if (!c?.task) throw new Stop('확인 중인 계정이 없습니다. 신원확인부터 다시 눌러 주세요.');
    if (Date.now() - (c.look ?? 0) < 4000) throw new Stop('방금 확인했습니다. 몇 초만 있다가 눌러 주세요.');
    c.look = Date.now(); await hold(i);
    if (Date.now() - c.task.at > LIFE) { c.task = await homework(c.id); v.touch(); return swap(i, await card(c, '시간이 지나서 확인할 것을 바꿨습니다.')); }
    let yes; try { yes = await passed(c); } catch (e) { log.warn('아바타 읽기', e.message); throw new Stop('지금 로블록스가 대답을 안 합니다. 잠시 뒤에 다시 누르거나 **잘 안 됨**을 눌러 주세요.'); }
    if (!yes) return swap(i, await card(c, c.task.off ? '아직 입고 있는 것으로 나옵니다. 바꾼 게 반영되는 데 30초쯤 걸리기도 합니다.' : '아직 새로 입은 게 없습니다. 바꾼 게 반영되는 데 30초쯤 걸리기도 합니다.'));
    const warn = await bind(bot, v, i.member, c, '아바타 확인');
    return swap(i, done(c, warn));
  });

  bot.part('check.ask', async (i, v) => {
    await hold(i);
    const { data: db } = v; const c = db.checks[i.user.id];
    if (!c) throw new Stop('확인 중인 계정이 없습니다. 신원확인부터 다시 눌러 주세요.');
    if (c.asked) throw new Stop('이미 확인을 요청했습니다. 지휘부가 보면 알려 드립니다.');
    const ch = i.guild.channels.cache.get(db.cfg.ch.review);
    if (!ch) throw new Stop('심사 채널이 없습니다. 서버 관리자에게 `/설정`에서 심사 채널을 정해 달라고 해 주세요.');
    const face = await headshot(c.id, 150); const owner = Object.entries(db.people).find(([id, p]) => p.rb?.id === c.id && id !== i.user.id)?.[0];
    const m = await ch.send(msg(box(TINT.warn,
      side(['### 신원확인 요청', `<@${i.user.id}> → [@${c.name}](${profileUrl(c.id)}) (${plain(c.nick)})`, `로블록스 가입 ${c.made ? T(c.made, 'D') : '모름'}, 디스코드 가입 ${T(i.user.createdTimestamp, 'D')}`, owner && `**이 계정은 <@${owner}> 이름으로 이미 등록돼 있습니다.**`], face && thumb(face, c.name)),
      text('-# 게임에서 만나 보거나 음성으로 이야기해 보고 눌러 주세요.'),
      row(btn(`check.yes:${i.user.id}`, '본인 맞음', GREEN), btn(`check.no:${i.user.id}`, '거절', RED)))));
    c.asked = m.id; v.touch();
    await swap(i, info('지휘부에 확인을 요청했습니다. 끝나면 개인 메시지로 알려 드립니다.'));
  });

  bot.part('check.yes', async (i, v, id) => {
    await hold(i);
    const c = v.data.checks[id]; delete v.data.checks[id]; const member = await i.guild.members.fetch(id).catch(() => null);
    if (!c || !member) return swap(i, info(`신원확인 요청이 이미 처리됐거나 서버에 없는 사람입니다. <@${id}>`));
    const warn = await bind(bot, v, member, c, `${i.member.displayName} 확인`);
    await swap(i, box(TINT.good, text(`<@${id}> → [@${c.name}](${profileUrl(c.id)}) 본인 확인`, `-# ${plain(i.member.displayName)}, ${T(Date.now())}`)));
    await dm(member, [done(c, warn), text(`-# ${plain(i.guild.name)}`)]);
  }, { staff: true });
  bot.part('check.no', async (i, v, id) => {
    await hold(i);
    const c = v.data.checks[id]; delete v.data.checks[id]; v.touch();
    await swap(i, box(TINT.mute, text(`<@${id}> → @${c?.name ?? '?'} 거절`, `-# ${plain(i.member.displayName)}, ${T(Date.now())}`)));
    const member = await i.guild.members.fetch(id).catch(() => null);
    if (member) await dm(member, no(`**${plain(i.guild.name)}** 신원확인이 거절됐습니다. 계정을 다시 확인하고 신청해 주세요.`));
  }, { staff: true });

  // 끝까지 안 한 확인은 이틀 뒤에, 처리된 입대 신청은 두 달 뒤에 지운다.
  bot.every(6 * 3600e3, () => {
    const now = Date.now();
    for (const v of bot.store.list()) {
      for (const [id, c] of Object.entries(v.data.checks)) if (now - c.at > 2 * 86400e3 && !c.asked) { delete v.data.checks[id]; v.touch(); }
      for (const [id, a] of Object.entries(v.data.apps)) if (a.state !== 'wait' && now - a.at > 60 * 86400e3) { delete v.data.apps[id]; v.touch(); }
    }
  });
};

const done = (c, warn) => box(TINT.good, text('### 신원확인 완료', `로블록스 [@${c.name}](${profileUrl(c.id)}) 계정으로 등록했습니다.`, warn && `-# ${warn}`));

async function bind(bot, v, member, c, how) {
  const { data: db } = v; const p = person(db, member.id); const { verified } = db.cfg.role;
  // 확인을 통과한 쪽이 진짜 주인이다. 먼저 등록한 사람이 있으면 그쪽에서 뗀다.
  const old = Object.entries(db.people).find(([id, x]) => x.rb?.id === c.id && id !== member.id);
  if (old) {
    old[1].rb = null; jot(old[1], '신원확인', `@${c.name} 계정이 다른 사람에게 넘어감`);
    const m = await member.guild.members.fetch(old[0]).catch(() => null);
    if (m && verified && m.roles.cache.has(verified)) await m.roles.remove(verified, '상황실: 계정 주인이 바뀜').catch(() => {});
    bot.record(v, TINT.warn, [`**신원확인이 옮겨짐**  [@${c.name}](${profileUrl(c.id)}) 계정이 <@${old[0]}>에서 <@${member.id}>에게 넘어갔습니다.`]);
  }
  p.rb = { id: c.id, name: c.name, nick: c.nick, made: c.made, at: Date.now(), how };
  delete db.checks[member.id];
  jot(p, '신원확인', `@${c.name} (${how})`); v.touch();
  if (verified && member.guild.roles.cache.has(verified) && !member.roles.cache.has(verified)) await member.roles.add(verified, '상황실: 신원확인');
  const warn = await fixNick(member, v).catch((e) => { log.warn('별명', e.message); return '별명은 못 바꿨습니다.'; });
  bot.record(v, TINT.good, `**신원확인**  <@${member.id}> → [@${c.name}](${profileUrl(c.id)}), ${plain(how)}`);
  return warn;
}
