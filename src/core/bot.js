import { readFileSync } from 'node:fs';
import { ActivityType, Client, GatewayIntentBits as I, Options, Partials, PermissionFlagsBits as P, PermissionsBitField } from 'discord.js';
import { env } from '../env.js';
import { Store } from './store.js';
import { Relay } from './relay.js';
import { syncEmoji } from './emoji.js';
import { Stop, log, sleep, uid } from '../lib/util.js';
import { isAdmin, isStaff, say } from '../lib/act.js';
import { box, link, msg, no, row, text } from '../lib/ui.js';
import { span } from '../lib/time.js';
import { TINT } from '../theme.js';

// 초대할 때 요청하는 권한. 관리자 권한은 달라고 하지 않는다.
export const NEED = [
  P.ViewChannel, P.SendMessages, P.SendMessagesInThreads, P.CreatePublicThreads, P.CreatePrivateThreads, P.ManageThreads, P.EmbedLinks, P.AttachFiles,
  P.ReadMessageHistory, P.MentionEveryone, P.ManageMessages, P.ManageChannels, P.ManageRoles, P.ManageNicknames, P.ManageGuild,
  P.KickMembers, P.BanMembers, P.ModerateMembers, P.ViewAuditLog, P.Connect, P.MoveMembers,
];

const MEMBERS = 1 << 14; const MEMBERS_L = 1 << 15; const CONTENT = 1 << 18; const CONTENT_L = 1 << 19;

export class Bot {
  phase = 'start'; // start → connecting → boot → live. 막히면 no-token, bad-token, blocked, standby
  notes = new Set();
  retryAt = null;
  since = Date.now();
  app = null;
  store = new Store();
  commands = new Map();
  panels = []; // /설치 때 올리는 안내판
  #parts = new Map(); #events = []; #loops = []; #starts = []; #busy = new Set(); #ready; #setReady;
  #opening = new Map(); #greeted = new Set(); #outside = new Set(); #relief = null;

  constructor(features) {
    this.#ready = new Promise((r) => { this.#setReady = r; });
    this.features = features;
  }

  // ── 기능 파일에서 부르는 등록 함수 ──
  command(def) { this.commands.set(def.name, def); }
  part(key, run, o = {}) { this.#parts.set(key, { run, ...o }); }
  on(event, fn) { this.#events.push([event, fn]); }
  every(ms, fn) { this.#loops.push([ms, fn]); }
  onStart(fn) { this.#starts.push(fn); }

  get live() { return this.phase === 'live'; }
  get inviteUrl() {
    return this.app ? `https://discord.com/oauth2/authorize?client_id=${this.app.id}&permissions=${new PermissionsBitField(NEED).bitfield}&scope=bot+applications.commands` : null;
  }
  /** 서버가 미리 골라져 있는 초대 링크 */
  inviteTo(guildId) { return `${this.inviteUrl}&guild_id=${guildId}&disable_guild_select=true`; }
  missing(guild) { return guild.members.me.permissions.missing(NEED); }

  // ── 켜기 ──
  async start() {
    for (const f of this.features) f(this);
    if (!env.token) { this.phase = 'no-token'; log.error('DISCORD_TOKEN 이 비어 있습니다. 렌더 → Environment 에 봇 토큰을 넣어 주세요.'); return; }
    const intents = await this.#preflight();
    if (!intents) return;

    this.client = new Client({
      intents,
      partials: [Partials.GuildMember, Partials.Message, Partials.Channel, Partials.User],
      rest: { api: env.discordApi, timeout: 20e3 },
      makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 120, ReactionManager: 0, PresenceManager: 0 }),
      allowedMentions: { parse: [] },
    });
    const { client } = this;
    this.relay = new Relay(this);
    client.on('error', (e) => log.error('연결:', e.message));
    client.on('shardDisconnect', (e) => log.warn('연결 끊김', e.code));
    client.on('interactionCreate', (i) => this.#hear(i));
    client.on('guildCreate', (g) => this.#join(g));
    client.on('guildAvailable', (g) => this.#join(g, true));
    client.on('guildDelete', (g) => { this.store.drop(g.id); this.#greeted.delete(g.id); }); // 디스코드 쪽 장애일 때는 guildUnavailable 이 따로 온다
    for (const [ev, fn] of this.#events) {
      client.on(ev, (...a) => { if (this.live) this.#track(Promise.resolve().then(() => fn(...a)).catch((e) => { if (!(e instanceof Stop)) log.error(ev, e); })); });
    }
    client.once('clientReady', () => this.#boot().catch((e) => { log.error('시작 실패', e); process.exit(1); }));
    this.phase = 'connecting';
    await client.login(env.token);
  }

  // 접속하기 전에 토큰과 권한 스위치를 먼저 본다. 렌더는 여러 사람이 같은 IP를 쓰기 때문에
  // 디스코드가 그 IP를 잠깐 막아 두는 일이 있다. 그때 계속 두드리면 더 오래 막히니 천천히 다시 한다.
  async #preflight() {
    const api = async (method, body) => {
      const r = await fetch(`${env.discordApi}/v10/applications/@me`, {
        method, signal: AbortSignal.timeout(15e3), body: body && JSON.stringify(body),
        headers: { authorization: `Bot ${env.token}`, 'user-agent': 'DiscordBot (https://render.com, 1.0)', ...(body ? { 'content-type': 'application/json' } : {}) },
      });
      const raw = await r.text(); let json = null;
      try { json = JSON.parse(raw); } catch { /* 클라우드플레어가 막으면 JSON 이 아니다 */ }
      return { status: r.status, json };
    };
    for (let n = 0; ; n++) {
      let r; try { r = await api('GET'); } catch (e) { r = { status: 0, why: e.message }; }
      if (r.status === 200 && r.json) { this.app = r.json; this.retryAt = null; break; }
      if (r.status === 401) {
        this.phase = 'bad-token';
        log.error('봇 토큰이 틀렸습니다. 개발자 포털에서 Reset Token 을 누르고 새 토큰을 렌더 Environment 에 넣어 주세요.');
        return null;
      }
      const cloud = r.status === 403 || (r.status === 429 && !r.json);
      const ms = r.status === 429 && r.json?.retry_after ? r.json.retry_after * 1000 + 1000 : cloud ? Math.min(5 + n * 5, 30) * 60e3 : Math.min(15e3 * 2 ** n, 300e3);
      this.phase = cloud || r.status === 429 ? 'blocked' : 'connecting';
      this.retryAt = Date.now() + ms;
      log.warn(cloud ? '디스코드가 이 서버의 IP를 잠깐 막아 두었습니다 (1015).' : `디스코드 응답 ${r.status || r.why}.`, `${span(ms)} 뒤에 다시 합니다.`);
      await sleep(ms);
    }

    let flags = this.app.flags ?? 0;
    const want = (flags & (MEMBERS | MEMBERS_L) ? 0 : MEMBERS_L) | (flags & (CONTENT | CONTENT_L) ? 0 : CONTENT_L);
    if (want) {
      // 개발자 포털 Bot 화면에 있는 두 스위치. 꺼져 있으면 직접 켠다.
      const r = await api('PATCH', { flags: (flags & ((1 << 13) | MEMBERS_L | CONTENT_L)) | want }).catch(() => null);
      if (r?.status === 200) { flags |= want; log.info('봇 설정에서 Server Members / Message Content 스위치를 켰습니다.'); }
    }
    // 뒤에 아무것도 안 붙은 짧은 초대 링크(?client_id=숫자)는 앱 설정에 적힌 대로 깔린다.
    // 처음 값은 명령어만 까는 거라서 명령은 보이는데 봇은 서버에 안 들어온다. 봇도 같이 들어오게 맞춰 둔다.
    const set = this.app.integration_types_config ?? {};
    if (!set[0]?.oauth2_install_params?.scopes?.includes('bot')) {
      const oauth2_install_params = { scopes: ['applications.commands', 'bot'], permissions: String(new PermissionsBitField(NEED).bitfield) };
      const r = await api('PATCH', { integration_types_config: { ...set, 0: { ...set[0], oauth2_install_params } } }).catch(() => null);
      if (r?.status === 200) log.info('짧은 초대 링크로 초대해도 봇이 같이 들어오게 맞췄습니다.');
    }
    if (this.app.bot_require_code_grant) this.notes.add('개발자 포털 → Bot 에서 Requires OAuth2 Code Grant 를 꺼 주세요. 켜져 있으면 초대해도 봇이 서버에 안 들어옵니다.');

    const members = flags & (MEMBERS | MEMBERS_L); const content = flags & (CONTENT | CONTENT_L);
    if (!members) this.notes.add('개발자 포털 → Bot 에서 Server Members Intent 를 켜 주세요. 꺼져 있으면 입장·퇴장과 역할 변경을 알 수 없습니다.');
    if (!content) this.notes.add('개발자 포털 → Bot 에서 Message Content Intent 를 켜 주세요. 꺼져 있으면 지워진 메시지 내용이 기록에 안 남습니다.');
    return [I.Guilds, I.GuildModeration, I.GuildMessages, I.GuildVoiceStates, I.AutoModerationExecution, ...(members ? [I.GuildMembers] : []), ...(content ? [I.MessageContent] : [])];
  }

  async #boot() {
    const { client } = this;
    this.phase = 'boot';
    log.info(`${client.user.tag} 접속. 서버 ${client.guilds.cache.size}곳`);
    if (!client.guilds.cache.size) log.warn('아직 들어간 서버가 없습니다. 이 링크로 초대하세요:', this.inviteUrl);
    const commands = () => client.application.commands.set([...this.commands.values()].map((c) => ({
      type: c.type ?? 1, name: c.name, description: c.type ? undefined : c.description, options: c.options, contexts: [0],
      defaultMemberPermissions: c.admin ? P.ManageGuild : c.staff ? P.ModerateMembers : null,
    })));
    await commands().catch(async (e) => { log.warn('명령 등록을 다시 합니다:', e.message); await sleep(5000); await commands().catch((x) => log.error('명령 등록 실패', x)); });
    await syncEmoji(client.application).catch((e) => log.warn('이모지 준비:', e.message));
    await this.#takeSeat();
    for (const fn of this.#starts) await Promise.resolve(fn()).catch((e) => log.error('시작 작업', e));
    for (const [ms, fn] of this.#loops) {
      const t = setInterval(() => { if (this.live) this.#track(Promise.resolve().then(fn).catch((e) => log.error('주기 작업', e))); }, ms);
      t.unref();
    }
    this.#dress().catch((e) => log.warn('프로필 꾸미기:', e.message));
  }

  // 기록을 읽고 근무를 시작한다. 먼저 켜진 봇이 있으면 물러나게 한 뒤에 읽는다.
  async #takeSeat() {
    this.store.frozen = false;
    // 디스코드가 정보를 아직 안 준 서버는 채널이 하나도 없는 것처럼 보인다. 그때 열면 빈 기록이 되니 정보가 온 뒤에 연다.
    const up = () => [...this.client.guilds.cache.values()].filter((g) => g.available);
    const guilds = up();
    this.#relief = null;
    await this.#relieve(guilds);
    await Promise.all(guilds.map((g) => this.store.open(g)));
    this.phase = 'live';
    this.#setReady();
    log.info('근무 시작.');
    for (const g of up()) this.#join(g, true); // 여는 동안 새로 들어온 서버
  }
  // 옛 봇은 한 곳에서 교대 요청을 받으면 모든 서버에서 손을 뗀다. 그래서 한 번만 물어보고, 늦게 온 서버는 그 답을 같이 기다린다.
  #relieve(guilds) {
    const rooms = this.#dataChannels(guilds);
    if (!this.#relief && rooms.length) this.#relief = this.relay.takeOver(rooms);
    return this.#relief;
  }
  #dataChannels(guilds = [...this.client.guilds.cache.values()]) {
    return guilds.map((g) => g.channels.cache.find((c) => c.topic?.includes('[brm5-hq]') || (c.type === 0 && c.name === '봇-데이터'))).filter(Boolean);
  }

  /** 다른 곳에서 같은 봇이 켜졌다. 저장하고 손을 뗀다. */
  async stepDown() {
    if (this.phase !== 'live') return;
    this.phase = 'standby';
    await Promise.race([Promise.allSettled([...this.#busy]), sleep(2000)]);
    await this.store.flush();
    this.store.frozen = true;
    log.info('새로 켜진 봇에게 넘기고 대기합니다.');
    // 새 봇이 내 컴퓨터에서 잠깐 켠 것일 수도 있다. 꺼지면 다시 근무한다.
    let asking = false;
    const t = setInterval(async () => {
      if (this.phase !== 'standby') return clearInterval(t);
      if (asking) return;
      asking = true;
      const on = await this.relay.someoneOn(this.#dataChannels()).catch(() => true);
      asking = false;
      if (on || this.phase !== 'standby') return;
      clearInterval(t);
      log.info('근무 중인 봇이 없어서 다시 시작합니다.');
      this.phase = 'boot';
      await this.#takeSeat();
    }, 180e3);
    t.unref();
  }

  async stop() {
    if (this.phase === 'live') { this.phase = 'stopping'; await Promise.race([Promise.allSettled([...this.#busy]), sleep(3000)]); await this.store.flush(); }
    await this.client?.destroy();
  }

  // 프로필 사진과 배너가 비어 있을 때만 채운다. 직접 넣은 건 건드리지 않는다.
  async #dress() {
    const me = await this.client.user.fetch(true);
    const pic = (f) => readFileSync(new URL(`../../assets/brand/${f}`, import.meta.url));
    if (!me.avatar) await me.setAvatar(pic('avatar.png'));
    if (!me.banner) await me.setBanner(pic('banner.png'));
  }
  /** 상황일지 채널에 한 줄 남긴다. */
  async record(v, color, lines, o = {}) {
    const ch = v.guild.channels.cache.get(v.data.cfg.ch.log);
    if (!ch) return;
    await ch.send(msg(box(color, text(lines), ...(o.more ?? [])), { files: o.files })).catch((e) => log.warn('상황일지', e.message));
  }
  status(state) { this.client.user.setPresence({ activities: [{ type: ActivityType.Custom, name: 'status', state }] }); }

  /** 서버 하나를 맡는다. late 는 서버 정보가 늦게 온 경우. 그동안 먼저 켜진 봇이 거기서 일하고 있었을 수 있다. */
  async #join(g, late = false) {
    if (this.phase !== 'live' || !g.available) return;
    if (!this.store.knows(g.id)) await this.#open(g, late);
    if (this.#greeted.has(g.id) || (late && g.joinedTimestamp < this.since)) return; // 전부터 있던 서버에는 인사하지 않는다
    this.#greeted.add(g.id);
    await this.greet?.(g).catch(() => {});
  }
  #open(g, late) {
    if (!this.#opening.has(g.id)) {
      const job = (async () => { if (late) await this.#relieve([g]); await this.store.open(g); })();
      this.#opening.set(g.id, job.finally(() => this.#opening.delete(g.id)));
    }
    return this.#opening.get(g.id);
  }
  // 명령을 받은 서버의 기록을 꺼낸다. 아직 안 열렸으면 여기서 연다.
  async #vault(g) {
    if (!this.store.knows(g.id) && !g.available) throw new Stop('디스코드가 이 서버 정보를 아직 안 보내 줬습니다. 디스코드가 불안정할 때 잠깐 이럽니다. 조금 뒤에 다시 해 주세요.');
    const job = this.#opening.get(g.id) ?? (this.store.knows(g.id) ? null : this.#open(g));
    if (job) await Promise.race([job, sleep(2000)]);
    return this.store.of(g.id);
  }
  // 명령어만 깔리고 봇은 안 들어온 서버. 기다려도 안 풀리니 초대 버튼을 준다.
  #uninvited(i) {
    const url = this.inviteTo(i.guildId);
    if (!this.#outside.has(i.guildId)) { this.#outside.add(i.guildId); log.warn('봇이 안 들어간 서버에서 명령을 썼습니다. 이 링크로 초대하세요:', url); }
    return say(i, box(TINT.warn,
      text('### 봇이 이 서버에 안 들어왔습니다', '명령어만 깔려 있어서 아무 일도 못 합니다. 서버 관리 권한이 있는 사람이 아래 버튼으로 초대하면 바로 됩니다.',
        this.app.bot_public === false && '이 봇은 만든 사람만 초대할 수 있습니다.',
        this.app.bot_require_code_grant && '그 전에 개발자 포털 → Bot 에서 Requires OAuth2 Code Grant 를 꺼 주세요. 켜져 있으면 초대해도 안 들어옵니다.'),
      row(link(url, '이 서버에 초대'))));
  }

  // ── 명령과 버튼 ──
  #track(job) { this.#busy.add(job); job.finally(() => this.#busy.delete(job)); return job; }
  async #hear(i) {
    if (this.phase === 'boot') await Promise.race([this.#ready, sleep(2200)]);
    if (this.phase !== 'live' || !i.inGuild()) return;
    this.#track(this.#route(i).catch((e) => this.#fail(i, e)));
  }
  async #route(i) {
    if (!i.guild) return i.isAutocomplete() ? i.respond([]) : this.#uninvited(i);
    if (i.isAutocomplete()) {
      const list = await this.commands.get(i.commandName)?.complete?.(i, await this.#vault(i.guild)) ?? [];
      return i.respond(list.slice(0, 25)).catch(() => {});
    }
    const [key, ...args] = i.isCommand() ? [i.commandName] : i.customId.split(':');
    const hit = i.isCommand() ? this.commands.get(key) : this.#parts.get(key);
    if (!hit) throw new Stop('지금은 안 쓰는 버튼입니다. 새로 올라온 안내에서 눌러 주세요.');
    const v = await this.#vault(i.guild);
    if (hit.admin && !isAdmin(i.member)) throw new Stop('서버 관리 권한이 있는 사람만 쓸 수 있습니다.');
    if (hit.staff && !isStaff(i.member, v.data)) throw new Stop('지휘부만 쓸 수 있습니다.');
    return hit.run(i, v, ...args);
  }
  async #fail(i, e) {
    if (e.code === 10062 || e.code === 40060) return; // 교대 중인 다른 봇이 먼저 받았거나 3초가 지났다
    if (i.isAutocomplete()) return void i.respond([]).catch(() => {});
    let why;
    if (e instanceof Stop) why = e.message;
    else if (e.code === 50013 || e.code === 50001) {
      log.warn('권한 부족', i.guild?.name, e.method, e.url);
      why = '봇 권한이 모자랍니다. 서버 설정 → 역할에서 봇 역할을 계급 역할보다 위로 올리고, `/설정`에서 빠진 권한이 있는지 봐 주세요.';
    } else {
      const id = uid(3).toUpperCase();
      log.error(`[${id}]`, i.commandName ?? i.customId, e);
      why = `처리하다 문제가 생겼습니다. 렌더 로그에서 \`${id}\`를 찾으면 이유가 나옵니다.`;
    }
    await say(i, no(why)).catch(() => {});
  }
}
