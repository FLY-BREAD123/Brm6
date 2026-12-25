// 그림 주문 창구. 무료 서버는 CPU가 느려서 지도 한 장에 1초가 넘게 걸리기도 한다.
// 그동안 버튼 대답이 밀리지 않도록 그리는 일은 다른 스레드에 맡긴다.
import { Worker } from 'node:worker_threads';
import { log } from '../lib/util.js';

let worker = null; let n = 0; const jobs = new Map();

function hire() {
  const w = new Worker(new URL('./painter.js', import.meta.url));
  w.on('message', ({ id, out, err }) => { const j = jobs.get(id); jobs.delete(id); if (!j) return; err ? j.no(new Error(err)) : j.ok(Buffer.from(out)); });
  const gone = (why) => { if (worker !== w) return; worker = null; for (const j of jobs.values()) j.no(new Error(`그림 일꾼이 멈춤: ${why}`)); jobs.clear(); };
  w.on('error', (e) => { log.error('그림', e.message); gone(e.message); });
  w.on('exit', (c) => gone(c));
  w.unref();
  return w;
}
const order = (kind) => (...args) => new Promise((ok, no) => { worker ??= hire(); const id = ++n; jobs.set(id, { ok, no }); worker.postMessage({ id, kind, args }); });

export const opCard = order('op');
export const serviceCard = order('record');
export const gameCard = order('game');
