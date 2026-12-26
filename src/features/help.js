import { MERIT, RANKS } from '../config.js';
import { TINT } from '../theme.js';
import { isAdmin, isStaff, say } from '../lib/act.js';
import { rankName, rankTag } from '../lib/people.js';
import { box, line, text } from '../lib/ui.js';

const L = {
  all: [['작전 목록', '예정된 작전'], ['팀 현황', '팀마다 맡은 일과 인원'], ['복무기록', '내 기록이나 다른 대원 기록을 카드로'], ['순위', '공적, 출석, MVP 순위'], ['현황', 'BRM5 접속자와 업데이트']],
  staff: [['작전 등록', '작전 올리기. 부사관부터 가능'], ['계급', '진급, 강등, 임명'], ['팀 배정', '팀에 넣거나 다른 팀으로 옮기기'], ['공적', '점수 주거나 깎기'], ['훈장', '훈장 주기'], ['전역', '계급 빼기'], ['경고', '주기, 목록, 취소'], ['제재', '타임아웃, 추방, 차단'], ['청소', '메시지 한꺼번에 지우기'], ['채널', '잠금, 열기, 저속']],
  admin: [['설치', '역할, 채널, 안내판 만들기. 빠진 것만 다시 채울 때도 씀'], ['설정', '채널, 역할, 켜고 끌 기능, 경고 단계']],
};
export default (bot) => {
  bot.command({
    name: '도움말', description: '무엇을 할 수 있는지 봅니다',
    run: (i, v) => {
      const { data: db } = v; const show = (k) => L[k].map(([n, d]) => `\`/${n}\` ${d}`); const steps = RANKS.filter((r) => r.need);
      return say(i, box(TINT.main,
        text('### 상황실 사용법', show('all')),
        line(), text('**진급**', `작전에 나오면 +${MERIT.attend}점, 담당하면 +${MERIT.host}점, MVP는 +${MERIT.mvp}점입니다. 참가한다고 하고 말없이 안 오면 ${MERIT.noshow}점입니다.`, steps.map((r) => `${rankName(i.guild, db, r.key)} ${r.need}`).join(', '), `${rankTag(i.guild, db, 'o1')}부터는 지휘부가 임명합니다.`),
        isStaff(i.member, db) && line(), isStaff(i.member, db) && text('**지휘부**', show('staff'), '-# 사람이나 메시지를 오른쪽 클릭하고 앱을 누르면 경고와 복무기록이 바로 나옵니다.'),
        isAdmin(i.member) && line(), isAdmin(i.member) && text('**서버 관리자**', show('admin'))));
    },
  });
};
