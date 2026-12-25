import { randomBytes } from 'node:crypto';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const uid = (n = 4) => randomBytes(n).toString('hex');
export const clip = (s, n) => ((s = String(s ?? '')), s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const num = (n) => Number(n ?? 0).toLocaleString('ko-KR');
export const uniq = (a) => [...new Set(a)];

// 사람이 쓴 글을 디스코드에 그대로 넣을 때 꾸밈 기호와 멘션을 죽인다.
export const plain = (s) => String(s ?? '').replace(/([\\*_~`|>#[\]()])/g, '\\$1').replace(/@/g, '@\u200b').replace(/<(?=[@#:a/])/g, '<\u200b');
export const quote = (s) => plain(s).split('\n').map((l) => `> ${l}`).join('\n');

// 받침에 맞춰 조사를 고른다: josa('일병', '을/를')
export function josa(word, pair) {
  const [a, b] = pair.split('/');
  const w = String(word).replace(/[^가-힣0-9A-Za-z]+$/, '');
  const c = w.charCodeAt(w.length - 1);
  if (c >= 0xac00 && c <= 0xd7a3) {
    const f = (c - 0xac00) % 28;
    if (pair === '으로/로') return word + (f && f !== 8 ? a : b);
    return word + (f ? a : b);
  }
  const last = w.at(-1) ?? '';
  const has = pair === '으로/로' ? /[036]$/.test(last) : /[013678lmnrLMNR]$/.test(last);
  return word + (has ? a : b);
}

// 사용자에게 그대로 보여 줄 말. 고장이 아니라 "안 됩니다"에 가깝다.
export class Stop extends Error {}

export const log = {
  info: (...a) => console.log(stamp(), ...a),
  warn: (...a) => console.warn(stamp(), '주의', ...a),
  error: (...a) => console.error(stamp(), '오류', ...a),
};
const stamp = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 19).replace('T', ' ');
