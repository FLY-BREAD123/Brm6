// 계급장, 병과, 팀 배지를 봇 전용 이모지로 올린다. 서버의 이모지 칸은 쓰지 않는다.
import { readdirSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { log } from '../lib/util.js';

const DIR = new URL('../../assets/emoji/', import.meta.url);
const map = new Map();

export async function syncEmoji(app) {
  const have = await app.emojis.fetch(); const todo = [];
  for (const f of readdirSync(DIR).filter((x) => x.endsWith('.png'))) {
    const key = f.slice(0, -4); const png = readFileSync(new URL(f, DIR));
    const name = `${key}_${createHash('sha1').update(png).digest('hex').slice(0, 5)}`; // 그림이 바뀌면 이름도 바뀐다
    const e = have.find((x) => x.name === name);
    if (e) map.set(key, { id: e.id, name }); else todo.push({ key, name, png });
  }
  // 처음 켤 때는 스무 장 넘게 올려야 한다. 디스코드가 천천히 받으면 오래 걸릴 수 있어서 봇을 먼저 켜고 뒤에서 올린다.
  (async () => {
    for (const { key, name, png } of todo) {
      try { const e = await app.emojis.create({ name, attachment: png }); map.set(key, { id: e.id, name }); } catch (err) { log.warn('이모지 올리기 실패', key, err.message); continue; }
      for (const old of have.filter((x) => x.name !== name && x.name.replace(/_[0-9a-f]{5}$/, '') === key).values()) app.emojis.delete(old).catch(() => {});
    }
    if (todo.length) log.info(`이모지 ${todo.length}개를 올렸습니다.`);
  })();
}

/** 글 속에 넣는 이모지. 아직 없으면 빈칸. */
export const em = (key) => { const e = map.get(key); return e ? `<:${e.name}:${e.id}>` : ''; };
/** 버튼이나 메뉴에 붙이는 이모지 */
export const eo = (key) => map.get(key);
