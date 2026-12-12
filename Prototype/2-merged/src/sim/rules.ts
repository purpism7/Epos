import type { SquadRule } from './squads.ts';
import type { StrengthRule } from './strength.ts';
// 규칙 표(데이터)의 모양 — 숫자는 전부 src/data/rules.json 에 있다(결정론 규약 조6: 수치 하드코딩 금지).
// 각 값의 출처는 rules.json 의 "_source" 칸에 적는다: «볼트 K4» 처럼 근거가 있으면 근거, 없으면 «가정».
export type UnitType = {
  role: 'soldier' | 'knight' | 'commander' | 'deputy';
  /** 병종(명세 맞춤 2026-11-16 — 상성 arena.affinity 가 읽음): infantry 보병 · lancer 창병 · archer 궁병. 없음 = 상성 중립 */
  branch?: string;
  /** 능력치(명세 맞춤 2026-11-16 — 능력치 7층 5절 «필수» 중 v0 칸(hp·atk·speed·atkIntervalSec)에 없는 것 · 눈금 1~20 🔵): judgment = 판단력(액티브 아낌 식이 읽음) ·
   *  mAtk·pDef·mDef = 마법 공격·물리/마법 방어 — ⚑ 값만 채움(v0 피해식에 방어 항이 없어 쓰이지 않는다 · 식을 새로 만들지 않음). */
  stats?: { judgment: number; mAtk?: number; pDef?: number; mDef?: number };
  hp: number; posture: number;          // 체력 · 체간 최대
  atk: number; postureDmg: number;      // 한 번 공격 피해 · 체간 피해
  atkIntervalSec: number; atkWindupSec: number; range: number;
  speed: number; radius: number; mass: number; aggroRange: number; knockback: number;   // knockback = 기본 공격이 미는 힘
  /** 있으면 원거리: 예비동작 끝에 화살을 쏜다(유도 없음). 쏘는 선 위에 아군이 있으면 곡사(lobSpeed), 없으면 직사(directSpeed) — 유닛/초.
   *  떨어진 자리에서 hitRadius(+유닛 반경) 안의 «적»만 맞는다(아군 피해 없음). scatter* = 조준점 흩어짐 반경. */
  projectile?: { directSpeed: number; lobSpeed: number; hitRadius: number; scatterDirect: number; scatterLob: number; blockWidth: number; areaRadius: number };   // areaRadius = 곡사가 겨누는 «적 무리» 범위
  shape: string; size: [number, number]; // 표현 참고(도형 칸·빌보드 가로세로) — 시뮬은 안 씀
  showBars: boolean;                     // 머리 위 HP·체간 막대(일반 병사 false — 사용자 결정 11)
  heroic?: boolean;                      // 적 기사(영웅) — 첫 격파 시 Order 보너스
  weapon?: string;                       // 기사 공격 패턴(rules.weapons 의 키) — combat.knightPatterns 를 켜야 쓴다. 없으면 옛 단일 공격
  cls?: string;                          // 기사 클래스 ID(Round 26 — rules.classes 의 키 · 대사 데이터 class:… 조회 · 카드의 «무기 타입 = 클래스» 표기). 없으면 weapon 이름으로 대신
  caster?: CasterDef;                    // 캐스터(소서리스, Round 26): 있으면 일반 공격 대신 systems/caster.ts 의 파이어볼 길을 탄다(weapon·projectile 과 같이 쓰지 않는다)
  charge?: ChargeDef;                    // 일반 창병 자동 돌격(Round 11): 실제로 dist 만큼 달린 뒤의 첫 타격이 강해진다 — 키 없음 = 돌격 없음
  autoDash?: { range: number; cooldownSec: number; minDist: number };   // 적 장창 기사 자동 관통 돌진(Round 13): range 안 가장 가까운 아군 기사급(지휘관·부관)을 향해 · minDist 보다 가까우면 안 함 · cooldownSec 재사용. 기술 수치는 deputy.skills 의 pathStrike 것을 같이 쓴다
  secondary?: SecondaryDef;              // 원거리 병종의 근접 보조 공격(Round 28): 소서리스 magicPulse · 궁수 dagger — combat.secondary.enabled 를 켜야 쓴다
  ult?: string;
  enemyUlt?: string;                    // 적 기사 필살기(Round 21 C): deputy.skills 의 기술 id(smash·lanceCharge) — rules.enemyUlt.enabled 일 때만. autoDash 가 같이 있으면 이것이 우선
  monster?: 'mob' | 'boss';              // 던전 몬스터(v0 화면 7단계 2026-11-03 — 화면 참고용: 모양·색·카드 꼬리표 없음). 시뮬은 안 읽는다 — 몬스터도 성향(disp)으로 움직이는 아레나 유닛
  aimSec?: number;                       // 궁수(Round 16): 멈춘 뒤 이만큼 «정렬»해야 장전(atkWindupSec)을 시작 — 이동 사격 없음. 없음 = 옛 규칙                          // 부관 필살기(rules.deputy.skills 의 id) — 부관 한 명 = 기술 슬롯 하나(제제 2026-10-12). 없으면 skills[0]
};

/** 기사 공격 한 동작(제제 지휘 경험 개편 4·5단계, 2026-10-11). 피해·체간 = 유닛 기본값 × 배율. 모양: single = 노린 적 하나 · cone = 앞 부채꼴(아군은 안 맞음).
 *  coneCos = 부채꼴 반각의 cos(0.5 = 좌우 60° — 시뮬에 삼각함수가 없어 cos 로 둔다) · maxTargets = 한 번에 맞는 최대 수(가까운 순) · staggerSec = 맞은 쪽 경직(막기·회피 중이면 없음) ·
 *  telegraph = 강공격 예고(예비동작 동안 화면에 위험 범위 — 방향은 예비동작 시작 때 고정). 수치는 전부 가정·튜닝값. */
/** shape line(Round 11 일반 창병) = 노린 방향 띠(길이 range + 자기 반경 · 폭 width · 앞쪽만 · 선을 따라 가까운 순 maxTargets). */
export type WeaponStep = { name: string; windupSec: number; recoverSec: number; dmgMul: number; postureMul: number; shape: 'single' | 'cone' | 'line'; range: number; coneCos?: number; width?: number; maxTargets?: number; knockback: number; staggerSec?: number; telegraph?: boolean; unblockable?: boolean;   // unblockable = 방어·패링 불가(없음 = 방어 가능). telegraph 는 검·방패에선 «강공격» 표지로 겸용 — ⚠ 무기가 늘기 전에 «공격 성격 / 전조 / 방어 가능 여부» 세 뜻을 칸으로 나눌 것(제제 지시 2026-10-13 5절)
  /** 동작 단계(제제 무기 가시화 지시 2026-10-12 — «무기 움직임 = 판정»): 예비동작(windupSec) 끝 = 타격 틱(시뮬 정본). 그 안에서 holdSec = 휘두르기 직전 멈춤, activeSec = 타격 앞뒤로 무기가 휘둘러지는 반폭(타격 틱에 무기가 한가운데).
   *  시뮬은 타격 시점만 쓰고, 화면은 attackPose()(sim/systems/attackPose.ts)로 단계를 읽어 무기를 움직인다 — 화면이 시점을 추측하지 않는다. */
  activeSec?: number; holdSec?: number;
  /** 화면용 무기 동작 모양(시뮬은 안 읽음 — shout 처럼 데이터에 둠): slash = 검이 fromDeg → toDeg 로 휘둘러짐(0 = 노린 방향, + = 방패 쪽, − = 검 쪽) · bash = 방패를 앞으로 내지름(thrust) · raiseDeg = 준비 때 검 끝을 드는 각도. */
  motion?: { kind: 'slash' | 'bash' | 'thrust'; fromDeg: number; toDeg: number; raiseDeg?: number; thrust?: number } };   // thrust(Round 13 장창 기사) = 창을 앞으로 내지름(thrust = 내지르는 거리, raiseDeg = 준비 때 창끝 각)
/** 무기 = 동작 순서(seq — 무기마다 다름, 공통 1→2→3 콤보 없음) + 동작 표. resetSec 동안 공격을 안 하면 처음 동작부터. */
/** comboRestSec = 콤보(seq) 마지막 타격 뒤 다음 자동 공격까지 «실효 쉼»의 최소값 — max(recoverSec, comboRestSec), 더하지 않음(Round 16: 적 1.5초 목표, 2.2 수용). 방어·회피·명령은 안 막음 */
export type WeaponDef = { name: string; label?: string; seq: string[]; resetSec: number; comboRestSec?: number; steps: Record<string, WeaponStep> };

export type TacticDef = {
  id: string; name: string; desc?: string; shout?: string; voice?: 'wa' | 'u' | 'oo'; kind: 'charge' | 'guardWall' | 'rally';   // voice = 전법 함성(소리 전용)
  cooldownSec: number; prepSec: number;      // 쿨타임 · 준비(명령 뒤 움직이기 전까지)
  radius: number;                            // 지휘관 둘레 이 반경 안 아군 병사가 명령을 받는다
  durationSec: number; range: number;        // 지속 · 조준 최대 거리(0 = 제자리)
  speed?: number; knockback?: number; postureMul?: number; hitIntervalSec?: number; dmgTakenMul?: number;
  orderPerHit?: number;                      // 이 전법으로 적을 맞힐 때마다 Order(없으면 0 — 전법과 Order 는 별도 축)
};

/** 소서리스 파이어볼(Round 26, 제제 확정: 캐스팅 0.8 · 비행 0.6 · 재충전 1.5 · 비유도 · 착탄점 발사 순간 고정 · 일반 방어 불가 · 회피 가능 · 아군 오사 없음 · 가장 가까운 적 우선 + 그 적을 포함하는 군집 최적화).
 *  range·radius·dmg·postureDmg·knockback·HP 는 연구판 첫 시험값(미결). targetMode: nearestCluster = 확정안 · nearest/cluster = 비교 시험용(L-01) ·
 *  targetCluster = 아레나(v0 — 검토 반영 2026-11-02): 기준 적 = 성향 표적(살아 있고 사거리 안이면), 아니면 가장 가까운 적 → 그 뒤는 nearestCluster 와 같음
 *  (볼트 판단파이프라인 3단계 «표적도 유틸리티 점수화 — 별도 하드코딩 규칙 금지» · ⚠ 무쌍 F 규칙 «가장 가까운 적 최우선»과 다름 — 무쌍은 그대로, 제제 확인 대기).
 *  rechargeFromLaunch(기본 true) = 재충전을 발사 순간부터(비행과 겹침) · false = 착탄 뒤부터.
 *  maxTargets(Round 10 소서리스 병사): 착탄 반경 안 적 가운데 착탄점에 가까운 순 N 명만(없음 = 전원, 기사 파이어볼 그대로). */
export type CasterDef = { id?: string; castSec: number; flightSec: number; rechargeSec: number; range: number; radius: number; dmg: number; postureDmg: number; knockback: number; targetMode?: 'nearest' | 'cluster' | 'nearestCluster' | 'targetCluster'; rechargeFromLaunch?: boolean; maxTargets?: number };

/** 일반 창병 자동 돌격(Round 11, 제제 지시 2026-10-20 — 수치는 전부 첫 시험값): dist = 돌격이 «장전»되는 실제 달린 거리(제자리·잔떨림·넉백 이동은 안 셈) · dmgMul/postureMul/knockback = 장전된 첫 타격의 배율·밀침(공중 띄움 없음) ·
 *  holdSec = 이만큼 멈춰 있으면 달린 거리·장전이 사라짐 · disengageDist/disengageSec = 타격 뒤 «완전히 떨어졌다»(이 거리 안에 적 없음이 이만큼 이어짐) → 그 뒤에야 다시 달려 장전 가능(시간 쿨타임 아님 — 제제 결정) · minMoveFrac = 한 틱 이동이 걷기 속도의 이 비율 이상일 때만 «달린» 것으로 셈. */
export type ChargeDef = { dist: number; dmgMul: number; postureMul: number; knockback: number; holdSec: number; disengageDist: number; disengageSec: number; minMoveFrac: number };

/** 근접 보조 공격(Round 28, 첫 시험값 — 확정 아님): 소서리스 순간 마력 방출 3/1.3 · 궁수 단검 2/1.0 · 준비 0.1초 · 재사용 1.8초 · 한 명 · 체간 0 · 밀침 0. */
export type SecondaryDef = { kind: string; dmg: number; range: number; windupSec: number; cooldownSec: number; maxTargets: number; postureDmg: number; knockback: number };

/** 부관 필살기 효과 종류(Round 6, 제제 2026-10-20 «공통 필살기 구조»): areaDamage = 범위 피해(스매싱, 옛 규칙 = 효과 칸 없음) · areaHeal = 범위 회복(소서리스 힐) · pathStrike = 경로 타격(장창 기사 돌진 — 예약만, 미구현: 쓸 수 없고 카드에도 안 뜸). */
export type DeputyEffect = 'areaDamage' | 'areaHeal' | 'areaShield' | 'pathStrike';   // areaShield(Round 6 수정, 제제 2026-10-20 플레이 피드백) = 즉시 범위 보호막(소서리스 베리어). areaHeal 은 코드·시험만 남고 플레이 기술에선 뺌

export type DeputySkillDef = {
  id: string; name: string; desc?: string; cost: number;    // Order 소모
  effect?: DeputyEffect; heal?: number;             // effect 없음 = areaDamage(옛 리플레이·옛 데이터 호환) · heal = areaHeal 의 개체별 회복량(최대 체력까지)
  shield?: number; durationSec?: number;            // areaShield: 개체별 보호막 흡수량 · 지속 초 — 즉시 발동(접수 틱에 적용, 이동·준비·도약 없음) · 중복 = 큰 값 유지 + 지속 갱신(시험 규칙)
  radius: number; dmg: number; postureDmg: number; knockback: number; windupSec: number; range: number;
  chargeSec?: number; commandRange?: number;        // Round 24: chargeSec = 기 모으기(제자리, 피해 없음) → windupSec 도약 · commandRange = 명령을 받는 최대 거리(부관 현재 자리 기준, 넘으면 거부 — range(8, 옛 끌어당김)와 다른 뜻)
  airborneSec?: number; airborneMaxMass?: number;   // 맞은 유닛 중 질량 airborneMaxMass 이하를 airborneSec 동안 띄운다(그동안 행동 불가)
  speed?: number; endRadius?: number; endDmg?: number; endPostureDmg?: number; endKnockback?: number; endAirborneSec?: number; recoverSec?: number;   // pathStrike(Round 13 관통 돌진): 달리는 속도(유닛/초) · 종점 충격 반경·피해·체간·밀침·공중 · 종점 호흡 초. radius = 경로 반폭 · range = 최대 돌진 거리 · windupSec = 출발 전 준비 자세
};

/** 부관 위임 지휘(Round 17 C, 제제 2026-10-25 확정 «부관에게 분대 통솔권을 맡기고 공격·방어 태세 — 복귀·재지정 전까지 유지»): 수치는 전부 첫 시험값.
 *  attackLeash = 공격 태세에서 부관이 분대 한가운데에서 이만큼 안의 적을 쫓음 · attackSeek = 공격 태세 분대 병사가 둘레에 적이 없을 때 분대 한가운데 이 거리 안 적을 찾아감(줄 앞 판정 없이) ·
 *  defendLeash = 방어 태세에서 부관·병사가 전선 기준점에서 이만큼 안의 적만 상대(밖이면 추격 끊고 복귀) · holdDist·holdPerSoldier = 방어 태세 병사가 기준점 둘레 holdDist + √병사수 × holdPerSoldier 안에 머무름(표적 없을 때 전진 없음). */
/** 적 우회(Round 21 B — 전부 첫 시험값): trigger ai = 상태 판단 발동 · scripted = startSec 에 무조건(시연) · squads = 우회할 적 분대(rules.squads 번호) · targetTypes = 노리는 아군 후열 병종 · edgeMargin = 가장자리에서 띄우는 거리 · behindX = 목표 «뒤»(아군 진영 쪽) 가장자리 경유점의 x 여유 — 후열의 등 뒤로 돌아 들어감 · spread = 경유점 대형 배율 · pushMul = 우회 중 병사가 상대편과 밀릴 때의 무게 배율(작을수록 길목에 선 분대에 막힘) ·
 *  engageDist = 이 거리 안에 아군이 붙으면 그 병사는 싸움(가로막힘) · blockFrac/blockSec/stallFrac = blockSec 창 동안 가로막힌 비율 ≥ blockFrac 이고 경유점 진행이 걷기 속도 × stallFrac 미만이면 «저지» · wipeFrac = 생존이 시작의 이 비율 이하면 저지 · reachDist = 후열 병종 한 명에게 이 거리 안으로 닿음 = 도달 · giveUpSec = 포기 · detectRadius = 아군 부관이 이 거리 안이면 발견(보고) · frontEngaged = ai 발동에 필요한 정면 교전 중 적 병사 수. */
export type FlankRule = { enabled: boolean; trigger: 'ai' | 'scripted'; startSec: number; squads: number[]; targetTypes: string[]; edgeMargin: number; behindX: number; spread: number; pushMul: number; engageDist: number; blockFrac: number; blockSec: number; stallFrac: number; wipeFrac: number; reachDist: number; giveUpSec: number; detectRadius: number; frontEngaged: number };

export type LeadRule = { enabled: boolean; attackLeash: number; attackSeek: number; defendLeash: number; holdDist: number; holdPerSoldier: number; shout?: { attack?: string; defend?: string } };

export type Rules = {
  _source: Record<string, string>;
  battle: { durationSec: number; halfW: number; halfD: number; laneZ: number; winEnemyRatio: number };
  unitTypes: Record<string, UnitType>;
  weapons?: Record<string, WeaponDef>;   // 기사 공격 패턴(? = 옛 리플레이엔 없음)
  classes?: Record<string, { name: string }>;   // 기사 클래스 표(Round 26): 표시 이름(카드 «무기 타입»·대결 카드 «적 소서리스 N»)
  squads: { team: 0 | 1; lane: 'upper' | 'lower'; type: string; count: number; x: number; leader?: string; leaders?: number; spread: [number, number] }[];   // leaders(Round 26) = 대장 수 0/1(없으면 1) — 미리 설정(숫자만 저장)으로 적 소서리스를 뺄 수 있게
  player: { commander: string; deputy: string; startX: number; startZ: number };
  tactics: { slots: string[]; defs: TacticDef[]; slowSec: number; slowScale: number };   // slots 수 = 전법 슬롯 수(데이터로 바꿈)
  order: { max: number; start: number; gain: { commanderHit: number; heroFirstKill: number } };
  /** 임무 목표(Round 27 H, 제제 확정 «적 소서리스 승리 조건은 일반 기사 취급, 특별 임무에서만 격파 필수»): required[유닛 종류] = 1 이면 그 종류를 전부 격파해야 승리(적 생존 비율 조건과 별개로). 없음(옛 리플레이) = heroic 전부 격파(옛 규칙). heroic 은 그대로 «기사급 보상·방송·첫 격파 Order»용 */
  mission?: { required: Record<string, number>; note?: string };
  /** approach(Round 21) = 필살기 «이동 후 시전»: 부관이 목표의 «피해 범위 인근»(skill.radius + nearMargin) 안에 있을 때만 바로 시전, 아니면 실제로 걸어가서 그 거리에 들어온 뒤 시전(제제 2026-10-15: «적용 범위 인근까지 가서 사용»). range(8) 는 명령을 받아들이는 상한이 아니라 옛 규칙의 끌어당김 기준으로만 남음. timeoutSec 안에 못 가면 취소. plowMassMul = 걸어가는 부관이 같은 편 병사를 헤칠 때 무게 배율(없음 = 1). refundFrac = 피해 판정 전 취소 때 돌려주는 비율(Round 24: 0.5 — Order 는 접수 때 소비). blockedSec = 이 시간 동안 목표에 0.3 도 못 가까워지면 «경로 정체»로 취소(Round 25, 없음 = 시간 초과만). 없음 = 옛 규칙 */
  deputy: { lead?: LeadRule; formation?: { enabled: boolean; slots: [number, number][]; turn: number; engageRange?: number }; roster?: string[]; approach?: { enabled: boolean; nearMargin: number; timeoutSec: number; speedMul: number; plowMassMul?: number; refundFrac?: number; blockedSec?: number }; skills: DeputySkillDef[]; count?: number; follow?: [number, number][]; dispatch?: { speedMul: number; leash: number; escortDist: number; leadRange: number; leadSec: number; pickRadius: number; leadResetMul?: number; shout?: { move?: string; attack?: string; escort?: string; return?: string; lead?: string } } };   // formation(Round 13) = 지휘관 방향 기준 호위 진형(slots = [앞(+)/뒤(−), 왼쪽(+)/오른쪽(−)] 지휘관 기준 자리 · turn = 틱마다 방향을 따라가는 비율) — 없으면 follow(전장 고정 자리) · dispatch = 부관 파견(? = 옛 리플레이엔 없음) · roster(Round 26) = d 번째 부관의 유닛 종류(없으면 전부 player.deputy · count 만큼만 씀 → count 1 이면 검·방패 하나 = 옛 편성) · count = 부관 수(스파이크 r-multi — 없거나 1 이면 옛 동작 그대로, 2~4 면 같은 종류 부관이 늘어남) · follow = d 번째 부관이 지휘관 뒤에서 따라다니는 자리(x·z 오프셋, 없으면 코드 기본값)
  posture: { enabled: boolean; groggySec: number; regenDelaySec: number; regenPerSec: number; groggyDmgMul: number };
  defense: { enabled: boolean; dmgTakenMul: number; postureTakenMul: number; speedMul: number };
  parry?: { enabled: boolean; windowSec: number; stunSec: number; postureFrac: number; knockback?: number; reachMul?: number };   // reachMul = 공간 보정(Round 13): 지휘관이 실제 타격 후보가 아니어도 부채꼴 방향·사거리×reachMul 안이면 패링 인정(near 표시)   // knockback = 패링당한 공격자가 지휘관 반대쪽으로 밀리는 힘(제제 Round 10 — 시험값 1.2)
  focus?: { enabled: boolean; range: number; windupSec: number; recoverSec: number; dmgMul: number; postureMul: number; knockback: number; cinematic?: { enabled: boolean; leapSec: number; strikeSec: number; afterSec: number } };   // cinematic(Round 16): E → 전장 정지 → 부관 도약(leapSec) → 착지 → 타격(strikeSec 뒤) → 여운(afterSec) → 재개. 시뮬 틱으로 진행(리플레이 포함)   // 집중 공격(제제 Round 10 연구판 실험): 그로기 적 기사에게 가장 가까운 아군 부관을 보내 강한 타격 1회. 키 없음·enabled false = 없음   // 패링(제제 지시 2026-10-13): 타격 직전 windowSec 안에 «새로 누른» 방어 = 그 강공격 전체 취소 + 공격자 역경직 stunSec + 체간 −postureFrac×최대. 키 없음 = 옛 규칙(패링 없음)
  dodge: { enabled: boolean; durationSec: number; cooldownSec: number; speed: number };
  enemyAi?: { flank?: FlankRule };
  /** 상대적 군세(Round 21 D 연구판): 표시·계산 스위치 — 능력치엔 영향 없음. collapse = 군세 0 종료(독립 시연용, 기본 끔 · 임계값 미확정). merit = 군기 전과 이벤트 기록(기본 끔 — 이벤트 해시 유지). */
  strength?: StrengthRule;
  merit?: { enabled: boolean };
  /** 적 기사 필살기(Round 21 C — 3.0 총 예고는 제제 확정, 나머지 전부 첫 시험값): telegraphSec = 총 예고 · phase1Sec = 1단계(위험 인지) 길이(나머지 = 2단계 위험 구체화) · cooldownSec = 재사용(차단돼도 같음) · range/minDist = 시작 조건(가장 가까운 아군 기사급) · breakGroggySec = 시전 차단 그로기(체간 그로기 2.5 와 구별). 없음·false = 없음(옛 autoDash 그대로) */
  enemyUlt?: { enabled: boolean; telegraphSec: number; phase1Sec: number; cooldownSec: number; firstUseSec: number; range: number; minDist: number; breakGroggySec: number };   // firstUseSec = 전투 시작 뒤 처음 쓸 수 있을 때까지(재사용 대기가 처음부터 돈다 — 개전 직후 지휘관 옆 적 기사가 바로 예고로 들어가지 않게)   // 적 전술 AI(Round 21 B — 없음·enabled false = 없음, 옛 리플레이·골든 그대로)
  orders?: { move: { radius: number; speedMul: number; spreadMul: number; arriveDist: number; minSec: number; slackMul: number; shout?: string }; squad?: SquadRule };   // 병사 지속 명령(? = 옛 리플레이엔 없음)
  combat: { separation: number; knockbackDecay: number; airKnockbackDecay: number; retargetSec: number; soldierAutoAttack: boolean; seek?: boolean; soldierVsSoldierMul?: number; seekCrowdCost?: number; loseTargetMul?: number; knightPatterns?: boolean; knightDmgMul?: number; strikeLockTarget?: boolean; engageSlack?: number;
    frontHold?: { enabled: boolean; aheadDist: number; sideDist: number; engagedMassMul: number };   // 전열·후열(Round 16): 앞(진행 방향 aheadDist 안·옆 sideDist 안)에 교전 중인 아군이 있으면 후열은 기다림 · 교전 중인 전열은 뒤에서 미는 아군에게 engagedMassMul 배 무겁게(뒤로 되밀림) — 전열이 죽으면 자리가 비어 후열이 저절로 보충
    squadAim?: boolean;
    airborneIfAlive?: boolean;
    deathCause?: boolean;   // Round 25: death 이벤트에 cause·byTeam 을 붙인다(없음 = 옛 이벤트 그대로 — 옛 리플레이 이벤트 해시 유지)
    kite?: { enabled: boolean; startDist: number; stopDist: number; stepMax: number; cooldownSec: number };
    secondary?: { enabled: boolean };   // Round 28: 원거리 병종 근접 보조 공격 스위치(없음 = 없음 → Round 27 동작·옛 리플레이 그대로)   // Round 27 F: 사격 유닛(caster·projectile) 공통 제한적 후퇴 — 적이 startDist 안이면 stopDist 까지(한 번 stepMax 까지) 물러나고 cooldownSec 동안 다시 안 잰다. 없음 = 없음(옛 리플레이 그대로)
    engageEvent?: boolean; engageResetSec?: number;   // Round 26 A-04: 기사급이 반대편 기사급을 새 표적으로 잡으면 engage 이벤트(대사용). 같은 상대는 관계가 끊긴 뒤 engageResetSec(기본 6) 지나야 다시. 없음 = 이벤트 없음(옛 해시 유지)
    move?: { walkMul: number; runMul: number; runEnterDist: number; runExitDist: number; runFrontDist?: number };   // runFrontDist = 병사는 표적 방향 앞 이 거리 안에 아군이 없을 때만 달린다(후열이 달려 전선을 밀지 않게, 기본 1.5)   // 걷기/달리기(Round 24): 걷기 = speed×walkMul · 달리기 = 걷기×runMul · 교전 접근은 표적까지 runEnterDist 안에서 달리고 runExitDist 밖이면 걷기(전환 여유) · 필살기 접근은 늘 달리기 · 지휘관은 그대로   // 스매싱 공중 조건(2026-10-15): true = 살아남으면 공중(다친 병사도) · 없음 = 옛 «남은 체력 > 피해»   // 궁수 분대 사격(Round 16): 같은 부대 궁수는 «부대 궁수 한가운데»에서 가까운 적을 고른다(사격 방향이 분대처럼 모임)
    /** 부대 응집(Round 16): 표적 없는 병사가 부대 한가운데에서 dist 보다 멀면 그쪽으로 pull 비율만큼 끌림(산개 줄임 — 반경은 안 건드림) */
    cohesion?: { enabled: boolean; dist: number; pull: number }
    };   // ? = 옛 리플레이 파일(키 없음)은 옛 동작
  /** 아레나(v0 — 기사 N vs N 성향 자동 전투). rules.json 에는 없다(키 없음 = 옛 무쌍 그대로). src/data/arena.json 을 게임 층(src/game/arenaRules.ts)이 덮어써서 넣는다. */
  arena?: ArenaRule;
  /** 성향 10종(볼트 C-Epos-성향및선호 ① 전투 성향 태그) — 키 순서 = 성향 번호(Unit.disp). 아레나에서만 읽는다. */
  dispositions?: Record<string, DispositionDef>;
};

// ── 아레나(v0, 2026-11-02 제제 확정 «v0 = 기사 3 vs 3 성향 자동 전투 한 판 · 캐릭터 조작 보류») — 구현 지시서 02_시스템설계/v0-아레나-설계.md ──
// 수치는 전부 시험값(arena.json _source). 성향은 «무엇을 고르나»만 바꾸고 능력치는 바꾸지 않는다(볼트 C-Epos-성향및선호 §1 헌법).

/** 표적 점수 축(정규화 0~1). 볼트 D-Epos-전투AI-3단계-축목록초판 §3 의 이름: dist = 표적_거리 · hpLack = 표적_체력_결핍도 · keep = 현재_표적_유지 · cluster = 광역_밀집도 ·
 *  depth = 전선_전진도(예약 축의 v0 배선) · allyThreat = 아군_피위협도(예약 축의 v0 배선) · strength = 결투 상대 고르기(⚠ 볼트 축 목록에 없는 새 축 — 가정) ·
 *  fleeing = 표적_도주붕괴상태(예약 축의 v0 배선 — 표적이 물러서는 중(확정 ⑨ 일시 회피)이면 1, 볼트 «기확정 시뮬 상태의 직독») ·
 *  ranged = 내 사거리 안의 원거리·시전자 표적이면 1(⚠ 볼트 C-Epos ② 파생 규칙 «후방 유지 → 사거리 내 위협원(원거리·시전자) 우선»의 직접 배선 — 축 목록엔 없음, strength 와 같은 지위). */
export type ArenaAxis = 'dist' | 'hpLack' | 'keep' | 'cluster' | 'depth' | 'allyThreat' | 'strength' | 'fleeing' | 'ranged' | 'affinity';
export type AxisWeights = Partial<Record<ArenaAxis, number>>;

/** 편성 한 칸: 기사 종류(unitTypes 의 키) · 표시 이름 · 성향(dispositions 의 키) · 앞줄/뒷줄. */
export type ArenaKnight = { type: string; name: string; disp: string; row: 'front' | 'back'; z?: number; mission?: string; x?: number };   // x = 시작 줄 가운데에서의 거리 지정(2차 — 팀 전술 칸 · 없음 = frontX/backX)   // mission = 임무 키(arena.missions — 명세 맞춤 2026-11-16 · 없음 = 구역 없음 = 옛 판)   // z = 시작 줄 자리 지정(없음 = spawn.rowZ[순번] — 옛 명단 그대로 · 던전 몬스터 명단이 쓴다)

/** 팀 전술 하나(볼트 D-전술시스템 공격형/방어형/유연형): w = 축 가중치 가산 · leashAdd = 자리·엄호 반경 가산 · retreatHpAdd = 물러섬 체력 문턱 가산. 효과 수치는 볼트에 없음 — 가정. */
export type ArenaTacticDef = { label: string; w?: AxisWeights; leashAdd?: number; retreatHpAdd?: number };

export type ArenaRule = {
  enabled: boolean;
  /** 조작 스위치(추측판 2026-11-16 — 없음·꺼짐 = 옛 판): 아군 slot 번째 기사를 플레이어가 움직인다 — 손은 이동·대시·방어(기본 공격·스킬은 자동). 이동 의도가 0 이면 그 기사는 성향대로 스스로 움직인다.
   *  dash = sec 동안 달리기 속도 × speedMul 로 · 쿨 cooldownSec · guard = sec 동안 받는 피해 × dmgMul · 쿨 cooldownSec. 수치 = src/data/arenaPilot.json(⚑ 임시). */
  pilot?: { enabled: boolean; slot: number; dash: { sec: number; speedMul: number; cooldownSec: number };
    /** 조작 다듬기(2026-11-16 — 아래는 전부 없으면 옛 동작): perfectSec 안에 막으면 «딱 맞춘 막기»(피해 × perfectMul · 체간 × perfectPostureMul · 쿨을 perfectCooldownSec 로) · graceSec = 맞은 바로 뒤에 눌러도 막은 것으로 */
    guard: { sec: number; dmgMul: number; cooldownSec: number; perfectSec?: number; perfectMul?: number; perfectPostureMul?: number; perfectCooldownSec?: number; graceSec?: number };
    /** 입력 선저장(초): 곧 쓸 수 있을 때 누른 대시·방어를 잠깐 기억 */
    bufferSec?: number;
    /** 손: 손을 대는 동안 곁(radius)의 가장 가까운 적을 노림 · 떼면 그 적과 holdSec 동안 싸운 뒤 성향대로 */
    hand?: { radius: number; holdSec: number };
    /** 전투 중 기사 바꾸기(스위치) */
    swap?: { enabled: boolean; cooldownSec: number };
    /** 액티브를 손으로(스위치 — 기본 끔: 켜면 조작 기사의 액티브는 스스로 쓰지 않고 명령 pilotSkill 로만) */
    skillByHand?: boolean };
  /** 성향 판단 주기(초) — 유닛마다 엇갈림(팀 안 순번) · 표적이 쓰러지면 바로 다시 판단 */
  decisionSec: number;
  /** 팀당 기사 수(teams 의 앞에서부터) — 3 = 3 vs 3 · 4 = 4 vs 4 스위치 */
  teamSize: number;
  /** 시간 끝 판정: hpRatio = 팀 기사 «남은 체력 비율» 합 비교(같으면 무승부) */
  judge: 'hpRatio';
  /** 표적 전환 가법 히스테리시스: 새 표적 점수 > 지금 표적 점수 + margin 일 때만 바꾼다 */
  margin: number;
  /** 시작 자리: 팀 0 = 왼쪽(x<0) · 팀 1 = 오른쪽. 앞줄 x = ±frontX · 뒷줄 ±backX · z = rowZ[편성 순번] · jitter = 시드마다 자리 흔들림(±) */
  spawn: { frontX: number; backX: number; rowZ: number[]; jitter: number };
  /** 축 기본 가중치·정규화 값: clusterRadius 안 적 수 ÷ clusterMax · depth 는 적 x 범위(최소 depthMinSpan)로 나눔 · «약한 아군» = 체력 비율 × (원거리면 weakRangedMul) 가 가장 작은 아군 ·
   *  strengthBy = 결투 «강함» 축의 잣대: 'maxHp' = 기사 종류의 최대 체력(다쳐도 안 바뀜) · 'hp'(없음) = 지금 체력(옛 — 상대가 다치면 결투 기사가 그 상대를 버리는 쪽으로 기움) */
  axes: { base: AxisWeights; clusterRadius: number; clusterMax: number; depthMinSpan: number; weakRangedMul: number; strengthBy?: 'hp' | 'maxHp' };
  /** 자리로 걷기(지킴·엄호·뒤에 섬): runFar 보다 멀면 달리고 walkNear 안이면 걷는다 · stopDist 안이면 멈춤 · edgeMargin = 물러설·설 자리를 경기장 끝에서 이만큼 안쪽으로 자름 */
  move: { runFar: number; walkNear: number; stopDist: number; edgeMargin: number };
  /** 물러섬(위험 회피 등): 체력 문턱 아래 + 위협(triggerDist 안의 적 · engaged 면 맞붙은 적도) → sec 동안 물러설 자리(자기 진영 쪽 dist · 아군 무리 뒤 behind)로 달림 · cooldownSec 동안 다시 안 함 ·
   *  baseHp = 성향에 retreatHp 가 없는 기사 모두의 기본 물러섬 문턱(볼트 «누구나 긴장 시 잠깐 회피» 구조 — 스위치, 없음·0 = 끔: 위험 회피만 물러섬) */
  retreat: { triggerDist: number; sec: number; cooldownSec: number; dist: number; behind: number; engaged?: boolean; baseHp?: number };
  /** 반격(검토 반영 2026-11-02 — 스위치): 라인 고수·후방 유지(근접)의 «구역» 게이트는 쫓아가기에만 건다 — 맞붙은 적(둘 중 한쪽의 근접 무기가 닿는 거리 = 근접 사거리 + 두 반경 + slack 안)은
   *  구역 밖이어도 표적 후보로 남긴다(나를 때리는 적에게 반격). 없음·꺼짐 = 옛 게이트(구역 밖이면 맞기만 함). */
  counter?: { enabled: boolean; slack: number };
  teams: ArenaKnight[][];
  /** 팀 전술(🟡 고려 중 — 스위치): cooldownSec = 전환 쿨 · start = 팀 0 시작 전술 · enemy = 팀 1 전술(바꾸지 않음) · defs 키 순서 = 전술 번호 */
  tactics?: { enabled: boolean; cooldownSec: number; start: string; enemy: string; defs: Record<string, ArenaTacticDef> };
  /** 던전 흐름의 적 명단(7단계 2026-11-03 — 게임 층 arenaFormation.dungeonEnemies 가 teams[1] 에 끼운다 · 시뮬은 teams 만 읽는다): mobs = 잡몹 · boss = 보스 칸에 더하는 보스 */
  dungeon?: { mobs: ArenaKnight[]; boss: ArenaKnight[] };
  /** 연계 = 호응(9단계 2026-11-06 — 제제 확정 «연계기는 스킬 칸이 아니라 두 기사의 관계(짝 A×B)에 붙는다»): 게임 층이 src/data/arenaBonds.json 을 덮어써서 넣는다(키 없음·꺼짐 = 옛 판 그대로 — 옛 골든 불변). 규칙 = systems/combo.ts */
  combo?: ComboRule;
  /** 일반기(9단계 — 기사 종류마다 하나 · 쿨타임만 · 스위치): 규칙 = systems/skill.ts. 키 없음·꺼짐 = 없음 */
  skill?: SkillRule;
  /** 임무(명세 맞춤 2026-11-16 — 판단 명세 2-3 · 2-5 · 제제 답 ⑧-2 «임무 구역을 벗어나지 않는다»): leash = 배치 자리 둘레 행동 반경(없음 = 구역 없음 · 원거리는 + 사거리) ·
   *  chase = 구역 밖 추격 허용(false 면 구역 밖 적은 후보가 아님 — 맞붙은 적은 반격) · wAdd = 축 가중 더함. 키 없음 = 옛 판(v0 시뮬은 임무를 읽지 않았다). */
  missions?: Record<string, MissionDef>;
  /** 상성(명세 맞춤 2026-11-16 — 클래스 한 장 §4 · 밸런스 기준 2-9 🔵 원칙: 세 변 같은 세기 · 교전권 안에서만 · 위·아래 한계): affinity 축 값 = 우위 adv · 열위 dis · 그 밖·교전권 밖 neutral(⚑ 0.65/0.35/0.5) ·
   *  beats[병종] = 이 병종이 이기는 병종 · w = 축 가중치(기본에 더함 — «표적을 고르는 판단의 세기»이지 피해 배율이 아님). 키 없음·꺼짐 = 축 값 0·가중치 0 = 옛 판. */
  affinity?: { enabled: boolean; w: number; adv: number; dis: number; neutral: number; beats: Record<string, string> };
  /** 판단 명세의 «새 값»(명세 맞춤 2026-11-16 — 순수 명세 구현 src/sim/judge.ts 가 jRulesFrom 으로 읽음 · 아레나 시뮬은 안 읽는다): scale = 점수 눈금(0~1 → 100) ·
   *  activeValue·ultValue = 스킬 값어치 · retreatScore = 후퇴 점수 · kindOrder = 종류 동점 순서 · trait[성향] = chase 후보 성향 가산(chase = 늘 · chaseFleeing = 표적이 물러서는 중). 값 ⚑. */
  judgeSpec?: { scale: number; activeValue: number; ultValue: number; retreatScore: number; kindOrder: string[]; trait: Record<string, { chase?: number; chaseFleeing?: number }> };
};
/** 임무 하나(⚑ 값 전부 시험값). */
export type MissionDef = { leash?: number | null; chase?: boolean; wAdd?: AxisWeights };

/** 관계 한 줄: 기사 종류 a × b(순서 무관) · on = 켜짐/꺼짐뿐(수치는 나중) · near = 이 짝만의 «근처»(없음 = 공통 near) ·
 *  special = 특화 짝(제제 확정 2026-11-06 «기술 연관 특화» — 없음 = 범용): id = 연출·이름 열쇠(문구 표 arenaText.json combo.special) · from = 필살기를 쓰는 쪽 종류(이 방향에서만 특화 — 반대 방향은 범용) · action = 전용 호응 동작. */
export type ComboBond = { a: string; b: string; on: boolean; near?: number; special?: { id: string; from: string; action: 'follow' | 'widen' } };
/** 호응 규칙(제제 확정 2026-11-04~06): A 가 필살기를 쓰는 순간(발동 틱) 관계가 켜진 B 가 near 안에 있으면(살아 있음 · 그로기 아님) 동시에 «호응 동작» — B 의 필살기가 아니다 · 비용·쿨타임 없음.
 *  범용: 타격형(strike) = «따라 찍기»: 같은 조준점에 원 필살기 × followMul · 보호형(protect) = «넓히기»: 범위 × widenMul. 특화 짝은 관계 줄의 special.action(v0: 검 기사 필살기 → 마법 기사 = 넓히기 — 내려찍기 범위 × widenMul).
 *  ultKinds = 필살기 id → 분류(없으면 effect 로: areaShield·areaHeal = 보호형, 그 밖 = 타격형) · enemy = 적 팀도 호응하나(v0 false ⚑C) · maxResponders = 한 필살기에 호응하는 최대 수. */
export type ComboRule = { enabled: boolean; near: number; followMul: number; widenMul: number; enemy?: boolean; maxResponders?: number; ultKinds?: Record<string, 'strike' | 'protect'>; bonds: ComboBond[];
  /** 명세 맞춤(2026-11-16 — 호응 명세 «어긋난 곳» 6 · 7): true = 따라 찍기의 표적을 A 타격 «전» 자리·생존으로 모으고(같은 틱 동시 — A 에 쓰러진 적도 판정) 표적 순서 = id 오름차순 · 같은 틱에 쓰러진 B 도 친다. 없음 = 옛 판(A 타격 뒤 · 격자 순서). */
  simul?: boolean };
/** 일반기(⚑C 수치 전부 시험값): defs[기사 종류] = 이름 열쇠(name — 문구 표)·쿨타임·사거리(중심 거리)·피해·체간·밀침 · 표적 = 지금 성향 표적.
 *  saveSec = «아낌»: 필살기가 준비됐거나 이 초 안에 준비되면 일반기를 쓰지 않는다(판단 4단계와 같은 결) · firstUseSec = 개전 뒤 첫 사용 대기 · staggerSec = 팀 안 순번마다 첫 사용을 이만큼 늦춤 · enemy = 적 팀도 쓰나. */
export type SkillDef = { id: string; cooldownSec: number; range: number; dmg: number; postureDmg: number; knockback: number };
export type SkillRule = { enabled: boolean; saveSec: number; firstUseSec: number; staggerSec?: number; enemy?: boolean; defs: Record<string, SkillDef>;
  /** 명세 맞춤(2026-11-16 — 판단 명세 4-3 · 4-4): 아낌을 판단력으로 — 예약(궁극기 남은 쿨 ≤ saveSec)이면 액티브 점수 × (1 − reserveK × 판단력/20) 이 보류 후보(같은 표적 공격) 점수보다 클 때만 쓴다.
   *  액티브 점수 = 표적 축 점수 × 100 + activeValue · 판단력 = unitTypes[종류].stats.judgment(1~20 🔵 · 없으면 20 = 옛 판처럼 늘 아낌). 없음·false = 옛 판(예약이면 늘 아낌). */
  judgeReserve?: boolean; reserveK?: number; activeValue?: number };

/** 성향의 움직임: chase = 표적을 쫓음(기본) · rush(전방 돌파)·pursue(추격 집착) = chase 와 같은 걸음(이름은 화면·기록용 — 어디로 가나는 축이 정함) ·
 *  rear = 앞 아군 뒤에 섬/원거리면 거리 유지(후방 유지) · guard = 약한 아군 곁(보호 우선) · hold = 앵커 둘레만(라인 고수).
 *  «늘 달리기»는 move 가 아니라 DispositionDef.run 'always' 로만(검토 반영 2026-11-02 — 기본은 아무 성향도 안 씀). */
export type DispositionMove = 'chase' | 'rush' | 'pursue' | 'rear' | 'guard' | 'hold';

/** 성향 하나(🟠 수치 전부 시험값). wMul·wAdd = 축 가중치에 곱하고(먼저) 더한다(볼트 «외침 배수 = w 곱»과 같은 층 — BaseScore 안).
 *  ult(필살기 쓰는 때): now = 바로 · cluster = 조준 범위 안 적 ≥ ultMin(ultWaitSec 넘게 못 쓰면 그냥) · save = 표적 체력 ≤ saveHp 또는 아군 생존 < 적 생존 또는 남은 시간 ≤ saveTimeFrac.
 *  run 'always' = 표적을 쫓을 때 거리와 상관없이 늘 달림(근접만 — 캐스터는 원래 안 달림). ⚠ 볼트 C-Epos §2① «6층 = 쫓을까 말까(마음) / 2층 속도 = 따라잡나(다리)» 층위 분담과
 *  부딪칠 수 있어(검토 실측: 근접 접근 35% 빨라짐 — 속도 상향과 같은 효과) 기본은 아무 성향에도 안 둔다(스위치 — 제제 확인 대기). */
export type DispositionDef = {
  label: string;
  wMul?: AxisWeights; wAdd?: AxisWeights;
  move?: DispositionMove;
  run?: 'always';
  rearDist?: number; engageRadius?: number; kiteStartMul?: number; kiteStopMul?: number;
  guardDist?: number; threatRadius?: number;
  anchorRadius?: number;
  retreatHp?: number; noRetreat?: boolean;
  ult?: 'now' | 'cluster' | 'save'; ultMin?: number; ultWaitSec?: number; saveHp?: number; saveTimeFrac?: number;
};
