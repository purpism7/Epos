// 표현 동기화 — 시뮬 상태를 읽어 three.js 장면(빌보드·그림자·고리)과 DOM(머리 막대·피해 숫자·HUD)에 옮긴다.
// 두 시계: «전투 표현»(피격 번쩍·피해 숫자)은 시뮬 틱 기준 → 전법 정지 때 함께 멈춘다.
//          «조작 표현»(카메라·조준 고리·하이라이트·파동)은 실제 시간 기준 → 정지 중에도 계속 움직인다.
import type { Session } from './session.ts';
import { areaAllies } from '../sim/systems/tactics.ts';
import { dashEnd, dashTargets } from '../sim/systems/dash.ts';   // 관통 돌진 미리보기 = 실제 종점·대상 함수(Round 13)   // 미리보기 = 실제 적용(아군 대상 기술)
import type { Stage } from '../view/stage.ts';
import { Billboards, SHAPES, type ShapeName } from '../view/billboards.ts';
import { Bands, Cones, Dots, Flags, GroundMarks, Links, Shadows, Warnings } from '../view/ground.ts';
import type { Fireballs } from '../view/fireballs.ts';
import type { Shields } from '../view/shields.ts';
import { ARROW_END_Y, ARROW_LEN, liftDir, liftHeight, type Arrows, type ArrowShadows, type LiftSettings, type Project } from '../view/arrows.ts';
import type { Sound } from '../view/sound.ts';
import type { Hud } from '../ui/hud.ts';
import type { Overlays } from '../ui/overlays.ts';
import { SpeechCards } from '../ui/speech.ts';
import { Broadcast } from '../ui/broadcast.ts';
import { Dialogue } from './dialogue.ts';
import { broadcastFor } from './broadcastRule.ts';
import type { RSelectMode } from '../ui/deputyPicker.ts';
import type { Unit } from '../sim/types.ts';
import { secToTicks, ticksToSec } from '../sim/time.ts';
import { Vector3 } from 'three';
import { planSoldierMove, squadCentroid } from '../sim/systems/orders.ts';
import { squadSoldiers } from '../sim/squads.ts';
import { activeFlanks, flankPath } from '../sim/systems/flank.ts';
import { ultPhase } from '../sim/systems/enemyUlt.ts';   // 적 기사 필살기 예고(Round 21 C) — 읽기만   // 적 우회 전술 정보(Round 21 B) — 읽기만(실제 AI 의 이동 목표와 같은 상태)
import { squadTypeName } from '../ui/squadChips.ts';
import { deputyStatus } from '../ui/deputyStatus.ts';
import { attackPose } from '../sim/systems/attackPose.ts';
import { weaponTransform, type Weapons, type WeaponLook, type WeaponXf } from '../view/weapons.ts';
import { CurveShake, type ShakeLevel } from '../view/cameraShake.ts';
import { fitStageCamera, type FitRect } from '../view/stageCamera.ts';
import type { UltMarks } from '../view/ultMarks.ts';
import { knightName } from './arenaStats.ts';

export type ViewSettings = { camera: { distance: number; pitch: number; positionAngle: number; fov: number }; tacticZoomOut: number; maxPixelRatio: number;
  airborneHeight: number; smashShake: number; hitStopMs: number; arrowArcDirect: number; arrowArcLob: number; arrowHeight: number; stuckArrowSec: number;
  shakeMode: 'curve' | 'legacy'; smashShakeLevel: ShakeLevel;   // 화면 흔들기 방식: curve = 곡선 흔들기(src/data/cameraShake.json — 배운 원리 1-14·1-15) · legacy = 옛 무작위 XZ 떨림(smashShake) · smashShakeLevel = 스매싱 착탄이 부르는 단계
  arrowScreenLift: boolean; arrowLiftMul: number; arrowNoBack: number;
  arrowShadow: boolean; arrowShadowOpacity: number; arrowShadowSize: number; arrowShadowWidthRatio: number; arrowShadowShrink: number; arrowScale: number; volume: number; muted: boolean; weapon: WeaponLook; weaponLance: WeaponLook; ux: UxLook;
  rSelectMode: RSelectMode;
  danger: { heavyTone: 'ivory' | 'white' | 'yellow' };
  ultCutin: { enabled: boolean; pause: boolean; sec: number; zoom: number; pan: number };   // 적 필살기 전용 연출(Round 21 제제 피드백 2026-10-30): pause = 게임을 sec 동안 멈춤(제제 «게임 정지하고 연출» — 틱 공급만 멈추므로 시뮬·리플레이 불변 ★5) · sec 동안 카메라를 적 기사 쪽으로(pan 비율) 당기고 화각 zoom 배 + 상단 «A가 '스매싱'을 사용하려고 합니다.»
  parryZoom: { amount: number; sec: number };   // 패링 카메라 임팩트(Round 10): 순간 줌인(화각 −amount 비율) → sec 안에 복귀. 실제 시간·화면만
  groggyPose: { squash: number; lean: number; wobbleHz: number };   // 그로기(Round 13): 크기는 거의 그대로, 좌우로 비틀거림(lean 진폭 · wobbleHz 주기)
  hitHop: { light: number; heavy: number; lightSec: number; heavySec: number; knightMul: number };
  cine: { zoom: number; leapHeight: number; screenY: number };
  shieldOpacity: number;   // 보호막 셸 불투명도 배율(Round 13 제제 «지금이 50%라면 30% 낮춰» → 1.0 → 0.7)   // screenY = 두 기사 가운데가 보일 화면 세로 비율(0.5 가운데 · 0.57 조금 아래 — Round 19)
  cmdPops: { max: number };
  fireball: { h0: number; arc: number; size: number; soldierScale: number };   // soldierScale(Round 11): 일반 병사 캐스터의 불덩이·꼬리 배율(기사 1) — 제제 «병사 마법은 기사보다 확실히 약하게 보여야»(제안 0.6~0.75 → 0.65 시험값)   // 파이어볼 화면값(Round 26 — 가정): 쏘는 높이 · 호 높이(낮은 곡사) · 불덩이 크기
  /** 아레나(v0 화면 — 지시서 3-1·3-6) 화면 값: arenaLook 설명 참고. */
  arena: ArenaLook;
  castBars: Record<string, string> };   // 캐스팅 막대 색(Round 27) — caster.id 별(파이어볼 아이보리 · 힐은 다음 단계에 다른 색)   // 명령 피해 숫자(Q 전법·R 필살기): 한 틱에 개별 숫자 최대 max, 넘치면 «+N명 합 X» 하나로(합은 나머지만 — 중복 집계 없음)   // 강타 시네마틱(화면): 화각 배율(0.5 = 두 배 확대) · 도약 높이   // 시각 에어본 A(Round 13): 맞은 유닛이 들렸다 내려오는 높이·시간(약/강), 기사는 knightMul 배(무겁게). 좌표는 안 바뀜   // 그로기 자세(Round 10): 키 비율·기울임(라디안) — 일반 경직과 다른 실루엣   // 방어 가능한 강공격 표시 색감(제제 지시 2026-10-13 10절 — 연구판 임시 기본값, 확정 아님). 방어불가 = 빨강 고정   // R 부관 고르기 방식(스파이크 r-multi → main 2026-10-12: 제제 «하단 카드 + 전장 직접 찍기»)
/** 밤 작업(제제 2026-10-12) UX 후보 스위치 — 전부 화면 전용(시뮬·규칙 불변). selectStyle: 명령받을 병사 표시(tint = 몸 금색 섞기 · ring = 발밑 고리 · both) · movePreview: 이동 미리보기(flag = 깃발 · ghost = 깃발 + 도착 발자국 · arrow = 깃발 + 발자국 + 무리 → 목적지 띠) ·
 *  dangerCone/warnBubble: 적 강공격 예고 부채꼴·«!» · edgeMarker: 화면 밖 부관 가장자리 화살표 · frontline: 전선 상태(none · edge = 위/아래 칩 · ground = 접점 바닥 띠) · depMission: 부관 머리 위 임무 글자. */
/** Order 획득 사유 → 화면 낱말(2026-10-17 가독성). 시뮬 이벤트 reason 그대로 받는다. */
const STAGE_LINE: Record<string, string> = { dominate: '전장을 장악했습니다!', lead: '전황이 우세로 기울었습니다.', even: '전황이 팽팽합니다.', behind: '아군이 열세입니다 — 전선을 다잡으십시오!', crisis: '아군 군세가 위기입니다!' };   // 전황 단계 말풍선(Round 21 피드백 2026-10-30)
const ORDER_WHY: Record<string, string> = { commanderHit: '타격', tacticHit: '돌파', heroFirstKill: '기사 격파' };

/** 아레나 화면 값(v0 — 화면 지시서 3-1 «경기장 전체가 한 화면에 들어오는 고정 시점(16×9 + 여백)» · 3-6 필살기 컷인).
 *  camera = 내림각·자리각·화각(거리는 화면 크기에 맞춰 계산 — view/stageCamera.ts fitStageCamera) · margin = 경기장 밖으로 더 보일 여유(월드유닛: 옆 · 가까운 쪽 · 먼 쪽 — 먼 쪽은 머리·체력 막대 몫) ·
 *  safe = 화면 가장자리에서 비워 둘 px(위 = 타이머 · 아래 = 팀 카드 띠 — 낮은 화면에선 safeMaxFrac 까지 줄임) · ultPauseTeam = 필살기 컷인 정지(−1 끔 · 0 아군 필살기만 · 1 적 필살기만 = 무쌍 방식) — 시뮬 보고서 10-5 에 따라 arena.json(규칙)에서 옮겨 옴.
 *  ⚠ 값은 전부 가정(🟠) — 화각 55 = 무쌍 100 보다 좁혀 경기장 앞뒤 크기 차(원근)를 줄임.
 *  2단계(읽힘 층 — 지시서 3-2~3-6·3-9·3-10 · 경험 대장 2-7): show(보기 스위치 기본값 — 대장 D-1 «돕지 않는 요소는 켜기·끄기, 기본값은 핵심을 가리지 않는 쪽» → 말풍선·판단 보기 끔 ·
 *  대장 R-1 «글은 보조(작게·켜기 스위치)» + 시험 방식 «글 안 읽고 하기» → 보조 글(의도 글 · 필살기 예고 글) 끔 — G 로 켬) ·
 *  heads · intent · lines · speech · ultColor · moments · log · judge — 전부 가정값(🟠), 쓰는 곳 = src/game/arenaRead.ts(+ 필살기 예고 색·자리 = 아래 Presenter 의 아레나 갈래). */
export type ArenaLook = {
  /** 싸움 화면 덜어내기(2026-11-26 ⚑ — 새 화면에서만): safe·phone = 위 한 줄 · 아래 띠 몫(px) · holdSec = 해설 한 줄이 머무는 시간 · minSec = 더 큰 일이 끼어들 수 있는 때 · staleSec = 밀린 말을 버리는 때 · startSec = 첫 줄을 비우는 때 · big = «크게 앞섬/밀림»의 체력 비율 차 ·
   *  flip = «흐름이 뒤집힘»으로 보는 팀 체력 비율 차 · callSec = 알림 낱말 · spotSec = 카드를 눌렀을 때 강조 · markDim = 바닥의 조준 점선·띠를 흐리게 하는 배율(1 = 그대로) */
  clean: { safe: { top: number; bottom: number }; phone: { top: number; bottom: number; low?: { maxH: number; bottom: number } }; holdSec: number; minSec: number; staleSec: number; startSec: number; flip: number; big: number; callSec: number; spotSec: number; markDim: number; beatSec: number; lingerSec: number; threatGapSec: number; diveDist: number; diveGapSec: number; lowHp: number; maxLines: number; endSec: number; orderSec: number }; camera: { pitch: number; positionAngle: number; fov: number }; margin: { side: number; near: number; far: number }; safe: { top: number; bottom: number; left: number; right: number }; safeMaxFrac: number; /** 핸드폰 가로(추측판 2026-11-16): 화면 높이가 maxH 이하면 위·아래 띠를 이 값으로(전투 HUD 가 작아져 경기장을 더 크게) */ phone?: { maxH: number; top: number; bottom: number; /** [전투] 다듬기 2026-11-16 ⚑: 낮은 화면(핸드폰 가로)에서는 싸움을 따라 당긴다(기사가 작아 안 읽혔음 — 끄기 = 주소 ?cam=fixed) */ follow?: boolean; low?: { maxH: number; bottom: number } }; ultPauseTeam: number;
  /** 읽힘 층(2단계) 보기 스위치 기본값 — 편성 창 «보기» · 전투 중 단추·키로 바꾸고 브라우저에 기억(ArenaApp). */
  show: ArenaShow;
  /** 머리 위 판: name = 이름도(기본 끔 — 아래 띠 카드에 이름) · bubblePx·ultPx = 말풍선·필살기 예고 막대를 판 위로 올리는 px ·
   *  plateUp = 판을 체력 막대(겹 표시 — 기준점 위 12px · 폭 48px) 위로 올리는 px · ultDx·ultDy = 필살기 준비 점 자리(막대 오른쪽 끝 옆) · ultTagPx = 필살기 예고 표를 막대 위로 더 · wordsPx = 보조 글(G)을 켜면 필살기·시전 막대를 그 줄 위로 더 올리는 px ·
   *  headUp·strongUp = 머리 위 기준점(몸 키 위 월드유닛 · 강공격으로 칼을 치켜들면 더함 — 읽힘 층·필살기 예고가 같은 값) ·
   *  scaleRefH·scaleMin·scaleMax = 판 크기 배율(화면 높이 ÷ scaleRefH, 사이로 자름 — 검토 반영: 판이 화면 크기와 무관하게 같아 720 에선 겹치고 1080 에선 작았음) ·
   *  plateW·plateH = 겹침 판단용 판 크기(px, 배율 전 — 겹치면 꼬리표를 그림 알약만) · compactW = 그림 알약만일 때 판 폭(px) · tagStyle = 성향 꼬리표 모양(fill = 성향 색 알약 — 지시서 3-2 · outline = 어두운 알약 + 성향 색 테두리·그림, 팀 색과 덜 섞임 — 검토 제안 · 주소 ?tags=outline 로 비교) */
  heads: { name: boolean; skillUp: number; bubblePx: number; ultPx: number; plateUp: number; ultDx: number; ultDy: number; ultTagPx: number; wordsPx: number; headUp: number; strongUp: number; scaleRefH: number; scaleMin: number; scaleMax: number; plateW: number; plateH: number; compactW: number; tagStyle: 'fill' | 'outline' };
  /** 의도: popSec = 보조 글이 떠 있는 초 · repeatSec = 같은 기사 다시 띄우지 않는 초 · bumpSec·bump = 바뀐 직후 그림이 커졌다 돌아오는 초·배율 · flashSec = 바뀐 그림을 잠깐 띄우는 초 · fadeFrac = 글이 사라지는 꼬리 비율(모두 시뮬 시간) ·
   *  icons = 머리 위 의도 그림 규칙(검토 반영 2026-11-02 — 옛 방식은 절반이 «→ 간다», 43%가 바로 옆 성향 꼬리표와 같은 그림이라 «이유»를 거의 못 알렸음):
   *    'distinct' = «→ 간다(가장 가까운 적)»와 «성향 꼬리표와 같은 그림»은 비우고 다른 이유일 때만 — 의도가 막 바뀐 동안(flashSec)은 성향 그림도 잠깐(꼬리표 T 를 끄면 성향 그림은 안 띄움 — 비교가 깨끗하게) ·
   *    'all' = 옛 방식(늘 지금 의도 그림) — 주소 ?icons=all 로 비교 */
  intent: { popSec: number; repeatSec: number; bumpSec: number; bump: number; flashSec: number; fadeFrac: number; icons: 'distinct' | 'all' };
  /** 노리는 선(월드유닛): 폭 · 의도가 바뀐 직후 폭(pulseSec 동안) · 화살촉 길이 · 어두운 테두리 두께(rim) · 투명도 · 양 끝 비움 · 마주 노리면 옆으로 비킴(side) · 지키는 선 점 지름·간격 · 색 ·
   *  8단계(1초 층 2026-11-03 — 연구 노트 3절 ③): 기본 선은 얇고 옅게(thinWidth · thinHead · dim = 팀 색을 어둡게 섞는 비율 0~1) · «지금 위험한 한 쌍»(arenaReadModel.dangerPair — 제제 결정: 체력 비율이 가장 낮은 내 기사 ↔ 그를 노리는 적 · 없으면 굵은 선 0)만 width/pulseWidth 로 굵게 */
  lines: { width: number; pulseWidth: number; pulseSec: number; head: number; rim: number; opacity: number; headOpacity: number; dotOpacity: number; startGap: number; endGap: number; side: number; dot: number; gap: number; ally: string; enemy: string; guardAlly: string; guardEnemy: string; thinWidth: number; thinHead: number; dim: number };
  /** 말풍선: 기사당 gapSec 에 한 번 · sec 초 떠 있음(시뮬 시간) */
  speech: { gapSec: number; sec: number };
  /** 필살기 예고 색(지시서 3-6 — 아군 파랑 · 적 빨강) · hold = 아끼는 중(필살기 준비 점·카드 별) — CSS 변수 --ult-ally·--ult-enemy·--ult-hold 로도 넣는다(게임 층) */
  ultColor: { ally: string; enemy: string; hold: string };
  /** 필살기 예고 바닥 표식(검토 반영 2026-11-02: 1단계 1.8초엔 땅 표시가 없었고, 2단계 원이 파이어볼 원과 같은 모양이었음) —
   *  dashes = 조준점 둘레 점선 조각 수(1단계엔 시간만큼 하나씩 켜져 «차오르는 시계» — 글 없이 남은 시간) · dashArc = 조각이 차지하는 호 비율 · thick = 점선 두께(월드유닛) ·
   *  spin = 점선이 도는 빠르기(시뮬 1초에 바퀴) · halo = 2단계 바깥 고리 지름 배율(파이어볼 원과 다른 «겹 원») · foot = 시전자 발밑 고리 지름(월드유닛) · preBand = 관통 돌진 1단계 옅은 띠 진하기 */
  ultMark: { dashes: number; dashArc: number; thick: number; spin: number; halo: number; foot: number; preBand: number };
  /** 손맛 순간(경험 대장 J-1 — 감지 문턱은 src/game/arenaMoments.ts 설명) · hitStopMs = 짧은 멈춤 · bannerSec = 배너 · maxBanners = 한꺼번에 보이는 배너 수(넘치면 가장 오래된 것부터 내림 — 검토 반영) ·
   *  saveByUlt = «구했다» ④(필살기가 그 적에 맞음)도 셈 — 기본 끔(검토 반영 2026-11-02: 피해·밀림뿐이라 적을 못 멈춰 배너 직후 그 아군이 3초 안에 쓰러진 경우 31% · 그로기로 멈춘 필살기는 ③으로 셈) */
  moments: { sweepMin: number; saveHp: number; saveSurviveSec: number; saveGapSec: number; hitStopMs: number; bannerSec: number; maxBanners: number; saveByUlt: boolean };
  /** 전투 기록 줄: 보이는 줄 수 · 같은 보호 기사의 «지킴» 줄 최소 간격(초) · 낮은 화면(shortH px 아래)에선 maxShort 줄 · 머리 위 판이 밑에 오면 fadeOpacity 로 흐리게(검토 반영: 경기장 먼 쪽 오른편을 덮었음) ·
   *  fadeSec = 줄이 뜬 뒤 사라지기까지(실제 시간 — 8단계 1초 층: 상시 글줄은 읽히지 않음 · 새 줄이 오면 다시 뜬다 · 볼트 말풍선 규격 4초와 맞춤) */
  log: { max: number; guardGapSec: number; maxShort: number; shortH: number; fadeOpacity: number; fadeSec: number };
  /** 판단 보기: 누른 자리에서 기사를 찾는 거리(px) · 고른 기사 고리 색 · 고리 지름(월드유닛) · 판 다시 그리는 간격(초, 실제 시간) */
  judge: { pickPx: number; ring: string; ringD: number; refreshSec: number };
  /** 행동 보기(4단계 2026-11-03 — 경험 대장 2-8 HG-2): 판 다시 그리는 간격(초, 실제 시간 — 필살기 상태·«지금» 줄이 따라오게). 기사 고르기는 판단 보기와 같은 pickPx·고리를 쓴다. */
  actions: { refreshSec: number };
  /** [전투] 다듬기 2026-11-16 ⚑ — 자세·발자취(성향이 움직임으로 읽히게 — src/game/arenaPose.ts) */
  pose: import('./arenaPose.ts').PoseCfg;
  /** [전투] 다듬기 2026-11-16 ⚑ — 방침을 누른 직후의 표시: windowSec = 기사의 반응을 기다리는 시간 · showSec = 머리 위 한 마디·위 띠가 떠 있는 시간 · ring·ringD·ringSec = 지시를 받은 기사 발밑 파동(색 · 지름 · 초) */
  orders: { windowSec: number; showSec: number; ring: string; ringD: number; ringSec: number; /** «하던 대로»인 기사에게도 머리 위 한 마디를 띄우나(2차 — 기본 끔: 한꺼번에 겹치는 글을 줄인다 · 발밑 파동은 그대로) */ keepBubble: boolean };
  /** [전투] 다듬기 2차 ⚑ — 전투가 시작되기 전의 틈(화면만 — 틱 공급을 잠깐 멈출 뿐 시뮬 시간은 그대로): sec 초 동안 서 있는 자리에서 내 기사 머리 위에 «무엇을 하려는지»(성향 한 줄) · 배속이 maxSpeed 를 넘으면 건너뜀 */
  intro: { on: boolean; sec: number; lingerSec: number; maxSpeed: number };
  /** 자동 공격 피해 숫자 자리(아레나): 몸 높이 비율 h · 오른쪽으로 dx px */
  dmgPop: { h: number; dx: number };
  /** 전투 중 «편성»(판 그만두기) 단추의 두 번째 누름을 기다리는 초(실제 시간 — 검토 반영: 확인 없이 판을 버렸음) */
  quitConfirmSec: number;
  /** 연계 연출(9단계 2026-11-06): 컷인이 발동 뒤 남는 초 · 끊겼을 때 남는 초 · 말풍선 초(제제 «4초 유지») · 금색 끈 초 · 섬광 초 · 컷인을 띄우는 팀(0 = 내 팀만 · −1 = 양 팀) · 끈 높이 · 넓히기 고리(커지는 데 쓰는 비율 · 겹 고리 간격 · 금색 → 마법 색) */
  combo: { holdSec: number; brokenSec: number; speechSec: number; tetherSec: number; flashSec: number; team: number; tetherH: number; widenGrow: number; ringGap: number; gold: string; magic: string };
  /** 화면 흔들림 배율(아레나 고정 카메라에만 — 1 = 무쌍 값 그대로, 지시서 3-1 «손맛 유지»). 검토 지적: 필살기 착탄 때 경기장이 최대 122px(720p) 튐 — 주소 ?shake=0.4 로 비교(제제 판단) */
  shakeMul: number;
  /** 싸움 따라 살짝 당기기(검토 제안 — 지시서 3-1 «고정»과 달라 기본 끔, 주소 ?cam=follow 로 비교): 살아 있는 기사들을 감싸는 상자 + pad(월드유닛) · 가장 작은 상자 minW×minD · smoothSec = 따라가는 부드러움 · refitSec = 상자를 다시 재는 간격(둘 다 실제 시간) */
  follow: { on: boolean; pad: number; minW: number; minD: number; smoothSec: number; refitSec: number } };
/** 아레나 게임 쥬스가 유닛 그림에 얹는 것(10단계 2026-11-06 — 게임 층 arenaJuiceDriver 가 구현 · 전부 그림만, 시뮬 좌표·상태는 그대로):
 *  offset = 그림 위치 밀림(넉백 — 월드유닛) · white = 하얀 번쩍임(0~1) · ghost = 결정타에 쓰러진 적을 슬로 모션 동안 더 그릴까 · lean = 그때 뒤로 넘어가는 기울임(라디안) ·
 *  hitClass = 그 타격의 피해 숫자 꼴(필살기 적중 'juice-ult' · 연계 적중 'juice-combo' · 그 밖 '') · shakeOn = 조절 창 «화면 흔들림»이 켜져 있나(꺼져 있으면 아레나의 시전 차단 미세 충격도 안 흔든다 — «끔 = 안 흔들림») */
export type UnitFx = { offset(id: number): { x: number; z: number } | null; white(id: number): number; ghost(id: number): boolean; lean(id: number): number; hitClass(t: number, src: number, dst: number): string; shakeOn(): boolean;
  /** [전투] 다듬기 2026-11-16(있으면): 큼의 짧은 당김(k = 거리 배율 · x·z 쪽으로 pull 만큼) · 약(기본 공격) 소리의 높낮이 */
  zoom?(): { k: number; x: number; z: number; pull: number } | null; hitPitch?(dmg: number): number };
/** 읽힘 층 보기 스위치(키: T 성향 꼬리표 · L 선 · I 의도 · G 보조 글 · B 말풍선 · J 판단 보기 · H 행동 보기 · K 전투 기록). */
export type ArenaShow = { tags: boolean; lines: boolean; intent: boolean; words: boolean; speech: boolean; judge: boolean; actions: boolean; log: boolean };
/** 아레나 화면에서 비워 둘 자리(px): view.arena.safe 그대로 — 단 위·아래 합이 화면 높이의 safeMaxFrac 를 넘으면(가로 폰처럼 낮은 화면) 그 비율까지 함께 줄인다(경기장이 너무 작아지지 않게, 카드 띠가 경기장 앞 가장자리에 조금 겹침). */
export function arenaSafeArea(A: ArenaLook, height: number): { top: number; bottom: number; left: number; right: number } {
  const S = A.safe;
  if (A.phone && height <= A.phone.maxH) return { top: A.phone.top, bottom: A.phone.low && height <= A.phone.low.maxH ? A.phone.low.bottom : A.phone.bottom, left: S.left, right: S.right };
  const k = Math.min(1, A.safeMaxFrac * height / Math.max(1, S.top + S.bottom));
  return { top: S.top * k, bottom: S.bottom * k, left: S.left, right: S.right };
}
/** 싸움 따라 당기기(view.arena.follow)의 바닥 상자(순수 — Node 시험): 살아 있는 기사를 감싸는 상자 + pad(먼 쪽은 머리·판 몫 farExtra 더) ·
 *  가장 작은 크기 minW × minD(가운데 기준으로 넓힘) · 경기장 전체 상자(full) 밖으로는 안 나감(넘치면 안쪽으로 밀고, 그래도 크면 full). */
export function followRect(pts: readonly { x: number; z: number }[], full: FitRect, F: { pad: number; minW: number; minD: number }, farExtra: number): FitRect {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  if (!pts.length) return { ...full };
  minX -= F.pad; maxX += F.pad; minZ -= F.pad; maxZ += F.pad + farExtra;
  const grow = (lo: number, hi: number, min: number, a: number, b: number): [number, number] => {
    if (hi - lo < min) { const c = (lo + hi) / 2; lo = c - min / 2; hi = c + min / 2; }
    if (hi - lo >= b - a) return [a, b];
    if (lo < a) { hi += a - lo; lo = a; }
    if (hi > b) { lo -= hi - b; hi = b; }
    return [lo, hi];
  };
  const [x0, x1] = grow(minX, maxX, F.minW, full.minX, full.maxX), [z0, z1] = grow(minZ, maxZ, F.minD, full.minZ, full.maxZ);
  return { minX: x0, maxX: x1, minZ: z0, maxZ: z1 };
}
/** 머리 위 판 크기 배율(view.arena.heads — 화면 높이 ÷ scaleRefH 를 scaleMin~scaleMax 로 자름): 판·말풍선 올림·필살기 예고 올림이 같은 배율을 쓴다. */
export function arenaPlateScale(A: ArenaLook, height: number): number {
  const H = A.heads;
  return Math.min(H.scaleMax, Math.max(H.scaleMin, height / Math.max(1, H.scaleRefH)));
}
export type UxLook = { selectStyle: 'tint' | 'ring' | 'both'; movePreview: 'flag' | 'ghost' | 'arrow'; dangerCone: boolean; warnBubble: boolean; edgeMarker: boolean; frontline: 'none' | 'edge' | 'ground'; laneWarnRatio: number; depMission: boolean;
  dimOthers: number; strongTint: boolean; entryPulse: boolean; guardPop: boolean; outline: boolean };   // outline = 명령받을 병사·고른 대상 윤곽선(모드 색)   // dimOthers = 정지 중 명령 못 받는 유닛 밝기(1 = 안 흐림) · strongTint = 적 강공격 준비를 금색 대신 붉게 · entryPulse = Q/R 진입 파동 1회 · guardPop = 막아낸 타격에 «막음»
// 화면 수치(★7). 공중 높이·흔들림·히트스톱 = 제제 피드백 2(스매싱 쾌감) — 가정값, 튜닝 창에서 조절.
// 화면 흔들기(제제 결정 2026-10-13 · 값 ⚑ 출발값 2026-11-16): shakeMode 'curve' = 곡선 흔들기(단계 세기·길이 · 곡선 · 카메라 자기 Y축 · 우선순위 잠금 — 수치 src/data/cameraShake.json) — 왜 통하나: 큰 사건에만 몇 단계로(배운 원리 1-14) · 약한 요청이 센 것을 못 끊음(1-15) · 우리 조건이 다르면 화면이 작을 때 세기 ↓, 잦으면 아래 단계로 · 'legacy' = 옛 방식(smashShake 만큼 무작위 XZ 떨림, 지수 감쇠) — 지우지 않고 스위치로 남김(★11).
// smashShakeLevel: ⚠ 가정 — 사건→단계 대응표 없음. 지금 흔들기 트리거는 스매싱 착탄(deputyLand) 하나뿐이라 «기존 가장 센 것 = extreme» 으로 둠(기존 세기 순서 보존). 튜닝 창에서 바꿀 수 있음.
// 화살(제제 피드백 4 «바람 없는 전장», 2026-10-11): arrowScreenLift = 높이를 카메라 화면 위쪽으로(끄면 옛 방식 = 하늘 쪽), arrowLiftMul = 그때 높이 배율(진단 권장 1.6 → 옆으로 쏜 곡사의 화면 높이를 옛 방식과 맞추려고 2.0 — 제제 피드백 2 «곡사 각도를 올려서»),
// arrowScale = 화살 크기 배율(1 = 0.035×0.035×0.4 — 제제 피드백 6 «지금보다 0.6 스케일», 2026-10-11).
// arrowShadow* = 나는 화살 땅 그림자(제제 피드백 5 «그림자를 넣으면 어떨까?»). 크기(제제 피드백 7): 땅 가까이에서는 화살과 같은 길이(arrowShadowSize 1 = 화살 길이),
//   높이 H 에서는 1 / (1 + arrowShadowShrink × H) 배로 작아짐(H = 쏘는 높이 + 들어올림, 가정 0.5). 폭 = 길이 × arrowShadowWidthRatio(가는 화살 그대로면 안 보여서 0.3 — 가정).
// weapon = 기사 검·방패(제제 무기 가시화 지시 2026-10-12): 크기(scale·swordLen·shieldSize — 읽히게 실제보다 크게) · 손 위치(handHeight·handSide·handForward) · 평타 휘두르는 각 배율(arcMul, 강공격엔 안 씀) · 휘두른 자국(trail) — 모두 가정값(지시 23항).
// arrowNoBack = 화면 위아래로 쏜 곡사의 높이 한도(1 = 화면에서 뒤로 가기 직전까지 · 0.5 = 끝에서 멈칫하지 않게 — 적대검증: 0.9 면 끝에서 거의 멈춰 «맞바람»처럼 보임).
export const DEFAULT_VIEW: ViewSettings = { camera: { distance: 13, pitch: 64, positionAngle: 49, fov: 100 }, tacticZoomOut: 4, maxPixelRatio: 2,
  airborneHeight: 2.8, smashShake: 0.45, hitStopMs: 60, shakeMode: 'curve', smashShakeLevel: 'extreme', arrowArcDirect: 0.3, arrowArcLob: 3.2, arrowHeight: 0.55, stuckArrowSec: 4,
  arrowScreenLift: true, arrowLiftMul: 2.0, arrowNoBack: 0.5,
  arrowShadow: true, arrowShadowOpacity: 0.55, arrowShadowSize: 1, arrowShadowWidthRatio: 0.3, arrowShadowShrink: 0.5, arrowScale: 0.6, volume: 0.6, muted: false,
  weapon: { show: true, easeOut: true, scale: 1.25, swordLen: 0.5, shieldSize: 0.48, shieldTilt: 65, handHeight: 0.55, handSide: 0.42, handForward: 0.12, arcMul: 1, trail: true, trailOpacity: 1 },
  weaponLance: { show: true, easeOut: true, scale: 1.25, swordLen: 1.45, shieldSize: 0, shieldTilt: 65, handHeight: 0.6, handSide: 0.3, handForward: -0.1, arcMul: 1, trail: false, trailOpacity: 1, kind: 'lance' },   // 장창 기사(Round 13): 긴 창(자루+잎 날) · 방패 없음 · 자국 없음(찌르기는 휘두르지 않음)
  ux: { selectStyle: 'tint', movePreview: 'arrow', dangerCone: true, warnBubble: true, edgeMarker: true, frontline: 'edge', laneWarnRatio: 1.25, depMission: true, dimOthers: 0.25, strongTint: true, entryPulse: true, guardPop: true, outline: true },
  rSelectMode: 'cards',
  danger: { heavyTone: 'ivory' },
  parryZoom: { amount: 0.12, sec: 0.16 },
  ultCutin: { enabled: true, pause: true, sec: 2.0, zoom: 0.78, pan: 0.85 },
  groggyPose: { squash: 0.92, lean: 0.28, wobbleHz: 1.1 },
  hitHop: { light: 0.16, heavy: 0.42, lightSec: 0.22, heavySec: 0.42, knightMul: 0.35 },
  cine: { zoom: 0.5, leapHeight: 1.6, screenY: 0.57 },
  shieldOpacity: 0.7,
  cmdPops: { max: 10 },
  fireball: { h0: 1.1, arc: 0.9, size: 0.17, soldierScale: 0.65 },
  arena: { clean: { safe: { top: 52, bottom: 48 }, phone: { top: 48, bottom: 42, low: { maxH: 300, bottom: 60 } }, holdSec: 2, minSec: 0.7, staleSec: 3, startSec: 2.6, beatSec: 1.4, lingerSec: 2.2, threatGapSec: 60, maxLines: 7, endSec: 1.8, diveDist: 5, diveGapSec: 60, lowHp: 0.3, orderSec: 2.4, flip: 0.12, big: 0.35, callSec: 0.9, spotSec: 1.8, markDim: 0.35 }, camera: { pitch: 64, positionAngle: 49, fov: 55 }, margin: { side: 0.7, near: 0.8, far: 1.9 }, safe: { top: 84, bottom: 150, left: 14, right: 14 }, safeMaxFrac: 0.42, phone: { maxH: 500, top: 42, bottom: 60, follow: true }, ultPauseTeam: -1,
    show: { tags: true, lines: true, intent: true, words: false, speech: false, judge: false, actions: true, log: true },
    heads: { name: false, skillUp: 0.75, bubblePx: 30, ultPx: 34, plateUp: 14, ultDx: 29, ultDy: -7, ultTagPx: 12, wordsPx: 15, headUp: 0.15, strongUp: 0.45, scaleRefH: 900, scaleMin: 0.85, scaleMax: 1.25, plateW: 66, plateH: 20, compactW: 40, tagStyle: 'fill' },
    intent: { popSec: 1.2, repeatSec: 2.0, bumpSec: 0.3, bump: 0.45, flashSec: 1.2, fadeFrac: 0.25, icons: 'distinct' },
    lines: { width: 0.1, pulseWidth: 0.22, pulseSec: 0.3, head: 0.42, rim: 0.05, opacity: 0.85, headOpacity: 0.95, dotOpacity: 0.95, startGap: 0.3, endGap: 0.55, side: 0.1, dot: 0.17, gap: 0.36, ally: '#7cc4ff', enemy: '#ff6a5a', guardAlly: '#c8ffd0', guardEnemy: '#c8ffd0', thinWidth: 0.045, thinHead: 0.22, dim: 0.42 },
    speech: { gapSec: 6, sec: 1.6 },
    ultColor: { ally: '#4f9bff', enemy: '#ff4a3a', hold: '#3fd6c4' },
    ultMark: { dashes: 24, dashArc: 0.55, thick: 0.09, spin: 0.25, halo: 1.22, foot: 1.5, preBand: 0.35 },
    moments: { sweepMin: 2, saveHp: 0.2, saveSurviveSec: 5, saveGapSec: 3, hitStopMs: 160, bannerSec: 1.8, maxBanners: 1, saveByUlt: false },
    log: { max: 6, guardGapSec: 5, maxShort: 4, shortH: 820, fadeOpacity: 0.22, fadeSec: 4 },
    judge: { pickPx: 42, ring: '#ffd34d', ringD: 1.7, refreshSec: 0.2 },
    actions: { refreshSec: 0.2 },
    pose: { on: true, retreat: -0.3, rear: -0.14, charge: 0.22, chargeReasons: ['backline', 'fleeing', 'duel', 'weakest', 'cluster'], easeSec: 0.18, trail: { on: true, stepSec: 0.12, points: 9, minStep: 0.12, dot: 0.17, dotEnd: 0.06, dim: 0.5 } },
    orders: { windowSec: 1.0, showSec: 2.2, ring: '#ffd34d', ringD: 2.6, ringSec: 0.55, keepBubble: false },
    intro: { on: true, sec: 1.6, lingerSec: 0.9, maxSpeed: 2 },
    dmgPop: { h: 0.4, dx: 24 },
    quitConfirmSec: 2.5,
    combo: { holdSec: 1.8, brokenSec: 0.8, speechSec: 4, tetherSec: 1.5, flashSec: 0.35, team: 0, tetherH: 0.7, widenGrow: 0.45, ringGap: 0.22, gold: '#ffd34d', magic: '#a57bff' },
    shakeMul: 1,
    follow: { on: false, pad: 2.2, minW: 8, minD: 4.5, smoothSec: 0.5, refitSec: 0.2 } },
  castBars: { fireball: '#fff1c2' } };
// ↑ 제제 조정값(2026-10-12 아침, 튜닝 창 «바뀐 값 복사»): 이동 미리보기 arrow(점+띠) · 화면 밖 부관 화살표 켬 · 흐리기 0.25(밤 추천 0.6 보다 훨씬 어둡게) · 전선 칩 edge 켬 · 공중 높이 2.05 · 흔들림 0.45 · 검 0.5×1.25 · 방패 0.58×1.25 — 밤 작업 A/B 는 arrow·edge 를 폐기/실험으로 뒀지만 제제가 플레이 뒤 골랐음(제제 판단 우선, Human Gate)

const ALLY: [number, number, number] = [0.36, 0.62, 1.0], ENEMY: [number, number, number] = [1.0, 0.42, 0.4];
const hexOf = (c: readonly number[]): string => '#' + c.map(v => Math.round(Math.min(1, v) * 255).toString(16).padStart(2, '0')).join('');
/** 던전 몬스터 몸 색(7단계 2026-11-03 — 기사와 한눈에 다르게): 잡몹 = 어두운 덩어리 · 보스 = 붉은 덩어리(unitTypes.*.monster — 화면 참고 칸) */
const MOB: [number, number, number] = [0.3, 0.26, 0.32], BOSS: [number, number, number] = [0.78, 0.12, 0.1];
/** 카드 정보 창의 궁극기 예시가 싸움터의 말과 같은 색을 쓴다 */
export const ALLY_HEX = hexOf(ALLY), ENEMY_HEX = hexOf(ENEMY), MOB_HEX = hexOf(MOB), BOSS_HEX = hexOf(BOSS);
const FLASH_TICKS = 6;   // 피격 번쩍 0.1초(시뮬 시간)
/** 옛 떨림 방식(shakeMode legacy)에서 흔들기 단계에 맞춘 크기(쥬스가 단계 이름으로 부를 때) */
const LEGACY_SHAKE: Record<ShakeLevel, number> = { light: 0.08, medium: 0.18, strong: 0.3, extreme: 0.45 };

export class Presenter {
  private hitTick = new Int32Array(4096).fill(-999);
  private camX = 0; private camZ = 0; private zoom = 0; private panX = 0; private panZ = 0; private snapped = false; private shake = 0;
  private readonly shaker = new CurveShake();   // 곡선 흔들기(shakeMode 'curve') — 실제 시간
  shakeDy = 0;   // 시험·기록용: 이번 프레임 카메라 자기 Y축 변위(월드유닛, curve 모드) · legacy 면 XZ 떨림 크기
  arrows: Arrows | null = null;
  fireballs: Fireballs | null = null;   // 소서리스 파이어볼(Round 26)
  shields: Shields | null = null;       // 보호막 구(Round 10): 유닛마다 반투명 구 — 상태는 시뮬 u.shield, 팽창·번쩍·소멸은 아래 shieldFx 타이밍(시뮬 틱)
  private shieldFx = new Map<number, { on: number; flash: number; end: number; broken: boolean }>();   // id → 부여 틱 · 마지막 흡수 틱 · 끝난 틱(−1 = 유지 중) · 깨졌나
  private castFx = new Map<number, { tick: number; x: number; z: number }>();   // 시전 연출(Round 10 A-2): 베리어를 쓴 소서리스 — 0.5초(시뮬 틱) 동안 지팡이를 들어 올리는 자세 + 목표로 가는 마력 띠. 판정은 이미 끝난 뒤(연출만)
  warnings: Warnings | null = null;     // 착탄 경고 원(Round 26)
  arrowShadows: ArrowShadows | null = null;
  flags: Flags | null = null;
  links: Links | null = null;
  cones: Cones | null = null;
  bands: Bands | null = null;   // 선 판정 예고 띠(Round 13 장창 강한 찌르기) · 관통 돌진 경로(3차)
  weapons: Weapons | null = null;
  ghosts: Dots | null = null;        // 이동 미리보기 발자국(ux.movePreview ghost/arrow)
  selRings: Dots | null = null;      // 선택 병사 발밑 고리(ux.selectStyle ring/both)
  flankDots: Dots | null = null;     // 우회 예상 경로 점(Round 21 B, 정지 중에만)
  private flankTags = new Set<number>();   // 지금 떠 있는 우회 표(id) — 정지가 끝나면 내린다
  private ultBars = new Set<number>();     // 적 기사 필살기 예고 막대(id) — 끝나면 내린다(Round 21 C)
  ultWarnCount = 0;                          // 시험용: 이번 프레임 2단계 위험 범위(원·띠) 수
  /** 아레나 필살기 예고 바닥 표식(점선 시계 · 바깥 고리 · 발밑 고리 — scene.ts 가 넣는다) */
  ultMarks: UltMarks | null = null;
  /** 시험용(검토 반영 2026-11-02): 팀마다 마지막으로 그린 필살기 예고 색(#rrggbb — 아군 = view.arena.ultColor.ally 인지 브라우저 시험이 본다) · 지금 그린 아레나 필살기 표식 수 */
  ultSeen: [string, string] = ['', ''];
  ultMarkCount = 0;
  /** 아레나 카메라 «싸움 따라 당기기»(view.arena.follow — 기본 끔): 목표 · 지금(부드럽게 따라감) · 마지막으로 잰 실제 시간 */
  private followGoal: { distance: number; targetX: number; targetZ: number } | null = null;
  followCam: { distance: number; targetX: number; targetZ: number } | null = null;
  private followAt = -9;
  private ultFocus: { id: number; at: number } | null = null;   // 적 필살기 연출(실제 시간): 어느 적 기사 · 시작 시각
  private lastStage: string | null = null;                       // 전황 단계(말풍선 알림용)
  private rout: { team: 0 | 1; at: number } | null = null;   // 군세 0 패주 연출(Round 21 D — 전투 종료 뒤 화면만: 시뮬은 멈춰 있고 좌표는 안 바뀜)
  routK = 0;                                 // 시험용: 패주 변위(월드유닛)
  private frontHist = new Map<number, number[]>();   // 전선 접점 x 이력(줄별, 표현용)
  private dimK = 0;                                  // 정지 중 «명령 못 받는 유닛 흐리기» 세기 0~1(실제 시간으로 0.15초 보간)
  /** 시험용: 타격 이벤트를 받은 프레임의 휘두르기 진행도(0.5 = 무기가 한가운데) — 무기 움직임 = 판정 순간 확인. */
  readonly strikeSync: number[] = [];
  private weaponYaw = new Map<number, number>();   // 기사 id → 무기 묶음이 바라보는 방향(화면용으로 부드럽게 — 시뮬 시간 기준: 정지·히트스톱 중엔 안 돎)
  private weaponT = new Map<number, number>();     // 기사 id → 마지막으로 그린 시뮬 시각(틱+보간)
  private weaponLast = new Map<number, WeaponXf>(); // 기사 id → 마지막 무기 자세(예비동작이 끊기면 여기서 제자리로 스르르)
  private clock = 0;                                                    // 실제 시간(조작 표현용)
  private moveFlags = new Map<number, { x: number; z: number }>();     // 병사 이동 명령 묶음 번호 → 목적지 깃발(명령이 끝날 때까지 — 제제 지휘 경험 개편 12 ②)
  private recentOrder = { id: -1, until: 0 };                          // 방금 명령받은 병사 잠깐 강조(12 ③)
  private recentDep = new Map<number, number>();                        // 방금 명령받은 부관(유닛 id) → 잠깐 강조가 끝나는 실제 시간
  private leadFlash = { squad: -1, until: 0 };                          // 통솔이 막 성립한 부대 잠깐 강조
  private warnIds = new Set<number>();
  private parryKick = new Map<number, number>();
  private hop = new Map<number, { tick: number; h: number; sec: number }>();   // 시각 에어본(맞은 틱·높이·시간)
  private jab = new Map<number, number>();                                   // 근접 보조 공격(Round 28): 유닛 id → 시작 틱(짧게 앞으로 찌르는 기울임, 0.18초)
  private beams: { x0: number; z0: number; x1: number; z1: number; until: number; color: number }[] = [];   // 마력 방출 섬광(실제 시간 0.12초, 띠로 그림)
  private freezeUntil = new Map<number, number>();                       // 강타·결정타 정지감(화면만, 실제 시간): 이 시각까지 무기 자세를 붙잡아 둔다
  private zoomKickAt = -9;
  private focusTagId = -1;
  private dashPreview: { x0: number; z0: number; x1: number; z1: number; width: number } | null = null;   // 관통 돌진 조준 미리보기 띠(이 프레임)
  private apprTagOn = false;                                            // «이동 후 시전» 꼬리표가 떠 있는가
  private banners: { text: string; cls: string }[] = [];                   // 전장 이탈 배너 대기열(시네마틱 끝난 뒤 내보냄)
  private bannerSeen = new Set<number>();                                   // 이미 알린 유닛(한 번만)
  private bannerNotBefore = 0; private bannerBusyUntil = 0;                  // 시네마틱 끝 + 1초 · 순차 표시(실제 시간)
  speech: SpeechCards | null = null;                                       // NPC 멘트 카드(Round 25, main 이 넣는다)
  broadcast: Broadcast | null = null;                                      // 양측 경합 브로드캐스트(Round 25)
  dialogue: Dialogue | null = null;                                        // NPC 대사 데이터(Round 26 A-01 — src/data/dialogue.json, main 이 넣는다)
  private cineK = 0;                                                    // 시네마틱 카메라 섞임(실제 시간 0→1)                                              // 지금 «[E] 집중 공격» 안내를 띄운 적 id                                              // 패링 카메라 임팩트 시작(실제 시간)                         // 패링당한 기사 id → 틱(무기 튕김 연출, 시뮬 시간 0.3초)                                  // «!» 말풍선을 띄운 적 기사(강공격이 취소되면 바로 내린다)
  private lift = new Map<number, { h: number; d: number }>();   // 화살 id → 들어올림 높이 h(처음 그릴 때 그 순간 카메라로 한 번 정함) · 그때 카메라 거리 d
  private liftKey = '';                                           // 높이 설정이 바뀌면(튜닝 창) 날고 있는 화살도 바로 다시 계산
  private readonly proj: Project = (x, z, h) => this.stage.project(x, z, h);
  private liftSettings(): LiftSettings { const v = this.view; return { screenLift: v.arrowScreenLift, liftMul: v.arrowLiftMul, noBack: v.arrowNoBack, pitchDeg: v.camera.pitch, h0: v.arrowHeight }; }
  /** 화살 하나의 들어올림 높이 — 캐시. 크게 줌인(지금 거리 < 계산 때의 0.7)하면 다시 계산(가까울수록 원근이 세져 상한이 낮아짐). */
  private arrowArc(id: number, x0: number, z0: number, x1: number, z1: number, base: number, o: LiftSettings): number {
    if (!o.screenLift) return base;
    const d = this.stage.spec.distance, got = this.lift.get(id);
    if (got && d >= got.d * 0.7) return got.h;
    const h = liftHeight(this.proj, x0, z0, x1, z1, base, o); this.lift.set(id, { h, d }); return h;
  }
  sound: Sound | null = null;
  aimPoint: { x: number; z: number } | null = null;
  highlighted = 0;     // 시험용: 지금 하이라이트된 유닛 수
  perfHighlight = false;   // 성능 측정용: 전법 1번 하이라이트를 계속 켬
  readonly hidden = new Set<number>();   // 다른 표현이 대신 그리는 유닛 id(지금 쓰는 곳 없음 — 아트 그림 자리)
  readonly stage: Stage; readonly units: Billboards; readonly shadows: Shadows; readonly marks: GroundMarks; readonly overlays: Overlays; readonly view: ViewSettings;
  /** 무쌍 HUD(군세·Order·명령 카드) — 아레나 화면엔 없다(null). */
  hud: Hud | null;
  /** 아레나 화면(v0 — 화면 지시서 3-1·3-13): 고정 카메라(경기장 전체) · 무쌍 연출(기사 이탈 방송·배너·NPC 대사·군세·집중 공격 안내·HUD) 끔 · 필살기 컷인은 view.arena.ultPauseTeam 으로만 · 소리는 거리와 무관하게 같은 크기. */
  arenaMode = false;
  /** 아레나 카메라에 얹는 갈고리(조작 카메라 — 고정 화면을 받아 이 프레임의 카메라를 돌려준다 · 화면만) */
  camHook: ((base: { distance: number; targetX: number; targetZ: number }, realDt: number) => { distance: number; targetX: number; targetZ: number }) | null = null;
  /** 아레나 보조 글(보기 스위치 G — 게임 층이 프레임마다 넣는다): 끄면 필살기 예고의 글(«필살기 준비 N초» 표)을 안 띄운다 — 예고 막대·바닥 범위·필살기 점은 그대로. 아레나엔 머리 위 «필살기!» 말풍선을 안 띄운다(같은 뜻의 표와 겹쳐서). 무쌍은 늘 참·말풍선 그대로. */
  arenaWords = true;
  /** 싸움 화면 덜어내기: 바닥 조준 띠의 진하기 배율(게임 층이 넣는다) */
  markDim = 1;
  /** 아레나 게임 쥬스(10단계 — 게임 층이 넣는다): 넉백 그림 밀림 · 하얀 번쩍임 · 결정타 슬로 동안 쓰러진 적 그리기 · 필살기·연계 피해 숫자 꼴.
   *  이것이 있으면 아레나의 필살기 착탄 흔들림·히트 스톱은 쥬스(판 안 «손맛» 조절 창)가 맡는다 — 아래 옛 값(strong · hitStopMs)은 쓰지 않는다. */
  fx: UnitFx | null = null;
  /** 흔들기 한 번(쥬스가 부른다 — 기존 단계 재사용): curve = 단계 그대로(더 약한 요청은 진행 중인 센 것을 못 끊음 — 배운 원리 1-15) · legacy = 단계에 맞춘 옛 떨림 크기. */
  shakeNow(level: ShakeLevel): void {
    if (this.view.shakeMode === 'legacy') this.shake = Math.max(this.shake, LEGACY_SHAKE[level]); else this.shaker.trigger(level, this.clock);
  }
  /** 아레나 고정 카메라 계산 결과(화면 크기·여백·경기장이 같으면 다시 안 잼) — 시험이 읽는다. */
  arenaFit: { key: string; distance: number; targetX: number; targetZ: number } | null = null;
  constructor(stage: Stage, units: Billboards, shadows: Shadows, marks: GroundMarks, hud: Hud | null, overlays: Overlays, view: ViewSettings) {
    this.stage = stage; this.units = units; this.shadows = shadows; this.marks = marks; this.hud = hud; this.overlays = overlays; this.view = view;
  }
  reset(): void { this.rout = null; this.routK = 0; this.ultFocus = null; this.lastStage = null; this.hud?.resetStrength(); for (const id of this.flankTags) this.overlays.tag(id, null, '', ''); this.flankTags.clear(); for (const id of this.ultBars) { this.overlays.castBar(id, null, 0); this.overlays.tag(id, null, '', ''); } this.ultBars.clear(); this.cineK = 0; this.banners.length = 0; this.bannerSeen.clear(); this.bannerNotBefore = 0; this.bannerBusyUntil = 0; this.apprTagOn = false; this.speech?.clear(); this.broadcast?.clear(); this.dialogue?.reset(); this.parryKick.clear(); this.hop.clear(); this.jab.clear(); this.beams.length = 0; this.freezeUntil.clear(); this.zoomKickAt = -9; this.focusTagId = -1; this.hitTick.fill(-999); this.snapped = false; this.panX = this.panZ = 0; this.shake = 0; this.shaker.reset(); this.overlays.clear(); this.arrows?.clearStuck(); this.lift.clear(); this.moveFlags.clear(); this.recentOrder = { id: -1, until: 0 }; this.recentDep.clear(); this.leadFlash = { squad: -1, until: 0 }; this.warnIds.clear(); this.weaponYaw.clear(); this.weaponT.clear(); this.weaponLast.clear(); this.strikeSync.length = 0; this.frontHist.clear(); this.dimK = 0; this.ultSeen = ['', '']; this.ultMarkCount = 0; this.followGoal = null; this.followCam = null; }
  pan(dx: number, dz: number): void { this.panX += dx; this.panZ += dz; }

  /** 필살기 예고 색(아레나 = 팀마다 — 아군 파랑 · 적 빨강, 화면 지시서 3-6) · 무쌍 = 옛 색 그대로(musou). */
  private ultHex(team: number, musou: number): number { return this.arenaMode ? parseInt(this.ultCss(team, '').slice(1), 16) : musou; }
  private ultCss(team: number, musou: string): string { const C = this.view.arena.ultColor; return this.arenaMode ? (team === 0 ? C.ally : C.enemy) : musou; }
  /** 필살기 예고 막대·표(+ 마법 기사 시전 막대)의 화면 자리: 무쌍 = 머리 위 h(월드) · 아레나 = 머리 위 판(읽힘 층 — 의도 그림·성향 꼬리표) 위로 view.arena.heads.ultPx + extraPx 만큼(보조 글 G 를 켜면 그 줄 높이 wordsPx 만큼 더 — 글과 막대가 겹쳤음). */
  private ultAt(R: Session['world']['rules'], u: Unit, x: number, z: number, h: number, extraPx: number): { x: number; y: number } | null {
    if (!this.arenaMode) return this.stage.project(x, z, R.unitTypes[u.type].size[1] + h);
    const H = this.view.arena.heads, k = arenaPlateScale(this.view.arena, this.stage.height);
    const p = this.stage.project(x, z, R.unitTypes[u.type].size[1] + H.headUp + (strongStep(R, u) ? H.strongUp : 0));
    return p ? { x: p.x, y: p.y - (H.ultPx + (this.arenaWords ? H.wordsPx : 0) + extraPx) * k } : null;
  }
  /** 자동 공격 피해 숫자 자리: 무쌍 = 머리 높이 · 아레나 = 몸 옆(view.arena.dmgPop — 머리 위 판(의도 그림·성향 꼬리표)을 가리지 않게). */
  private dmgAt(R: Session['world']['rules'], d: Unit): { x: number; y: number } | null {
    const ut = R.unitTypes[d.type];
    if (!this.arenaMode) return this.stage.project(d.x, d.z, ut.size[1]);
    const P = this.view.arena.dmgPop, p = this.stage.project(d.x, d.z, ut.size[1] * P.h);
    return p ? { x: p.x + P.dx, y: p.y } : null;
  }

  /** 아레나 고정 카메라(화면 지시서 3-1): 경기장 + 여유(view.arena.margin)가 «UI 띠를 뺀 화면»(view.arena.safe) 안에 다 들어오는 가장 가까운 거리·추적점.
   *  화면 크기·값이 바뀔 때만 다시 잰다(view/stageCamera.ts fitStageCamera). 흔들림(sx·sz·카메라 자기 Y축)은 무쌍 값 그대로 얹는다. */
  private arenaCamera(w: Session['world'], realDt: number, sx: number, sz: number): void {
    const R = w.rules, A = this.view.arena, B = R.battle, M = A.margin, S = arenaSafeArea(A, this.stage.height);
    const key = [this.stage.width, this.stage.height, A.camera.pitch, A.camera.positionAngle, A.camera.fov, B.halfW, B.halfD, M.side, M.near, M.far, S.top, S.bottom, S.left, S.right].join('|');
    const full: FitRect = { minX: -B.halfW - M.side, maxX: B.halfW + M.side, minZ: -B.halfD - M.near, maxZ: B.halfD + M.far };
    if (!this.arenaFit || this.arenaFit.key !== key) {
      const f = fitStageCamera({ ...this.stage.spec, ...A.camera }, this.stage.width, this.stage.height, full, S);
      this.arenaFit = { key, ...f };
      this.followGoal = null; this.followCam = null;
    }
    let cam: { distance: number; targetX: number; targetZ: number } = this.arenaFit;
    // 싸움 따라 살짝 당기기(view.arena.follow — 기본 끔 · 검토 제안, 주소 ?cam=follow): 살아 있는 기사를 감싸는 상자를 refitSec 마다 다시 재고, 실제 시간으로 부드럽게 따라간다(화면만 — 시뮬 무관)
    if (A.follow.on || (!!A.phone?.follow && this.stage.height <= A.phone.maxH)) {
      if (!this.followGoal || this.clock - this.followAt >= A.follow.refitSec) {
        this.followAt = this.clock;
        const pts = w.units.filter(u => u.disp >= 0 && u.state !== 'dead').map(u => ({ x: u.x, z: u.z }));
        this.followGoal = pts.length ? fitStageCamera({ ...this.stage.spec, ...A.camera }, this.stage.width, this.stage.height, followRect(pts, full, A.follow, M.far), S) : this.arenaFit;
      }
      const g = this.followGoal, k = this.followCam ? 1 - Math.exp(-realDt / Math.max(0.05, A.follow.smoothSec)) : 1, c0 = this.followCam ?? g;
      cam = this.followCam = { distance: c0.distance + (g.distance - c0.distance) * k, targetX: c0.targetX + (g.targetX - c0.targetX) * k, targetZ: c0.targetZ + (g.targetZ - c0.targetZ) * k };
    }
    if (this.camHook) cam = this.camHook(cam, realDt);   // 조작 카메라(조작 다듬기 2026-11-16 — game/pilotDriver.ts · 없으면 옛 그대로)
    const zm = this.fx?.zoom?.() ?? null;   // 큼의 짧은 당김([전투] 다듬기 — 화면만 · 실제 시간) — 합침: 조작 카메라 위에 얹는다
    Object.assign(this.stage.spec, A.camera); this.stage.spec.distance = cam.distance * (zm ? zm.k : 1);
    this.camX = cam.targetX + (zm ? (zm.x - cam.targetX) * zm.pull : 0); this.camZ = cam.targetZ + (zm ? (zm.z - cam.targetZ) * zm.pull : 0);
    this.stage.setTarget(this.camX + sx, this.camZ + sz);
  }

  /** 도형 머리 위의 화면 자리. 덜어낸 화면: 가로는 발밑 기준(도형은 화면을 보고 서 있어 발밑에서 곧게 올라간다 — 높이째 투영하면 원근 때문에 화면 가장자리 쪽으로 비켜난다) · 세로는 머리 높이. */
  headAt(x: number, z: number, h: number): { x: number; y: number } | null {
    const top = this.stage.project(x, z, h); if (!top || !this.overlays.quiet) return top;
    const foot = this.stage.project(x, z, 0); return foot ? { x: foot.x, y: top.y } : top;
  }

  frame(s: Session, realDt: number, pointer: { x: number; y: number; inside: boolean }): void {
    const w = s.world, R = w.rules, alpha = Math.min(1, s.loop.alpha);
    this.clock += realDt;
    // ① 이벤트 → 전투 표현(시뮬 시간) · 소리
    if (this.sound) this.playSounds(s);
    let smashN = 0, smashX = 0, smashZ = 0, foeSmashN = 0, foeSmashX = 0, foeSmashZ = 0; const c0 = w.units[w.commanderId];
    const orderGain = new Map<string, number>(); let orderSpend = 0, orderSpendWhat = '';   // Order 변화(2026-10-17 가독성): 프레임 안 획득은 사유별로 합쳐 한 번만 띄움(돌파 타격은 한 틱에 여러 번)
    const cmdHits: { d: Unit; dmg: number; kind: 'tactic' | 'deputy'; jc: string }[] = [];   // 명령 피해(Q 전법·R 필살기) — 이 틱의 실제 hit 이벤트만(Round 19)
    for (const e of s.events) {
      if (e.type === 'hit') {
        this.hitTick[e.dst] = e.t;
        const d = w.units[e.dst], important = R.unitTypes[d.type].showBars;
        if (d.airborne === 0 && d.state !== 'dead' && e.kind !== 'deputy') {   // 시각 에어본 A(Round 13): 약타 = 살짝, 강타(telegraph 동작) = 확실히 — 기사는 무겁게. 실제 공중(스매싱)은 그대로
          const src = w.units[e.src], snm = R.unitTypes[src.type].weapon, sst = snm && src.hitTick === e.t && src.hitStep >= 0 ? R.weapons?.[snm]?.steps[R.weapons[snm].seq[src.hitStep]] : undefined;
          const heavy = !!sst?.telegraph, H = this.view.hitHop, m = R.unitTypes[d.type].mass;
          this.hop.set(e.dst, { tick: e.t, h: (heavy ? H.heavy : H.light) * (m >= 3 ? H.knightMul : 1), sec: heavy ? H.heavySec : H.lightSec });
        }
        if (e.kind === 'deputy' && w.units[e.src].team === 1) { foeSmashN++; foeSmashX += d.x; foeSmashZ += d.z; }   // 적 기사 스매싱(Round 21 C)에 맞은 아군은 «N명 피격!»(아군 강타와 구별)
        else if (e.kind === 'deputy') { smashN++; smashX += d.x; smashZ += d.z; }   // 스매싱은 병사마다 숫자 대신 «N명 강타!» 하나로(숫자가 겹쳐 날아가는 모습을 가리던 문제)
        if (e.kind === 'tactic' || e.kind === 'deputy') cmdHits.push({ d, dmg: e.dmg, kind: e.kind, jc: this.fx?.hitClass(e.t, e.src, e.dst) ?? '' });   // 명령 피해는 아래에서 한꺼번에(개별 최대 N + 나머지 합)
        // 자동 공격 숫자는 옛 정책 그대로(체력 막대 있는 대상만·예산 제한)
        else if (important) this.overlays.pop(w.tick, this.dmgAt(R, d), String(Math.round(e.dmg)), d.team === 0 ? 'ally-hit' : 'enemy-hit', false, d.id);
        if (d.team === 1 && d.role === 'knight' && e.kind === 'basic') { const src = w.units[e.src]; if (src.role === 'commander' || src.role === 'deputy') this.sayLine(w, d, 'enemy_hit_reaction'); }   // 피격 반응(Round 27 — 예약: 문구 없음이면 아무 일도 없음)
        if (this.view.ux.guardPop && d.guard && d.id === w.commanderId) this.overlays.pop(w.tick, this.stage.project(d.x, d.z, R.unitTypes[d.type].size[1] + 0.3), '막음', 'guard', true);   // 막아낸 타격(피해 감소·경직 없음)을 눈에 보이게
      } else if (e.type === 'death') {   // 기사급 전장 이탈(Round 21·25·26 B-01): 실제 death 이벤트 한 번만 · 시네마틱 중엔 끝난 뒤 · 지휘관 사망 = 패배 절차(방송 없음) — 판단은 broadcastRule.ts(순수)
        // 아레나: 모든 쓰러짐이 기사라 무쌍의 이탈 방송·배너(위 가운데 — 타이머 자리)를 쓰지 않는다(처치 기록은 화면 2단계의 전투 기록 줄)
        this.overlays.castBar(e.id, null, 0);
        if (this.arenaMode) continue;
        const d = w.units[e.id]; const item = broadcastFor(w, e, (ww, u) => this.who(ww, u));
        if (item && !this.bannerSeen.has(d.id)) {
          // 군세 게이지 주요 사건 줄(Round 21 D)
          this.bannerSeen.add(d.id); this.hud?.strengthEvent(d.team === 1 ? `${this.who(w, d).name} 격파` : `${this.who(w, d).name} 이탈`);
          if (this.broadcast) this.broadcast.push(item);
          else this.banners.push(d.team === 0 ? { text: `아군 부관 ${w.deputyIds.indexOf(d.id) + 1}이(가) 전투에서 이탈했습니다`, cls: 'ally' } : { text: `적 기사 ${this.knightNo(w, d)}이(가) 전투에서 이탈했습니다`, cls: 'enemy' });   // 옛 단독 배너 = 폴백(A-12: 지우지 않고 전황 경고용으로 보존)
          if (d.team === 1 && d.role === 'knight') this.sayLine(w, d, 'knight_down');   // 쓰러지는 순간 한마디(A-04 — 짧게 1초, 카드는 옆 · 방송은 상단 중앙)
        }
      } else if (e.type === 'spot') {   // 발견(Round 27 G-02): 적 기사가 아군 기사급을 둘레 안에서 알아봄 → «적 지휘관 발견!»(상대가 바뀌거나 6초 뒤에만 다시)
        const u = w.units[e.id]; if (u.team === 1) this.sayLine(w, u, 'enemy_spotted', { target: shortName(w, w.units[e.target]) });
      } else if (e.type === 'challenge') {   // 교전 의사(Round 27 G-02): 실제로 그 기사급을 표적으로 삼아 공격·접근을 시작할 때만 «내가 상대하겠다.»
        const u = w.units[e.id]; if (u.team === 1) this.sayLine(w, u, 'enemy_challenge', { target: shortName(w, w.units[e.target]) });
      } else if (e.type === 'groggy') {
        { const d = w.units[e.id]; if (R.unitTypes[d.type].showBars) this.overlays.bubble(w.tick, e.id, '그로기', 'groggy-tag', d.groggy); }   // 그로기 동안 머리 위 안내(Round 10)
        const d = w.units[e.id]; if (R.unitTypes[d.type].showBars && !this.arenaMode) this.overlays.pop(w.tick, this.stage.project(d.x, d.z, R.unitTypes[d.type].size[1] + 0.3), '그로기!', 'groggy', true);
      } else if (e.type === 'tacticMode' && e.phase === 'aiming' && this.view.ux.entryPulse) {   // Q/R 진입 파동 1회(조사: «한 번 번쩍 → 조용한 지속 표시»)
        if (e.mode === 'deputy') { const d = w.units[w.deputyIds[s.depSel] ?? w.deputyId]; if (d.state !== 'dead') this.marks.pulse(d.x, d.z, 2.6, 0xc9a8ff, 0.4); }
        else this.marks.pulse(c0.x, c0.z, (R.orders?.move.radius ?? 4.5) * 2, 0xffffff, 0.35);
      } else if (e.type === 'tactic') {
        this.marks.pulse(e.x, e.z, 3, 0xffd34d);
        const def = R.tactics.defs.find(d => d.id === e.tactic); if (def?.shout) this.overlays.bubble(w.tick, w.commanderId, def.shout, 'cmd');   // 명령한 사람 말풍선(12 ①)
        this.overlays.pop(w.tick, this.stage.project(c0.x, c0.z, R.unitTypes[c0.type].size[1] + 0.9), e.affected > 0 ? `${def?.name ?? e.tactic} ${e.squads !== undefined ? `${e.squads}개 분대 ` : ''}${e.affected}명${e.skipped ? ` · ${e.skipped}개 반경 밖` : ''}${e.cdMul !== undefined && def ? ` · 쿨타임 ${+(def.cooldownSec * e.cdMul).toFixed(1)}초` : ''}` : `${def?.name ?? e.tactic} — 받은 병사 없음`, 'cmd-hit', true, 7);   // Round 21 A: 실제 적용 분대 수 → 쿨타임도 같이   // 전법이 누구에게 걸렸나(2026-10-17 가독성: 0명이면 왜 아무 일도 없는지 바로 보이게)
      } else if (e.type === 'soldierOrder') {   // 병사 이동 명령: 지휘관 말풍선 · 목적지 깃발 · 받은 병사 잠깐 강조(12 ①②③)
        this.moveFlags.set(e.id, { x: e.x, z: e.z }); this.recentOrder = { id: e.id, until: this.clock + 0.9 };
        const sh = R.orders?.move.shout; if (sh) this.overlays.bubble(w.tick, w.commanderId, sh, 'cmd');
        this.marks.pulse(e.x, e.z, 1.8, 0xffd34d, 0.5);
      }
      else if (e.type === 'deputyOrder') {   // 부관 파견(2단계): 지휘관 말풍선 + 목적지 파동(색 = 무엇을 시켰나)
        const sh = e.kind === 'lead' ? (e.stance === 1 ? R.deputy.lead?.shout?.defend : R.deputy.lead?.shout?.attack) : R.deputy.dispatch?.shout?.[e.kind]; if (sh) this.overlays.bubble(w.tick, w.commanderId, sh, 'dep');   // 위임(Round 17 C)은 태세별 말풍선
        this.marks.pulse(e.x, e.z, e.kind === 'attack' ? 1.4 : 1.8, e.kind === 'attack' ? 0xff5050 : e.kind === 'return' ? 0xffd34d : 0xb48cff, 0.5);
        this.recentDep.set(e.id, this.clock + 0.9);
      }
      else if (e.type === 'lead') {   // 통솔 성립(3단계): 부관 함성 + 부대 한가운데 파동 — 능력치는 안 바뀐다(표시만)
        const sh = R.deputy.dispatch?.shout?.lead; if (sh) this.overlays.bubble(w.tick, e.id, sh, 'dep', 110);
        const cc = squadCentroid(w, e.squad); if (cc) this.marks.pulse(cc[0], cc[1], 4, 0xb48cff, 0.7);
        this.leadFlash = { squad: e.squad, until: this.clock + 1.2 };
      }
      else if (e.type === 'windup') {   // 강공격 예고(4·5단계): 적 기사 머리 위 «!» — 예비동작 길이만큼(시뮬 틱)
        // 방어 가능 = 흰 ◇ · 방어불가 = 빨간 ! (제제 지시 2026-10-13) · 아레나엔 없음(검토 반영 2026-11-02: 조작 없는 자동 전투라 «막아라» 경고가 뜻이 없고, 적 팀에만 떠 양 팀 규칙이 달랐음 — 바닥 예고 부채꼴은 양 팀 그대로)
        if (w.units[e.id].team === 1 && this.view.ux.warnBubble && !this.arenaMode) { const ub = this.windupStep(w, e.id, e.step)?.unblockable; this.overlays.bubble(w.tick, e.id, ub ? '!' : '◇', ub ? 'warn' : 'warn-soft', e.ticks); this.warnIds.add(e.id); }
      }
      else if (e.type === 'strike') {   // 기사 동작의 타격 틱(시뮬 정본) — 이 프레임의 무기 진행도를 남기고(시험), 강공격이면 휘두른 자리에 파동
        const u = w.units[e.id], pose = attackPose(R, u, w.tick + alpha); if (pose) this.strikeSync.push(pose.swing);
        if (this.strikeSync.length > 64) this.strikeSync.shift();
        if (u.role === 'soldier') this.jab.set(e.id, w.tick);   // 일반 창병(Round 11): 3D 무기 대신 몸을 앞으로 짧게 기울이는 찌르기(빌보드 창은 그림에 있음)
        const nm = R.unitTypes[u.type].weapon, st = nm ? R.weapons?.[nm]?.steps[e.step] : undefined;
        if (st?.telegraph && this.parryKick.get(e.id) !== w.tick) { const dx = u.aimX - u.x, dz = u.aimZ - u.z, d = Math.hypot(dx, dz) || 1, r = st.range * 0.6; this.marks.pulse(u.x + dx / d * r, u.z + dz / d * r, st.range * 1.6, u.team === 1 ? 0xff6a50 : 0xc9a8ff, 0.35); }   // 패링으로 취소된 동작(hits 0)은 휘두름 파동 없음 — 검 튕김만
      }
      else if (e.type === 'parry') {   // 패링 성공(시뮬 정본): 지휘관 «패링!» + 흰 섬광 · 공격자 «체간 −N» + 무기 튕김(drawWeapon) — 슬로모션 없음
        const C = w.units[e.by], A = w.units[e.id];
        this.overlays.pop(w.tick, this.stage.project(C.x, C.z, R.unitTypes[C.type].size[1] + 1.1), '패링!', 'parry', true);   // 체력 막대 위로
        this.marks.pulse((C.x + A.x) / 2, (C.z + A.z) / 2, 1.6, 0xffffff, 0.3);
        this.overlays.pop(w.tick, this.stage.project(A.x, A.z, R.unitTypes[A.type].size[1] * 0.35), `체간 −${Math.round(e.posture)}`, 'posture', false, 1);   // 공격자 몸 높이(«패링!» 과 겹치지 않게 아래)
        this.parryKick.set(e.id, w.tick);
        if (this.clock - this.zoomKickAt > 0.12) this.zoomKickAt = this.clock;   // 카메라 임팩트(중첩 제한: 0.12초 안 여러 패링은 한 번)
      }
      else if (e.type === 'focus') { const d = w.units[e.id]; this.overlays.pop(w.tick, this.stage.project(d.x, d.z, R.unitTypes[d.type].size[1] + 0.3), '강타!', 'focus', true); }
      else if (e.type === 'order') { if (e.amount > 0 && !e.reason.startsWith('refund:')) orderGain.set(e.reason, (orderGain.get(e.reason) ?? 0) + e.amount); else if (e.amount < 0) { orderSpend -= e.amount; orderSpendWhat = R.deputy.skills.find(k => k.id === e.reason)?.name ?? e.reason; } }   // 환급은 deputyCastCancel 쪽 refundPop 이 띄움(중복 금지)
      else if (e.type === 'deputyCastCancel') {   // 명령 취소(Round 25·26 A-01): 사유별 부관 멘트(데이터 dialogue.json, 왼쪽 카드) + Order 환급 숫자(실제 반영액, 2초). 이탈(dead)은 멘트 없음(브로드캐스트가 전달)
        const d = w.units[e.id], ev = CANCEL_EVENT[e.reason];
        if (ev) this.sayLine(w, d, ev);
        if (e.refund > 0) this.hud?.refundPop(e.refund);
      }
      else if (e.type === 'cineLand') { const d = w.units[e.id]; this.marks.pulse(d.x, d.z, 1.4, 0xfff1c2, 0.3); }   // 착지 먼지
      else if (e.type === 'cineEnd') { this.bannerNotBefore = this.clock + 1.0; }   // 결정타 시네마틱이 완전히 끝난 뒤 1초(제제 Round 24)
      else if (e.type === 'deputyLeap') { const d = w.units[e.id]; this.marks.pulse(d.x, d.z, 1.2, 0xd9c2ff, 0.3); }   // 기 모으기 끝 → 도약 먼지
      else if (e.type === 'focusHit') {   // 강타 / 결정타(Round 13): 강타 = 그로기 적을 부관이 강하게 침 · 결정타 = 그 타격으로 실제 격파. 정지감은 화면만(무기 자세 0.08초 붙잡기 + 줌)
        const t = w.units[e.target]; this.overlays.pop(w.tick, this.stage.project(t.x, t.z, R.unitTypes[t.type].size[1] + 0.6), e.lethal ? '결정타!' : `강타 ${Math.round(e.dmg)}`, e.lethal ? 'lethal' : 'focus', true, 1);
        this.marks.pulse(t.x, t.z, e.lethal ? 2.6 : 1.8, 0xfff1c2, e.lethal ? 0.45 : 0.3); this.parryKick.set(e.target, w.tick); this.freezeUntil.set(e.id, this.clock + 0.08);
        if (this.clock - this.zoomKickAt > 0.12) this.zoomKickAt = this.clock;
      }
      else if (e.type === 'stagger') { const d = w.units[e.id], ut = R.unitTypes[d.type]; if (ut.showBars && this.parryKick.get(e.id) !== w.tick) this.overlays.pop(w.tick, this.stage.project(d.x, d.z, ut.size[1] + 0.3), '경직', 'groggy', true); }
      else if (e.type === 'land') { const u = w.units[e.id]; this.marks.pulse(u.x, u.z, 1.1, 0x8a6a40, 0.35); }   // 착지 먼지
      else if (e.type === 'deputyLand') {   // 스매싱 착탄 순간(맞은 수와 무관): 카메라 살짝 흔들림(제제 결정) + 먼지 + 맞았으면 아주 짧은 히트스톱
        if (this.view.shakeMode === 'legacy') this.shake = Math.max(this.shake, this.view.smashShake); else this.shaker.trigger(this.view.smashShakeLevel, this.clock);   // 더 약한 요청은 진행 중인 센 것을 못 끊음(배운 원리 1-15)
        this.marks.pulse(e.x, e.z, 3.2, 0xc9a26a, 0.5);
        if (e.hits > 0) s.hitStop(this.view.hitStopMs / 1000);
      }
      else if (e.type === 'arrowLand') {   // 빗나간 화살 → 땅에 박힘(날아온 마지막 방향 그대로)
        if (e.hit < 0 && this.arrows) {
          const v = this.view, o = this.liftSettings(), len = Math.hypot(e.x - e.x0, e.z - e.z0), base = (e.lob ? v.arrowArcLob : v.arrowArcDirect) * Math.min(1, len / 5);
          const [ly, lz] = liftDir(o.screenLift, o.pitchDeg);
          this.arrows.stickLanded(e.x0, e.z0, e.x, e.z, this.arrowArc(e.id, e.x0, e.z0, e.x, e.z, base, o), v.arrowHeight, ly, lz, e.t);
        }
        this.lift.delete(e.id);
      }
      else if (e.type === 'deputySkill') { const sk = R.deputy.skills.find(k => k.id === e.skill), ef = sk?.effect ?? 'areaDamage'; this.marks.pulse(e.x, e.z, (sk?.radius ?? 1) * 2, ef === 'areaShield' ? 0x8ff0ff : ef === 'areaHeal' ? 0x9ff0a0 : 0xb48cff, 0.6); }   // 접수 파동: 보호 하늘색 · 회복 연두 · 공격 보라
      else if (e.type === 'deputyShield') {   // 즉시 보호막(Round 6 베리어): 하늘색 파동 두 겹 + «N명 보호» — 개체 구·고리는 u.shield 로 그린다. 흔들림·히트스톱 없음
        const caster = w.units[w.deputyIds[e.d]]; if (caster) { this.castFx.set(caster.id, { tick: w.tick, x: e.x, z: e.z }); this.beams.push({ x0: caster.x, z0: caster.z, x1: e.x, z1: e.z, until: this.clock + 0.5, color: 0x8ff0ff }); }   // 시전 연출(Round 10): 시전자 → 목표 마력 띠 0.5초(연출만 — 보호막은 이미 적용됨)
        const sk = R.deputy.skills.find(k => k.id === e.skill); const rr = (sk?.radius ?? 1) * 2;
        this.marks.pulse(e.x, e.z, rr, 0x8ff0ff, 0.5); this.marks.pulse(e.x, e.z, rr * 0.6, 0xe8fbff, 0.35);
        this.overlays.pop(w.tick, this.stage.project(e.x, e.z, 1.4), `${e.targets}명 보호`, 'big shield', true);
      }
      else if (e.type === 'shieldOn') { const f = this.shieldFx.get(e.id); this.shieldFx.set(e.id, { on: w.tick, flash: f?.flash ?? -99, end: -1, broken: false }); }   // 부여/갱신: 팽창 시작
      else if (e.type === 'shieldAbsorb') { const u = w.units[e.id]; const f = this.shieldFx.get(e.id); if (f) f.flash = w.tick; if (e.amount >= 1) this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.25), `막음 ${Math.round(e.amount)}`, 'shield', true, e.id); }   // 보호막이 흡수한 피해(개체): 표면 번쩍 + 숫자
      else if (e.type === 'shieldEnd') { const u = w.units[e.id]; const f = this.shieldFx.get(e.id) ?? { on: w.tick, flash: -99, end: -1, broken: false }; f.end = w.tick; f.broken = e.reason === 'broken'; this.shieldFx.set(e.id, f); if (e.reason === 'broken') { this.marks.pulse(u.x, u.z, R.unitTypes[u.type].size[1] * 1.4, 0xbff6ff, 0.25); this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.45), '보호막 깨짐', 'shield', true, e.id + 1); } }   // 소진 = 깨지는 번쩍 · 만료 = 조용히 수축
      else if (e.type === 'deputyHeal') {   // 범위 회복 실행(Round 6): 부드러운 연두 파동 두 겹 + «N명 회복» — 회복된 개체만 개별 «+N»(heal 이벤트). 흔들림·히트스톱 없음
        const sk = R.deputy.skills.find(k => k.id === e.skill); const rr = (sk?.radius ?? 1) * 2;
        this.marks.pulse(e.x, e.z, rr, 0x9ff0a0, 0.55); this.marks.pulse(e.x, e.z, rr * 0.6, 0xe8ffe8, 0.4);
        this.overlays.pop(w.tick, this.stage.project(e.x, e.z, 1.4), e.healed > 0 ? `${e.healed}명 회복` : e.targets > 0 ? '모두 멀쩡함 — 회복 0' : '회복 대상 없음', 'big heal', true);
      }
      else if (e.type === 'heal') { const u = w.units[e.id]; this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.25), `+${Math.round(e.amount)}`, 'heal', true, e.id); }
      else if (e.type === 'kite') { const u = w.units[e.id]; this.marks.pulse(u.x, u.z, 0.9, 0xdddddd, 0.25); }   // 후퇴 시작: 발밑 작은 먼지(Round 27)
      // 관통 돌진 출발(Round 13)
      else if (e.type === 'dashStart') { const u = w.units[e.id]; this.marks.pulse(u.x, u.z, 1.2, this.ultHex(u.team, u.team === 0 ? 0xd9c2ff : 0xff8a70), 0.3); if (!this.arenaMode) this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.3), '돌진!', 'cmd-hit', true, e.id); }
      else if (e.type === 'dashEnd') { this.marks.pulse(e.x, e.z, 1.8, 0xfff1c2, 0.35); this.shake = Math.max(this.shake, 0.05); }   // 종점 충격: 먼지 + 살짝 흔들림
      else if (e.type === 'dashClash') { this.marks.pulse(e.x, e.z, 2.0, 0xffffff, 0.4); for (const id of [e.a, e.b]) { const u = w.units[id]; this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.3), '충돌!', 'cmd-hit', true, id); } }   // 돌진끼리 → 둘 다 중단
      else if (e.type === 'dashCancel') { if (e.reason !== 'clash' && e.reason !== 'dead') { const u = w.units[e.id]; this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.3), e.reason === 'smash' ? '스매싱에 막힘' : e.reason === 'struck' ? '돌진에 맞음' : '중단', 'cmd-hit', false, e.id); } }
      else if (e.type === 'spearCharge') { const u = w.units[e.id]; this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.25), '돌격!', 'cmd-hit', false, e.id); this.marks.pulse(u.x, u.z, 1.0, u.team === 0 ? 0xffe27a : 0xff8a70, 0.22); }   // 창병 돌격 타격(Round 11): 장전된 첫 찌르기 — 글자 + 발밑 파동
      else if (e.type === 'secStart') {   // 근접 보조 공격 준비(Round 28): 소서리스 = 손끝 마력(작은 파동) · 궁수 = 단검 찌르기(몸을 앞으로 기울임, 아래 유닛 루프)
        const u = w.units[e.id]; this.jab.set(e.id, w.tick); if (e.kind === 'magicPulse') this.marks.pulse(u.x, u.z, 0.8, u.team === 0 ? 0x9fd0ff : 0xffb347, 0.18);
      }
      else if (e.type === 'secHit') {   // 보조 공격 타격 틱: 맞았으면 대상 자리 작은 섬광(+ 마력 방출은 공격자 → 대상 짧은 띠) · 빗나가면 아무것도 없음(시뮬 결과 그대로)
        if (e.hit) { const u = w.units[e.id], t = w.units[e.target]; if (t) { this.marks.pulse(t.x, t.z, 0.7, e.kind === 'magicPulse' ? (u.team === 0 ? 0xbfe3ff : 0xffd0a0) : 0xffffff, 0.2); if (e.kind === 'magicPulse') this.beams.push({ x0: u.x, z0: u.z, x1: t.x, z1: t.z, until: this.clock + 0.12, color: u.team === 0 ? 0x9fd0ff : 0xffb347 }); } }
      }
      else if (e.type === 'rout') {   // 군세 0 붕괴(Round 21 D, collapse 켰을 때만): 패주 진영 기록 → 아래 유닛 루프가 잔존 병력을 자기 진영 쪽으로 물러나게 그린다(무기 내림) · 게이지 사건 줄
        this.rout = { team: e.team, at: this.clock }; this.hud?.strengthEvent(e.team === 1 ? `적 군세 붕괴 — 잔존 ${e.alive}명 패주` : `아군 군세 붕괴 — 잔존 ${e.alive}명 패주`);
      }
      // 군기 전과(merit 켰을 때만): 분대 전멸은 여기서만 알 수 있다(기사 격파·우회 저지는 death·flank 이벤트로 늘)
      else if (e.type === 'merit') { if (e.kind === 'squadWipe') this.hud?.strengthEvent(`${e.team === 0 ? '적' : '아군'} 분대 ${e.squad + 1} 전멸`); }
      else if (e.type === 'enemyUlt') {   // 적 기사 필살기 예고 시작(Round 21 C, 1단계 위험 인지): 머리 위 «필살기!» + 발밑 붉은 파동 + 한마디 — 막대·범위는 아래 프레임 루프(시뮬 틱 기준: 정지 중 멈춤)
        // warnIds(강공격 «!» 자동 내림)에는 안 넣는다 — 예고 끝(enemyUltEnd·ultBreak)에서 내림
        const u = w.units[e.id]; if (!this.arenaMode) this.overlays.bubble(w.tick, e.id, '궁극기!', 'warn', e.ticks); this.marks.pulse(u.x, u.z, 2.4, this.ultHex(u.team, 0xff4a3a), 0.5); this.sayLine(w, u, 'ult_start');
        // 전용 연출(제제 2026-10-30): 2초 정지(히트스톱 손잡이 = 표현 시계만) + 줌인 + 상단 경고 → 풀리면 3초 예고가 흐른다.
        // 아레나(화면 지시서 3-6): view.arena.ultPauseTeam 의 팀 필살기에만(−1 = 끔 — 양 팀이 쓰는 자동 전투) · 카메라는 고정 그대로(당김·줌 없음)
        const cut = this.arenaMode ? this.view.arena.ultPauseTeam === u.team : this.view.ultCutin.enabled;
        if (cut) { if (!this.arenaMode) this.ultFocus = { id: e.id, at: this.clock }; const sk = R.deputy.skills.find(k => k.id === e.skill); this.overlays.banner(`${this.who(w, u).name}이(가) '${sk?.name ?? e.skill}'을(를) 사용하려고 합니다.`, 'ult', this.view.ultCutin.sec * 1000); if (this.view.ultCutin.pause) s.hitStop(this.view.ultCutin.sec); }
      }
      // 2단계(위험 구체화) 진입: 조준점에 붉은 파동(원·띠는 프레임 루프)
      else if (e.type === 'enemyUltPhase') { this.marks.pulse(e.x, e.z, 2.0, this.ultHex(w.units[e.id].team, 0xff4a3a), 0.35); }
      else if (e.type === 'ultBreak') {   // 시전 차단(제제 확정): «시전 차단!» + 미세 카메라 충격(light — 스매싱 extreme·패링 줌과 겹쳐도 더 센 것을 못 끊음) + 머리 위 «!» 내림. 그로기 표시는 groggy 이벤트가 그대로
        const u = w.units[e.id]; this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 1.1), '시전 차단!', 'parry', true); this.marks.pulse(u.x, u.z, 1.8, 0xfff1c2, 0.3);
        if (!(this.arenaMode && this.fx && !this.fx.shakeOn())) { if (this.view.shakeMode === 'legacy') this.shake = Math.max(this.shake, 0.08); else this.shaker.trigger('light', this.clock); }
        this.overlays.dropBubble(e.id, 'warn'); this.parryKick.set(e.id, w.tick);
      }
      else if (e.type === 'ultLand') {   // 적 스매싱 착탄: 먼지 + 중간 흔들림(아군 스매싱 extreme 보다 약하게) + 맞았으면 짧은 히트스톱
        const juiced = this.arenaMode && !!this.fx;
        if (!juiced) { if (this.view.shakeMode === 'legacy') this.shake = Math.max(this.shake, 0.3); else this.shaker.trigger('strong', this.clock); }
        this.marks.pulse(e.x, e.z, 3.2, this.ultHex(w.units[e.id].team, 0xff8a70), 0.5); if (e.hits > 0 && !juiced) s.hitStop(this.view.hitStopMs / 1000);
      }
      else if (e.type === 'enemyUltEnd') { if (e.reason !== 'break') this.overlays.dropBubble(e.id, 'warn'); }
      else if (e.type === 'flankSpot') {   // 우회 발견(Round 21 B, 제제 확정 «화면 밖 위협을 부관이 대사로 보고»): 발견한 부관(없으면 지휘관)의 보고 대사 — 실제 flankSpot 이벤트에서만 · 호령은 playSounds
        const by = w.units[e.by]; if (by) this.sayLine(w, by, 'flank_spotted', { side: e.z >= 0 ? '위쪽' : '아래쪽' });
      }
      else if (e.type === 'flank') {   // 우회 상태 변화(실제 분대 이동·명령 상태): 저지 = 절제된 전술 배너 + 적 병사 한마디 · 도달 = 보고자가 알림 · 시작·포기·목표 변경은 조용히(정지 중 전술 정보가 보여 준다)
        if (e.phase === 'blocked') { this.overlays.banner('적 우회 저지', 'tactic'); this.hud?.strengthEvent('적 우회 저지'); const sp = w.units.find(u => u.squad === e.squad && u.state !== 'dead'); if (sp) this.sayLine(w, sp, 'flank_blocked'); }
        else if (e.phase === 'reached') { const f = w.flanks.find(q => q.id === e.id); const by = f && f.spotted >= 0 && w.units[f.spotted].state !== 'dead' ? w.units[f.spotted] : w.deputyIds.map(id => w.units[id]).find(d => d.state !== 'dead'); if (by) this.sayLine(w, by, 'flank_reached', { side: e.z >= 0 ? '위쪽' : '아래쪽' }); }
      }
      else if (e.type === 'castStart') { const u = w.units[e.id]; this.marks.pulse(u.x, u.z, 1.4, u.team === 0 ? 0x9fd0ff : 0xffb347, 0.35); }   // 소서리스 캐스팅 시작(Round 26): 발밑 파동(게이지는 아래 유닛 루프에서)
      else if (e.type === 'fireball') { const u = w.units[e.src]; this.marks.pulse(u.x, u.z, 1.0, u.team === 0 ? 0x9fd0ff : 0xffb347, 0.25); }   // 발사: 작은 파동(경고 원은 투사체가 있는 동안 아래에서 그린다)
      else if (e.type === 'fireballLand') { const src = w.units[e.src]; const col = src.team === 0 ? 0x9fd0ff : 0xff8a40; this.marks.pulse(e.x, e.z, R.unitTypes[src.type].caster!.radius * 2, col, 0.4); this.marks.pulse(e.x, e.z, R.unitTypes[src.type].caster!.radius * 2.6, 0xfff1c2, 0.22); if (e.hits > 0) s.hitStop(this.view.hitStopMs / 2000); }   // 착탄 폭발: 반경만큼 파동 두 겹 + 맞았으면 아주 짧은 히트스톱(스매싱의 절반)
      else if (e.type === 'castCancel') { const u = w.units[e.id]; if (e.reason === 'interrupted') this.overlays.pop(w.tick, this.stage.project(u.x, u.z, R.unitTypes[u.type].size[1] + 0.3), '시전 취소', 'groggy', true); }   // 경직·공중·그로기로 끊김(적 없음·사망은 조용히)
    }
    // 아레나엔 «N명 강타!»·«N명 피격!»이 없다(검토 반영 2026-11-02: 같은 순간을 손맛 순간 배너 «쓸어버림!»과 다른 말로 또 말했고, 돌진은 프레임마다 따로 세어 «1명 강타!»가 두 번 떴음 — 피해 숫자·배너가 대신)
    if (smashN > 0 && !this.arenaMode) this.overlays.pop(w.tick, this.stage.project(smashX / smashN, smashZ / smashN, 1.6), `${smashN}명 강타!`, 'big smash', true);
    if (foeSmashN > 0 && !this.arenaMode) this.overlays.pop(w.tick, this.stage.project(foeSmashX / foeSmashN, foeSmashZ / foeSmashN, 1.6), `${foeSmashN}명 피격!`, 'big ally-hit', true);
    for (const [why, amt] of orderGain) this.hud?.orderPop(`+${amt} ${ORDER_WHY[why] ?? why}`, 'gain');
    if (orderSpend > 0) this.hud?.orderPop(`−${orderSpend} ${orderSpendWhat}`, 'spend');
    this.speech?.update(this.clock, !!w.cine);
    if (this.broadcast) this.broadcast.update(this.clock, w.cine ? Infinity : this.bannerNotBefore);
    if (this.banners.length && !w.cine && this.clock >= this.bannerNotBefore && this.clock >= this.bannerBusyUntil) { const b = this.banners.shift()!; this.overlays.banner(b.text, b.cls); this.bannerBusyUntil = this.clock + 2.8; if (this.sound) this.sound.play(b.cls === 'ally' ? 'bannerAlly' : 'bannerEnemy'); }   // 배너(Round 24): 시네마틱 끝 + 1초 뒤, 한 번에 하나씩(2.8초 간격, 이벤트 순서 보존)
    if (cmdHits.length) {   // 명령 피해 숫자(Round 19): 실제 hit 이벤트 하나 = 숫자 하나(예산 제한 없음), 한 틱에 max 개까지 · 나머지는 «+N명 합 X» 하나(나머지 피해의 합 — 개별 숫자와 겹쳐 세지 않음)
      const K = Math.max(0, this.view.cmdPops.max), shown = cmdHits.slice(0, K), rest = cmdHits.slice(K);
      for (const h of shown) this.overlays.pop(w.tick, this.stage.project(h.d.x, h.d.z, R.unitTypes[h.d.type].size[1] + 0.2), String(Math.round(h.dmg)), (h.kind === 'deputy' ? 'cmd-hit smash-hit' : 'cmd-hit') + (h.jc ? ' ' + h.jc : ''), true, h.d.id);
      if (rest.length) { let sx = 0, sz = 0, sum = 0; for (const h of rest) { sx += h.d.x; sz += h.d.z; sum += h.dmg; } this.overlays.pop(w.tick, this.stage.project(sx / rest.length, sz / rest.length, 1.3), `+${rest.length}명 합 ${Math.round(sum)}`, 'cmd-hit sum', true, 7); }
    }
    // ② 카메라(실제 시간): 지휘관을 부드럽게 따라가고, 전법 모드면 줌아웃 + 드래그로 둘러보기 · 아레나 = 경기장 전체가 보이는 고정 시점(따라가기 끔 — 화면 지시서 3-1)
    const c = w.units[w.commanderId];
    const cx = c.px + (c.x - c.px) * alpha, cz = c.pz + (c.z - c.pz) * alpha;
    // 흔들림은 실제 시간으로 잦아든다 · 떨림 크기 = 표현 전용 난수(시뮬 난수 아님) — 무쌍·아레나 같은 값(손맛 유지)
    this.shake *= Math.exp(-12 * realDt); if (this.shake < 0.004) this.shake = 0;
    // 아레나 = 흔들림 배율(view.arena.shakeMul — 1 = 무쌍 값 그대로, 지시서 3-1 · 검토 지적으로 비교용 스위치)
    const shakeK = this.arenaMode ? this.view.arena.shakeMul : 1;
    const sx = this.shake ? (Math.random() * 2 - 1) * this.shake * shakeK : 0, sz = this.shake ? (Math.random() * 2 - 1) * this.shake * shakeK : 0;
    if (this.arenaMode) this.arenaCamera(w, realDt, sx, sz);
    else {
      const k = this.snapped ? 1 - Math.exp(-6 * realDt) : 1; this.snapped = true;
      if (w.tactic.phase === 'none') { this.panX *= 1 - k; this.panZ *= 1 - k; }
      const cine = w.cine; this.cineK += ((cine ? 1 : 0) - this.cineK) * (1 - Math.exp(-realDt / 0.12));
      // 두 기사의 가운데(몸 높이 0.7)가 «화면 가로 50%·세로 screenY»에 오도록 — 월드 가운데를 겨누면 쿼터뷰·화각 때문에 위로 치우친다(제제 Round 19). 실제 투영 결과로 매 프레임 보정(화면만, 시뮬 무관)
      if (cine) {
        const A = w.units[cine.id], B = w.units[cine.target], ap = this.cinePos(w, A, alpha); const mx = (ap[0] + B.x) / 2, mz = (ap[1] + B.z) / 2; const kk = 1 - Math.exp(-realDt / 0.12);
        const sp = this.stage.project(mx, mz, 0.7), want = { x: this.stage.width * 0.5, y: this.stage.height * this.view.cine.screenY };
        const gA = sp ? this.stage.pick(sp.x, sp.y) : null, gB = this.stage.pick(want.x, want.y);
        if (gA && gB) { this.camX += (gA.x - gB.x) * kk; this.camZ += (gA.z - gB.z) * kk; } else { this.camX += (mx - this.camX) * kk; this.camZ += (mz - this.camZ) * kk; }
      }
      else {
        // 적 필살기 연출: 2초 동안 카메라를 적 기사 쪽으로 당겼다 돌아옴(실제 시간 · 시뮬 무관)
        let fx = cx + this.panX, fz = cz + this.panZ;
        const uf = this.ultFocus; if (uf) { const ut = (this.clock - uf.at) / Math.max(0.1, this.view.ultCutin.sec), U = w.units[uf.id]; if (ut >= 1 || !U || U.state === 'dead') this.ultFocus = null; else { const ease = ut < 0.15 ? ut / 0.15 : ut > 0.75 ? (1 - ut) / 0.25 : 1, wgt = this.view.ultCutin.pan * ease; fx += (U.x - cx) * wgt; fz += (U.z - cz) * wgt; } }
        this.camX += (fx - this.camX) * k; this.camZ += (fz - this.camZ) * k;
      }
      const zoomTarget = w.tactic.phase === 'none' ? 0 : this.view.tacticZoomOut;
      this.zoom += (zoomTarget - this.zoom) * (1 - Math.exp(-8 * realDt));
      Object.assign(this.stage.spec, this.view.camera); this.stage.spec.distance = this.view.camera.distance + this.zoom;
      // 시네마틱 줌인(끝나면 부드럽게 복귀)
      if (this.cineK > 0.001) this.stage.spec.fov = this.view.camera.fov * (1 - (1 - this.view.cine.zoom) * this.cineK);
      // 적 필살기 연출 줌인(화각 ×zoom)
      if (this.ultFocus && !cine) { const ut = (this.clock - this.ultFocus.at) / Math.max(0.1, this.view.ultCutin.sec), ease = ut < 0.15 ? ut / 0.15 : ut > 0.75 ? (1 - ut) / 0.25 : 1; this.stage.spec.fov = this.view.camera.fov * (1 - (1 - this.view.ultCutin.zoom) * Math.max(0, ease)); }
      // 패링 임팩트: 빠르게 줌인(25%) → 부드럽게 복귀(75%)
      { const zt = (this.clock - this.zoomKickAt) / Math.max(0.02, this.view.parryZoom.sec); if (zt >= 0 && zt < 1) { const k = zt < 0.25 ? zt / 0.25 : 1 - (zt - 0.25) / 0.75; this.stage.spec.fov = this.view.camera.fov * (1 - this.view.parryZoom.amount * k); } }
      this.stage.setTarget(this.camX + sx, this.camZ + sz);
    }
    // 곡선 변위(카메라 자기 Y축, 월드유닛) — 매 프레임 새로(누적 안 됨) · 아레나는 shakeMul 배
    const dy = this.view.shakeMode === 'legacy' ? 0 : this.shaker.sample(this.clock) * shakeK;
    this.stage.setShake(dy); this.shakeDy = this.view.shakeMode === 'legacy' ? Math.hypot(sx, sz) : dy;
    // ③ 조준(실제 시간 — 정지 중에도 포인터를 따라감)
    const aiming = w.tactic.phase === 'aiming';
    this.aimPoint = aiming && pointer.inside ? this.stage.pick(pointer.x, pointer.y) : null;
    this.ghosts?.begin();   // 이동 미리보기 발자국·이동 후 시전 점선(이 프레임 몫 시작)
    let hiR = 0, hiX = 0, hiZ = 0, hiTeam = -1; let hiSet: Set<number> | null = null;   // hiSet = 아군 대상 기술(베리어·회복)의 «실제 적용 대상» — 시뮬과 같은 함수(areaAllies)로 계산해 미리보기 = 적용(제제 2026-10-20 버그: 적이 강조됨)
    this.marks.hide(this.marks.aim, this.marks.aimFill, this.marks.reach);
    let previewFlag: { x: number; z: number } | null = null, previewColor = 0xffd34d, hiSquad = -1, previewPlan: ReturnType<typeof planSoldierMove> = null;
    this.marks.hide(this.marks.depSel, this.marks.preview, this.marks.depTarget, this.marks.depEscort); this.dashPreview = null;
    this.marks.hidePooled();
    this.links?.begin();
    const DP = R.deputy.dispatch, deps = w.deputyIds.map(id => w.units[id]), selDep = deps[s.depSel] ?? deps[0];   // 부관 전원 · 고른 부관(스파이크 r-multi)
    const leadSel = aiming && w.tactic.mode === 'deputy' && s.sel.kind === 'lead' && !!DP && !!selDep && selDep.state !== 'dead';   // 위임 카드 고름(Round 17 C): 아군 병사 위에서만 분대 강조
    const depMode = aiming && w.tactic.mode === 'deputy' && s.sel.kind === 'none' && !!DP && !!selDep && selDep.state !== 'dead';
    const fieldPick = aiming && w.tactic.mode === 'deputy' && this.view.rSelectMode === 'field' && !!DP;   // 필드 고르기: R 모드에서 부관 전원을 세게 강조
    if (aiming && s.sel.kind === 'move' && R.orders) {   // Q 병사 이동: 지휘 반경 + 명령받을 병사 강조 + 목적지 미리보기 깃발
      const M = R.orders.move; this.marks.place(this.marks.reach, c.x, c.z, M.radius * 2); hiR = M.radius; hiX = c.x; hiZ = c.z; hiTeam = 0;
      if (this.aimPoint && s.moveCandidates() > 0) { previewFlag = this.aimPoint; previewPlan = this.view.ux.movePreview !== 'flag' ? planSoldierMove(w, this.aimPoint.x, this.aimPoint.z, s.squadsArg()) : null; }   // 반경 안 병사가 없으면 미리보기도 없음(찍어도 무효)
    } else if (aiming && s.sel.kind === 'slot') {
      const def = R.tactics.defs.find(d => d.id === w.slots[(s.sel as { index: number }).index].id)!;
      this.marks.place(this.marks.reach, c.x, c.z, def.radius * 2); hiR = def.radius; hiX = c.x; hiZ = c.z; hiTeam = 0;
      if (this.aimPoint && def.range > 0) { const p = clampTo(this.aimPoint, c.x, c.z, def.range); this.marks.place(this.marks.aim, p.x, p.z, 1.4); this.marks.place(this.marks.aimFill, p.x, p.z, 1.4); }
    } else if (this.apprTagOn && !(aiming && s.sel.kind === 'deputy')) { this.overlays.tag(900001, null, '', 'focus'); this.apprTagOn = false; }
    // 분대 선택(Round 17): Q 모드의 강조 = «실제 명령받을 분대의 병사»(시뮬과 같은 resolveSquads) · 선택했지만 반경 밖인 분대는 옅게 · 고리 = 분대 지휘 반경 하나
    const sqPick = aiming && w.tactic.mode === 'tactic' && (s.sel.kind === 'move' || s.sel.kind === 'slot') ? s.squadPick() : null;
    let hiSoft: Set<number> | null = null;
    if (sqPick && R.orders?.squad) { this.marks.place(this.marks.reach, c.x, c.z, R.orders.squad.radius * 2); hiR = 0; hiSet = new Set(squadSoldiers(w, sqPick.picked).map(u => u.id)); hiSoft = new Set(squadSoldiers(w, sqPick.skipped).map(u => u.id)); }   // 조준이 끝나면 «이동 후 시전/너무 멉니다» 꼬리표 내림(남아 있던 버그, 2026-10-15)
    if (aiming && s.sel.kind === 'deputy') {
      const sk = R.deputy.skills[s.sel.index], d = w.units[w.deputyIds[s.sel.d] ?? w.deputyId];   // 고른 부관의 필살기 사거리
      const allySkill = (sk.effect ?? 'areaDamage') !== 'areaDamage' && (sk.effect ?? 'areaDamage') !== 'pathStrike', immediate = (sk.effect ?? 'areaDamage') === 'areaShield', pathSkill = (sk.effect ?? 'areaDamage') === 'pathStrike';   // 아군 대상 기술은 아군만 강조 · 즉시 발동 기술은 «이동 후 시전» 안내 없음
      this.marks.place(this.marks.reach, d.x, d.z, (sk.commandRange ?? sk.range) * 2);   // 큰 고리 = 최대 명령 거리(Round 24)
      if (this.aimPoint) {
        const Ap = R.deputy.approach, B = R.battle, tgt = Ap?.enabled ? { x: Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, this.aimPoint.x)), z: Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, this.aimPoint.z)) } : clampTo(this.aimPoint, d.x, d.z, sk.range);   // 이동 후 시전이면 목표를 끌어당기지 않는다(전장 안으로만)
        this.marks.place(this.marks.aim, tgt.x, tgt.z, sk.radius * 2); this.marks.place(this.marks.aimFill, tgt.x, tgt.z, sk.radius * 2); hiR = sk.radius; hiX = tgt.x; hiZ = tgt.z; hiTeam = allySkill ? 0 : 1;
        if (allySkill) hiSet = new Set(areaAllies(w, tgt.x, tgt.z, sk.radius, 0).map(u => u.id));
        const dd = Math.hypot(tgt.x - d.x, tgt.z - d.z);
        if (pathSkill) {   // 관통 돌진(Round 13): 부관 → 종점(최대 거리로 잘린 실제 종점) 띠 + 종점 충격 고리 + «관통 N명» — 강조 대상 = 시뮬과 같은 함수(dashTargets)
          const tooFarP = sk.commandRange !== undefined && dd > sk.commandRange, de = tooFarP ? null : dashEnd(w, d, sk, tgt.x, tgt.z);
          this.marks.hide(this.marks.aimFill); hiR = 0;
          if (!de) { this.marks.hide(this.marks.aim); this.dashPreview = null; this.overlays.tag(900001, this.stage.project(tgt.x, tgt.z, 0.9), tooFarP ? `너무 멉니다(최대 ${sk.commandRange})` : '너무 가깝습니다', 'focus tooFar'); this.apprTagOn = true; }
          else { this.marks.place(this.marks.aim, de.x, de.z, (sk.endRadius ?? 0.5) * 2); const ids = dashTargets(w, d, sk, de); hiSet = new Set(ids); this.dashPreview = { x0: d.x, z0: d.z, x1: de.x, z1: de.z, width: sk.radius * 2 + 0.6 }; this.overlays.tag(900001, this.stage.project(de.x, de.z, 0.9), `관통 ${ids.length}명 · Order ${sk.cost}`, 'focus'); this.apprTagOn = true; }
        }
        else { const tooFar = Ap?.enabled && sk.commandRange !== undefined && dd > sk.commandRange;
        if (tooFar) { this.overlays.tag(900001, this.stage.project(tgt.x, tgt.z, 0.9), `너무 멉니다(최대 ${sk.commandRange})`, 'focus tooFar'); this.apprTagOn = true; }   // 최대 명령 거리 밖(Round 24): 명령이 거부된다는 안내(점선 없음)
        else if (immediate) { const n = hiSet?.size ?? 0; this.overlays.tag(900001, this.stage.project(tgt.x, tgt.z, 0.9), n > 0 ? `보호 ${n}명 · 즉시` : '유효한 보호 대상 없음', n > 0 ? 'focus' : 'focus tooFar'); this.apprTagOn = true; }   // 베리어(Round 6 수정): 대상 수 · 없으면 접수되지 않는다는 안내
        else if (Ap?.enabled && dd > sk.radius + Ap.nearMargin) { const stop = sk.radius + Ap.nearMargin, cp = { x: tgt.x + (d.x - tgt.x) / dd * stop, z: tgt.z + (d.z - tgt.z) / dd * stop }; this.approachPath(d.x, d.z, cp.x, cp.z); this.overlays.tag(900001, this.stage.project(cp.x, cp.z, 0.9), '이동 후 시전', 'focus'); this.apprTagOn = true; }   // 사거리 밖: 부관 → 점선 → 시전 위치(작은 고리) → 목표 원
        else if (this.apprTagOn) { this.overlays.tag(900001, null, '', 'focus'); this.apprTagOn = false; } }
      }
    }
    if (DP) for (let k = 0; k < deps.length; k++) {   // 부관 파견 표시(2·3단계, 부관마다 — 스파이크 r-multi) — 지속 명령은 끝날 때까지 남는다(12 ②)
      const dep = deps[k]; if (dep.state === 'dead') continue;
      const dx = dep.px + (dep.x - dep.px) * alpha, dz = dep.pz + (dep.z - dep.pz) * alpha;
      let ax = c.x, az = c.z, linkCol = 0xffd34d;   // 부관이 지금 묶인 곳(연결 띠 끝) — 동행이면 지휘관
      if (dep.appr >= 0 && R.deputy.approach) { const sk = R.deputy.skills[dep.appr], stop = sk.radius + R.deputy.approach.nearMargin, ddx = dep.apprX - dx, ddz = dep.apprZ - dz, dl = Math.hypot(ddx, ddz) || 1, cp = dl > stop ? { x: dep.apprX - ddx / dl * stop, z: dep.apprZ - ddz / dl * stop } : { x: dx, z: dz }; this.approachPath(dx, dz, cp.x, cp.z); this.marks.place(this.marks.pooled('depTarget', k), dep.apprX, dep.apprZ, sk.radius * 2); ax = dep.apprX; az = dep.apprZ; linkCol = 0xffe27a; }   // 이동 후 시전 중: 점선 경로 + 시전 위치 + 목표 원(Round 21)
      else if (dep.cmd === 2) { const t = w.units[dep.cmdUnit]; if (t && t.state !== 'dead') { this.marks.place(this.marks.pooled('depTarget', k), t.x, t.z, R.unitTypes[t.type].radius * 3.4 + 0.3); ax = t.x; az = t.z; linkCol = 0xff5050; } }
      else if (dep.cmd === 3) { const m = this.marks.pooled('depEscort', k); this.marks.place(m, dep.cmdX, dep.cmdZ, DP.leadRange * 2); this.marks.tint(m, 0xb48cff); ax = dep.cmdX; az = dep.cmdZ; linkCol = 0xb48cff; }
      else if (dep.cmd === 1) { ax = dep.cmdX; az = dep.cmdZ; linkCol = 0xb48cff; }
      else if (dep.cmd === 4) { const m = this.marks.pooled('depEscort', k); this.marks.tint(m, dep.stance === 1 ? 0x8cc8ff : 0xe08cff); this.marks.place(m, dep.cmdX, dep.cmdZ, (dep.stance === 1 ? (R.deputy.lead?.defendLeash ?? 3.5) : (R.deputy.lead?.attackLeash ?? 5)) * 2); ax = dep.cmdX; az = dep.cmdZ; linkCol = dep.stance === 1 ? 0x8cc8ff : 0xe08cff; }   // 위임 통솔(Round 17 C): 전선 기준점 고리(공격 = 분홍보라 · 방어 = 하늘보라, 반경 = leash)
      if (leadSel && dep === selDep) {   // 위임 미리보기: 고른 부관 고리 + 포인터 아래 아군 분대 강조(색 = 태세)
        const st = (s.sel as { stance: number }).stance, col = st === 1 ? 0x8cc8ff : 0xe08cff;
        this.marks.place(this.marks.depSel, dx, dz, R.unitTypes[dep.type].radius * 3.6); this.marks.opacity(this.marks.depSel, 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(this.clock * 5)));
        if (this.aimPoint) { const si = s.leadTargetAt(this.aimPoint.x, this.aimPoint.z); if (si >= 0) { const cc = squadCentroid(w, si); if (cc) { this.marks.place(this.marks.preview, cc[0], cc[1], (st === 1 ? (R.deputy.lead?.defendLeash ?? 3.5) : (R.deputy.lead?.attackLeash ?? 5)) * 2); this.marks.tint(this.marks.preview, col); this.links?.put(dx, dz, cc[0], cc[1], col, 0.9, 0.11); hiSquad = si; this.overlays.tag(900001, this.stage.project(cc[0], cc[1], 0.9), `위임 · ${st === 1 ? '방어' : '공격'} → 분대 ${si + 1}`, 'focus'); this.apprTagOn = true; } } else if (this.apprTagOn) { this.overlays.tag(900001, null, '', 'focus'); this.apprTagOn = false; } }
        continue;
      }
      if (!depMode) continue;
      if (dep !== selDep) { this.links?.put(dx, dz, ax, az, linkCol, 0.22, 0.05); continue; }   // 고르지 않은 부관: 묶인 곳만 옅은 띠로(«저 기사는 저기를 맡고 있다»)
      // R 모드: «내 기사를 보낸다» — 고른 부관 고리 · 지금 묶인 곳 연결 · 찍으면 무엇이 될지 미리보기
      this.marks.place(this.marks.depSel, dx, dz, R.unitTypes[dep.type].radius * 3.6); this.marks.opacity(this.marks.depSel, 0.7 + 0.3 * (0.5 + 0.5 * Math.sin(this.clock * 5)));   // 크기 흔들림(±2px, 안 보임) 대신 밝기 숨쉬기
      this.links?.put(dx, dz, ax, az, linkCol, 0.55, 0.07);
      if (this.aimPoint) {
        const t = s.resolveDeputyTarget(this.aimPoint.x, this.aimPoint.z);
        if (t.kind === 'attack') { const u = w.units[t.target]; this.marks.place(this.marks.preview, u.x, u.z, R.unitTypes[u.type].radius * 3.4 + 0.3); this.marks.tint(this.marks.preview, 0xff5050); this.links?.put(dx, dz, u.x, u.z, 0xff5050, 0.9, 0.11); }
        else if (t.kind === 'escort') { const cc = squadCentroid(w, t.target); if (cc) { this.marks.place(this.marks.preview, cc[0], cc[1], DP.leadRange * 2); this.marks.tint(this.marks.preview, 0xb48cff); this.links?.put(dx, dz, cc[0], cc[1], 0xb48cff, 0.9, 0.11); hiSquad = t.target; } }
        else if (t.kind === 'return') { this.marks.place(this.marks.preview, c.x, c.z, 1.6); this.marks.tint(this.marks.preview, 0xffd34d); this.links?.put(dx, dz, c.x, c.z, 0xffd34d, 0.9, 0.11); }
        else { previewFlag = this.aimPoint; previewColor = 0xb48cff; this.links?.put(dx, dz, t.x, t.z, 0xb48cff, 0.7, 0.09); }
      }
    }
    // 우회 전술 정보(Round 21 B, 제제 확정 «지휘 화면에서 우회 중인 적의 상태와 예상 이동 경로 표시» — Q/E/R 정지 중에만): 우회 중인 적 분대 병사 주황 + 지금 경유점부터 목표까지 예상 경로(점·띠) + 위협받는 후열 분대 고리 + «우회 중» 표.
    // 실제 적 AI 가 쓰는 같은 상태(w.flanks·flankPath)를 읽는다 — 적이 목표를 바꾸거나 포기하면 같이 바뀌고 사라진다. 조준 고리(금)·아군 분대 강조(금 고리)·보호막(하늘)과 다른 주황.
    this.marks.hide(this.marks.flankTarget); this.flankDots?.begin(); let flankIds: Set<number> | null = null; const shownTags = new Set<number>();
    if (aiming && w.flanks.length) for (const f of activeFlanks(w)) {
      const us = w.units.filter(u => u.squad === f.squad && u.role === 'soldier' && u.state !== 'dead'); if (!us.length) continue;
      let cx2 = 0, cz2 = 0; for (const u of us) { cx2 += u.x; cz2 += u.z; } cx2 /= us.length; cz2 /= us.length;
      flankIds ??= new Set(); for (const u of us) flankIds.add(u.id);
      let px = cx2, pz = cz2; for (const [x, z] of flankPath(w, f)) { this.links?.put(px, pz, x, z, 0xff8a3a, 0.75, 0.12); this.flankDots?.put(x, z, 0.5); px = x; pz = z; }
      this.marks.place(this.marks.flankTarget, f.tx, f.tz, 3.2);
      const tn = w.units.find(u => u.squad === f.target && u.state !== 'dead'); const tag1 = 910000 + f.id, tag2 = 920000 + f.id;
      this.overlays.tag(tag1, this.stage.project(cx2, cz2, 1.3), `우회 중 → ${tn ? squadTypeName(w, tn.type) : '후열'} 분대 ${f.target + 1}`, 'flank'); this.overlays.tag(tag2, this.stage.project(f.tx, f.tz, -0.35), '위협받는 후열', 'flank');   // 분대 칩(머리 위)과 겹치지 않게 발밑 아래
      shownTags.add(tag1); shownTags.add(tag2); this.flankTags.add(tag1); this.flankTags.add(tag2);
    }
    for (const id of this.flankTags) if (!shownTags.has(id)) { this.overlays.tag(id, null, '', ''); this.flankTags.delete(id); }
    this.flankDots?.end();
    // 적 기사 필살기 예고(Round 21 C — 시뮬 틱 기준이라 정지 중 멈춘다): 머리 위 붉은 막대(3초 진행) + «필살기 N.N초» 표 · 2단계 = 스매싱 착탄 범위 원(진행) / 돌진 경로 띠(아래 Bands·Warnings 묶음에서 그림)
    { const shown = new Set<number>();
      for (const e of w.enemyUlts) { const u = w.units[e.id]; if (u.state === 'dead') continue; const total = Math.max(1, e.goTick - e.startTick), frac = Math.min(1, Math.max(0, (w.tick + alpha - e.startTick) / total)), left = Math.max(0, ticksToSec(e.goTick - (w.tick + alpha)));
        const id = 800000 + u.id; shown.add(id); this.ultBars.add(id); const ux2 = u.px + (u.x - u.px) * alpha, uz2 = u.pz + (u.z - u.pz) * alpha;
        this.overlays.castBar(id, this.ultAt(R, u, ux2, uz2, 0.95, 0), Math.max(0.001, frac), this.ultCss(u.team, '#ff5a4a')); this.overlays.tag(id, !this.arenaMode || this.arenaWords ? this.ultAt(R, u, ux2, uz2, 1.25, this.view.arena.heads.ultTagPx) : null, `${ultPhase(w, e) === 1 ? '궁극기 준비' : '발동 임박'} ${left.toFixed(1)}초`, this.arenaMode && u.team === 0 ? 'ult ally' : 'ult'); }
      for (const id of this.ultBars) if (!shown.has(id)) { this.overlays.castBar(id, null, 0); this.overlays.tag(id, null, '', ''); this.ultBars.delete(id); } }
    if (previewPlan && this.view.ux.movePreview === 'arrow') { let sx = 0, sz = 0; for (const d of previewPlan.dest) { const u = w.units[d.id]; sx += u.x; sz += u.z; } const n = previewPlan.dest.length; this.links?.put(sx / n, sz / n, previewPlan.tx, previewPlan.tz, 0xffd34d, 0.7, 0.22); }   // 무리 한가운데 → 목적지 띠
    if (this.ghosts && previewPlan) for (const d of previewPlan.dest) this.ghosts.put(d.ox, d.oz, R.unitTypes[w.units[d.id].type].radius * 2.2);   // begin() 은 조준 미리보기 전(위), end() 는 접근 경로까지 그린 뒤(아래)
    if (this.perfHighlight && !aiming) { const def = R.tactics.defs.find(d => d.id === w.slots[0].id)!; this.marks.place(this.marks.reach, c.x, c.z, def.radius * 2); hiR = def.radius; hiX = c.x; hiZ = c.z; hiTeam = 0; }
    this.marks.update(realDt);
    if (this.flags) {   // 깃발: 진행 중인 병사 이동 명령의 목적지(명령이 끝나면 사라짐) + 조준 미리보기
      this.flags.begin();
      const sway = Math.sin(this.clock * 3) * 0.25;
      for (const [id, f] of this.moveFlags) {
        let live = false; for (const u of w.units) if (u.ord === 1 && u.ordId === id && u.state !== 'dead') { live = true; break; }
        if (!live) { this.moveFlags.delete(id); continue; }
        this.flags.put(f.x, f.z, 0xffd34d, 1, 1, sway);
      }
      if (DP) for (const dep of deps) {   // 부관마다(스파이크 r-multi)
        if (dep.state === 'dead') continue;
        if (dep.cmd === 1) { const there = (dep.x - dep.cmdX) * (dep.x - dep.cmdX) + (dep.z - dep.cmdZ) * (dep.z - dep.cmdZ) <= 0.36; this.flags.put(dep.cmdX, dep.cmdZ, 0xb48cff, there ? 0.6 : 1, 0.85, sway); }   // 부관 이동·대기 자리(대기 중엔 옅게)
        if (dep.lead >= 0) { const cc = squadCentroid(w, dep.lead); if (cc) this.flags.put(cc[0], cc[1], 0xb48cff, 1, 1.15, sway); }   // 통솔 중인 부대 깃발(«이 부대는 내 기사가 이끈다»)
      }
      if (previewFlag) { const B = R.battle, fx = Math.max(-B.halfW + 0.5, Math.min(B.halfW - 0.5, previewFlag.x)), fz = Math.max(-B.halfD + 0.5, Math.min(B.halfD - 0.5, previewFlag.z)); this.flags.put(fx, fz, previewColor, 0.45, 1, sway); }   // 시뮬과 같게 전장 안으로
      this.flags.end();
    }
    this.ghosts?.end();   // 이동 미리보기 발자국 + 이동 후 시전 점선(Round 21)
    if (this.cones) {   // 강공격 예고 부채꼴(4·5단계) — 예비동작 중인 telegraph 동작만. 적 = 빨강(진하게) · 아군 부관 = 보라(옅게)
      this.cones.begin(); this.bands?.begin();
      if (this.bands) {   // 관통 돌진(Round 13): 조준 미리보기 띠(보라) · 달리는 중인 돌진의 남은 경로 띠(아군 보라 옅게 · 적 빨강 진하게 = 위험 예고)
        const p = this.dashPreview; if (p) this.bands.put(p.x0, p.z0, p.x1 - p.x0, p.z1 - p.z0, Math.hypot(p.x1 - p.x0, p.z1 - p.z0), p.width, 0xd9c2ff, 1, 0.8, false);
        for (const s of w.dashes) { if (s.phase !== 1) continue; const u = w.units[s.id], sk = R.deputy.skills[s.skill], l = Math.hypot(s.x1 - u.x, s.z1 - u.z); if (l < 0.05) continue; this.bands.put(u.x, u.z, s.x1 - u.x, s.z1 - u.z, l, sk.radius * 2 + 0.6, this.ultHex(u.team, u.team === 0 ? 0xd9c2ff : 0xff5050), w.tick < s.startTick ? 0 : 1, (u.team === 1 || this.arenaMode ? 1 : 0.5) * this.markDim, u.team === 1 || this.arenaMode); }
        this.ultWarnCount = 0;
        // 적 장창 기사 필살기 2단계(Round 21 C): 고정 조준점으로의 실제 돌진 경로(같은 dashEnd)
        // 아레나는 1단계에도 옅은 띠(view.arena.ultMark.preBand — 검토 반영 2026-11-02: 3초 중 처음 1.8초는 땅 표시가 없었음)
        for (const e of w.enemyUlts) {
          const ph1 = ultPhase(w, e) === 1; if (ph1 && !this.arenaMode) continue;
          const u = w.units[e.id], sk = R.deputy.skills[e.skill]; if ((sk.effect ?? 'areaDamage') !== 'pathStrike') continue;
          const de = dashEnd(w, u, sk, e.x, e.z); if (!de) continue;
          const p2 = ph1 ? 0 : Math.min(1, Math.max(0, (w.tick + alpha - e.phase2Tick) / Math.max(1, e.goTick - e.phase2Tick)));
          this.bands.put(u.x, u.z, de.x - u.x, de.z - u.z, de.len, sk.radius * 2 + 0.6, this.ultHex(u.team, 0xff5050), p2, (ph1 ? this.view.arena.ultMark.preBand : 1) * this.markDim, true); if (!ph1) this.ultWarnCount++;
        }
      }
      if (R.combat.knightPatterns && R.weapons && this.view.ux.dangerCone) for (const u of w.units) {
        const st = strongStep(R, u); if (!st || (st.shape !== 'cone' && st.shape !== 'line')) continue;
        if (st.shape === 'line') {   // 선 판정 강공격(Round 13 장창 강한 찌르기): 실제 판정과 같은 띠(길이 = 사거리 + 내 반경 + 상대 반경 · 폭 = width + 상대 반경×2)
          const ut = R.unitTypes[u.type], prog = 1 - (u.atkWind - alpha) / secToTicks(st.windupSec, 1), tr = (u.team === 1 ? R.unitTypes.commander : R.unitTypes.soldier)?.radius ?? 0.3;
          const col = u.team !== 1 ? 0xb48cff : st.unblockable ? 0xff3030 : HEAVY_TONE[this.view.danger.heavyTone].hex;
          this.bands?.put(u.x, u.z, u.aimX - u.x, u.aimZ - u.z, st.range + ut.radius + tr, (st.width ?? ut.radius) + tr * 2, col, prog, u.team === 1 ? 1 : 0.6, u.team === 1 && !st.unblockable);
          continue;
        }
        const ut = R.unitTypes[u.type], prog = 1 - (u.atkWind - alpha) / secToTicks(st.windupSec, 1);
        const tr = (u.team === 1 ? R.unitTypes.commander : R.unitTypes.soldier)?.radius ?? 0.3;   // 그리는 반지름 = 실제 판정(사거리 + 내 반경 + 상대 반경) — 적이면 지휘관 기준, 부관이면 병사 기준
        const col = u.team !== 1 ? 0xb48cff : st.unblockable ? 0xff3030 : HEAVY_TONE[this.view.danger.heavyTone].hex;   // 적: 방어 가능 = 밝은(흰/아이보리) · 방어불가 = 빨강 · 아군 부관 = 보라
        this.cones.put(u.x, u.z, u.aimX - u.x, u.aimZ - u.z, st.range + ut.radius + tr, Math.acos(Math.max(-1, Math.min(1, st.coneCos ?? 0.5))), col, prog, u.team === 1 ? 1 : 0.6, u.team === 1 && !st.unblockable);
      }
      this.cones.end(); this.bands?.end();
    }
    // ④ 유닛 → 빌보드·그림자(보간) · 하이라이트 · 발밑 고리 · 기사 무기
    let n = 0, feet = 0; this.highlighted = 0;
    const look = this.view.weapon, wpOn = !!this.weapons && look.show && !!R.combat.knightPatterns, ux = this.view.ux;
    this.selRings?.begin(); this.shields?.begin(); if (this.shields) this.shields.material.uniforms.uOpacity.value = this.view.shieldOpacity;   // 보호막 셸(Round 11 원인 수정: Round 10 은 begin/commit 이 빠져 인스턴스 수가 0 → 아무것도 안 그려졌음)
    // 정지 중 «명령 못 받는 유닛» 흐리기(조사 1 발견 2: 원색 vs 어두움 두 단계) — 실제 시간 0.15초 보간, 정지 밖에선 0
    const dimTarget = (aiming && ux.dimOthers < 1) || !!w.cine ? 1 : 0; this.dimK += (dimTarget - this.dimK) * (1 - Math.exp(-realDt / 0.05));   // 시네마틱 중에도 두 기사 빼고 어둡게
    const previewSquad = hiSquad, previewAttack = depMode && this.aimPoint ? s.resolveDeputyTarget(this.aimPoint.x, this.aimPoint.z) : null;
    if (this.weapons) { const f = this.stage.camera.getWorldDirection(new Vector3()); this.weapons.camFwd = [f.x, -f.z]; }   // 카메라 수평 방향(유니티 좌표)
    this.units.setOutline(ux.outline, w.tactic.mode === 'deputy' ? 0xd9c2ff : 0xffd34d);   // 윤곽색 = 모드 색(Q 금 · R 보라 밝힌 것)
    this.weapons?.begin();
    this.routK = this.rout ? Math.min(6, (this.clock - this.rout.at) * 1.6) : 0;   // 패주(Round 21 D): 종료 뒤 실제 시간으로 자기 진영 쪽 최대 6 까지 물러남(화면만)
    const fx = this.arenaMode ? this.fx : null;
    for (const u of w.units) {
      if (u.state === 'dead' && !fx?.ghost(u.id)) continue;
      const ut = R.unitTypes[u.type];
      let x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha; let cineLift = 0;
      const push = fx ? fx.offset(u.id) : null; if (push) { x += push.x; z += push.z; }
      const routed = !!this.rout && u.team === this.rout.team; if (routed) x += (u.team === 1 ? 1 : -1) * this.routK;
      const castK = u.role === 'deputy' ? w.deputyIds.indexOf(u.id) : -1, cast = castK >= 0 ? w.deputyCasts[castK] : null;
      if (cast && w.tick + alpha > cast.chargeUntil) { const span = Math.max(1, cast.landTick - cast.chargeUntil), p = Math.min(1, Math.max(0, (w.tick + alpha - cast.chargeUntil) / span)); cineLift += this.view.airborneHeight * 0.6 * 4 * p * (1 - p); }   // 도약 호(Round 24): 선형 이동 위에 포물선 — 걷기가 아니라 뛰어드는 것으로
      if (cast && w.tick + alpha <= cast.chargeUntil) { const total = Math.max(1, cast.chargeUntil - (cast.landTick - secToTicks(R.deputy.skills[cast.skill].windupSec, 1)) + 0), frac = Math.min(1, Math.max(0, 1 - (cast.chargeUntil - (w.tick + alpha)) / Math.max(1, secToTicks(R.deputy.skills[cast.skill].chargeSec ?? 0, 0)))); this.overlays.progress(700000 + u.id, this.stage.project(x, z, R.unitTypes[u.type].size[1] + 0.55), frac); void total; } else this.overlays.progress(700000 + u.id, null, 0);   // 기 모으기 게이지(머리 위 고리)
      if (w.cine && u.id === w.cine.id) { const cp = this.cinePos(w, u, alpha); x = cp[0]; z = cp[1]; cineLift = cp[2]; }   // 도약 중인 부관은 시작→착지 사이를 날아간다(끝나면 시뮬 좌표 = 착지 자리)
      const col = ut.monster === 'boss' ? BOSS : ut.monster === 'mob' ? MOB : u.team === 0 ? ALLY : ENEMY;
      const flash = Math.max(0, 1 - (w.tick - this.hitTick[u.id]) / FLASH_TICKS, fx ? fx.white(u.id) : 0);
      if (this.hidden.has(u.id)) {   // 다른 표현이 몸을 대신 그린다 — 그림자·발밑 고리는 그대로
        this.shadows.set(n, x, z, ut.radius * 2.2); this.units.set(n, x, z, 0, 0, 0, 0, 0, 0, 0, 1, 0); n++;
        if (u.role !== 'soldier') this.marks.place(this.marks.footRing(feet++, u.role === 'commander' ? 0xffd34d : u.role === 'deputy' ? 0xb48cff : u.team === 0 ? 0x5aa0ff : 0xff5050), x, z, ut.radius * 2.6);
        continue;
      }
      let hl = u.groggy > 0 ? 0.5 : 0;
      if (hiSet ? hiSet.has(u.id) : (hiTeam === u.team && (hiTeam === 1 || u.role === 'soldier') && (u.x - hiX) ** 2 + (u.z - hiZ) ** 2 <= hiR * hiR)) { hl = 1; this.highlighted++; }
      if (u.ordId >= 0 && u.ordId === this.recentOrder.id && this.clock < this.recentOrder.until) hl = 1;   // 방금 명령받은 병사
      if (hiSoft?.has(u.id)) hl = Math.max(hl, 0.25);   // 선택했지만 지금 반경 밖인 분대(Round 17): 옅은 강조·고리 없음 — «선택 유지·명령 불가»
      if (hiSquad >= 0 && u.squad === hiSquad && u.role === 'soldier') { hl = 1; this.highlighted++; }   // R 미리보기: 호위할 부대
      if (u.role === 'soldier' && u.squad === this.leadFlash.squad && this.clock < this.leadFlash.until) hl = 1;   // 통솔이 막 성립한 부대
      if (u.role === 'deputy' && u.team === 0) {   // 부관(전원 — 스파이크 r-multi): 방금 명령받았으면 강조 · 필드 고르기 중엔 전원 세게(고른 부관이 가장 밝게)
        if (this.clock < (this.recentDep.get(u.id) ?? 0)) hl = 1;
        if (fieldPick) hl = Math.max(hl, u.id === selDep?.id ? 1 : 0.75);
      }
      // 빌보드 «애니»(뼈대 없음): 걷기 통통·공격 예비동작 눌림 — 시뮬 시간 기준이라 정지 중엔 멈춘다
      const moving = u.state === 'move' || u.buffs.length > 0, bob = moving ? Math.abs(Math.sin((w.tick + u.id * 7) * 0.2)) * 0.07 : 0;
      // 공중(스매싱): 남은 틱으로 포물선 높이 — 시뮬 시간 기준(정지 중엔 공중에 멈춤)
      const air = u.airborne > 0 && u.airborneTotal > 0 ? Math.min(1, Math.max(0, 1 - (u.airborne + 1 - alpha) / u.airborneTotal)) : -1;
      let lift = (air >= 0 ? this.view.airborneHeight * 4 * air * (1 - air) : bob) + cineLift;
      const hp = this.hop.get(u.id); if (hp) { const a = ticksToSec(w.tick + alpha - hp.tick) / hp.sec; if (a >= 1 || a < 0 || u.airborne > 0) this.hop.delete(u.id); else lift += hp.h * 4 * a * (1 - a); }   // 시각 에어본 A: 포물선으로 들렸다 내려옴(좌표 불변)
      const strong = u.atkWind > 0 && !!strongStep(R, u);   // 강공격 예비동작: 더 크게 웅크림(자세로 읽히게) · 적은 붉게 빛남
      if (strong && u.team === 1 && !ux.strongTint) hl = Math.max(hl, 0.6);
      let squash = strong ? 0.8 : u.atkWind > 0 ? 0.9 : u.groggy > 0 || u.stun > 0 ? 0.85 : 1, tilt = 0;
      if (routed) { tilt = (u.team === 1 ? 1 : -1) * 0.3; squash = 0.94; }   // 패주: 등을 돌려 물러나는 기울임(무기는 안 그림 = 내려놓음)
      if (ut.projectile && u.atkWind > 0) { tilt = -u.facing * 0.2; squash = 0.95; }   // 궁수 장전: 활을 당기며 살짝 뒤로(Round 16)
      if (ut.caster) {   // 소서리스 캐스팅(Round 26·27): 머리 위 수평 막대(아이보리, 0 → 100%) + 지팡이를 든 채 살짝 뒤로 젖히며 떨림 — 시뮬 틱 기준(정지 중엔 멈춤)
        // 수평 아이보리 막대(Round 27) — 진행률은 시뮬 cast 틱
        if (u.cast > 0) { const total = Math.max(1, secToTicks(ut.caster.castSec, 1)), cf = Math.min(1, Math.max(0, 1 - (u.cast - alpha) / total)); squash = 0.97 + 0.03 * Math.sin(cf * 24); tilt = -u.facing * 0.12 * cf; if (ut.showBars) this.overlays.castBar(u.id, this.ultAt(R, u, x, z, 0.55, 0), cf, this.view.castBars[ut.caster.id ?? 'fireball']); }
        else if (ut.showBars) this.overlays.castBar(u.id, null, 0);   // 캐스팅 막대(DOM)는 기사급만 — 일반 소서리스 병사(Round 10)는 자세(젖힘·떨림)만(★10 DOM 수십 개 금지)
      }
      if (cast && w.tick + alpha <= cast.chargeUntil) { const cf = Math.min(1, Math.max(0, 1 - (cast.chargeUntil - (w.tick + alpha)) / Math.max(1, secToTicks(R.deputy.skills[cast.skill].chargeSec ?? 0, 0)))); squash = 0.86 + 0.06 * Math.sin(cf * 28); tilt = u.facing * 0.12 * cf; }   // 기 모으기: 웅크린 채 떨리고(사인) 점점 뒤로 젖힘 — 힘이 모이는 표현
      if (u.groggy > 0) { const gp = this.view.groggyPose, tg = ticksToSec(w.ticks.groggy - u.groggy + alpha); squash = gp.squash; tilt = gp.lean * Math.sin(tg * gp.wobbleHz * Math.PI * 2) + u.facing * 0.12; }   // 그로기(Round 13): 크기는 거의 그대로, «헤롱헤롱» 좌우 비틀거림(느린 사인) + 살짝 뒤로
      const jbT = this.jab.get(u.id); if (jbT !== undefined) { const a = ticksToSec(w.tick + alpha - jbT) / 0.18; if (a >= 1 || a < 0) this.jab.delete(u.id); else tilt += u.facing * 0.32 * Math.sin(a * Math.PI); }   // 근접 보조 공격(Round 28): 적 쪽으로 짧게 기울였다 돌아옴(단검 찌르기 · 마력 방출) — 좌표는 안 바뀜
      const kickT = this.parryKick.get(u.id); if (kickT !== undefined && u.groggy === 0) { const a = Math.min(1, Math.max(0, ticksToSec(w.tick + alpha - kickT) / 0.3)); const q = (1 - a) * (1 - a); tilt = u.facing * 0.9 * q; squash = Math.min(squash, 1 - 0.15 * q); }   // 패링·집중 타격 당함: 상체가 확 젖혔다가 0.3초에 복귀
      if (u.shield > 0) this.marks.place(this.marks.footRing(feet++, 0x8ff0ff), x, z, ut.radius * 3.0);   // 보호막(Round 6 베리어): 하늘색 발밑 고리 — 남아 있는 동안 유지, 깨지거나 만료되면 사라짐
      { // 보호막 구(Round 10 A-3): 시뮬 u.shield 가 있을 때만 — 부여 뒤 0.25초 팽창(1.35 → 1) · 흡수 번쩍 0.1초 · 소진 = 밝게 터지며 0.15초 수축 · 만료 = 0.3초 조용히 수축. 정지·리플레이 = 시뮬 틱 기준이라 함께 멈춘다
        const f = this.shieldFx.get(u.id); const T = w.tick + alpha;
        if (u.shield > 0) {
          const since = f ? T - f.on : 99, grow = since < 15 ? 1 + 0.35 * (1 - since / 15) : 1, fl = f && T - f.flash < 6 ? 1 + 0.6 * (1 - (T - f.flash) / 6) : 1;
          this.shields?.put(x, ut.size[1] * 0.52 + lift, z, Math.max(ut.size[0] * 0.78, ut.size[1] * 0.5), ut.size[1] * 0.64, grow, fl);   // 타원 셸: 가로 = 몸 폭보다 조금 넓게, 세로 = 머리까지(Round 11)
        } else if (f && f.end >= 0) {
          const k = (T - f.end) / (f.broken ? 9 : 18);
          if (k < 1) this.shields?.put(x, ut.size[1] * 0.52 + lift, z, Math.max(ut.size[0] * 0.78, ut.size[1] * 0.5), ut.size[1] * 0.64, f.broken ? 1 + 0.5 * k : 1 - 0.6 * k, f.broken ? 1.5 * (1 - k) : 0.8 * (1 - k)); else this.shieldFx.delete(u.id);
        }
        const cf = this.castFx.get(u.id); if (cf) { const a = (T - cf.tick) / 30; if (a >= 1 || a < 0) this.castFx.delete(u.id); else { const s = Math.sin(a * Math.PI); tilt += -u.facing * 0.28 * s; squash = Math.max(squash, 1 + 0.06 * s); lift += 0.12 * s; } }   // 시전 자세(Round 10 A-2): 목표 반대쪽으로 상체를 젖히며 지팡이를 들어 올림(0.5초)
      }
      if (fx) tilt += fx.lean(u.id);
      if (hl >= 1 && u.role === 'soldier' && ux.selectStyle !== 'tint') this.selRings?.put(x, z, ut.radius * 3.4);   // 선택 병사 발밑 고리
      if (hl >= 1 && u.role === 'soldier' && ux.selectStyle === 'ring') hl = 0.35;   // 고리만: 몸 색은 살짝만
      let cr = col[0], cg = col[1], cb = col[2], dim = 1;
      if (flankIds?.has(u.id)) { cr = 1.0; cg = 0.58; cb = 0.22; }   // 우회 중인 적 분대(정지 중): 주황 — 적 빨강·강공격 붉은 강조와 구별(Round 21 B)
      if (strong && u.team === 1 && ux.strongTint) { const sst = strongStep(R, u)!; if (sst.unblockable) { cr = 1.0; cg = 0.2; cb = 0.15; } else { const t = HEAVY_TONE[this.view.danger.heavyTone].rgb; cr = t[0]; cg = t[1]; cb = t[2]; } }   // 적 강공격 준비 몸체 강조: 방어 가능 = 밝은 색감(튜닝) · 방어불가 = 붉게(제제 지시 2026-10-13)
      if (this.dimK > 0.01) {   // 받는 쪽(강조 1)·고른 부관·찍으면 될 대상·지휘관·강공격 중인 적은 원색, 나머지는 어둡게(셰이더 iDim — 피부·테두리까지)
        const keep = (w.cine ? (u.id === w.cine.id || u.id === w.cine.target) : false) || !!flankIds?.has(u.id) || hl >= 1 || !!hiSoft?.has(u.id) || u.id === w.commanderId || (depMode && u.id === selDep?.id) || (previewSquad >= 0 && u.squad === previewSquad && u.role === 'soldier') || (previewAttack?.kind === 'attack' && previewAttack.target === u.id) || (strong && u.team === 1);
        if (!keep) dim = 1 - (1 - ux.dimOthers) * this.dimK;
      }
      this.units.set(n, x, z, ut.size[0] * (2 - squash), ut.size[1] * squash, cr, cg, cb, flash, (wpOn && ut.weapon && ut.shape === 'knight' ? SHAPES.knightBare : SHAPES[ut.shape as ShapeName] ?? 0), u.facing, hl, lift, dim, tilt);
      this.shadows.set(n, x, z, ut.radius * 2.2 * (1 - 0.4 * Math.min(1, lift / Math.max(0.01, this.view.airborneHeight))));
      n++;
      if (wpOn && ut.weapon && u.role !== 'soldier' && !routed) this.drawWeapon(w, u, x, z, lift, realDt, alpha);   // 3D 검·방패는 기사급만 — 일반 창병(Round 11)은 빌보드 그림의 창 + 찌르기 기울임
      if (u.role !== 'soldier') this.marks.place(this.marks.footRing(feet++, u.role === 'commander' ? 0xffd34d : u.role === 'deputy' ? 0xb48cff : u.team === 0 ? 0x5aa0ff : 0xff5050), x, z, ut.radius * 2.6);   // 색 사전: 금 = 지휘관 명령 · 보라 = 내 기사 · 빨강 = 적
    }
    for (let i = feet; i < this.marks.feet.length; i++) this.marks.feet[i].visible = false;
    this.weapons?.end(); this.selRings?.end(); this.shields?.commit();
    // 전선 상태(ux.frontline): 줄마다 아군 맨 앞(x 최대)과 적 맨 앞(x 최소)의 가운데 = 접점. 2초 전과 비교해 밀어냄/유지/밀림(화면 전용 판정, 가정 0.6)
    if (ux.frontline !== 'none') {
      for (const lane of [1, -1]) {
        let ax = -Infinity, ex = Infinity, an = 0, en = 0;
        for (const u of w.units) { if (u.state === 'dead' || u.role !== 'soldier') continue; if ((u.homeZ >= 0 ? 1 : -1) !== lane) continue; if (u.team === 0) { an++; if (u.x > ax) ax = u.x; } else { en++; if (u.x < ex) ex = u.x; } }
        const key = lane, hist = this.frontHist.get(key) ?? []; const mid = an && en ? (ax + ex) / 2 : NaN;
        if (w.tick % 6 === 0 && Number.isFinite(mid)) { hist.push(mid); if (hist.length > 20) hist.shift(); this.frontHist.set(key, hist); }
        const past = hist.length >= 20 ? hist[0] : NaN, delta = Number.isFinite(mid) && Number.isFinite(past) ? mid - past : 0;
        const state = !an || !en ? null : delta > 0.6 ? 'push' : delta < -0.6 ? 'lose' : 'hold';
        const where = lane > 0 ? 'top' : 'bottom', label = lane > 0 ? '위 전선' : '아래 전선';
        const warn = ux.laneWarnRatio, cmp = !an || !en ? '' : en >= an * warn ? 'danger' : an >= en * warn ? 'adv' : '';   // 병력 비교(화면 전용 판정, 2026-10-17 가독성): 적이 1.25배 이상이면 열세
        if (ux.frontline === 'edge') this.overlays.front(where, state, state ? `${label} ${cmp === 'danger' ? '⚠ 열세' : cmp === 'adv' ? '우세' : ''} ${an}:${en} · ${state === 'push' ? '▶ 밀어냄' : state === 'lose' ? '◀ 밀림' : '— 유지'}` : '', cmp);
        else { this.overlays.front(where, null); if (state) { const z = lane * R.battle.laneZ; this.links?.put(mid, z - 3.2, mid, z + 3.2, state === 'push' ? 0x9ff0a0 : state === 'lose' ? 0xff7a66 : 0xdddddd, 0.35, 0.14); } }
      }
    } else { this.overlays.front('top', null); this.overlays.front('bottom', null); }
    this.beams = this.beams.filter(b => this.clock < b.until); for (const b of this.beams) this.links?.put(b.x0, b.z0, b.x1, b.z1, b.color, 0.9, 0.1);   // 마력 방출 섬광(Round 28, 실제 시간 0.12초)
    this.links?.end();
    // 부관 임무 글자(ux.depMission) — 부관마다. 화면 밖 가장자리 표시는 HUD 의 부관 고르기 UI(DeputyPicker.edge)가 그린다(ux.edgeMarker 로 끔)
    for (const dep of deps) { if (ux.depMission && dep.state !== 'dead' && dep.cmd !== 0) this.overlays.tag(dep.id, this.stage.project(dep.x, dep.z, R.unitTypes[dep.type].size[1] + 0.2), deputyStatus(w, dep).text, dep.lead >= 0 ? 'lead' : 'dep'); else this.overlays.tag(dep.id, null, '', ''); }
    this.units.commit(n); this.shadows.commit(n);
    // ④-2 화살: 쏜 자리 → 조준점(유도 없음), 곡사는 높게. 진행도는 시뮬 틱(+보간). 빗나간 화살은 땅에 박혀 있다가 사라진다(최대 100개).
    // 높이는 카메라 화면 위쪽으로 더하고 화살마다 «화면에서 뒤로 안 가는 높이»로 자른다(제제 피드백 4 «바람 없는 전장» — arrows.ts screenLiftCap).
    if (this.arrows) {
      this.arrows.scale = this.view.arrowScale; this.arrows.begin();
      const v = this.view, o = this.liftSettings(), [ly, lz] = liftDir(o.screenLift, o.pitchDeg);
      const key = `${o.screenLift}|${o.liftMul}|${o.noBack}|${o.pitchDeg}|${o.h0}`; if (key !== this.liftKey) { this.liftKey = key; this.lift.clear(); }
      const sh = v.arrowShadow ? this.arrowShadows : null; sh?.begin(v.arrowShadowOpacity);
      for (const p of w.projectiles) {
        if (p.kind === 'fireball') continue;   // 파이어볼은 아래 Fireballs 가 그린다
        const prog = (w.tick + alpha - p.launchTick) / Math.max(1, p.arriveTick - p.launchTick);
        const len = Math.sqrt((p.tx - p.x0) * (p.tx - p.x0) + (p.tz - p.z0) * (p.tz - p.z0));
        const base = (p.lob ? v.arrowArcLob : v.arrowArcDirect) * Math.min(1, len / 5), arc = this.arrowArc(p.id, p.x0, p.z0, p.tx, p.tz, base, o);
        this.arrows.flying(p.x0, p.z0, p.tx, p.tz, prog, arc, v.arrowHeight, ly, lz);
        if (sh) {   // 땅 그림자: 화살의 땅 위 자리 — 땅 가까이선 화살과 같은 길이, 높을수록 작게
          const t = Math.min(1, Math.max(0, prog)), H = v.arrowHeight * (1 - t) + ARROW_END_Y * t + arc * 4 * t * (1 - t);
          const L = ARROW_LEN * v.arrowScale * v.arrowShadowSize / (1 + v.arrowShadowShrink * H);
          sh.put(p.x0 + (p.tx - p.x0) * t, p.z0 + (p.tz - p.z0) * t, p.tx - p.x0, p.tz - p.z0, L, L * v.arrowShadowWidthRatio);
        }
      }
      if (this.arrowShadows) { if (!sh) this.arrowShadows.begin(v.arrowShadowOpacity); this.arrowShadows.commit(); }
      if (this.lift.size > w.projectiles.length + 64) {   // 놓친 착탄(되감기 등)으로 남은 칸 정리
        const live = new Set(w.projectiles.map(p => p.id)); for (const id of this.lift.keys()) if (!live.has(id)) this.lift.delete(id);
      }
      this.arrows.drawStuck(w.tick, secToTicks(this.view.stuckArrowSec));
      this.arrows.commit();
    }
    // ④-3 파이어볼(Round 26): 낮은 곡선 비행(진행도 = 시뮬 틱 + 보간) · 착탄 경고 원 = 발사 순간부터 착탄까지(바깥 = 피해 범위 고정 · 안쪽 채움 = 진행률, 적 빨강 · 아군 파랑 — 판정은 같다)
    if (this.fireballs) {
      this.fireballs.begin(); const F = this.view.fireball;
      for (const p of w.projectiles) if (p.kind === 'fireball') this.fireballs.flying(p.x0, p.z0, p.tx, p.tz, (w.tick + alpha - p.launchTick) / Math.max(1, p.arriveTick - p.launchTick), F.h0, F.arc, p.team, F.size * Math.max(0.5, w.rules.unitTypes[w.units[p.src].type].caster?.radius ?? 1) * (w.units[p.src].role === 'soldier' ? F.soldierScale : 1));   // 불덩이 크기 = 캐스터 반경 비례 × 병사 배율(Round 11: 기사 파이어볼과 확실히 구별)
      this.fireballs.commit();
    }
    if (this.warnings) {
      this.warnings.begin();
      for (const p of w.projectiles) if (p.area) this.warnings.put(p.tx, p.tz, p.area, (w.tick + alpha - p.launchTick) / Math.max(1, p.arriveTick - p.launchTick), p.team === 1 ? 0xff4a3a : 0x5aa0ff, p.team === 1 ? 1 : 0.75);
      // 적 검·방패 기사 스매싱 2단계(Round 21 C): 고정 조준점의 실제 착탄 반경(파이어볼 경고 원과 같은 그림 — 색은 같은 적 빨강)
      for (const e of w.enemyUlts) { if (ultPhase(w, e) === 1) continue; const sk = R.deputy.skills[e.skill]; if ((sk.effect ?? 'areaDamage') !== 'areaDamage') continue; const p2 = Math.min(1, Math.max(0, (w.tick + alpha - e.phase2Tick) / Math.max(1, e.goTick - e.phase2Tick))); this.warnings.put(e.x, e.z, sk.radius, p2, this.ultHex(w.units[e.id].team, 0xff4a3a), 1); this.ultWarnCount++; }
      this.warnings.end();
    }
    // 아레나 필살기 예고 바닥 표식(검토 반영 2026-11-02 — 지시서 3-6 · 경험 대장 J-1 «기대감»): 1단계 = 조준점 둘레 점선(시간만큼 조각이 하나씩 켜지는 시계 — 글 없이 남은 시간) ·
    // 2단계 = 착탄 원(위 Warnings) 바깥의 얇은 고리(파이어볼 경고 원과 다른 «겹 원») · 시전자 발밑 고리 — 색 = 팀(아군 파랑 · 적 빨강). 관통 돌진은 종점에. 시뮬 틱 기준(정지 중 멈춤 ★6)
    if (this.ultMarks) {
      const UM = this.ultMarks, K = this.view.arena.ultMark; UM.begin(); this.ultMarkCount = 0;
      if (this.arenaMode) for (const e of w.enemyUlts) {
        const u = w.units[e.id]; if (u.state === 'dead') continue;
        const sk = R.deputy.skills[e.skill], col = this.ultHex(u.team, 0xff4a3a), now = w.tick + alpha, ph1 = ultPhase(w, e) === 1;
        const p1 = Math.min(1, Math.max(0, (now - e.startTick) / Math.max(1, e.phase2Tick - e.startTick)));
        const path = (sk.effect ?? 'areaDamage') === 'pathStrike', de = path ? dashEnd(w, u, sk, e.x, e.z) : null;
        const cx = de ? de.x : e.x, cz = de ? de.z : e.z, r = de ? sk.endRadius ?? sk.radius : sk.radius;
        const spin = ticksToSec(Math.max(0, now - e.startTick)) * K.spin;
        if (ph1) UM.dashRing(cx, cz, r, K.dashes, Math.ceil(p1 * K.dashes), K.dashArc, K.thick, spin, col);
        else UM.halo(cx, cz, r * 2 * K.halo, col);
        UM.ring(u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha, K.foot, col);
        this.ultSeen[u.team] = '#' + col.toString(16).padStart(6, '0'); this.ultMarkCount++;
      }
      UM.end();
    }
    // ⑤ DOM: 중요 유닛 머리 막대 · 피해 숫자(시뮬 시간) · HUD
    for (const u of w.units) if (R.unitTypes[u.type].showBars) this.headBar(s, u, alpha);
    for (const id of this.warnIds) if (!strongStep(R, w.units[id])) { this.overlays.dropBubble(id, 'warn'); this.warnIds.delete(id); }   // 강공격이 끝났거나 취소됨(그로기·경직·공중) → «!» 내림
    if (DP) for (const dep of deps) {   // 통솔 준비 원형 진행도(부관 머리 위, 부관마다) — 시뮬 틱 기준(정지 중엔 멈춤)
      const full = secToTicks(DP.leadSec, 1), on = dep.state !== 'dead' && dep.cmd === 3 && dep.lead < 0 && dep.leadT > 0;
      this.overlays.progress(dep.id, on ? this.stage.project(dep.x, dep.z, R.unitTypes[dep.type].size[1] + 0.9) : null, dep.leadT / full);
    }
    this.overlays.update(w.tick, id => { const u = w.units[id]; if (!u || u.state === 'dead') return null; return this.headAt(u.x, u.z, R.unitTypes[u.type].size[1] + 0.35 + (strongStep(R, u) ? 0.45 : 0)); });
    // 아레나(화면 지시서 3-13): 무쌍 HUD·분대 칩·부관 고르기·집중 공격 안내·군세 말풍선이 없다 — 아레나 HUD 는 게임 층(arenaApp)이 따로 갱신
    const hud = this.hud;
    if (!hud || this.arenaMode) return;
    // 부관 고르기 UI(스파이크 r-multi)에 화면 좌표를 넘긴다 — 머리 위(보간) · 지휘관 몸 가운데(바퀴 중심) · 화면 크기. UI 는 three.js 를 모른다(Overlays 와 같은 방식)
    const headAt = (u: Unit) => this.stage.project(u.px + (u.x - u.px) * alpha, u.pz + (u.z - u.pz) * alpha, R.unitTypes[u.type].size[1] + 0.35);
    const fc = s.focusCandidate();
    const sqOn = aiming && w.tactic.mode === 'tactic' && s.squadMode(), sqViews = sqOn ? s.squadViews() : [];
    const squads = sqOn ? { views: sqViews, sel: s.selSquads, pick: s.squadPick(), radius: R.orders!.squad!.radius, locate: (si: number) => { const v = sqViews.find(q => q.id === si); return v ? this.stage.project(v.cx, v.cz, 1.1) : null; } } : undefined;   // 분대 칩(Round 17): Q 정지 중에만
    if (R.strength?.enabled) {   // 전황 단계 변화를 아군 기사 말풍선으로(제제 2026-10-30 «수석 기사처럼 말풍선이 인지하기 좋다») — 가운데 게이지는 막대·단계만
      const st = hud.strengthState.stage; if (this.lastStage !== null && this.lastStage !== st) { const by = deps.find(d => d.state !== 'dead') ?? c; this.sayLine(w, by, 'strength_stage', { line: STAGE_LINE[st] }); } this.lastStage = st;
    }
    hud.update(w, s.sel, { squads, depSel: s.depSel, ult: s.ultMode, mode: this.view.rSelectMode, locate: id => { const u = w.units[id]; return u && u.state !== 'dead' ? headAt(u) : null; }, vw: this.stage.width, vh: this.stage.height, commanderAt: this.stage.project(cx, cz, R.unitTypes[c.type].size[1] * 0.5), focus: fc ? { target: fc.target.id, d: fc.d } : null });
    if (this.focusTagId >= 0 && (!fc || fc.target.id !== this.focusTagId)) { this.overlays.tag(this.focusTagId, null, '', 'focus'); this.focusTagId = -1; }   // 대상이 바뀌거나 없어지면 안내 내림
    if (fc) { const t = fc.target; this.focusTagId = t.id; this.overlays.tag(t.id, this.stage.project(t.x, t.z, R.unitTypes[t.type].size[1] + 0.75), '[E] 강타', 'focus'); }   // 낱말: 강타(그로기 적을 치기) · 결정타(그 타격으로 격파) — 제제 Round 13   // 집중 공격 대상 안내(가능할 때만)
    // 화면 밖 부관 가장자리 표시 끄기(ux.edgeMarker)
    if (!ux.edgeMarker) hud.picker.edge.clear();
  }

  /** 시네마틱 중 부관의 화면 위치(x, z, 들림): 도약 단계 = 시작→착지 보간(앞으로 가며 포물선), 그 뒤 = 시뮬 좌표(착지 자리). 좌표는 시뮬이 정본 — 화면은 사이를 채울 뿐. */
  private cinePos(w: Session['world'], u: Unit, alpha: number): [number, number, number] {
    const c = w.cine!; if (c.phase !== 0 || c.id !== u.id) return [u.x, u.z, 0];
    const L = Math.max(1, secToTicks(w.rules.focus!.cinematic!.leapSec, 1)), p = Math.min(1, Math.max(0, (c.ticks + alpha) / L)), e = p < 0.5 ? 2 * p * p : 1 - 2 * (1 - p) * (1 - p);
    return [c.x0 + (c.lx - c.x0) * e, c.z0 + (c.lz - c.z0) * e, this.view.cine.leapHeight * 4 * p * (1 - p)];
  }

  /** 이동 후 시전 경로(Round 21): 부관 → 시전 위치를 0.6 간격 점으로(«예상 이동 방향» — 겹침·전열 때문에 실제 경로는 달라질 수 있다). ghosts(Dots) 재사용. */
  private approachPath(x0: number, z0: number, x1: number, z1: number): void {
    if (!this.ghosts) return; const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.floor(L / 0.6));
    for (let i = 1; i <= n; i++) { const t = i / (n + 1); this.ghosts.put(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, 0.22); }
    this.ghosts.put(x1, z1, 0.6);   // 시전 위치(큰 점)
  }

  /** 유닛 → 표시 이름·초상 도형·대사용 캐릭터 ID(실제 자료만: 부관 N · 적 기사 N(클래스가 검·방패가 아니면 그 클래스 이름, 예: 적 소서리스 1) · 아군/적 병사 · 지휘관 — 고유 이름 자료는 아직 없음). */
  private who(w: Session['world'], u: Unit): { name: string; shape: string; charId: string; cls?: string } {
    const ut = w.rules.unitTypes[u.type], cls = ut.cls ?? ut.weapon, clsName = cls ? w.rules.classes?.[cls]?.name : undefined;
    if (u.role === 'deputy') { const n = w.deputyIds.indexOf(u.id) + 1; return { name: `부관 ${n}`, shape: ut.shape, charId: `deputy${n}`, cls }; }
    // 아레나: 편성 명단의 이름(«검 기사» · «적 창 기사» — 화면 지시서 2절)
    if (this.arenaMode && u.disp >= 0) return { name: knightName(w, u), shape: ut.shape, charId: `${u.team === 1 ? 'enemy' : 'ally'}Knight${this.knightNo(w, u)}`, cls };
    if (u.role === 'knight') { const n = this.knightNo(w, u), kind = cls && cls !== 'swordShield' && clsName ? clsName : '기사'; return { name: `${u.team === 1 ? '적' : '아군'} ${kind} ${n}`, shape: ut.shape, charId: `${u.team === 1 ? 'enemy' : 'ally'}Knight${n}`, cls }; }
    if (u.role === 'commander') return { name: '지휘관', shape: ut.shape, charId: 'commander', cls };
    return { name: u.team === 0 ? (u.type === 'archer' ? '아군 궁수' : '아군 병사') : (u.type === 'archer' ? '적 궁수' : '적 병사'), shape: ut.shape, charId: `${u.team === 0 ? 'ally' : 'enemy'}_${u.type}`, cls };
  }
  /** NPC 대사 한 줄(Round 26 A-01): 데이터에서 고르고(캐릭터 → 클래스 → 공통, 반복 제한) 진영 카드에 띄운다. 대사가 없으면 아무 일도 없다. */
  private sayLine(w: Session['world'], u: Unit, event: string, vars?: Record<string, string>): void {
    if (!this.speech || !this.dialogue) return;
    const who = this.who(w, u), line = this.dialogue.pick(who.charId, who.cls, event, this.clock, u.team === 1, vars); if (!line) return;
    this.speech.say(u.team === 1 ? 1 : 0, who.name, who.shape, line.text, u.id, line.priority, line.holdSec);
  }
  private knightNo(w: Session['world'], u: Unit): number { return w.units.filter(o => o.team === u.team && o.role === 'knight' && o.type === u.type && o.id <= u.id).length; }   // 같은 종류 안 번호(적 기사 1·2 / 적 소서리스 1)

  /** windup 이벤트의 동작 데이터(표시 분기용 — 방어 가능/불가). */
  private windupStep(w: Session['world'], id: number, step: string) { const nm = w.rules.unitTypes[w.units[id].type].weapon; return nm ? w.rules.weapons?.[nm]?.steps[step] : undefined; }

  /** 기사 하나의 검·방패: 시뮬 attackPose()(동작 단계·타격 틱 — 정본)를 읽어 무기 자세로. 방향은 공격 중엔 노린 쪽(시뮬 aimX·Z), 아니면 표적·이동 쪽. */
  private drawWeapon(w: Session['world'], u: Unit, x: number, z: number, lift: number, _realDt: number, alpha: number): void {
    const R = w.rules, ut = R.unitTypes[u.type], wp = R.weapons?.[ut.weapon!]; if (!wp || !this.weapons) return;
    const now = w.tick + alpha, simDt = Math.max(0, Math.min(0.25, ticksToSec(now - (this.weaponT.get(u.id) ?? now)))); this.weaponT.set(u.id, now);   // 시뮬 시간(초) — 두 시계 규칙(★6): 전투 표현은 멈추면 같이 멈춤
    const look = ut.cls === 'lance' ? this.view.weaponLance : this.view.weapon;   // 클래스별 무기 모양(Round 13: 장창)
    const fz = this.freezeUntil.get(u.id); if (fz !== undefined) { if (this.clock < fz) { const keep = this.weaponLast.get(u.id); if (keep) { const trc = (look.handForward + look.swordLen) * look.scale + 0.1; this.weapons.put(x, z, this.weaponYaw.get(u.id) ?? 0, lift, u.team, { ...keep, trailOn: false }, look, trc, 0xffffff); return; } } else this.freezeUntil.delete(u.id); }   // 강타·결정타 정지감(화면만)
    let pose0 = attackPose(R, u, now);
    { const ck = u.role === 'deputy' ? w.deputyIds.indexOf(u.id) : -1, cst = ck >= 0 ? w.deputyCasts[ck] : null; if (cst && now <= cst.chargeUntil) { const cf = Math.min(1, Math.max(0, 1 - (cst.chargeUntil - now) / Math.max(1, secToTicks(R.deputy.skills[cst.skill].chargeSec ?? 0, 0)))), heavy = wp.seq[wp.seq.length - 1]; pose0 = { step: heavy, phase: 'prep', k: Math.min(1, cf * 1.2), swing: 0, startTick: 0, impactTick: 0 }; } }   // 기 모으기: 강공격 준비 자세로 무기를 천천히 들어 올린다(Round 24)
    if (w.cine && w.cine.id === u.id && w.cine.phase === 1) { const S = Math.max(1, secToTicks(R.focus!.cinematic!.strikeSec, 1)), q = Math.min(1, (w.cine.ticks + alpha) / S), heavy = wp.seq[wp.seq.length - 1]; pose0 = q < 0.75 ? { step: heavy, phase: 'prep', k: q / 0.75, swing: 0, startTick: 0, impactTick: 0 } : { step: heavy, phase: 'swing', k: 0, swing: 0.5 * (q - 0.75) / 0.25, startTick: 0, impactTick: 0 }; }   // 시네마틱 타격: 강공격 자세로 크게 들었다가 내려침(화면)
    const pose = pose0 && pose0.phase === 'recover' && this.view.weapon.easeOut ? { ...pose0, k: 1 - (1 - pose0.k) * (1 - pose0.k) } : pose0, st = pose ? wp.steps[pose.step] : undefined;   // 마지막 동작 감속(Round 13): 회복 단계를 빠르게 시작해 끝에서 느려지는 곡선(화면만 — 타격 틱·예고는 시뮬 그대로)
    let dx = 0, dz = 0;
    if (pose) { dx = u.aimX - u.x; dz = u.aimZ - u.z; }
    else if (u.target >= 0 && w.units[u.target]?.state !== 'dead') { const t = w.units[u.target]; dx = t.x - u.x; dz = t.z - u.z; }
    else { dx = u.x - u.px; dz = u.z - u.pz; }
    let yaw = this.weaponYaw.get(u.id) ?? (u.facing > 0 ? 0 : Math.PI);
    if (u.groggy > 0) yaw += 0.35 * Math.sin(ticksToSec(w.ticks.groggy - u.groggy + alpha) * this.view.groggyPose.wobbleHz * Math.PI * 2 + 1.3);   // 그로기: 무기도 흔들림
    if (dx * dx + dz * dz > 1e-8) { let d = Math.atan2(dz, dx) - yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); yaw += d * (1 - Math.exp(-(pose ? 30 : 8) * simDt)); }
    this.weaponYaw.set(u.id, yaw);
    const strong = !!st?.telegraph;
    let xf = weaponTransform({ phase: pose?.phase ?? 'rest', k: pose?.k ?? 0, swing: pose?.swing ?? 0, motion: st?.motion ?? null, strong }, look.arcMul);
    const last = this.weaponLast.get(u.id);
    if (!pose && last) {   // 예비동작이 끊김(그로기·경직·공중) 또는 끝남: 한 프레임에 튀지 않고 제자리로(시뮬 시간 약 0.15초)
      const k = 1 - Math.exp(-simDt / 0.05), b = (a: number, c: number) => a + (c - a) * k;
      xf = { ...xf, yaw: b(last.yaw, xf.yaw), raise: b(last.raise, xf.raise), twist: b(last.twist, xf.twist), shieldThrust: b(last.shieldThrust, xf.shieldThrust), shieldYaw: b(last.shieldYaw, xf.shieldYaw), trailOn: false };
    }
    const kickT = this.parryKick.get(u.id); if (kickT !== undefined) {   // 패링당함: 검이 뒤로 튕겼다가 0.3초(시뮬 시간) 동안 제자리로
      const a = Math.min(1, Math.max(0, ticksToSec(now - kickT) / 0.3)); if (a >= 1) this.parryKick.delete(u.id);
      else { const q = (1 - a) * (1 - a); xf = { ...xf, yaw: xf.yaw + 1.3 * q, raise: xf.raise + 0.9 * q, twist: xf.twist - 0.6 * q, trailOn: false }; }
    }
    this.weaponLast.set(u.id, xf);
    const tr = (u.team === 1 ? R.unitTypes.commander : R.unitTypes.soldier)?.radius ?? 0.3;
    const trailR = st && st.shape === 'cone' ? st.range + ut.radius + tr : (look.handForward + look.swordLen) * look.scale + 0.1;   // 강공격 자국 = 예고 부채꼴과 같은 반지름(판정 범위를 휩쓰는 모습)
    this.weapons.put(x, z, yaw, lift, u.team, xf, look, trailR, strong ? (u.team === 1 ? (st?.unblockable ? 0xff8a70 : HEAVY_TONE[this.view.danger.heavyTone].hex) : 0xd9c2ff) : 0xffffff);
  }

  /** 의미 이벤트 → 효과음. 지휘관 근처(화면 안) 소리만 크게, 먼 전투는 작게 — 대군 소음 정리. */
  private playSounds(s: Session): void {
    const snd = this.sound!, w = s.world, c = w.units[w.commanderId];
    // 아레나: 경기장 전체가 한 화면이라 거리와 무관하게 같은 크기(지휘관 «빈 자리» 기준 거리를 쓰지 않음)
    const near = (x: number, z: number) => { if (this.arenaMode) return 1; const d = Math.sqrt((x - c.x) * (x - c.x) + (z - c.z) * (z - c.z)); return d < 6 ? 1 : d < 14 ? 0.45 : 0.15; };
    for (const e of s.events) {
      switch (e.type) {
        case 'tacticMode': if (e.phase === 'aiming') snd.play('tacticIn'); else if (e.phase === 'none') snd.play('tacticOut'); break;
        case 'soldierOrder': snd.play('confirm'); break;
        case 'deputyOrder': snd.play('confirm'); break;
        case 'lead': snd.play('voiceOo'); break;
        case 'flankSpot': snd.play('shout'); break;
        case 'enemyUlt': { const u = w.units[e.id]; snd.play('warn', near(u.x, u.z)); break; }   // 적 필살기 예고 1단계(Round 21 C): 강공격 예고와 같은 «띵띵»
        case 'enemyUltPhase': snd.play('warn', 0.7 * near(e.x, e.z)); break;   // 2단계: 한 번 더(작게)
        case 'ultBreak': snd.play('heavyHit'); snd.play('groggy'); break;   // 시전 차단: 둔탁한 타격 + 그로기 음
        case 'ultLand': snd.play('smashLand', near(e.x, e.z)); break;   // 부관 보고와 동기화된 짧은 호령(Round 21 B — 절제: 1.2초 안 반복 없음·압축기 통과)
        case 'flank': if (e.phase === 'blocked') snd.play('select', 0.6); break;   // 저지 배너: 작은 확인음만(큰 경고음 금지)
        case 'windup': { const u = w.units[e.id]; if (u.team === 1) snd.play('warn', near(u.x, u.z)); break; }
        case 'parry': snd.play('parry'); break;
        case 'deputyLeap': snd.play('smashCast'); break;
        case 'focusHit': snd.play('heavyHit'); break;
        case 'tactic': { snd.play('confirm'); const v = w.rules.tactics.defs.find(d => d.id === e.tactic)?.voice; if (v) snd.play(v === 'wa' ? 'voiceWa' : v === 'u' ? 'voiceU' : 'voiceOo'); break; }
        case 'deputySkill': snd.play('confirm'); break;   // 접수 소리만(휘익은 도약 때)
        case 'deputyLand': snd.play('smashLand'); break;
        case 'deputyHeal': snd.play('heal'); break;
        case 'deputyShield': snd.play('barrier'); break;
        case 'castStart': { const u = w.units[e.id]; snd.play('castStart', near(u.x, u.z)); break; }
        case 'secStart': { const u = w.units[e.id]; if (e.kind === 'magicPulse') snd.play('castStart', 0.45 * near(u.x, u.z)); break; }   // 마력 방출 준비: 짧은 반짝임(약하게)
        case 'secHit': { if (!e.hit) break; const t = w.units[e.target]; if (t) snd.play('hit', near(t.x, t.z)); break; }
        case 'fireball': { const u = w.units[e.src]; snd.play('fireballShoot', near(u.x, u.z)); break; }
        case 'fireballLand': snd.play('fireballLand', near(e.x, e.z)); break;
        case 'shoot': { const u = w.units[e.src]; snd.play('shoot', near(u.x, u.z)); break; }
        case 'arrowLand': snd.play(e.hit >= 0 ? 'arrowHit' : 'arrowMiss', near(e.x, e.z)); break;
        case 'hit': { if (e.kind === 'deputy') break; const d = w.units[e.dst]; const big = w.rules.unitTypes[d.type].showBars || e.kind === 'tactic'; snd.play(big ? 'heavyHit' : 'hit', near(d.x, d.z), this.arenaMode ? this.fx?.hitPitch?.(e.dmg) ?? 1 : 1); break; }
        case 'groggy': { const d = w.units[e.id]; if (w.rules.unitTypes[d.type].showBars) snd.play('groggy'); break; }
        case 'dodge': snd.play('dodge'); break;
        case 'end': snd.play(e.result.outcome === 'win' ? 'win' : 'lose'); break;
      }
    }
  }

  private headBar(s: Session, u: Unit, alpha: number): void {
    const ut = s.world.rules.unitTypes[u.type];
    const x = u.px + (u.x - u.px) * alpha, z = u.pz + (u.z - u.pz) * alpha;
    const up = strongStep(s.world.rules, u) ? 0.45 : 0;   // 강공격 준비 중엔 치켜든 칼 위로(«!»·막대가 가려지지 않게)
    this.overlays.bar(u.id, u.state === 'dead' ? null : this.headAt(x, z, ut.size[1] + 0.15 + up), u.hp / ut.hp, u.posture / ut.posture, u.team === 1, u.shield / ut.hp);   // 보호막(Round 10 A-4): 체력과 분리된 하늘색 보조 막대(최대 체력 기준 비율, 100% 에서 자름)
  }
}

/** 예비동작 중인 동작이 강공격(telegraph)이면 그 동작, 아니면 null. */
/** 취소 사유 → 대사 사건 ID(Round 26 A-01: 문구는 src/data/dialogue.json). dead = 멘트 없음(브로드캐스트가 전달) · order 사유는 Round 24 뒤 발생하지 않음 · tooFar 는 접수 거부라 이벤트 없음. */
const CANCEL_EVENT: Record<string, string | undefined> = { replaced: 'order_replaced', blocked: 'approach_blocked', timeout: 'approach_timeout', groggy: 'casting_interrupted', order: undefined, tooFar: undefined, dead: undefined };

/** 대사 자리표시용 짧은 이름({target}): 지휘관 · 부관 · 기사(진영 접두어 없음 — 문구 쪽에서 «적 …» 을 붙인다). */
function shortName(w: Session['world'], u: Unit | undefined): string { if (!u) return '적'; if (u.role === 'commander') return '지휘관'; if (u.role === 'deputy') return '부관'; const cls = w.rules.unitTypes[u.type].cls, nm = cls ? w.rules.classes?.[cls]?.name : undefined; return u.role === 'knight' ? (cls && cls !== 'swordShield' && nm ? nm : '기사') : '병사'; }

/** 방어 가능한 강공격의 색감 후보(10절 가독성 시험 — 연구판 임시 기본값 ivory). hex = 부채꼴·무기 자국 · rgb = 몸체 강조(셰이더 색). */
const HEAVY_TONE = { white: { hex: 0xffffff, rgb: [1.0, 1.0, 1.0] }, ivory: { hex: 0xfff1c2, rgb: [1.0, 0.95, 0.72] }, yellow: { hex: 0xffe066, rgb: [1.0, 0.86, 0.35] } } as const;

export function strongStep(R: Session['world']['rules'], u: Unit) {
  if (u.state === 'dead' || u.atkWind <= 0 || u.atkStep < 0) return null;
  const name = R.unitTypes[u.type].weapon, wp = name ? R.weapons?.[name] : undefined; if (!wp) return null;
  const st = wp.steps[wp.seq[u.atkStep]]; return st?.telegraph ? st : null;
}

function clampTo(p: { x: number; z: number }, ox: number, oz: number, r: number): { x: number; z: number } {
  const dx = p.x - ox, dz = p.z - oz, d = Math.hypot(dx, dz); return d <= r || d < 1e-6 ? p : { x: ox + dx / d * r, z: oz + dz / d * r };
}
