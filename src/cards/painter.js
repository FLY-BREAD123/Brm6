// 그림만 그리는 일꾼 스레드
import { parentPort } from 'node:worker_threads';
import { opCard } from './op-card.js';
import { serviceCard } from './service-card.js';
import { gameCard } from './game-card.js';

const MAKE = { op: opCard, record: serviceCard, game: gameCard };
let line = Promise.resolve(); // 한 번에 하나씩 그려야 메모리를 덜 쓴다

parentPort.on('message', ({ id, kind, args }) => {
  line = line.then(async () => {
    try { parentPort.postMessage({ id, out: await MAKE[kind](...args) }); } catch (e) { parentPort.postMessage({ id, err: e.stack ?? String(e) }); }
  });
});
