// 정신 능력치 걸 자리(대담성 · 활동력 · 승부욕) — 순수 계산만(숫자 → 숫자 · 난수 없음 · 사칙과 sqrt 만).
// 정본(읽기만): Epos/Docs/20_시스템/정신-능력치-걸-자리-명세-한장.md — 1절(대담성 · 그대로) · 2′절(활동력 = 궁수의 사격 자리 옮김 · 둘째 판) · 3′-1절(승부욕 = 물러섬 문턱 · 둘째 판).
// 둘째 판(2026-11-28 — 제제 통 판정 2026-11-27 뒤): 옛 활동력(관여 반경 · 서두름 · 바닥 장치)과 옛 승부욕(밀릴 때 궁극기 머뭇거림)은 뺐다. 이번에 넣은 것은 «가장 싼 꼴 둘» —
//   spotMove(활동력 문턱 · 대담성 항만 켬 — 시야 · 지능 · 포지션 숙련 · 판단력은 20 = 정확으로 고정)와 retreatMul(기본 문턱에만).
// 옛 판과 같은 눈금(⚑ 명세 0′ 표): 대담성 = 20 · 승부욕 = 10 · 활동력 = 규칙 rules.spot 을 끄면(눈금 어디에도 «옛 판»이 없다).
// 명세 구현(src/sim/judge.ts)과 아레나 시뮬(systems/disposition.ts · systems/spot.ts)이 같은 함수를 부른다.
import type { MentalRule, Spot3Eye, Spot3Refresh, Spot3Rule, SpotRule } from './rules.ts';

/** 대담성 · 활동력(그리고 아직 안 쓰는 시야 · 지능 · 포지션 숙련 · 판단력)의 «정확 / 옛 판» 값. 기사 자료에 값이 없으면 이것으로 읽는다. */
export const MENTAL_FULL = 20;
/** 승부욕의 옛 판 값(⚑ 명세 0′ — 위로는 꺾이지 않음 · 아래로는 빨리 무너짐 → 가운데가 옛 판). 값이 없으면 이것으로 읽는다. */
export const TENACITY_MID = 10;

/** 대담성 ① 위험(0~1) = min(1, max(0, around − 1) ÷ crowdMax) · around = 표적 둘레 clusterRadius 안 적 수(그 적 자신 포함). */
export function riskOf(around: number, R: MentalRule['bold']): number {
  const v = (around - 1) / R.crowdMax; return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** 대담성 ② 깎을 점수(점수 눈금 100) = K × risk × (20 − 대담성)/20 · 0 아래는 0(대담성이 20을 넘어도 더해 주지 않는다). */
export function boldPenalty(risk: number, boldness: number, R: MentalRule['bold']): number {
  const v = R.K * risk * (MENTAL_FULL - boldness) / MENTAL_FULL; return v > 0 ? v : 0;
}

/** 사격 자리 ① 값(명세 2′-1 spotValue) V = wLane × lane × 포지션 숙련/20 + wCover × cover × (20 − 대담성)/20 − wDist × off.
 *  lane = 그 자리 → 표적 선이 트였나(1/0) · cover = 그 자리 → 가장 가까운 적 선 위에 아군이 있나(1/0) · off = 옆으로 옮길 거리. 이번 판 포지션 숙련 = 20(고정). */
export function spotValue(lane: number, cover: number, off: number, boldness: number, S: SpotRule, posSkill = MENTAL_FULL): number {
  return S.wLane * lane * posSkill / MENTAL_FULL + S.wCover * cover * (MENTAL_FULL - boldness) / MENTAL_FULL - S.wDist * off;
}
/** 사격 자리 ② 옮기나(명세 2′-1 spotMove — 활동력이 맡음): Vbest − Vhere > gate × (20 − 활동력)/20 + gate0. 활동력이 20을 넘어도 문턱은 gate0 아래로 안 내려간다. */
export function spotMove(vBest: number, vHere: number, activity: number, S: SpotRule): boolean {
  const a = activity > MENTAL_FULL ? MENTAL_FULL : activity;
  return vBest - vHere > S.gate * (MENTAL_FULL - a) / MENTAL_FULL + S.gate0;
}
/** 사격 자리 ③ 고친 뒤 다시 고르기 전에 쏠 화살 수(명세 2′-1 spotSettle — 판단력이 맡음) = floor(판단력 / settleStep). 이번 판 판단력 = 20(고정) → 2발. */
export function spotSettle(S: SpotRule, judgment = MENTAL_FULL): number { return Math.floor(judgment / S.settleStep); }

/** 셋째 판 ① 안전(명세 2″-2 spotSafe · 이번 차례 내다봄 0) = clamp((near − dDanger)/(dSafe − dDanger)) · near = 가장 가까운 적 근접까지 거리(없으면 Infinity → 1). */
export function spotSafe(near: number, dDanger: number, dSafe: number): number {
  if (!(near < Infinity)) return 1; const span = dSafe - dDanger; if (span <= 0) return near >= dSafe ? 1 : 0;
  const v = (near - dDanger) / span; return v < 0 ? 0 : v > 1 ? 1 : v;
}
/** 셋째 판 ② 진형(명세 2″-2 spotValue3 의 team): 기준점 없음(hasRef false) → 1 · back ≤ 0 → 0 · back < teamBack → back/teamBack · teamFar 까지 1 · 그 뒤 max(0, 1 − (back − teamFar)/2). */
export function spotTeam(back: number, hasRef: boolean, S3: Spot3Rule): number {
  if (!hasRef) return 1; if (back <= 0) return 0; if (back < S3.teamBack) return back / S3.teamBack; if (back <= S3.teamFar) return 1;
  const v = 1 - (back - S3.teamFar) / 2; return v > 0 ? v : 0;
}
/** 셋째 판 ③ 자리 값(명세 2″-2 spotValue3) V = (wLane × lane + wTeam × team) × 숙련/20 + wCover × cover × (20 − 대담성)/20 + wSafe × safe − wDist × off. */
export function spotValue3(lane: number, cover: number, safe: number, team: number, off: number, boldness: number, S: SpotRule, S3: Spot3Rule, posSkill = MENTAL_FULL): number {
  return (S.wLane * lane + S3.wTeam * team) * posSkill / MENTAL_FULL + S.wCover * cover * (MENTAL_FULL - boldness) / MENTAL_FULL + S3.wSafe * safe - S.wDist * off;
}

/** 셋째 판 차례 ②의 값 넷(gate3 · refreshMin · refreshMax · urgentCdSec)이 모두 있으면 그것 · 아니면 null(차례 ① 그대로). */
export function refreshOf(S3: Spot3Rule | undefined): Spot3Refresh | null {
  return S3 && S3.gate3 !== undefined && S3.refreshMin !== undefined && S3.refreshMax !== undefined && S3.urgentCdSec !== undefined
    ? { gate3: S3.gate3, refreshMin: S3.refreshMin, refreshMax: S3.refreshMax, urgentCdSec: S3.urgentCdSec } : null;
}
/** 셋째 판 차례 ② 다시 고르는 간격(명세 2″-2 spotRefresh — 활동력이 맡음 · 초) = refreshMin + (refreshMax − refreshMin) × (20 − 활동력)/19 → 20: 0.8 · 10: 3.54 · 3: 5.45 · 1: 6.0.
 *  ⚑ 눈금 밖은 끝값으로(20 넘음 = refreshMin · 1 아래 = refreshMax). 판단 차례(0.4초)에 맞춘 올림은 따로 하지 않는다 — 판단 차례에만 보므로 저절로 올림이 된다. */
export function spotRefresh(activity: number, R: Spot3Refresh): number {
  const a = activity > MENTAL_FULL ? MENTAL_FULL : activity < 1 ? 1 : activity;
  return R.refreshMin + (R.refreshMax - R.refreshMin) * (MENTAL_FULL - a) / (MENTAL_FULL - 1);
}
/** 셋째 판 차례 ② 옮기나(명세 2″-2 spotMove3): Vbest − Vhere > gate3 — 모두에게 같은 고정 문턱(활동력과 상관없음). */
export function spotMove3(vBest: number, vHere: number, R: Spot3Refresh): boolean { return vBest - vHere > R.gate3; }
/** 셋째 판 차례 ② 급한가(명세 2″-2 spotUrgent): 지금 자리의 가장 가까운 적 근접 거리(정확) ≤ 위험 거리이고 · 지난 급한 다시 고름에서 urgentCdSec 가 지났나(urgentAt = 다음에 할 수 있는 틱). */
export function spotUrgent(nearHere: number, dDanger: number, tick: number, urgentAt: number): boolean { return nearHere <= dDanger && tick >= urgentAt; }

/** 셋째 판 차례 ③의 값 셋(lookSec · eyeMin · eyeNear)이 모두 있으면 그것 · 아니면 null(지능 · 판단력 = 20 — 차례 ② 그대로). */
export function eyeOf(S3: Spot3Rule | undefined): Spot3Eye | null {
  return S3 && S3.lookSec !== undefined && S3.eyeMin !== undefined && S3.eyeNear !== undefined ? { lookSec: S3.lookSec, eyeMin: S3.eyeMin, eyeNear: S3.eyeNear } : null;
}
const unit20 = (v: number) => (v > MENTAL_FULL ? 1 : v < 0 ? 0 : v / MENTAL_FULL);
/** 셋째 판 ③ 지능 — 후보의 선 검사 폭 배율(명세 2′ · 2″-2 spotFacts3) = eyeMin + (1 − eyeMin) × 지능/20 · 지금 자리는 1(정확). */
export function eyeWidth(intellect: number, E: Spot3Eye): number { return E.eyeMin + (1 - E.eyeMin) * unit20(intellect); }
/** 셋째 판 ③ 지능 — 후보의 적 근접을 실제보다 멀게 읽는 거리(spotFacts3) = eyeNear × (1 − 지능/20) · 지금 자리는 0. */
export function eyeFar(intellect: number, E: Spot3Eye): number { return E.eyeNear * (1 - unit20(intellect)); }
/** 셋째 판 ③ 판단력 — 나를 표적으로 잡은 적 근접을 당겨 셈하는 거리(spotSafe 의 near′) = 그 적의 빠르기 × lookSec × 판단력/20 · 지금 자리는 0. */
export function lookPull(speed: number, judgment: number, E: Spot3Eye): number { return speed * E.lookSec * unit20(judgment); }

/** 승부욕 ① 물러섬 기본 문턱 배수(명세 3′-1 retreatMul) m = (20 − 승부욕)/10 → 20: 0 · 10: 1(옛 판) · 1: 1.9. */
export function retreatMul(tenacity: number): number { return (MENTAL_FULL - tenacity) / TENACITY_MID; }
/** 승부욕 ② 물러섬 문턱(명세 3′-1 retreatThreshold): 후퇴 거부면 0 · 아니면 max(0, (성향 문턱 ?? 기본) + 전술 가산 − 기본 × (1 − m)) — 기본 문턱에만 걸고 성향 가산은 남긴다. */
export function retreatThreshold(base: number, dispHp: number | undefined, tacticAdd: number, noRetreat: boolean, m: number): number {
  if (noRetreat) return 0;
  const v = (dispHp ?? base) + tacticAdd - base * (1 - m); return v > 0 ? v : 0;
}

// ── 판단력의 첫 판 — 위협 비켜섬(2026-11-28 · ⚑ 기준 한 장 «역할-기대-행동-위협-점수-한장» 3-1 ② ③ ⑤ · 3-4 이름) ──
/** ② 눈에 띔 sal = salAimed × (나를 노렸다) + salConcrete × (이미 구체화됨) → 기본 값(1 · 1)이면 0 · 1 · 2. */
export function threatSalience(aimedAtMe: boolean, concrete: boolean, T: { salAimed: number; salConcrete: number }): number {
  return (aimedAtMe ? T.salAimed : 0) + (concrete ? T.salConcrete : 0);
}
/** ③ 셈에 넣는 문턱(팀장 고침 2026-11-28): sal + 0.5 ≥ 2 × (1 − 판단력/20) → 15 이상 = 모두 · 5~14 = 하나만 갖춰도 · 4 이하 = 둘 다 갖춰야. 판단력은 0~20 으로 자른다. */
export function threatCounted(sal: number, judgment: number): boolean { return sal + 0.5 >= 2 * (1 - unit20(judgment)); }
/** ⑤ 피할 수 있나: 남은 시간 − 반응 ≥ 벗어날 거리 / 내 빠르기 — 아니면 비켜서지 않고 하던 일(«좋은 판단» = 헛걸음 안 함). */
export function canEscape(etaSec: number, react: number, dist: number, speed: number): boolean { return speed > 0 && etaSec - react >= dist / speed; }

// ── 막기를 스스로 고르는 첫 판(2026-11-30 · ⚑ «능력치-걸-자리-전수-한장» 4절 C2 방어술) ──
/** 방어술의 옛 판 값(⚑ 전수 한 장 7절 — 양쪽으로 갈리는 것 = 10 · 조작 기사의 막기 0.4 와 같은 배율). 값이 없으면 이것으로 읽는다. */
export const GUARD_ART_MID = 10;
/** C2 막았을 때 피해 배율 = dmgMul × (1 − artK × (방어술 − 10)/10) → 기본 값(0.4 · 0.5)이면 20 / 10 / 1 = 0.2 / 0.4 / 0.58. 방어술은 0~20 으로 자른다(배율이 0 아래 · 1 위로 안 감). */
export function blockMul(guardArt: number, B: { dmgMul: number; artK: number }): number {
  const a = guardArt > MENTAL_FULL ? MENTAL_FULL : guardArt < 0 ? 0 : guardArt;
  const v = B.dmgMul * (1 - B.artK * (a - GUARD_ART_MID) / GUARD_ART_MID); return v < 0 ? 0 : v > 1 ? 1 : v;
}

// ── 대시로 피하기의 첫 판(2026-11-30 · ⚑ «능력치-걸-자리-전수-한장» 4절 B4 민첩) ──
/** 민첩의 옛 판 값(⚑ 전수 한 장 7절 — 양쪽으로 갈리는 것 = 10). 값이 없으면 이것으로 읽는다. */
export const NIMBLE_MID = 10;
/** B4 대시 거리 배율 mul(민첩, k) = 1 + k × (민첩 − 10)/10 → k = 0.3 이면 20 / 10 / 3 / 1 = 1.3 / 1 / 0.79 / 0.73. 민첩은 0~20 으로 자른다. */
export function nimbleMul(nimble: number, k: number): number {
  const a = nimble > MENTAL_FULL ? MENTAL_FULL : nimble < 0 ? 0 : nimble;
  return 1 + k * (a - NIMBLE_MID) / NIMBLE_MID;
}

/** 패링 성공률(⚑ 항목 정의 3-41 · 팀장 식): 민첩 몫 × 방어술 몫. 민첩 몫 = 표 [민첩, 몫](오름차순)을 곧은 선으로 이음 · 끝 밖은 끝 값. 방어술 몫 = (방어술 − lo) / (hi − lo) 를 0~1 로 자름.
 *  표 [[3, 0.3], [10, 0.4], [20, 0.6]] · lo 8 · hi 20 → 방어술 20 · 민첩 20 / 10 / 3 = 0.6 / 0.4 / 0.3 · 방어술 10 · 민첩 10 ≈ 0.067 · 방어술 8 아래 = 0. */
export function parryRate(guardArt: number, nimble: number, P: { nimble: [number, number][]; artLo: number; artHi: number }): number {
  const T = P.nimble; let n = T[0][1];
  if (nimble >= T[T.length - 1][0]) n = T[T.length - 1][1];
  else for (let i = 1; i < T.length; i++) if (nimble <= T[i][0]) { const [x0, y0] = T[i - 1], [x1, y1] = T[i]; n = nimble <= x0 ? y0 : y0 + (y1 - y0) * (nimble - x0) / (x1 - x0); break; }
  const a = (guardArt - P.artLo) / (P.artHi - P.artLo);
  return n * (a < 0 ? 0 : a > 1 ? 1 : a);
}
