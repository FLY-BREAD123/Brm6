// 버튼이나 명령에 대답하는 방법. 디스코드는 3초 안에 대답이 없으면 실패로 처리한다.
import { MessageFlags, PermissionFlagsBits as P } from 'discord.js';
import { msg } from './ui.js';
import { log } from './util.js';
import { teamsOf } from './teams.js';

const HOW = Symbol('대답 방식');

/** 나만 보이는 "생각 중"을 띄워 둔다. (pub 이면 모두에게) */
export async function think(i, pub = false) {
  await i.deferReply(pub ? {} : { flags: MessageFlags.Ephemeral });
  i[HOW] = 'think';
}
/** 눌린 메시지를 곧 고칠 거라고 알려 둔다. */
export async function hold(i) {
  await i.deferUpdate();
  i[HOW] = 'hold';
}
/** 새 대답. 앞에서 think 를 했으면 그 자리에 채운다. */
export async function say(i, parts, o = {}) {
  const m = msg(parts, { eph: true, ...o });
  if (i[HOW] === 'think') {
    i[HOW] = 'said';
    return i.editReply({ ...m, flags: MessageFlags.IsComponentsV2 });
  }
  return i.replied || i.deferred ? i.followUp(m) : i.reply(m);
}
/** 눌린 메시지를 새 내용으로 바꾼다. */
export async function swap(i, parts, o = {}) {
  const m = { ...msg(parts, o), flags: MessageFlags.IsComponentsV2 };
  return i.deferred || i.replied ? i.editReply(m) : i.update(m);
}

export const isAdmin = (m) => m.permissions.has(P.ManageGuild);
export const isStaff = (m, db) => isAdmin(m) || (!!db.cfg.role.staff && m.roles.cache.has(db.cfg.role.staff));

// 팀 역할은 어느 팀인지 나타낼 뿐 높낮이가 아니다. 서버에서 위쪽에 놓여 있어도 빼고 견준다.
const top = (m, skip) => [...m.roles.cache.values()].filter((r) => !skip.has(r.id)).reduce((a, r) => (r.comparePositionTo(a) > 0 ? r : a));

/** 이 사람을 건드려도 되는지. 안 되면 이유를 돌려준다. */
export function cantTouch(actor, target, db, { self = false } = {}) {
  if (!target) return null;
  if (!self && target.id === actor.id) return '자기 자신에게는 할 수 없습니다.';
  if (target.id === target.guild.ownerId && actor.id !== target.guild.ownerId) return '서버 주인에게는 할 수 없습니다.';
  const teams = new Set(teamsOf(target.guild, db).map((t) => t.r.id));
  if (actor.id !== actor.guild.ownerId && target.id !== actor.id && top(target, teams).comparePositionTo(top(actor, teams)) >= 0) {
    return '나보다 높거나 같은 역할을 가진 사람에게는 할 수 없습니다.';
  }
  return null;
}

/** 개인 메시지. 받기를 꺼 둔 사람도 있으니 실패해도 넘어간다. */
export async function dm(user, parts, o) {
  try { await user.send(msg(parts, o)); return true; } catch { return false; }
}

// 글에 붙은 그림은 그대로 두고 내용만 고친다. 디스코드가 이미 올린 그림을 못 알아보면 그때부터는 다시 올린다.
let reuse = true;
export const picId = (m) => m?.attachments?.first?.()?.id ?? /"attachment_id":"(\d+)"/.exec(JSON.stringify(m?.components?.map((c) => c.toJSON?.() ?? c) ?? ''))?.[1] ?? null;
export async function editPic(put, body, oldId, draw) {
  if (reuse && oldId) {
    try {
      const m = await put({ ...body(), attachments: [{ id: oldId }] });
      if (!/"url":"attachment:/.test(JSON.stringify(m?.components?.map((c) => c.toJSON?.() ?? c) ?? ''))) return m;
    } catch (e) { if (e.code !== 50035) throw e; }
    reuse = false; log.info('그림 다시 쓰기가 안 돼서 고칠 때마다 새로 올립니다.');
  }
  const file = await draw();
  return put({ ...body(), files: [file], attachments: [] }); // 그림을 그리는 동안 바뀐 내용까지 담는다
}
