// 한국 시간 다루기. 한국은 서머타임이 없어서 9시간만 더하고 빼면 된다.
const H9 = 9 * 3600e3;
const MIN = 60e3;
const DAY = 86400e3;
const WEEK = '일월화수목금토';

const kst = (ms) => new Date(ms + H9); // getUTC* 로 읽으면 한국 시각이 나온다
const mk = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m, d, h, mi) - H9;
const pad = (n) => String(n).padStart(2, '0');

export const today0 = (now = Date.now()) => { const k = kst(now); return mk(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()); };
export const ymd = (ms = Date.now()) => { const k = kst(ms); return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}`; };
export const hm = (ms) => { const k = kst(ms); return `${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}`; };
export const shortDate = (ms) => { const k = kst(ms); return `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일(${WEEK[k.getUTCDay()]})`; };
export const year = (ms = Date.now()) => kst(ms).getUTCFullYear();

// 디스코드가 보는 사람 시간대로 바꿔 보여 주는 시각
export const T = (ms, style = 'f') => `<t:${Math.floor(ms / 1000)}:${style}>`;

export function span(ms) {
  const m = Math.max(1, Math.round(ms / MIN));
  if (m < 60) return `${m}분`;
  if (m < 1440) { const h = Math.floor(m / 60); const r = m % 60; return r ? `${h}시간 ${r}분` : `${h}시간`; }
  const d = Math.floor(m / 1440); const h = Math.floor((m % 1440) / 60);
  return h ? `${d}일 ${h}시간` : `${d}일`;
}

export function when(ms, now = Date.now()) {
  const gap = Math.round((today0(ms) - today0(now)) / DAY);
  const day = gap === 0 ? '오늘' : gap === 1 ? '내일' : gap === 2 ? '모레' : shortDate(ms);
  return `${day} ${hm(ms)}`;
}

// "1시간 30분", "30분", "3일" 같은 길이 → 분
export function parseSpan(s) {
  const t = String(s ?? '').replace(/\s+/g, '');
  const m = /^(?:(\d+)일)?(?:(\d+)시간)?(?:(\d+)분?)?$/.exec(t);
  if (!m || !(m[1] || m[2] || m[3])) return null;
  return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0);
}

function readDay(s, now) {
  const k = kst(now);
  const Y = k.getUTCFullYear(); const M = k.getUTCMonth(); const base = today0(now);
  const at = (re, fn) => { const m = re.exec(s); if (!m) return null; return { day: fn(m) ?? NaN, rest: s.replace(m[0], ' ') }; };
  const real = (y, m, d) => { const v = mk(y, m - 1, d); const c = kst(v); return c.getUTCMonth() === m - 1 && c.getUTCDate() === d ? v : null; };
  const soon = (m, d) => { const v = real(Y, m, d); return v != null && v < base - DAY ? real(Y + 1, m, d) : v; };

  return at(/(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/, (m) => real(+m[1], +m[2], +m[3]))
    ?? at(/(\d{1,2})\s*월\s*(\d{1,2})\s*일?/, (m) => soon(+m[1], +m[2]))
    ?? at(/(\d{1,2})\s*[/.-]\s*(\d{1,2})(?![\d:시])/, (m) => soon(+m[1], +m[2]))
    ?? at(/오늘|금일/, () => base)
    ?? at(/내일|명일|낼/, () => base + DAY)
    ?? at(/모레|낼모레/, () => base + 2 * DAY)
    ?? at(/글피/, () => base + 3 * DAY)
    ?? at(/(이번\s*주|다음\s*주|담\s*주)?\s*([일월화수목금토])요일/, (m) => week(m[1], m[2]))
    ?? at(/(?<!\d)(\d{1,2})\s*일(?![가-힣])/, (m) => { const v = real(Y, M + 1, +m[1]); return v != null && v >= base ? v : real(M === 11 ? Y + 1 : Y, M === 11 ? 1 : M + 2, +m[1]); })
    ?? at(/(이번\s*주|다음\s*주|담\s*주)?\s*(?<![가-힣\d])([일월화수목금토])(?![가-힣])/, (m) => week(m[1], m[2]))
    ?? { day: null, rest: s };

  function week(pre, ch) {
    const want = WEEK.indexOf(ch); const cur = k.getUTCDay();
    if (pre && /다음|담/.test(pre)) { // 다음 주는 월요일부터 센다
      const mon = base - ((cur + 6) % 7) * DAY + 7 * DAY;
      return mon + ((want + 6) % 7) * DAY;
    }
    return base + ((want - cur + 7) % 7) * DAY;
  }
}

/**
 * 사람이 쓰는 시간 표현을 읽는다. 헷갈릴 수 있는 "9시"는 저녁을 먼저, 아침을 다음으로 준다.
 * @returns {number[]} 앞에 있을수록 그럴듯한 시각(ms). 못 읽으면 빈 배열.
 */
export function readWhen(input, now = Date.now()) {
  const s = String(input ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!s || /어제|그제|그저께|지난/.test(s)) return [];

  if (/^(지금|바로|당장)( 바로)?$/.test(s)) return [Math.ceil((now + MIN) / MIN) * MIN];
  const rel = /^(?:(\d+)\s*일)?\s*(?:(\d+)\s*시간)?\s*(?:(\d+)\s*분|(반))?\s*(?:뒤|후|있다가|이따가?)$/.exec(s);
  if (rel && (rel[1] || rel[2] || rel[3])) {
    const m = (+rel[1] || 0) * 1440 + (+rel[2] || 0) * 60 + (+rel[3] || 0) + (rel[4] ? 30 : 0);
    return m > 0 ? [Math.ceil((now + m * MIN) / MIN) * MIN] : [];
  }

  const { day, rest } = readDay(s, now);
  if (Number.isNaN(day)) return []; // 2월 30일 같은 날짜
  const r = rest.replace(/부터|쯤|정도|에\s*$/g, ' ');
  let part; let h; let mi = 0; let lead = false;
  if (/정오/.test(r)) h = 12, part = '낮';
  else if (/자정/.test(r)) h = 0, part = '자정';
  else {
    const m = /(오전|오후|새벽|아침|점심|낮|저녁|밤|am|pm)?\s*(\d{1,2})\s*(?::\s*(\d{2})|시\s*(?:(\d{1,2})\s*분?|(반))?)\s*(am|pm)?/.exec(r);
    if (!m) return [];
    part = m[1] ?? m[6]; h = +m[2]; mi = m[3] ? +m[3] : m[4] ? +m[4] : m[5] ? 30 : 0;
    lead = m[2].length === 2 && m[2][0] === '0';
  }
  if (h > 24 || mi > 59) return [];

  const base = day ?? today0(now);
  const put = (hh, plus = 0) => base + (hh * 60 + mi) * MIN + plus * DAY;
  let c;
  if (part === '자정') c = [put(0, 1)];
  else if (/오전|새벽|아침|am/.test(part ?? '')) c = [put(h === 12 ? 0 : h)];
  else if (part === '밤') c = [h === 12 ? put(0, 1) : h < 5 ? put(h, 1) : put(h < 12 ? h + 12 : h)];
  else if (/오후|점심|낮|저녁|pm/.test(part ?? '')) c = [put(h < 12 ? h + 12 : h)];
  else if (h >= 13 || h === 0 || lead) c = [put(h)];
  else if (h === 12) c = [put(12), put(0, 1)];
  else c = [put(h + 12), put(h)];

  if (day == null) c = c.map((v) => (v <= now ? v + DAY : v)).sort((a, b) => (c.length > 1 ? evening(b) - evening(a) || a - b : a - b));
  return [...new Set(c)].filter((v) => v > now - 5 * MIN);
}
const evening = (ms) => (kst(ms).getUTCHours() >= 12 ? 1 : 0);

// 시간 칸을 비워 두고 눌렀을 때 보여 줄 만한 시각
export function usualTimes(now = Date.now()) {
  const b = today0(now); const wd = kst(now).getUTCDay();
  const next = (d) => b + ((d - wd + 7) % 7) * DAY;
  const at = (d, h) => d + h * 3600e3;
  return [...new Set([at(b, 20), at(b, 21), at(b, 22), at(b + DAY, 20), at(b + DAY, 21), at(next(5), 21), at(next(6), 15), at(next(6), 21), at(next(0), 15), at(next(0), 21)])]
    .filter((v) => v > now + 10 * MIN).sort((a, z) => a - z).slice(0, 8);
}
