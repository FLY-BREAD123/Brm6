// 렌더 주소를 열면 나오는 상태 페이지와, 무료 서비스가 잠들지 않게 하는 알람
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { env } from '../env.js';
import { log } from '../lib/util.js';
import { page } from './page.js';

const FILES = { '/map.webp': ['image/webp', 'map.webp'], '/ring.webp': ['image/webp', 'ring.webp'], '/icon.png': ['image/png', 'icon.png'] };
const read = (f) => readFileSync(new URL(`../../assets/brand/${f}`, import.meta.url));

export function snapshot(bot) {
  const g = bot.client?.guilds?.cache; const now = bot.game;
  return {
    phase: bot.phase, retryAt: bot.retryAt, since: bot.since, invite: bot.inviteUrl, name: bot.client?.user?.username ?? bot.app?.name ?? null,
    guilds: g?.size ?? 0, people: g?.reduce((n, x) => n + (x.memberCount ?? 0), 0) ?? 0, ready: bot.live ? bot.store.list().filter((v) => v.data.cfg.role.staff).length : 0, notes: [...bot.notes],
    game: now ? { playing: now.playing, updated: now.updated, at: now.at, hist: (bot.live ? bot.store.list()[0]?.data.game.hist : null) ?? [] } : null,
  };
}

export function startWeb(bot) {
  const srv = createServer((q, a) => {
    const path = new URL(q.url, 'http://x').pathname;
    const send = (code, type, body, cache = 'no-store') => { a.writeHead(code, { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' }); a.end(q.method === 'HEAD' ? undefined : body); };
    if (q.method !== 'GET' && q.method !== 'HEAD') return send(405, 'text/plain', '');
    if (path === '/healthz') return send(200, 'text/plain', 'ok'); // 토큰이 틀려도 페이지는 떠 있어야 무엇이 문제인지 볼 수 있다
    if (path === '/status.json') return send(200, 'application/json', JSON.stringify(snapshot(bot)));
    if (path === '/invite' && bot.inviteUrl) { a.writeHead(302, { location: bot.inviteUrl }); return a.end(); }
    if (FILES[path]) return send(200, FILES[path][0], read(FILES[path][1]), 'public, max-age=86400');
    if (path === '/') return send(200, 'text/html; charset=utf-8', page(snapshot(bot)));
    return send(404, 'text/plain; charset=utf-8', '없는 주소입니다.');
  });
  srv.listen(env.port, '0.0.0.0', () => log.info(`상태 페이지를 ${env.port}번 포트에 열었습니다.`));

  // 렌더 무료 서비스는 15분 동안 아무도 안 찾아오면 잠든다. 봇은 잠들면 오프라인이 되니 10분마다 내 주소를 두드린다.
  if (env.publicUrl && env.keepAwake) setInterval(() => fetch(`${env.publicUrl}/healthz`, { signal: AbortSignal.timeout(20e3) }).catch(() => {}), 10 * 60e3).unref();
  return srv;
}
