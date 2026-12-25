// 입대 안내판과 입대 신청 심사
import { fileURLToPath } from 'node:url';
import { CLASSES, RANKS, classOf } from '../config.js';
import { TINT } from '../theme.js';
import { headshot, profileUrl } from '../core/roblox.js';
import { em, eo } from '../core/emoji.js';
import { Stop, josa, plain, quote } from '../lib/util.js';
import { T, span } from '../lib/time.js';
import { dm, hold, say, swap, think } from '../lib/act.js';
import { person, rankName, setRank } from '../lib/people.js';
import { BLUE, GREEN, RED, box, btn, choose, field, form, info, input, line, msg, no, ok, picture, row, side, text, thumb } from '../lib/ui.js';
import { putPanel } from './setup.js';
import { openRoom } from './tickets.js';

const HEAD = fileURLToPath(new URL('../../assets/brand/gate.png', import.meta.url));
const COOL = 24 * 3600e3;

export default (bot) => {
  bot.panels.push(async (guild, v, packs) => {
    if (!packs.has('gate')) return;
    const { role, ch } = v.data.cfg;
    await putPanel(guild, v, 'gate', ch.gate, msg(box(TINT.main,
      picture('attachment://gate.png', '입대 안내'),
      text('**1. 신원확인**  로블록스 계정을 등록합니다. 한 번만 하면 됩니다.', '**2. 입대 신청**  병과와 활동 시간을 적어 내면 지휘부가 심사합니다.'),
      row(btn('gate.check', '신원확인', BLUE), btn('gate.join', '입대 신청', GREEN)),
      (role.pingOps || role.pingNews) && line(),
      (role.pingOps || role.pingNews) && text('알림은 받고 싶은 것만 켜세요. 다시 누르면 꺼집니다.'),
      (role.pingOps || role.pingNews) && row(role.pingOps && btn('gate.ping:pingOps', '작전 알림'), role.pingNews && btn('gate.ping:pingNews', 'BRM5 업데이트 알림'))),
    { files: [HEAD] }));
  });

  bot.part('gate.ping', async (i, v, key) => {
    await think(i);
    const r = i.guild.roles.cache.get(v.data.cfg.role[key]);
    if (!r) throw new Stop('알림 역할이 없어졌습니다. 서버 관리자에게 `/설치`를 다시 해 달라고 해 주세요.');
    const had = i.member.roles.cache.has(r.id);
    await (had ? i.member.roles.remove(r) : i.member.roles.add(r));
    return say(i, had ? info(`${josa(r.name, '을/를')} 껐습니다.`) : ok(`${josa(r.name, '을/를')} 켰습니다.`));
  });

  bot.part('gate.join', async (i, v) => {
    const { data: db } = v; const p = db.people[i.user.id]; const app = db.apps[i.user.id];
    if (p?.rank) throw new Stop(`이미 ${rankName(i.guild, db, p.rank)}입니다.`);
    if (db.cfg.on.needVerify && !p?.rb) return say(i, box(TINT.warn, text('신원확인을 먼저 해 주세요. 1분이면 됩니다.'), row(btn('gate.check', '신원확인', BLUE))));
    if (app?.state === 'wait') throw new Stop(`${T(app.at, 'R')}에 낸 신청을 심사하고 있습니다.`);
    if (app?.state === 'no' && app.end + COOL > Date.now()) throw new Stop(`${T(app.end + COOL, 'R')}부터 다시 신청할 수 있습니다.`);
    return i.showModal(form('join.send', '입대 신청',
      field('하고 싶은 병과', choose('cls', CLASSES.map((c) => ({ label: c.name, value: c.key, description: c.hint, emoji: eo(`c_${c.key}`) })), { max: 2, hint: '두 개까지' })),
      field('BRM5는 얼마나 했나요', input('exp', { hint: '예: 1년쯤, 오픈월드 위주. 레벨 60' })),
      field('주로 언제 접속하나요', input('time', { hint: '예: 평일 밤 9시 이후, 주말 오후' })),
      field('하고 싶은 말', input('memo', { long: true, need: false, max: 500 }), '안 적어도 됩니다')));
  });

  bot.part('join.send', async (i, v) => {
    await think(i);
    const { data: db } = v; const ch = i.guild.channels.cache.get(db.cfg.ch.review);
    if (!ch) throw new Stop('심사 채널이 없습니다. 서버 관리자에게 `/설정`에서 심사 채널을 정해 달라고 해 주세요.');
    if (db.apps[i.user.id]?.state === 'wait') throw new Stop('이미 심사 중인 신청이 있습니다.');
    const f = i.fields; const p = person(db, i.user.id);
    const a = { state: 'wait', at: Date.now(), cls: [...f.getStringSelectValues('cls')], exp: f.getTextInputValue('exp'), time: f.getTextInputValue('time'), memo: f.getTextInputValue('memo') };
    const face = p.rb ? await headshot(p.rb.id, 150) : null; const warns = db.warns[i.user.id]?.filter((w) => !w.off).length ?? 0;
    const m = await ch.send(msg(box(TINT.main,
      side(['### 입대 신청', `<@${i.user.id}>  ${p.rb ? `[로블록스 프로필](${profileUrl(p.rb.id)})` : '신원확인 안 함'}`,
        `${p.rb?.made ? `로블록스 가입 ${T(p.rb.made, 'D')}, ` : ''}서버에 온 지 ${span(Date.now() - i.member.joinedTimestamp)}${warns ? `, **경고 ${warns}회**` : ''}`], face && thumb(face, p.rb?.name)),
      line(),
      text(`**병과**  ${a.cls.map((k) => `${em(`c_${k}`)} ${classOf(k).name}`).join(', ')}`, `**경력**  ${plain(a.exp)}`, `**시간**  ${plain(a.time)}`, a.memo && quote(a.memo)),
      row(btn(`join.ok:${i.user.id}`, '승인', GREEN), btn(`join.no:${i.user.id}`, '거절', RED), btn(`join.talk:${i.user.id}`, '면담 열기')))));
    db.apps[i.user.id] = { ...a, msg: m.id }; v.touch();
    return say(i, ok('신청서를 냈습니다. 지휘부가 보고 나면 개인 메시지로 알려 드립니다.'));
  });

  const pending = async (i, v, id) => {
    const a = v.data.apps[id];
    if (a?.state === 'wait') return a;
    await swap(i, info(`<@${id}> 신청은 이미 처리됐습니다.`));
    return null;
  };
  const close = (i, id, a, word, color, why) => swap(i, box(color,
    text(`### 입대 신청 ${word}`, `<@${id}>  ${a.cls.map((k) => classOf(k).name).join(', ')}`, why && `사유: ${plain(why)}`, `-# ${plain(i.member.displayName)}, ${T(Date.now())}`)));

  bot.part('join.ok', async (i, v, id) => {
    await hold(i);
    const a = await pending(i, v, id); if (!a) return;
    const member = await i.guild.members.fetch(id).catch(() => null);
    if (!member) { a.state = 'gone'; v.touch(); return close(i, id, a, '취소 (서버에서 나감)', TINT.mute); }
    a.state = 'ok'; a.end = Date.now();
    const p = person(v.data, id); p.want = a.cls;
    const { warn } = await setRank(bot, v, member, RANKS[0].key, { by: i.member.displayName });
    await close(i, id, a, '승인', TINT.good);
    const ops = v.data.cfg.ch.ops;
    await dm(member, box(TINT.good, text(`### ${plain(i.guild.name)} 입대 승인`, `${josa(rankName(i.guild, v.data, RANKS[0].key), '으로/로')} 등록됐습니다.`, ops && `작전은 <#${ops}>에서 신청하면 됩니다. 한 번 뛰면 ${rankName(i.guild, v.data, RANKS[1].key)}입니다.`)));
    if (warn) await say(i, info(warn));
  }, { staff: true });

  bot.part('join.no', (i, v, id) => i.showModal(form(`join.no2:${id}`, '입대 신청 거절', field('사유', input('why', { long: true, need: false, max: 300 }), '신청한 사람에게 그대로 갑니다. 비워도 됩니다.'))), { staff: true });
  bot.part('join.no2', async (i, v, id) => {
    await hold(i);
    const a = await pending(i, v, id); if (!a) return;
    const why = i.fields.getTextInputValue('why').trim();
    a.state = 'no'; a.end = Date.now(); v.touch();
    await close(i, id, a, '거절', TINT.mute, why);
    const member = await i.guild.members.fetch(id).catch(() => null);
    if (member) await dm(member, no(`**${plain(i.guild.name)}** 입대 신청이 거절됐습니다.`, why && `사유: ${plain(why)}`, '하루 뒤에 다시 신청할 수 있습니다.'));
  }, { staff: true });

  bot.part('join.talk', async (i, v, id) => {
    await think(i);
    const member = await i.guild.members.fetch(id).catch(() => null);
    if (!member) throw new Stop('서버에서 나간 사람입니다.');
    const ch = await openRoom(bot, v, member, 'talk', { by: i.member });
    return say(i, ok(`<#${ch.id}>에서 면담하면 됩니다.`));
  }, { staff: true });
};
