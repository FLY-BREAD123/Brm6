// /설정 — 채널, 역할, 켜고 끄는 기능, 경고 단계
import { ChannelType as Ch, PermissionFlagsBits as P } from 'discord.js';
import { TEAMS } from '../config.js';
import { TINT } from '../theme.js';
import { Stop } from '../lib/util.js';
import { parseSpan, span } from '../lib/time.js';
import { hold, say, swap } from '../lib/act.js';
import { teamsOf, tooHigh } from '../lib/teams.js';
import { box, btn, field, form, input, link, menu, pickChannel, pickRole, row, text } from '../lib/ui.js';
import { stepText, stepsOf } from './moderation.js';

const PLACES = {
  'ch.ops': ['작전 게시판', '작전 글이 올라가는 곳'], 'ch.orders': ['인사명령', '입대, 진급, 훈장 소식'], 'ch.review': ['심사', '신원확인, 입대, 진급 심사'],
  'ch.news': ['BRM5 소식', '현황판과 업데이트 알림'], 'ch.log': ['상황일지', '입장, 제재, 지워진 메시지'], 'ch.welcome': ['환영 인사', '새로 온 사람에게 인사하는 곳'],
  'role.staff': ['지휘부', '심사와 제재를 하는 역할'], 'role.member': ['대원', '입대하면 받는 역할'], 'role.verified': ['신원확인', '로블록스 계정을 등록하면 받는 역할'],
  ...Object.fromEntries(TEAMS.map((t) => [`team.${t.key}`, [t.name, `${t.duty}. 디스코드 역할 고르기`]])),
  'role.pingOps': ['작전 알림', '새 작전 때 부르는 역할'], 'role.pingNews': ['업데이트 알림', 'BRM5 업데이트 때 부르는 역할'],
};
const FLAGS = {
  needVerify: ['신원확인 필수', '확인한 사람만 입대 신청과 작전 참가'], autoCheck: ['아바타로 신원확인', '끄면 지휘부가 한 명씩 보고 확인'], autoRank: ['자동 진급', '병장까지는 공적이 차면 바로 진급'], nick: ['별명 맞추기', '[계급] 로블록스아이디 로 바꿈'],
  voice: ['작전 음성방', '작전 30분 전에 열고 끝나면 지움'], flood: ['도배 차단', '5초에 7개 이상이면 5분 타임아웃'], raid: ['단체 난입 차단', '30초에 10명 이상이면 초대를 1시간 막음'],
};
const show = (key, id) => (id ? (key.startsWith('ch') ? `<#${id}>` : `<@&${id}>`) : '없음');
const val = (cfg, key) => { const [a, b] = key.split('.'); return cfg[a][b] ?? null; };

function home(bot, i, v) {
  const teams = teamsOf(i.guild, v.data); const high = tooHigh(i.guild, teams); // 이름이 맞는 팀 역할은 여기서 저절로 이어진다
  const { cfg } = v.data; const miss = bot.missing(i.guild); const c = (k) => `${PLACES[k][0]} ${show(k, val(cfg, k))}`;
  return [box(TINT.main,
    text('### 상황실 설정'),
    text('**채널**', ['ch.ops', 'ch.orders', 'ch.review'].map(c).join(', '), ['ch.news', 'ch.log', 'ch.welcome'].map(c).join(', '), '**역할**', ['role.staff', 'role.member', 'role.verified'].map(c).join(', '), ['role.pingOps', 'role.pingNews'].map(c).join(', '),
      '**팀**', TEAMS.map((t) => `${t.name} ${show('team', teams.find((x) => x.key === t.key)?.r.id)}`).join(', '),
      '**경고가 쌓이면**', stepsOf(v.data).map(stepText).join(', ') || '아무 일도 안 함'),
    row(menu('set.what', '채널이나 역할 바꾸기', Object.entries(PLACES).map(([value, [label, description]]) => ({ label: `${{ ch: '채널', role: '역할', team: '팀' }[value.split('.')[0]]}  ${label}`, value, description })))),
    row(menu('set.flags', '켜 둘 기능', Object.entries(FLAGS).map(([value, [label, description]]) => ({ label, value, description, default: !!cfg.on[value] })), { min: 0, max: Object.keys(FLAGS).length })),
    row(btn('set.steps', '경고 단계 바꾸기'))),
  (miss.length || bot.notes.size || v.problem || high) && box(TINT.warn, text('**손봐야 할 것**', v.problem, high, [...bot.notes], miss.length > 0 && `봇에게 빠진 권한이 있습니다: ${miss.join(', ')}`), miss.length > 0 && row(link(bot.inviteTo(i.guildId), '권한 채워서 다시 초대')))];
}
export default (bot) => {
  const A = { admin: true };
  bot.command({ name: '설정', description: '채널, 역할, 기능을 바꿉니다', admin: true, run: (i, v) => say(i, home(bot, i, v)) });
  bot.part('set.home', (i, v) => swap(i, home(bot, i, v)), A);
  bot.part('set.what', (i, v) => {
    const k = i.values[0]; const [label, hint] = PLACES[k]; const pick = k.startsWith('ch') ? pickChannel(`set.to:${k}`, '채널 고르기', { types: [Ch.GuildText, Ch.GuildAnnouncement] }) : pickRole(`set.to:${k}`, '역할 고르기');
    return swap(i, box(TINT.main, text(`### ${label}`, hint, `지금: ${show(k, val(v.data.cfg, k))}`), row(pick), row(btn(`set.clear:${k}`, '비우기'), btn('set.home', '뒤로'))));
  }, A);
  const put = (v, k, id) => { const [a, b] = k.split('.'); v.data.cfg[a][b] = id; v.touch(); };
  bot.part('set.to', (i, v, k) => {
    const id = i.values[0];
    if (!k.startsWith('ch')) { const r = i.guild.roles.cache.get(id); if (r.managed || id === i.guild.id) throw new Stop('봇이나 디스코드가 관리하는 역할은 고를 수 없습니다.'); if (k.startsWith('role') && k !== 'role.staff' && !r.editable) throw new Stop('봇 역할보다 위에 있는 역할이라 봇이 줄 수 없습니다. 서버 설정 → 역할에서 순서를 바꿔 주세요.'); }
    else {
      const need = [P.ViewChannel, P.SendMessages, P.AttachFiles, P.EmbedLinks, P.ReadMessageHistory, ...(k === 'ch.ops' ? [P.CreatePublicThreads, P.SendMessagesInThreads] : [])];
      if (!i.guild.channels.cache.get(id)?.permissionsFor(i.guild.members.me)?.has(need)) throw new Stop(`<#${id}>에 봇이 글을 쓸 수 없습니다. 그 채널 설정 → 권한에서 봇에게 채널 보기, 메시지 보내기, 파일 첨부${k === 'ch.ops' ? ', 공개 스레드 만들기' : ''}를 허용해 주세요.`);
    }
    const twin = k.startsWith('team') && teamsOf(i.guild, v.data).find((t) => t.r.id === id && `team.${t.key}` !== k); if (twin) throw new Stop(`<@&${id}>은 이미 ${twin.name} 역할입니다.`);
    put(v, k, id); if (k.startsWith('team')) bot.gate?.(i.guild, v); return swap(i, home(bot, i, v));
  }, A);
  bot.part('set.clear', (i, v, k) => { put(v, k, null); if (k.startsWith('team')) bot.gate?.(i.guild, v); return swap(i, home(bot, i, v)); }, A);
  bot.part('set.flags', (i, v) => { for (const k of Object.keys(FLAGS)) v.data.cfg.on[k] = i.values.includes(k); v.touch(); return swap(i, home(bot, i, v)); }, A);

  bot.part('set.steps', (i, v) => i.showModal(form('set.steps2', '경고 단계', field('한 줄에 하나씩', input('s', { long: true, need: false, max: 300, value: stepsOf(v.data).map((s) => `${s.at}회 ${s.act === 'timeout' ? span(s.min * 60e3) : { kick: '추방', ban: '차단' }[s.act]}`).join('\n') }), '예: 3회 1시간, 5회 1일, 7회 추방. 비우면 안 씁니다'))), A);
  bot.part('set.steps2', async (i, v) => {
    const steps = i.fields.getTextInputValue('s').split(/\n|,|\//).map((l) => l.trim()).filter(Boolean).map((l) => {
      const m = /^(\d{1,2})\s*회?\s*[:=]?\s*(.+)$/.exec(l); const at = +m?.[1]; const w = m?.[2]?.replace(/\s*타임아웃$/, '').trim(); const min = parseSpan(w);
      if (!at || !(min || w === '추방' || w === '차단') || min > 40320) throw new Stop(`이 줄을 못 읽었습니다: \`${l.slice(0, 60)}\`\n\`3회 1시간\`이나 \`7회 추방\`처럼 적어 주세요.`);
      return min ? { at, act: 'timeout', min } : { at, act: w === '추방' ? 'kick' : 'ban' };
    });
    await hold(i); v.data.cfg.steps = steps.sort((a, b) => a.at - b.at); v.touch(); return swap(i, home(bot, i, v));
  }, A);
};
