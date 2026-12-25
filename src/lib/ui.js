// 디스코드 메시지 조각들. 새 방식(Components V2) 상자로만 만든다.
import { MessageFlags } from 'discord.js';
import { TINT } from '../theme.js';

const V2 = MessageFlags.IsComponentsV2;
const EPH = MessageFlags.Ephemeral;
const flat = (a) => a.flat(Infinity).filter(Boolean);

export const text = (...lines) => ({ type: 10, content: flat(lines).join('\n').slice(0, 3900) || '\u200b' });
export const line = (spacing = 1) => ({ type: 14, divider: true, spacing });
export const gap = (spacing = 1) => ({ type: 14, divider: false, spacing });
export const box = (accent_color, ...parts) => ({ type: 17, accent_color, components: flat(parts) });
export const row = (...items) => ({ type: 1, components: flat(items) });

export const btn = (custom_id, label, o = {}) => ({
  type: 2, style: o.style ?? 2, custom_id, label,
  ...(o.emoji ? { emoji: o.emoji } : {}), ...(o.off ? { disabled: true } : {}),
});
export const BLUE = { style: 1 }; export const GREEN = { style: 3 }; export const RED = { style: 4 };
export const link = (url, label) => ({ type: 2, style: 5, url, label });

export const thumb = (url, description) => ({ type: 11, media: { url }, ...(description ? { description } : {}) });
export const picture = (url, description) => ({ type: 12, items: [{ media: { url }, ...(description ? { description } : {}) }] });
export const side = (lines, accessory) => (accessory ? { type: 9, components: [text(lines)], accessory } : text(lines));

export const menu = (custom_id, placeholder, options, o = {}) => ({
  type: 3, custom_id, placeholder, options: options.slice(0, 25),
  min_values: o.min ?? 1, max_values: o.max ?? 1, ...(o.off ? { disabled: true } : {}),
});
const auto = (type) => (custom_id, placeholder, o = {}) => ({
  type, custom_id, placeholder, min_values: o.min ?? 1, max_values: o.max ?? 1,
  ...(o.types ? { channel_types: o.types } : {}),
});
export const pickUser = auto(5);
export const pickRole = auto(6);
export const pickChannel = auto(8);

// 글 쓰는 창
export const form = (custom_id, title, ...fields) => ({ custom_id, title, components: flat(fields) });
export const field = (label, component, description) => ({ type: 18, label, component, ...(description ? { description } : {}) });
export const input = (custom_id, o = {}) => ({
  type: 4, custom_id, style: o.long ? 2 : 1, required: o.need !== false,
  ...(o.hint ? { placeholder: o.hint } : {}), ...(o.value ? { value: o.value } : {}),
  ...(o.min ? { min_length: o.min } : {}), max_length: o.max ?? (o.long ? 800 : 100),
});
export const choose = (custom_id, options, o = {}) => ({
  type: 3, custom_id, options: options.slice(0, 25), required: o.need !== false,
  min_values: o.min ?? (o.need === false ? 0 : 1), max_values: o.max ?? 1,
  ...(o.hint ? { placeholder: o.hint } : {}),
});

/** 보낼 메시지 한 통. 멘션은 따로 허락한 것만 울린다. */
export const msg = (components, o = {}) => ({
  components: flat([components]),
  flags: V2 | (o.eph ? EPH : 0),
  allowedMentions: { parse: [], users: [...new Set(o.users)], roles: [...new Set(o.roles)] },
  ...(o.files ? { files: o.files } : {}),
});

// 한 줄짜리 안내
export const note = (color, ...lines) => box(color, text(...lines));
export const ok = (...l) => note(TINT.good, ...l);
export const no = (...l) => note(TINT.bad, ...l);
export const info = (...l) => note(TINT.mute, ...l);
