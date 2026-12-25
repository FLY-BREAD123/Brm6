// 교대 근무.
// 렌더는 새 버전을 올릴 때 새 봇을 먼저 켜고 옛 봇을 나중에 끈다. 1분쯤 둘이 같이 떠 있는데,
// 그때 둘 다 기록을 저장하면 서로 덮어쓴다. 그래서 새 봇이 봇-데이터 채널에 "교대 요청"을 올리면
// 옛 봇은 하던 일을 저장하고 손을 뗀 뒤 "교대 완료"로 답한다.
import { randomBytes } from 'node:crypto';
import { log, sleep } from '../lib/util.js';

const RE = /^(교대 요청|교대 완료|생존 확인|근무 중) `([\w-]+)`$/;

export class Relay {
  id = `${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
  #wait = new Map();

  constructor(bot) {
    this.bot = bot;
    bot.client.on('messageCreate', (m) => this.#hear(m).catch((e) => log.warn('교대 처리:', e.message)));
    bot.client.on('messageUpdate', (_, m) => {
      const [, word, id] = RE.exec(m.content ?? '') ?? [];
      if (id === this.id && (word === '교대 완료' || word === '근무 중')) this.#wait.get(m.id)?.(true);
    });
  }

  async #hear(m) {
    if (m.author?.id !== this.bot.client.user?.id) return;
    const [, word, id] = RE.exec(m.content ?? '') ?? [];
    if (!id || id === this.id || this.bot.phase !== 'live') return;
    if (word === '생존 확인') await m.edit(`근무 중 \`${id}\``);
    if (word === '교대 요청') {
      await this.bot.stepDown();
      await m.edit(`교대 완료 \`${id}\``);
    }
  }

  async #ask(ch, word, ms) {
    const m = await ch.send(`${word} \`${this.id}\``);
    const yes = await Promise.race([new Promise((r) => this.#wait.set(m.id, r)), sleep(ms).then(() => false)]);
    this.#wait.delete(m.id);
    m.delete().catch(() => {});
    return yes;
  }

  /** 먼저 돌던 봇이 있으면 저장하고 물러나게 한다. */
  async takeOver(channels) {
    const got = await Promise.allSettled(channels.map((c) => this.#ask(c, '교대 요청', 4000)));
    if (got.some((g) => g.value)) log.info('먼저 돌던 봇과 교대했습니다.');
  }

  /** 물러난 뒤에 지금 일하는 봇이 아직 살아 있는지 본다. */
  async someoneOn(channels) {
    for (const c of channels.slice(0, 3)) if (await this.#ask(c, '생존 확인', 6000).catch(() => false)) return true;
    return false;
  }
}
