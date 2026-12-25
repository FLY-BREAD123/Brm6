// BRM5 현황판과 업데이트 알림
import { GAME } from '../config.js';
import { TINT } from '../theme.js';
import { gameNow } from '../core/roblox.js';
import { gameCard } from '../cards/studio.js';
import { Stop, log, num } from '../lib/util.js';
import { T } from '../lib/time.js';
import { say, think } from '../lib/act.js';
import { box, link, msg, picture, row, text } from '../lib/ui.js';
import { putPanel } from './setup.js';

const MIN = 60e3; const HOUR = 3600e3;
const big = (n) => { const e = Math.floor(n / 1e8); const m = Math.floor((n % 1e8) / 1e4); return e ? `${e}억${m ? ` ${num(m)}만` : ''}` : m ? `${num(m)}만` : num(n); };
const links = () => row(link(GAME.url, '게임 열기'), link(GAME.wiki, '위키'));

export default (bot) => {
  let now = null; let fails = 0; const drawn = new Map();
  const card = async (v, live) => box(TINT.main, picture('attachment://brm5.webp', `BRM5 접속자 ${num(now.playing)}명`),
    text(`마지막 업데이트 ${T(now.updated, 'f')} (${T(now.updated, 'R')})`, `누적 방문 ${big(now.visits)}번${now.like ? `, 좋아요 ${Math.round(now.like * 100)}%` : ''}`), links(), live && text(`-# 10분마다 새로 고칩니다. ${T(now.at, 'R')} 확인`));
  const pic = async (v) => ({ attachment: await gameCard(v.data.game.hist, now), name: 'brm5.webp' });

  async function panel(guild, v) {
    const ch = v.data.cfg.ch.news; if (!ch || !now || !guild.channels.cache.has(ch)) return;
    await putPanel(guild, v, 'news', ch, msg(await card(v, true), { files: [await pic(v)] })); drawn.set(guild.id, Date.now());
  }
  bot.panels.push(async (guild, v, packs) => { if (!packs.has('news')) return; if (!now) await poll(); await panel(guild, v); });

  async function announce(guild, v) {
    const { data: db } = v; const ch = guild.channels.cache.get(db.cfg.ch.news); if (!ch) return;
    const role = guild.roles.cache.get(db.cfg.role.pingNews); const last = db.game.said;
    const body = (again) => box(TINT.live, text('### BRM5 업데이트', `${T(now.updated, 'F')}에 새 버전이 올라왔습니다.${again ? ` (이어서 ${again}번 더 고침)` : ''}`, '게임 안에 있었다면 나갔다가 다시 들어와야 바뀝니다. 무엇이 바뀌었는지는 위키나 공식 디스코드에 올라옵니다.'), links());
    // 개발자가 몇 분 간격으로 여러 번 올리는 일이 많다. 그때마다 부르지 않고 먼저 쓴 글만 고친다.
    if (last && now.updated - last.at < 3 * HOUR) { last.n += 1; await ch.messages.edit(last.id, msg(body(last.n))).catch(() => {}); return; }
    const m = await ch.send(msg([role && text(`<@&${role.id}>`), body(0)], { roles: role ? [role.id] : [] })); db.game.said = { id: m.id, at: now.updated, n: 0 };
  }

  async function poll() {
    try { now = await gameNow(); fails = 0; } catch (e) { if (++fails % 6 === 1) log.warn('BRM5 정보:', e.message); return; }
    bot.game = now; bot.status(`BRM5 ${num(now.playing)}명 접속 중`);
    for (const v of bot.store.list()) {
      const g = v.data.game; const last = g.hist.at(-1);
      if (!last || now.at - last[0] > 9.5 * MIN) { g.hist.push([now.at, now.playing]); g.hist = g.hist.filter(([t]) => now.at - t < 25 * HOUR); v.touch(HOUR); }
      if (g.updated && now.updated > g.updated + MIN) { await announce(v.guild, v).catch((e) => log.warn('업데이트 알림', e.message)); v.touch(); }
      if (g.updated !== now.updated) { g.updated = now.updated; v.touch(HOUR); }
      if (v.data.cfg.panel.news && Date.now() - (drawn.get(v.guild.id) ?? 0) > 9.5 * MIN) await panel(v.guild, v).catch((e) => log.warn('현황판', e.message));
    }
  }
  bot.gamePoll = poll;
  bot.every(5 * MIN, poll);
  bot.onStart(() => { poll().catch(() => {}); });

  bot.command({
    name: '현황', description: 'BRM5에 지금 몇 명이 있는지 봅니다',
    run: async (i, v) => {
      await think(i, true); if (!now || Date.now() - now.at > 2 * MIN) await poll();
      if (!now) throw new Stop('지금 로블록스가 대답을 안 합니다. 잠시 뒤에 다시 해 주세요.');
      return say(i, await card(v, false), { eph: false, files: [await pic(v)] });
    },
  });
};
