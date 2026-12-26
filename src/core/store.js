// 기록 보관소.
// 렌더 무료 서버는 껐다 켜면 파일이 사라진다. 그래서 디스코드 서버마다 비공개 채널(봇-데이터)을 두고
// 거기에 기록 파일을 올려 쓴다. 따로 데이터베이스에 가입할 필요가 없고, 하루에 하나씩 7일치 백업이 남는다.
import { gzipSync, gunzipSync } from 'node:zlib';
import { AttachmentBuilder, ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { Stop, log, sleep, num } from '../lib/util.js';
import { ymd, hm } from '../lib/time.js';

export const TAG = '[brm5-hq]';
const SOON = 8e3;
const KEEP_DAYS = 7;

const blank = () => ({
  v: 1,
  rev: 0,
  cfg: {
    ch: {}, role: {}, rank: {}, team: {}, panel: {},
    on: { needVerify: true, autoCheck: true, autoRank: true, nick: true, voice: true, flood: true, raid: true },
  },
  people: {}, warns: {}, ops: {}, apps: {}, checks: {}, tickets: {},
  seq: { op: 0, order: 0, warn: 0, ticket: 0 },
  game: { updated: null, hist: [] },
});

// 예전 기록에 없던 칸을 새 기본값으로 채운다.
function fill(base, got) {
  for (const k of Object.keys(got ?? {})) {
    const both = base[k] && got[k] && typeof base[k] === 'object' && typeof got[k] === 'object' && !Array.isArray(got[k]);
    base[k] = both ? fill(base[k], got[k]) : got[k];
  }
  return base;
}

export class Vault {
  data = blank();
  problem = '기록을 불러오는 중입니다. 몇 초 뒤에 다시 눌러 주세요.'; // 저장이나 읽기가 안 되면 그 이유
  locked = true; // 기록을 다 읽기 전에는 잠가 둔다. 빈 기록으로 덮어쓰면 안 된다.
  dead = false; // 새로 읽은 보관소로 바뀌어서 안 쓰는 것
  #dirty = false; #due = Infinity; #timer = null; #writing = null; #fails = 0;
  #msg = null; #day = null;

  constructor(store, guild) { this.store = store; this.guild = guild; }

  get channel() {
    const all = this.guild.channels.cache.filter((c) => c.type === ChannelType.GuildText && (c.topic?.includes(TAG) || c.name === '봇-데이터'));
    return all.get(this.data.cfg.ch.data) ?? all.first() ?? null;
  }

  async open() {
    if (this.dead) return;
    try { await this.#load(); } catch (e) {
      this.locked = true; this.problem = `기록을 불러오지 못했습니다. 1분마다 다시 해 봅니다. (${e.message})`;
      log.error(this.guild.name, this.problem);
    }
    if (this.locked) setTimeout(() => this.open(), 60e3).unref();
  }

  async #load() {
    const fresh = () => { this.locked = false; this.problem = null; };
    const ch = this.channel;
    if (!ch) return fresh();
    const mine = (await ch.messages.fetch({ limit: 50 }))
      .filter((m) => m.author.id === this.guild.client.user.id && m.attachments.some((a) => a.name.endsWith('.json.gz')))
      .sort((a, b) => b.createdTimestamp - a.createdTimestamp);
    if (!mine.size) return fresh();
    let last;
    for (const m of mine.values()) {
      try {
        this.data = fill(blank(), await read(m.attachments.find((a) => a.name.endsWith('.json.gz')).url));
        this.#msg = m.id; this.#day = ymd(m.createdTimestamp); fresh();
        if (last) log.warn(this.guild.name, '최신 기록이 깨져서 이전 백업을 불러왔습니다.');
        return;
      } catch (e) { last = e; }
    }
    this.locked = true;
    this.problem = '봇-데이터 채널의 기록 파일을 읽지 못했습니다. 지우지 말고 잠시 기다려 주세요.';
    log.error(this.guild.name, '기록을 읽지 못함:', last?.message);
  }

  /** 바뀐 게 있다고 알린다. 잠깐 모았다가 한 번에 저장한다. */
  touch(within = SOON) {
    this.#dirty = true;
    const due = Date.now() + within;
    if (due >= this.#due) return;
    this.#due = due;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.flush().catch(() => {}), within);
    this.#timer.unref();
  }

  async flush() {
    if (this.#writing) await this.#writing;
    if (!this.#dirty || this.locked || this.dead || this.store.frozen) return;
    clearTimeout(this.#timer); this.#due = Infinity;
    this.#writing = this.#write().finally(() => { this.#writing = null; });
    await this.#writing;
  }

  async #write() {
    this.#dirty = false;
    try {
      const ch = this.channel ?? (await this.#make());
      this.data.cfg.ch.data = ch.id;
      this.data.rev += 1;
      const now = Date.now();
      const file = new AttachmentBuilder(gzipSync(JSON.stringify(this.data)), { name: `brm5-hq-${ymd(now)}.json.gz` });
      const content = `자동 저장 (기록 ${num(Object.keys(this.data.people).length)}명, ${ymd(now)} ${hm(now)})\n-# 봇이 쓰는 파일입니다. 지우면 그날 기록이 사라집니다.`;
      const put = async () => {
        const m = await ch.send({ content, files: [file] });
        this.#msg = m.id; this.#day = ymd(now);
        this.#prune(ch).catch(() => {});
      };
      if (this.#msg && this.#day === ymd(now)) {
        await ch.messages.edit(this.#msg, { content, files: [file], attachments: [] })
          .catch((e) => (e.code === 10008 ? put() : Promise.reject(e)));
      } else await put();
      this.problem = null; this.#fails = 0;
    } catch (e) {
      this.#dirty = true; this.#fails += 1;
      this.problem = e.code === 50013 || e.code === 50001
        ? '봇-데이터 채널을 만들거나 쓸 권한이 없습니다. 봇에게 채널 관리 권한을 주세요.'
        : `기록 저장 실패: ${e.message}`;
      log.error(this.guild.name, this.problem);
      this.touch(Math.min(15e3 * 2 ** this.#fails, 600e3));
    }
  }

  #make() {
    const { guild } = this;
    return guild.channels.create({
      name: '봇-데이터',
      type: ChannelType.GuildText,
      parent: guild.channels.cache.has(this.data.cfg.ch.staffCat) ? this.data.cfg.ch.staffCat : undefined,
      topic: `상황실 봇이 기록을 저장하는 채널입니다. 채널을 지우면 대원 기록이 전부 사라집니다. ${TAG}`,
      permissionOverwrites: [
        { id: guild.id, deny: [P.ViewChannel] },
        { id: guild.client.user.id, allow: [P.ViewChannel, P.SendMessages, P.AttachFiles, P.ReadMessageHistory, P.ManageMessages] },
      ],
      reason: '상황실 봇 기록 저장소',
    });
  }

  async #prune(ch) {
    const old = (await ch.messages.fetch({ limit: 100 }))
      .filter((m) => m.author.id === this.guild.client.user.id && m.attachments.some((a) => a.name.endsWith('.json.gz')))
      .sort((a, b) => b.createdTimestamp - a.createdTimestamp);
    for (const m of [...old.values()].slice(KEEP_DAYS)) await m.delete();
  }
}

async function read(url) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15e3) });
      if (!r.ok) throw new Error(`파일 받기 ${r.status}`);
      const b = Buffer.from(await r.arrayBuffer()); // 내려받으면서 압축이 이미 풀려 있을 수도 있다
      const d = JSON.parse((b[0] === 0x1f && b[1] === 0x8b ? gunzipSync(b) : b).toString());
      if (d?.v !== 1) throw new Error('모르는 형식');
      return d;
    } catch (e) {
      if (i >= 2) throw e;
      await sleep(700 * (i + 1));
    }
  }
}

export class Store {
  #all = new Map();
  frozen = false; // 다른 곳에서 같은 봇이 켜져서 이쪽은 손을 뗀 상태

  /** 맡은 서버인지. 아직 다 못 읽었어도 맡은 것으로 친다. */
  knows(id) { return this.#all.has(id); }
  /** 기록을 쓸 수 있는 상태인지 */
  has(id) { const v = this.#all.get(id); return !!v && !v.locked; }
  of(id) {
    const v = this.#all.get(id);
    if (!v) throw new Stop('아직 기록을 불러오는 중입니다. 몇 초 뒤에 다시 눌러 주세요.');
    if (v.locked) throw new Stop(v.problem);
    return v;
  }
  list() { return [...this.#all.values()].filter((v) => !v.locked); }
  async open(guild) {
    this.drop(guild.id);
    const v = new Vault(this, guild);
    this.#all.set(guild.id, v);
    await v.open();
    return v;
  }
  drop(id) { const v = this.#all.get(id); if (v) v.dead = true; this.#all.delete(id); }
  flush() { return Promise.allSettled([...this.#all.values()].map((v) => v.flush())); }
}
