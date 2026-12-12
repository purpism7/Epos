// 시뮬 상태 타입 — 게임 규칙이 보는 «진짜 상태». three.js·DOM 을 모른다.
// 좌표: 유니티와 같은 왼손(x 오른쪽, z 화면 위쪽=먼 쪽, y 는 안 씀 — 전투는 바닥 평면). 단위 1 = 유니티 1유닛.
// 시간: 전부 «틱»(1/60초). 초 단위 값은 규칙 표(rules)에만 있고, 환산은 time.ts 의 secToTicks/ticksToSec 로만.
import type { Rng } from './rng.ts';
import type { Rules } from './rules.ts';

export type Team = 0 | 1;                       // 0 = 아군, 1 = 적군
export type Role = 'soldier' | 'knight' | 'commander' | 'deputy';
export type UnitState = 'idle' | 'move' | 'attack' | 'guard' | 'dodge' | 'groggy' | 'dead';

export type Unit = {
  id: number; type: string; role: Role; team: Team; squad: number;
  x: number; z: number; px: number; pz: number;  // px·pz = 직전 틱 자리(표현의 보간용)
  kx: number; kz: number;                         // 밀려나는 속도(넉백)
  hp: number; posture: number;                    // 체력 · 체간(0 이 되면 그로기)
  state: UnitState;
  target: number;                                 // 노리는 적 id(−1 = 없음)
  atkCd: number; atkWind: number;                 // 다음 공격까지 틱 · 공격 예비동작 남은 틱(0 이 되는 틱에 맞음)
  groggy: number; postureIdle: number;            // 그로기 남은 틱 · 체간 피해를 안 받은 틱(회복 시작 판단)
  airborne: number; airborneTotal: number;       // 공중에 뜬 남은 틱 · 처음 띄운 길이(표현이 높이를 그릴 때 씀) — 공중이면 행동 불가
  guard: boolean; dodge: number; dodgeCd: number; dodgeX: number; dodgeZ: number;
  retarget: number;                               // 다음 표적 재탐색까지 틱(병사마다 엇갈리게)
  facing: 1 | -1;                                 // 좌우 바라봄(표현 참고용)
  buffs: Buff[];
  // ── 명령(제제 지휘 경험 개편, 2026-10-11 — 1단계: 병사 이동) ──
  ord: number; ordX: number; ordZ: number; ordId: number; ordUntil: number;   // 병사 지속 명령: 0 없음 · 1 이동(목적지·명령 묶음 번호·제한 틱)
  homeZ: number;                                  // 표적 없을 때 지키며 전진하는 줄(z). 처음 = 무리의 줄, 이동 명령 도착 뒤 = 목적지 z
  // ── 부관 파견(2단계)·통솔(3단계) — 부관만 쓴다 ──
  cmd: number; cmdX: number; cmdZ: number;        // 0 동행 · 1 이동·대기(cmdX·Z = 자리) · 2 공격(cmdUnit) · 3 호위(cmdSquad, cmdX·Z = 부대 한가운데 — 틱마다 갱신) · 4 위임 통솔(Round 17 C: cmdSquad = 맡은 분대 · cmdX·Z = 전선 기준점 · stance)
  stance: number;                                 // 위임 태세(Round 17 C): 0 공격 · 1 방어 — cmd 4 일 때만 뜻이 있다(해시는 0 이 아닐 때만)
  cmdUnit: number; cmdSquad: number;
  lead: number; leadT: number;                    // 통솔 중인 부대(−1 없음) · 통솔 준비 진행 틱
  // ── 기사 공격 패턴(4·5단계) — 무기가 있는 유닛만 쓴다 ──
  patStep: number; patLast: number;               // 다음 동작 = seq[patStep] · 마지막 동작 시작 틱(−1 = 아직 없음, resetSec 판단)
  atkStep: number; aimX: number; aimZ: number;    // 지금 예비동작 중인 동작 번호(seq 안, −1 = 옛 단일 공격) · 노린 자리(부채꼴 방향 — 시작 때 고정)
  stun: number;                                   // 경직 남은 틱(움직임·공격 불가)
  hitTick: number; hitStep: number;               // 마지막으로 실제 휘두른 동작의 타격 틱·번호(−1 = 없음) — 화면의 «휘두른 뒤·회복» 단계용(시뮬은 안 읽음 → 해시에 안 섞음)
  focus: number; focusing: number; focusLock: number;
  still: number;                                  // 멈춰 있은 틱(궁수 정렬용 — 이동하면 0)
  appr: number; apprX: number; apprZ: number; apprT: number; apprPaid: number; apprBest: number; apprStall: number;   // apprBest = 지금까지 가장 가까웠던 거리 · apprStall = 가까워지지 못한 틱(정체 → blocked 취소)   // apprPaid = 접수 때 낸 Order(취소 환급 기준)
  run: number;                                    // 달리기 상태(Round 24, 0/1 — 전환 여유로 깜박임 방지)   // 부관 «이동 후 시전»(Round 21): appr = 가려는 필살기 번호(−1 없음) · 목표 좌표 · 걸린 틱(시간 초과 취소용)   // 집중 공격(연구판): focus = 부관이 집중 공격하러 가는 적(−1 없음) · focusing = 집중 타격 예비동작 중(1) · focusLock = (적) 이 틱까지 다시 집중 공격 못 받음(한 그로기에 한 번)
  atkTarget: number;                              // 예비동작을 시작할 때 노린 적(−1 = 없음) — combat.strikeLockTarget 켬: 한 명 공격은 그 적만 맞는다(무기가 가리키는 쪽 = 맞는 쪽)
  engId: number; engTick: number;                 // 발견(spot, Round 26·27): 마지막으로 «둘레 안에서 알아본 기사급 적»(−1 없음) · 그 관계가 마지막으로 확인된 틱(−1) — 같은 상대 재발견은 engageResetSec 지나야 다시
  chId: number; chTick: number;                   // 교전 의사(challenge, Round 27 G): 마지막으로 «실제 표적으로 삼은 기사급 적» · 확인 틱 — 행동 가능할 때(경직·그로기·공중 아님) 새 상대면 1번
  cast: number; castTarget: number;               // 캐스터(소서리스, Round 26): 캐스팅 남은 틱(0 = 아님 — 이 동안 이동 없음) · 캐스팅 시작 때 노린 적(−1) — 발사 직전 다시 고른다
  kite: number; kiteX: number; kiteZ: number; kiteCd: number;   // 사격 유닛 제한적 후퇴(Round 27, combat.kite): 물러나는 남은 틱(0 아님) · 목표 자리 · 다음 재평가까지 틱
  kiteStuck: number;                              // 후퇴하려 했으나 안전한 자리가 없었다(1) — 제자리 보조 공격 조건(Round 28). 후퇴 시작·위협 없음 때 0
  shield: number; shieldUntil: number;            // 보호막(Round 6 베리어): 남은 흡수량 · 만료 틱(−1 = 없음). 피해는 보호막 → 체력 순, 체간·넉백·그로기는 그대로
  dashCd: number;                                 // 자동 돌진(Round 13 적 장창 기사 autoDash) 재사용까지 틱 — 0 = 쓸 수 있음
  ultCd: number;                                  // 적 기사 필살기 재사용까지 틱(Round 21 C — 0 이 아닐 때만 해시)
  runDist: number; chg: number; chgLock: number; disT: number;   // 창병 돌격(Round 11): 달린 거리 · 장전(1) · 타격 뒤 잠금(1 = 완전히 떨어져야 풀림) · 떨어져 있은 틱
  secWind: number; secTarget: number; secCd: number; secUsed: number;   // 보조 공격(Round 28): 타격까지 틱(0 아님) · 고정 대상 · 재사용까지 틱 · 이번 후퇴에서 썼나
  // ── 아레나(v0 — rules.arena.enabled 일 때만 쓴다 · 상태 해시에도 그때만 섞는다) ──
  /** 성향 번호(rules.dispositions 의 키 순서) — −1 = 없음(무쌍 유닛). 0 이상이면 표적·의도는 systems/disposition.ts 가 정한다(targeting 은 건너뜀). */
  disp: number;
  /** 의도: 0 교전(engage) · 1 자리 지킴(hold) · 2 엄호 자리(guard) · 3 앞 아군 뒤에 섬(rear) · 4 물러섬(retreat) — 이름은 sim/arena.ts MODE_NAMES */
  mode: number;
  /** 시작 자리(앵커 — 라인 고수가 지키는 곳) */
  anchorX: number; anchorZ: number;
  /** 다음 성향 판단 틱(decisionSec 마다 · 표적·보호 대상이 쓰러지면 바로) */
  decideAt: number;
  /** 물러섬이 끝나는 틱 · 다음 물러섬이 가능한 틱(둘 다 절대 틱) · 물러설 자리(시작 때 고정) */
  retreatUntil: number; retreatCd: number; retX: number; retZ: number;
  /** 보호 중인 아군 id(보호 우선 — −1 없음) */
  guardOf: number;
  /** 임무 번호(arena.missions 키 순서 · -1 = 없음 — 명세 맞춤 2026-11-16 · 배치 때 정해지고 안 바뀜) */
  mission: number;
  /** 필살기가 준비된 뒤(재사용 대기 0) 쓰지 않고 지난 틱 — 광역 스킬 선호의 «8초 넘게 못 쓰면 그냥» */
  ultWait: number;
  /** 마지막 의도 이유 번호(sim/arena.ts REASONS — intent 이벤트는 바뀔 때만) · 마지막 필살기 보류 이유 번호(−1 없음 — ultHold 이벤트는 바뀔 때만) */
  why: number; holdWhy: number;
  /** 일반기 재사용까지 틱(9단계 — rules.arena.skill 켰을 때만 쓰인다 · 0 이 아닐 때만 해시) */
  skillCd: number;
  /** 정신 능력치(2026-11-26 · 눈금 1~20 · 배치 때 정해지고 안 바뀜): 대담성(기본 20) · 활동력(기본 20) · 승부욕(기본 10 = 옛 판) — sim/mental.ts 가 읽는다. 해시에 섞지 않는다(바뀌지 않는 입력). */
  bold: number; act: number; ten: number;
  /** 지능 · 판단력(셋째 판 ③ — 사격 자리 고르기만 읽음 · 처음 값에서 안 바뀜 = 해시 밖). */
  intel: number; judg: number;
  /** 궁수의 사격 자리(둘째 판 2026-11-28 — rules.spot 이 있을 때만 쓰이고 해시): spotOn 1 = 옮겨 설 자리가 정해짐 · spotX·Z = 그 자리 · spotT = 그때의 표적 id · spotShots = 그 자리를 정한 뒤 쏜 화살 수(다시 고르기 전에 버틸 수 — spotSettle) · spotUntil = 닿지 못하면 버리는 틱(절대 틱). */
  spotOn: number; spotX: number; spotZ: number; spotT: number; spotShots: number; spotUntil: number;
  /** 셋째 판 차례 ②(rules.spot3 의 refresh 값이 있을 때만 쓰이고 해시): spotNext = 다음에 자리를 다시 고를 수 있는 틱(활동력 간격 · 처음 0) · spotUrgAt = 다음 급한 다시 고름을 할 수 있는 틱(urgentCdSec · 처음 0). */
  spotNext: number; spotUrgAt: number;
  /** 진형 안의 내 칸(판단 명세 2-10 ② ③ — arena.formation 이 있을 때만 쓰임 · 틱마다 틱 시작 자리로 다시 셈하는 «셈한 값»이라 해시에 넣지 않는다): 라인 고수 구역 · 임무 구역의 가운데 · 자리 지킴의 갈 곳. */
  slotX: number; slotZ: number;
  /** 보호 우선의 곁 / 앞줄(판단 명세 2-11 — arena.formation.guardHyst 가 있을 때만 쓰이고 그때만 해시): 1 = 앞줄(처음 — 개전 때는 적이 멀다) · 0 = 곁. 판단 차례에만 바뀐다. */
  guardFront: number;
  /** 판단력의 첫 판 — 비켜섬(rules.threat 이 있을 때만 쓰이고 그때만 해시): thr = 비켜서기로 한 위협(상대 필살기를 쓰는 기사 id · −1 없음) · thrT = 그 예고의 시작 틱(같은 기사의 다음 예고와 가름) · thrX·Z = 비켜설 자리(영역 밖 가장 가까운 자리 — 정할 때 고정). */
  thr: number; thrT: number; thrX: number; thrZ: number;
  /** 막기를 스스로 고르는 첫 판(rules.block 이 있을 때만 쓰이고 그때만 해시): gArt = 방어술(기사 값 → 종류 → 10 · 시작 때 정해져 안 바뀜 — 해시 밖) · blk = 막고 있는 예고 강공격의 공격자 id(−1 없음) · blkUntil = 그 타격 틱(넘으면 끝) · blkCd = 다음에 막기를 고를 수 있는 틱. */
  gArt: number; blk: number; blkUntil: number; blkCd: number;
  /** 대시로 피하기의 첫 판(rules.evade 가 있을 때만 쓰이고 그때만 해시): nimble = 민첩(기사 값 → 종류 → 10 · 해시 밖) · evd = 피하고 있는 예고 강공격의 공격자 id(−1 없음) · evdHit = 그 타격 틱 · evdUntil = 대시가 끝나는 틱 ·
   *  evdX·Z = 대시 방향(단위) · evdV = 대시 빠르기 · evdCd = 다음에 대시를 고를 수 있는 틱 · evdC = 그 타격에 맞았나(0/1). */
  /** 패시브 기술(rules.evade.passive 가 있을 때만 정해짐 · 시작 때 정해져 안 바뀜 — 해시 밖): 0 없음 · 1 패링 · 2 대시. */
  pas: number;
  /** 패링(rules.evade.passive.parry 가 있을 때만 쓰이고 그때만 해시): prr = 지금 막는 강공격에 패링을 걸었나(0/1 — 그 타격을 받으면 판정하고 0) · prAcc = 누적 셈(roll 'tally' 일 때만). */
  prr: number; prAcc: number;
  nimble: number; evd: number; evdHit: number; evdUntil: number; evdX: number; evdZ: number; evdV: number; evdCd: number; evdC: number;
};

/** 아레나 의도 이름(Unit.mode 번호 순서)과 이유 코드 — 표현·전투 기록 줄이 읽는다. */
export type ArenaModeName = 'engage' | 'hold' | 'guard' | 'rear' | 'retreat';
export type ArenaReason = 'nearest' | 'weakest' | 'protect' | 'duel' | 'backline' | 'cluster' | 'retreat' | 'hold' | 'guard' | 'counter' | 'fleeing' | 'ranged' | 'affinity' | 'help';

export type Buff = { kind: 'charge' | 'guardWall' | 'rally'; delay: number; ticks: number; x: number; z: number; source: string };   // delay = 준비 틱(이 동안 제자리)

export type Squad = { id: number; team: Team; lane: 'upper' | 'lower'; leader: number };

export type TacticSlot = { id: string; cd: number; cdTotal?: number };   // cd = 다시 쓸 수 있을 때까지 틱 · cdTotal(Round 21 A) = 마지막으로 건 쿨타임 전체 틱(분대 수 배율 적용값 — 화면 게이지 비율용, 해시엔 안 섞음)

/** 전법 모드: none → (Q) slowing(아주 짧은 감속, 시뮬은 계속 진행) → aiming(시뮬 완전 정지) → (확정·취소) none */
/** mode = 어떤 명령 모드인가: 'tactic' = 전법 모드(Q, 병사 명령) · 'deputy' = 부관 명령 모드(R, 부관 기술 — 제제 결정 2026-10-11). 둘 다 시뮬은 같은 방식으로 멈춘다. */
export type TacticMode = { phase: 'none' | 'slowing' | 'aiming'; mode: 'tactic' | 'deputy'; untilTick: number; enteredTick: number };

export type SimEvent =
  | { t: number; type: 'hit'; src: number; dst: number; dmg: number; posture: number; kind: 'basic' | 'tactic' | 'deputy' | 'secondary' }   // secondary(Round 28) = 근접 보조 공격(병사끼리 약화 배율·지휘관 Order 획득 없음 — 데이터 값 그대로)
  | { t: number; type: 'death'; id: number; by: number; cause?: string; byTeam?: number }   // cause(Round 25, combat.deathCause 켜졌을 때만): 실제 HP 를 0 으로 만든 타격 — basic·heavy·smash·charge·focus·arrow · byTeam = 공격자 진영
  | { t: number; type: 'groggy'; id: number }
  | { t: number; type: 'dodge'; id: number }
  | { t: number; type: 'shoot'; id: number; src: number; dst: number; arrive: number; lob: boolean; tx: number; tz: number }
  | { t: number; type: 'arrowLand'; id: number; x: number; z: number; x0: number; z0: number; lob: boolean; hit: number }   // hit = 맞은 유닛 id, −1 = 빗나감
  | { t: number; type: 'deputyLand'; skill: string; x: number; z: number; hits: number }
  | { t: number; type: 'deputyHeal'; d: number; skill: string; x: number; z: number; targets: number; healed: number; amount: number }   // 범위 회복 실행(Round 6): targets = 범위 안 살아 있는 아군 수 · healed = 실제 회복된 수(0 회복 제외) · amount = 회복량 합
  | { t: number; type: 'heal'; id: number; by: number; amount: number }   // 개체 회복(실제 반영량 > 0 일 때만)
  | { t: number; type: 'deputyShield'; d: number; skill: string; x: number; z: number; targets: number; amount: number }   // 즉시 보호막 적용(Round 6 베리어): targets = 받은 아군 수 · amount = 부여 보호막 합(실제 흡수와 다름)
  | { t: number; type: 'shieldOn'; id: number; amount: number }             // 개체에 보호막이 생김/갱신됨(지금 보호막 값)
  | { t: number; type: 'shieldAbsorb'; id: number; amount: number; left: number }   // 보호막이 피해를 흡수(실제 흡수량 · 남은 보호막)
  | { t: number; type: 'shieldEnd'; id: number; reason: 'broken' | 'expired' }
  | { t: number; type: 'airborne'; id: number; ticks: number }
  | { t: number; type: 'land'; id: number }
  | { t: number; type: 'tacticMode'; phase: TacticMode['phase']; mode: TacticMode['mode'] }
  | { t: number; type: 'tactic'; slot: number; tactic: string; x: number; z: number; affected: number; squads?: number; skipped?: number; cost?: number; cdMul?: number }   // squads·skipped·cost·cdMul(Round 17 분대 규칙일 때만) = 적용 분대 수 · 제외 분대 수 · 낸 Order · 쿨타임 배율
  | { t: number; type: 'deputySkill'; by: number; skill: string; x: number; z: number }
  | { t: number; type: 'order'; amount: number; reason: string; total: number }
  | { t: number; type: 'soldierOrder'; id: number; kind: 'move'; x: number; z: number; n: number; squads?: number; skipped?: number }   // 병사 명령(묶음 번호 id · 받은 병사 수 n) · squads/skipped(Round 17 분대 규칙일 때만) = 적용 분대 수 · 선택했지만 반경 밖이라 제외된 분대 수
  | { t: number; type: 'deputyOrder'; d: number; id: number; kind: 'move' | 'attack' | 'escort' | 'return' | 'lead'; x: number; z: number; target: number; stance?: number }   // 부관 파견(d = 몇 번째 부관, id = 부관 유닛)
  | { t: number; type: 'windup'; id: number; step: string; x: number; z: number; ticks: number }   // 강공격 예고 시작(telegraph 동작만) — x·z = 노린 자리, ticks = 예비동작 길이
  | { t: number; type: 'stagger'; id: number; by: number; ticks: number }
  | { t: number; type: 'parry'; id: number; by: number; step: string; posture: number; near: boolean }   // near = 공간 보정 패링(실제 타격 후보엔 없었지만 부채꼴 방향·사거리×reachMul 안)
  | { t: number; type: 'focus'; d: number; id: number; target: number }                     // 집중 공격 명령 받음(부관 d → 그로기 적)
  | { t: number; type: 'focusHit'; id: number; target: number; dmg: number; lethal: boolean }
  | { t: number; type: 'deputyApproach'; d: number; id: number; skill: string; x: number; z: number }   // 사거리 밖 필살기 명령 접수 → 이동 시작
  | { t: number; type: 'deputyCastCancel'; d: number; id: number; reason: 'dead' | 'timeout' | 'order' | 'replaced' | 'groggy' | 'tooFar' | 'blocked' | 'struck'; refund: number }   // struck(Round 13) = 적 관통 돌진에 맞아 진행 중 기술이 끊김   // blocked = 경로 정체(Round 25)   // refund = 돌려준 Order
  | { t: number; type: 'deputyLeap'; d: number; id: number; x: number; z: number }   // 기 모으기 끝 → 도약 시작   // 이동 후 시전 취소
  | { t: number; type: 'cineLand'; id: number; target: number }                                    // 부관 착지(시네마틱)
  | { t: number; type: 'cineEnd'; id: number }                                                     // 시네마틱 끝(전장 재개)   // lethal = 결정타(이 타격으로 실제 격파)                // 집중 타격 적중   // 패링 성공: id = 공격자(그 동작 전체 취소됨) · by = 지휘관 · posture = 공격자 체간 감소량
  | { t: number; type: 'strike'; id: number; step: string; hits: number }
  | { t: number; type: 'spearCharge'; id: number; hits: number; dist: number }
  | { t: number; type: 'dashStart'; id: number; d: number; skill: string; x0: number; z0: number; x1: number; z1: number }   // 관통 돌진 시작(Round 13): 준비 자세 뒤 실제로 달린다 — d −1 = 적 자동 돌진
  | { t: number; type: 'dashHit'; id: number; target: number }                                                            // 지나가며 맞힘(한 적 한 번)
  | { t: number; type: 'dashEnd'; id: number; d: number; hits: number; endHits: number; x: number; z: number }              // 종점 도착: 경로에서 맞힌 수 · 종점 충격에 맞은 수(경로에서 맞은 적 제외)
  | { t: number; type: 'dashClash'; a: number; b: number; x: number; z: number }                                            // 돌진끼리 부딪힘 → 둘 다 중단
  | { t: number; type: 'dashCancel'; id: number; d: number; reason: 'smash' | 'struck' | 'interrupted' | 'dead' | 'clash' }   // 돌진 중단 사유: 상대 스매싱 유효 구역 · 상대 돌진에 맞음 · 경직/공중/그로기 · 사망 · 정면 충돌
  | { t: number; type: 'dashReturn'; id: number; d: number }                                                               // 종점 호흡 끝 → 지휘관 곁(호위 자리)으로 복귀 시작   // 창병 돌격 타격(Round 11): 장전된 첫 찌르기가 나간 틱 — dist = 그때까지 달린 거리. unitTypes.*.charge 가 있는 병종에서만 생김   // 기사 동작의 타격 순간(판정이 일어난 틱) — 화면은 이 틱에 무기가 한가운데를 지나도록 그린다
  | { t: number; type: 'lead'; d: number; id: number; squad: number }        // 통솔 성립(이번엔 표시만 — 능력치 변화 없음)
  | { t: number; type: 'leadEnd'; d: number; id: number; squad: number }
  | { t: number; type: 'spot'; id: number; target: number }      // 발견(Round 27 G-02): 기사급이 반대편 기사급을 둘레 안에서 알아봄(표적이 병사여도) — 1번, 재발견은 engageResetSec 뒤. combat.engageEvent 켰을 때만(옛 이벤트 해시 유지)
  | { t: number; type: 'challenge'; id: number; target: number } // 교전 의사(Round 27 G-02): 기사급이 반대편 기사급을 «실제 표적»으로 삼음(공격·접근 시작) + 행동 가능 — 1번, 재도발은 engageResetSec 뒤
  | { t: number; type: 'kite'; id: number; x: number; z: number; threat: number }   // 사격 유닛 후퇴 시작(Round 27): 어디로 · 어떤 적 때문에
  | { t: number; type: 'secStart'; id: number; target: number; kind: string; kiting: boolean }   // 보조 공격 준비 시작(Round 28): 대상 고정 · 후퇴 중인가
  | { t: number; type: 'secHit'; id: number; target: number; kind: string; hit: boolean; dmg: number }   // 보조 공격 타격 틱: 맞았나(벗어남·사망·회피·행동 불능이면 false)
  | { t: number; type: 'castStart'; id: number; target: number; ticks: number }                   // 소서리스 캐스팅 시작(Round 26) — 게이지 길이 ticks
  | { t: number; type: 'castCancel'; id: number; reason: 'interrupted' | 'noTarget' | 'dead' }    // 캐스팅 취소: 경직·공중·그로기(interrupted) · 발사 직전 적 없음(noTarget) · 사망
  | { t: number; type: 'fireball'; id: number; src: number; anchor: number; tx: number; tz: number; arrive: number; radius: number; expected: number }   // 발사(착탄점 고정): anchor = 기준이 된 가장 가까운 적 · expected = 발사 순간 범위 안 적 수
  | { t: number; type: 'fireballLand'; id: number; src: number; x: number; z: number; hits: number }   // 착탄(맞은 수 — 아군 제외)   // 조우(Round 26 A-04): 기사급(knight·deputy)이 반대편 기사급(commander·knight·deputy)을 새 교전 대상으로 잡음 — combat.engageEvent 켰을 때만(옛 이벤트 해시 유지)
  | { t: number; type: 'flank'; id: number; squad: number; phase: 'start' | 'reached' | 'blocked' | 'abandon' | 'retarget'; x: number; z: number; tx: number; tz: number; target: number }   // 적 우회(Round 21 B): 실제 분대 이동·명령 상태의 변화만(x·z = 분대 한가운데 · tx·tz = 목표 분대 한가운데 · target = 목표 분대)
  | { t: number; type: 'flankSpot'; id: number; squad: number; by: number; x: number; z: number }   // 우회 발견(아군 부관·지휘관 by 가 detectRadius 안) — 우회마다 한 번
  | { t: number; type: 'enemyUlt'; id: number; skill: string; x: number; z: number; target: number; ticks: number; phase1: number }   // 적 기사 필살기 예고 시작(Round 21 C): 조준점 고정 · 총 길이 · 1단계 길이
  | { t: number; type: 'enemyUltPhase'; id: number; skill: string; phase: 2; x: number; z: number }   // 2단계(위험 구체화) 진입
  | { t: number; type: 'enemyUltEnd'; id: number; skill: string; reason: 'cast' | 'break' | 'groggy' | 'dead' }   // 예고 끝: 발동 · 차단 · 체간 그로기 · 사망
  | { t: number; type: 'ultBreak'; id: number; by: number; skill: string; reason: 'heavy' | 'smash' | 'dash' | 'focus' }   // 시전 차단(실제 타격으로만) — 화면: 미세 충격·«시전 차단!»
  | { t: number; type: 'ultLand'; id: number; skill: string; x: number; z: number; hits: number }   // 적 스매싱 착탄(아군 deputyLand 와 구분)
  | { t: number; type: 'rout'; team: 0 | 1; keep: number; alive: number }   // 군세 0 붕괴(Round 21 D, collapse 켰을 때만): 어느 진영이 · 그때 보존율 · 잔존 수 — 바로 뒤에 end
  | { t: number; type: 'merit'; kind: 'soldierKill' | 'knightKill' | 'squadWipe' | 'flankBlocked'; team: 0 | 1; unit: number; squad: number }   // 군기 전과 이벤트(Round 21 F, merit 켰을 때만 — 점수 없음)
  /** 아레나(v0): 성향 판단 결과(의도·표적·이유)가 바뀔 때만 · 물러섬 시작/끝 · 보호 대상이 정해지거나 바뀜 · 팀 전술 전환 · 필살기 보류(이유가 바뀔 때 한 번) */
  | { t: number; type: 'intent'; id: number; mode: ArenaModeName; target: number; reason: ArenaReason }
  | { t: number; type: 'retreat'; id: number; phase: 'start' | 'end' }
  | { t: number; type: 'evade'; id: number; phase: 'start' | 'clear' | 'caught'; src: number; dist?: number; need?: number }   // 대시로 피하기(rules.evade — 2026-11-30): start = 대시(src = 노린 공격자 · dist = 대시 거리 · need = 범위 밖까지 거리) · clear = 맞는 순간 범위 밖(빗나감) · caught = 대시해도 맞음
  | { t: number; type: 'block'; id: number; phase: 'start' | 'held'; src: number; reason: 'aimedHeavy'; saved?: number; parry?: number }   // parry(2026-11-30 — 패링 규칙이 있을 때만): start 에 1 = 패링을 걸었음 · held 에 1 = 받아침(성공) · 0 = 놓침(보통 막기로 받음)   // 막기를 스스로 고름(rules.block — 2026-11-30): start = 막기 자세(src = 노린 공격자) · held = 막아 냄(src = 친 쪽 · saved = 막아서 줄인 피해)
  | { t: number; type: 'guard'; id: number; ally: number }
  | { t: number; type: 'teamTactic'; team: 0 | 1; tactic: string }
  | { t: number; type: 'pilot'; id: number; act: 'dash' | 'guard' | 'block' | 'release' | 'swap' | 'skill'; perfect?: number; late?: number; src?: number }   // 조작 기사의 대시·방어(추측판 2026-11-16)
  | { t: number; type: 'ultHold'; id: number; reason: 'cluster' | 'save' }
  /** 호응(9단계 연계 — arena.combo 켰을 때만): id = 필살기를 쓴 기사 A · by = 호응한 기사 B · kind = 호응 동작(follow 따라 찍기 / widen 넓히기) · special = 특화 짝 열쇠('' = 범용) · order = 참여 순서(0부터) · x·z = 조준점 ·
   *  radius = 따라 찍기 범위 / 넓힌 범위 · hits = 따라 찍기에 맞은 수 / 넓혀서 더 맞은 수 */
  | { t: number; type: 'combo'; id: number; by: number; skill: string; kind: 'follow' | 'widen'; special: string; order: number; x: number; z: number; radius: number; hits: number }
  /** 일반기(9단계 — arena.skill 켰을 때만): id = 쓴 기사 · skill = 일반기 id · target = 맞힌 적(−1 없음) */
  | { t: number; type: 'skill'; id: number; skill: string; target: number; hit: boolean }
  | { t: number; type: 'end'; result: BattleResult };

/** 투사체(화살): 유도 없음 — 쏜 순간 조준점(tx,tz)을 정하고 arriveTick 에 그 자리 근처 적이 맞는다(없으면 빗나가 땅에 박힘 — 표현만). */
export type Projectile = { id: number; src: number; team: Team; dst: number; x0: number; z0: number; tx: number; tz: number; lob: boolean; launchTick: number; arriveTick: number; dmg: number; posture: number; knock: number; hitRadius: number; area?: number; kind?: 'arrow' | 'fireball' };   // area(Round 26) = 파이어볼 범위 반경(있으면 착탄점 중심 거리 ≤ area 의 적 전부, 일반 방어 무시) · kind = 화면용 구분(없음 = 화살)

/** rout(Round 21 D): 군세 0 붕괴로 끝났을 때 패주하는 진영(잔존 병력이 있어도) — 없으면 옛 승패.
 *  judged·hpRatio(아레나 v0): 시간 끝 판정으로 끝났을 때만 — 팀 0·1 의 «남은 체력 비율» 합(같으면 무승부 = timeout). */
export type BattleResult = { outcome: 'win' | 'lose' | 'timeout'; tick: number; allyAlive: number; enemyAlive: number; rout?: 0 | 1; judged?: true; hpRatio?: [number, number] };

/** 부관 필살기 진행(Round 24): 접수 때 Order 소비(paid) → chargeUntil 까지 기 모으기(제자리) → 도약(sx,sz → x,z 를 landTick 까지 선형) → 착탄. 피해 판정 전에 끊기면 refundFrac 환급 */
/** 관통 돌진(Round 13 장창): 유닛 하나의 진행 상태 — phase 1 = 달리는 중(startTick 전엔 준비 자세) · 2 = 종점 호흡(until 까지) → 끝나면 지운다. hit = 이번 돌진에서 이미 맞힌 유닛(한 적 한 번). d = 부관 번호(−1 = 적 자동 돌진) · paid = 낸 Order. */
export type Dash = { id: number; skill: number; d: number; x0: number; z0: number; x1: number; z1: number; startTick: number; arriveTick: number; phase: 1 | 2; until: number; hit: number[]; paid: number };

/** 적 우회(Round 21 B): 우회 하나의 진행 상태 — phase 1 우회 중 · 2 도달 · 3 저지 · 4 포기. wp = 경유점 번호(0 옆 가장자리 · 1 목표 앞 가장자리 · 2 목표) · wx·wz = 첫 경유점 · tx·tz = 목표 분대 한가운데(틱마다 갱신) · blockT = 정체 판정 창에서 가로막힌 틱 수 · spotted = 발견한 아군 기사 id(−1 아직). */
export type Flank = { id: number; squad: number; phase: 0 | 1 | 2 | 3 | 4; wp: number; target: number; wx: number; wz: number; tx: number; tz: number; startTick: number; startAlive: number; blockT: number; winD: number; winTick: number; spotted: number };   // winD·winTick = 정체 판정 창이 시작할 때의 경유점 거리·틱 · blockT = 그 창에서 가로막힌 틱 수

/** 적 기사 필살기 예고(Round 21 C): 조준점(x,z) 고정 · phase2Tick 부터 2단계(스매싱은 lx,lz → x,z 로 도약) · goTick 에 발동(기존 판정). */
export type EnemyUlt = { id: number; skill: number; x: number; z: number; startTick: number; phase2Tick: number; goTick: number; lx: number; lz: number;
  /** 노린 기사 id(판단력의 첫 판 «나를 노렸다» — rules.threat 이 있을 때만 적음 · 시작 이벤트의 target 과 같음 · 해시 밖: 시작 때 정해져 안 바뀜). */
  tg?: number };

export type DeputyCast = { skill: number; x: number; z: number; landTick: number; chargeUntil: number; sx: number; sz: number; paid: number };

export type World = {
  tick: number;
  rng: Rng;
  rules: Rules;
  ticks: TickRules;          // 규칙 표의 초 → 틱 환산값(createWorld 가 만든다)
  units: Unit[];             // id = 배열 순서(죽어도 지우지 않는다 — 결정론·리플레이 단순화)
  squads: Squad[];
  commanderId: number; deputyId: number;
  deputyIds: number[];       // 부관 유닛 id 목록(d 번째 부관 = deputyIds[d]) — 스파이크 r-multi: deputyId 는 늘 첫째(= deputyIds[0], 스매싱 담당). 길이 1 이면 옛 동작·옛 해시 그대로
  order: number;             // 명령권(Order) — 부관 전용기 쪽 자원(K4)
  slots: TacticSlot[];       // 전법 3슬롯
  tactic: TacticMode;
  moveIntent: { x: number; z: number };   // 지휘관 이동 의도(명령으로만 바뀜)
  guardHeld: boolean;
  guardPressTick: number;    // 사람이 방어를 «새로 누른» 시뮬 틱(−1 = 없음/소비됨/홀드만). 패링 판정 전용 — 명령 모드 정지 중·재개 틱에 눌린 것은 −1(선입력 자동 패링 금지)
  events: SimEvent[];        // 이번 틱에 생긴 의미 이벤트(표현·UI·리플레이 검사가 읽는다)
  result: BattleResult | null;
  enemyHeroesDown: number;
  cine: { d: number; id: number; target: number; phase: number; ticks: number; x0: number; z0: number; lx: number; lz: number } | null;   // 강타 시네마틱(Round 16): 전장 정지 + 부관 도약(0) → 타격(1) → 여운(2). 시뮬 상태(리플레이 포함)
  dashes: Dash[];            // 진행 중인 관통 돌진(Round 13) — 비어 있으면 해시에 안 섞임
  cmdHead: [number, number]; // 지휘관이 바라보는 방향(마지막 유효 이동 방향, 단위 벡터 — 호위 진형 회전용, deputy.formation 켰을 때만 해시)
  deputyCasts: (DeputyCast | null)[];   // 부관 필살기 — 부관마다 하나(번호 = deputyIds 순, 제제 2026-10-12 «부관 한 명 = 기술 슬롯 하나»): 예비동작 뒤 landTick 에 터진다
  startCounts: [number, number];                              // 팀별 시작 병사 수(승패 비율 판단)
  projectiles: Projectile[];                                  // 날아가는 투사체(화살) — 만든 순서대로, 닿으면 지운다
  projectileSeq: number;                                      // 투사체 번호 카운터(세계 안에 둔다 — 모듈 전역이면 같은 프로그램의 두 번째 전투가 달라진다)
  orderSeq: number;                                           // 병사 명령 묶음 번호 카운터
  flanks: Flank[]; flankSeq: number;
  enemyUlts: EnemyUlt[];                                      // 적 기사 필살기 예고(Round 21 C) — 있을 때만 해시 · 동시 시전 방지는 이 목록 + 적 돌진으로                          // 적 우회(Round 21 B) — 규칙이 켜졌을 때만 생김(비어 있으면 해시에 안 섞임)
  /** 아레나 팀 전술(v0): 팀마다 지금 전술 번호(rules.arena.tactics.defs 의 키 순서 · −1 = 전술 없음) · 다음 전환이 가능한 틱(절대 틱). 아레나일 때만 해시 */
  arenaTactic: [number, number]; arenaTacticCd: [number, number];
  /** 조작 기사(추측판 2026-11-16 — rules.arena.pilot 스위치 · 없음 = 조작 없음 = 옛 판 그대로): id = 조작하는 기사 · x·z = 이동 의도(−1..1 · 0 이면 스스로 움직임) ·
   *  dashUntil·guardUntil = 대시·방어가 끝나는 틱 · dashCd·guardCd = 다시 쓸 수 있는 틱(절대 틱) · dx·dz = 대시 방향. 있을 때만 해시. */
  pilot?: { id: number; x: number; z: number; dashUntil: number; dashCd: number; dx: number; dz: number; guardUntil: number; guardCd: number;
    /** 조작 다듬기(2026-11-16): guardAt = 방어를 켠 틱 · perfect = 이번 방어에서 딱 맞춘 막기를 했나 · buf = 기억해 둔 입력(0 없음 · 1 대시 · 2 방어 · 3 액티브) · bufUntil = 그 기억이 사라지는 틱 ·
     *  hitTick·hitDmg·hitSrc = 방어 없이 맞은 마지막 타격(관용) · hand = 손이 닿아 있나 · swapCd = 기사를 다시 바꿀 수 있는 틱 */
    guardAt: number; perfect: number; buf: number; bufUntil: number; hitTick: number; hitDmg: number; hitSrc: number; hand: number; swapCd: number };
};

export type TickRules = { battle: number; tacticSlow: number; groggy: number; postureRegenDelay: number; dodge: number; dodgeCd: number };
