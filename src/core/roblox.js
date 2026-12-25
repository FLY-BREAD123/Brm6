// 로블록스 공개 정보. 로그인이나 쿠키는 쓰지 않는다.
import { env } from '../env.js';
import { GAME } from '../config.js';
import { Stop, sleep, log } from '../lib/util.js';

const at = (sub, path) => (env.robloxBase ? `${env.robloxBase}/${sub}${path}` : `https://${sub}.roblox.com${path}`);

async function call(sub, path, body) {
  for (let i = 0; ; i++) {
    let r;
    try {
      r = await fetch(at(sub, path), {
        method: body ? 'POST' : 'GET',
        headers: { accept: 'application/json', ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(7000),
      });
    } catch (e) { if (i >= 2) throw new Error(`로블록스 응답 없음 (${e.name})`); }
    if (r?.ok) return r.json();
    if (r && r.status < 500 && r.status !== 429) { const e = new Error(`로블록스 ${r.status}`); e.status = r.status; throw e; }
    if (i >= 2) throw new Error(`로블록스 ${r?.status ?? '연결 실패'}`);
    await sleep(600 * 2 ** i);
  }
}

const cache = new Map();
async function keep(key, ms, make) {
  const c = cache.get(key);
  if (c && c.until > Date.now()) return c.v;
  const v = await make();
  if (v != null) cache.set(key, { v, until: Date.now() + ms });
  if (cache.size > 800) cache.delete(cache.keys().next().value);
  return v;
}

const NAME = /^(?=.{3,20}$)[A-Za-z0-9]+(?:_[A-Za-z0-9]+)?$/;

/** 아이디(@ 뒤에 붙는 이름)로 계정을 찾는다. */
export async function findUser(raw) {
  const name = String(raw).trim().replace(/^@/, '');
  if (!NAME.test(name)) throw new Stop('로블록스 아이디는 영어, 숫자, 밑줄만 들어갑니다. 닉네임(표시 이름)이 아니라 프로필에서 @ 뒤에 있는 걸 적어 주세요.');
  let hit;
  try { hit = (await call('users', '/v1/usernames/users', { usernames: [name], excludeBannedUsers: false })).data?.[0]; }
  catch (e) { log.warn('로블록스 아이디 조회:', e.message); throw new Stop('지금 로블록스가 대답을 안 합니다. 1분 뒤에 다시 해 주세요.'); }
  if (!hit) throw new Stop(`\`${name}\`라는 로블록스 아이디를 못 찾았습니다. 철자를 확인해 주세요.`);
  const more = await userById(hit.id).catch(() => null);
  return { id: hit.id, name: hit.name, nick: hit.displayName, made: more?.created ? Date.parse(more.created) : null, banned: !!more?.isBanned };
}

export const userById = (id) => keep(`u${id}`, 3600e3, () => call('users', `/v1/users/${id}`));
export const profileUrl = (id) => `https://www.roblox.com/users/${id}/profile`;

/** 얼굴 사진 주소. 로블록스가 아직 만드는 중이면 null. */
export const headshot = (id, size = 420) => keep(`h${id}.${size}`, 1800e3, async () => {
  for (let i = 0; i < 2; i++) {
    const d = (await call('thumbnails', `/v1/users/avatar-headshot?userIds=${id}&size=${size}x${size}&format=Png&isCircular=false`)).data?.[0];
    if (d?.state === 'Completed') return d.imageUrl;
    if (d?.state !== 'Pending') return null;
    await sleep(900);
  }
  return null;
}).catch(() => null);

/** 아바타가 지금 입고 있는 것들 */
export const wearing = async (id) => ((await call('avatar', `/v1/users/${id}/avatar`)).assets ?? []).map((a) => ({ id: a.id, name: a.name, type: a.assetType?.id }));

/** BRM5 지금 상태 */
export async function gameNow() {
  const [g, v] = await Promise.all([
    call('games', `/v1/games?universeIds=${GAME.universeId}`),
    call('games', `/v1/games/votes?universeIds=${GAME.universeId}`).catch(() => null),
  ]);
  const d = g.data?.[0];
  if (!d) throw new Error('게임 정보가 비어 있음');
  const up = v?.data?.[0]?.upVotes ?? 0; const down = v?.data?.[0]?.downVotes ?? 0;
  return { playing: d.playing, visits: d.visits, favorites: d.favoritedCount, updated: Date.parse(d.updated), like: up + down ? up / (up + down) : null, at: Date.now() };
}

export const gameIcon = () => keep('icon', 6 * 3600e3, async () => (await call('thumbnails', `/v1/games/icons?universeIds=${GAME.universeId}&size=256x256&format=Png&isCircular=false`)).data?.[0]?.imageUrl ?? null).catch(() => null);
