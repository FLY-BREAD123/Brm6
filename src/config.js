// 부대 사정에 맞게 고칠 만한 값은 전부 여기 있다.
// 이름은 디스코드에서 역할 이름을 바꾸면 봇도 따라가니까, 여기서는 기준 점수만 만지면 된다.

export const GAME = {
  universeId: 1054526971,
  placeId: 2916899287,
  name: 'Blackhawk Rescue Mission 5',
  url: 'https://www.roblox.com/games/2916899287',
  wiki: 'https://roblox-blackhawk-rescue-mission-5.fandom.com/',
};

// need: 진급에 필요한 공적. null 이면 지휘부가 직접 임명한다.
// tier: 병(e) · 부사관(n) · 장교(o)
export const RANKS = [
  { key: 'tr', name: '훈련병', need: 0, tier: 'e', color: 0x7d7a86 },
  { key: 'e1', name: '이병', need: 10, tier: 'e', color: 0x9a96a6 },
  { key: 'e2', name: '일병', need: 40, tier: 'e', color: 0x9a96a6 },
  { key: 'e3', name: '상병', need: 90, tier: 'e', color: 0xb3aec2 },
  { key: 'e4', name: '병장', need: 160, tier: 'e', color: 0xccc7da },
  { key: 'n1', name: '하사', need: 250, tier: 'n', color: 0x4fb8c4 },
  { key: 'n2', name: '중사', need: 400, tier: 'n', color: 0x4fb8c4 },
  { key: 'n3', name: '상사', need: 600, tier: 'n', color: 0x5fe3f0 },
  { key: 'n4', name: '원사', need: 900, tier: 'n', color: 0x5fe3f0 },
  { key: 'o1', name: '소위', need: null, tier: 'o', color: 0xa06ae6 },
  { key: 'o2', name: '중위', need: null, tier: 'o', color: 0xa06ae6 },
  { key: 'o3', name: '대위', need: null, tier: 'o', color: 0xb478ff },
  { key: 'o4', name: '소령', need: null, tier: 'o', color: 0xb478ff },
  { key: 'o5', name: '중령', need: null, tier: 'o', color: 0xd0a6ff },
  { key: 'o6', name: '대령', need: null, tier: 'o', color: 0xd0a6ff },
];

// 작전이 끝났을 때 주는 공적
export const MERIT = { attend: 10, host: 5, mvp: 5, noshow: -5 };

export const CLASSES = [
  { key: 'lead', name: '분대장', hint: '무전과 지휘' },
  { key: 'rifle', name: '소총수', hint: '돌격소총, 전투소총' },
  { key: 'cqb', name: '돌입조', hint: '기관단총, 샷건' },
  { key: 'mg', name: '기관총수', hint: 'LMG, GPMG' },
  { key: 'dmr', name: '저격수', hint: 'DMR, 저격소총' },
  { key: 'medic', name: '의무병', hint: '부상자 처치' },
  { key: 'pilot', name: '조종사', hint: '헬기 수송과 엄호' },
];

// 역할팀. role 은 디스코드에 있는 팀 역할 이름이다. 그 역할을 찾아서 쓰고, 없을 때만 /설치 가 새로 만든다.
// duty 는 그 팀이 맡은 일. 입대 안내, 작전 글, 인사명령에 이대로 나온다.
export const TEAMS = [
  { key: 'alpha', name: '알파대대', role: '[Team Alpha]', duty: '주 임무 수행', color: 0xd9534f },
  { key: 'bravo', name: '브라보', role: '[Team Bravo]', duty: '지원 및 보조', color: 0x4f8fd9 },
  { key: 'charlie', name: '찰리대대', role: '[Team Charlie]', duty: '정찰 및 정보수집', color: 0x5fb878 },
  { key: 'delta', name: '델타포스', role: '[Team Deltaforce]', duty: '특수임무', color: 0xd9a441 },
];

const FULL = { lead: 2, rifle: null, cqb: 6, mg: 4, dmr: 4, medic: 4, pilot: 3 };
const RAID = { lead: 2, rifle: null, cqb: null, mg: 4, dmr: 2, medic: 4 };
const PVP = { lead: 2, rifle: null, cqb: null, mg: 2, dmr: 2 };

// cap: 그 모드 서버에 들어갈 수 있는 사람 수
export const MODES = [
  { key: 'ronograd', name: '로노그라드 오픈월드', cap: 25, map: 'ronograd', limits: FULL },
  { key: 'sawang', name: '사왕 오픈월드', cap: 25, map: 'sawang', limits: FULL },
  { key: 'hel', name: 'HEL 레이드', cap: 25, map: 'sawang', limits: RAID },
  { key: 'bunker', name: '벙커 레이드', cap: 25, map: 'ronograd', limits: RAID },
  { key: 'zombies', name: '좀비', cap: 12, map: null, limits: { lead: 1, rifle: null, cqb: null, mg: 3, dmr: 3, medic: 3 } },
  { key: 'pvp8', name: 'PvP 8대8', cap: 16, map: null, limits: PVP },
  { key: 'pvp5', name: 'PvP 5대5', cap: 10, map: null, limits: PVP },
  { key: 'pvp2', name: 'PvP 2대2', cap: 4, map: null, limits: { rifle: null, cqb: null, mg: 1, dmr: 1 } },
  { key: 'drill', name: '훈련', cap: 25, map: 'ronograd', limits: FULL },
];

// 장소 칸에서 추천만 해 준다. 목록에 없는 곳도 그냥 쓰면 된다.
export const PLACES = {
  ronograd: [
    'FOB', '로노그라드 시', '로노그라드 요새 (Fort Ronograd)', '소크라이나 시 (Sochraina City)', '해군 기지',
    '통신기지', '레이더 기지', '채석장 (Quarry)', '전력국 (Department of Utilities)', '야아크 공군 기지', '벙커',
  ],
  sawang: [
    '사왕 마하 나콘 (Sawang Maha Nakhon)', '나톤 (Nathon Town)', '야크 공군기지 북쪽 (Yāk Airbase North)',
    '야크 공군기지 남쪽 (Yāk Airbase South)', '헬기 기지 (Helicopter Base)', '왕실 저택 (Royal Manor)', '부두 (Docks)',
    '바나나 농장 (Banana Plantation)', '윈디 걸프 호텔 (Windy Gulf Hotel)', '참호 진지 (Trench Camp)', '사뭇 사이 (Samut Sai)',
    '제약 연구소 (Pharmaceuticals Lab)', '호숫가 안전가옥 (Lake Safehouse)', 'HEL 연구소 (Hofstadter Exploratory Lab)',
  ],
};

// 약장 색은 왼쪽부터 칠한다.
export const MEDALS = [
  { key: 'ops', name: '작전유공장', desc: '작전에서 눈에 띄게 잘한 대원', bars: ['#3d2a66', '#b478ff', '#f1ecfa', '#b478ff', '#3d2a66'] },
  { key: 'air', name: '항공유공장', desc: '헬기로 분대를 살린 조종사', bars: ['#123a52', '#5fe3f0', '#123a52', '#5fe3f0', '#123a52'] },
  { key: 'aid', name: '의무유공장', desc: '쓰러진 전우를 끝까지 챙긴 대원', bars: ['#f1ecfa', '#4c9c78', '#4c9c78', '#4c9c78', '#f1ecfa'] },
  { key: 'aim', name: '명사수장', desc: '사격 하나는 믿고 맡기는 대원', bars: ['#6b2a35', '#d9d2e6', '#6b2a35', '#d9d2e6', '#6b2a35'] },
  { key: 'drill', name: '교관장', desc: '신병을 사람 만들어 놓은 대원', bars: ['#7a5a1f', '#e8b04a', '#2b2438', '#e8b04a', '#7a5a1f'] },
  { key: 'found', name: '창설기념장', desc: '부대가 처음 생길 때 있던 대원', bars: ['#2b2438', '#8f88a3', '#b478ff', '#8f88a3', '#2b2438'] },
  { key: 'steady', name: '개근장', desc: '빠지는 법이 없는 대원', bars: ['#2e4a3b', '#2e4a3b', '#c9d8b6', '#2e4a3b', '#2e4a3b'] },
];

// 경고가 쌓이면 자동으로 하는 일
export const WARN_STEPS = [
  { at: 3, act: 'timeout', min: 60 },
  { at: 5, act: 'timeout', min: 1440 },
  { at: 7, act: 'kick' },
];

export const rankAt = (key) => RANKS.findIndex((r) => r.key === key);
export const rankOf = (key) => RANKS.find((r) => r.key === key) ?? null;
export const teamOf = (key) => TEAMS.find((t) => t.key === key) ?? null;
export const classOf = (key) => CLASSES.find((c) => c.key === key) ?? null;
export const modeOf = (key) => MODES.find((m) => m.key === key) ?? MODES[0];
export const medalOf = (key) => MEDALS.find((m) => m.key === key) ?? null;
