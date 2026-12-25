// BRM5 상황실 — 시작점
import { Bot } from './core/bot.js';
import { startWeb } from './web/server.js';
import { log } from './lib/util.js';
import setup from './features/setup.js';
import verify from './features/verify.js';
import enlist from './features/enlist.js';
import personnel from './features/personnel.js';
import ops from './features/ops.js';
import moderation from './features/moderation.js';
import guard from './features/guard.js';
import tickets from './features/tickets.js';
import game from './features/game.js';
import settings from './features/settings.js';
import help from './features/help.js';

process.on('unhandledRejection', (e) => log.error('놓친 오류', e));

const bot = new Bot([setup, verify, enlist, personnel, ops, moderation, guard, tickets, game, settings, help]);
startWeb(bot); // 렌더는 포트가 열려야 배포가 됐다고 본다. 디스코드보다 먼저 연다.

let ending = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (ending) return; ending = true;
    log.info('끄기 전에 기록을 저장합니다.');
    await Promise.race([bot.stop(), new Promise((r) => setTimeout(r, 20e3))]).catch((e) => log.error('끄는 중', e));
    process.exit(0);
  });
}

bot.start().catch((e) => { log.error('시작 실패', e); process.exit(1); });
