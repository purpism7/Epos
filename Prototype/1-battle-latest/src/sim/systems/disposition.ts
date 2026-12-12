// 성향 판단(v0 아레나) — 아레나 기사의 표적·의도(mode)를 정한다. updateTargets 앞에서 돌고, updateTargets 는 성향 있는 유닛(disp ≥ 0)을 건너뛴다.
// 볼트 정본(읽기만):
//   · C-Epos-성향및선호 §1 «성향 = 행동 정책(무엇을 더 자주 고르나)» — 능력치를 올리지 않는다. 여기서 바꾸는 것은 표적·자리·물러섬·필살기 쓰는 때뿐.
//   · D-Epos-전투AI-판단파이프라인 3단계 — 점수 = 게이트 곱(Π, 실격) × 선호 정규화 가중합(Σw·x/Σw). 성향은 축 가중치 w 에 곱하고(wMul) 더한다(wAdd) — BaseScore 안.
//     주기 = decisionSec 마다(유닛마다 엇갈림) · 틱 사이엔 «게이트만 재검사»(표적 생존) — 실격이면 바로 다시 판단 · 동점 = id 작은 쪽.
//   · D-Epos-전투AI-3단계-축목록초판 §3 — 정규화 반경 = 후보 수집 반경(후보 = 살아 있는 적 전부 → 반경 = 경기장 대각선).
//     표적 전환 = 가법 히스테리시스(새 점수 > 지금 점수 + margin) · «현재_표적_유지»(keep)는 배수를 받는 축 — 둘의 역할이 다르다:
//     성향의 «끈질김»(결투 keep ×2 등)은 keep 축 w 에만 곱하고 margin(진동 방지 장치)에는 곱하지 않는다(이중 적용 금지의 이 판 해석).
//   · D-전술시스템 — 팀 전술 공격형/방어형/유연형 · 전환 쿨 5~8초(→ 6초) · 판단 기준은 즉시 바뀌고 이동은 걸어서(순간이동 없음).
// 순수·결정론: Math.sqrt·사칙만 · 순회 = id 순 · 난수 안 씀.
import { threatEnd, tickThreat } from './threat.ts';
import { blockEnd, tickBlock } from './block.ts';
import { evadeEnd, tickEvade } from './evade.ts';
import type { Grid } from '../grid.ts';
import type { ArenaAxis, ArenaRule, AxisWeights, DeputySkillDef } from '../rules.ts';
import type { ArenaReason, Unit, World } from '../types.ts';
import { secToTicks } from '../time.ts';
import { arenaRule, attackRange, dispositionOf, missionOf, isRanged, teamTacticOf, tacticKeys, MODE_ENGAGE, MODE_GUARD, MODE_HOLD, MODE_REAR, MODE_RETREAT, MODE_NAMES, REASONS } from '../arena.ts';
import { ultOf } from './enemyUlt.ts';
import { dashEnd, dashOf, dashTargets } from './dash.ts';
import { countFoes } from './caster.ts';
import { MENTAL_FULL, TENACITY_MID, boldPenalty, retreatMul, retreatThreshold, riskOf } from '../mental.ts';
import { chooseSpot } from './spot.ts';

const AXES: readonly ArenaAxis[] = ['dist', 'hpLack', 'keep', 'cluster', 'depth', 'allyThreat', 'strength', 'fleeing', 'ranged', 'affinity'];
/** 축 → 이유 코드(가장 크게 기여한 축이 이유 — keep 은 «왜 골랐나»가 아니라 «계속»이라 이유로 안 씀). */
const AXIS_REASON: Record<ArenaAxis, ArenaReason> = { dist: 'nearest', hpLack: 'weakest', keep: 'nearest', cluster: 'cluster', depth: 'backline', allyThreat: 'protect', strength: 'duel', fleeing: 'fleeing', ranged: 'ranged', affinity: 'affinity' };

const dist = (ax: number, az: number, bx: number, bz: number) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** 살아 있는 상대 팀 아레나 기사(id 순). */
function enemiesOf(w: World, u: Unit): Unit[] {
  const out: Unit[] = [];
  for (const o of w.units) if (o.disp >= 0 && o.team !== u.team && o.state !== 'dead') out.push(o);
  return out;
}
function within(list: readonly Unit[], x: number, z: number, r: number): Unit[] { return list.filter(o => dist(o.x, o.z, x, z) <= r); }
/** 경기장 안으로 자르기 — 끝에서 arena.move.edgeMargin 만큼 안쪽(물러설 자리·엄호 자리·뒤에 설 자리). */
function clampField(w: World, x: number, z: number): [number, number] {
  const B = w.rules.battle, e = w.rules.arena!.move.edgeMargin, mx = B.halfW - e, mz = B.halfD - e;
  return [Math.max(-mx, Math.min(mx, x)), Math.max(-mz, Math.min(mz, z))];
}

/** 맞붙은 적인가(반격·물러섬의 위협 판정): 둘 중 한쪽의 근접 무기가 닿는 거리 = 근접 사거리(긴 쪽) + 두 반경 + slack 안.
 *  원거리 기사(캐스터·화살)의 사거리는 세지 않는다 — 멀리서 쏘는 적은 «맞붙은 적»이 아니다(쫓아가지 않게). */
export function engagedWith(w: World, u: Unit, e: Unit, slack: number): boolean {
  const ut = w.rules.unitTypes[u.type], et = w.rules.unitTypes[e.type];
  const reach = Math.max(isRanged(ut) ? 0 : ut.range, isRanged(et) ? 0 : et.range) + ut.radius + et.radius + slack;
  return dist(u.x, u.z, e.x, e.z) <= reach;
}

/** 이 유닛의 축 가중치 = 기본 × 성향 배수 + 성향 가산 + 팀 전술 가산(0 아래는 0). */
export function weightsOf(w: World, u: Unit): Record<ArenaAxis, number> {
  const A = w.rules.arena!, D = dispositionOf(w, u), T = teamTacticOf(w, u.team), M = missionOf(w, u), out = {} as Record<ArenaAxis, number>;
  const base: AxisWeights = A.axes.base, aff = A.affinity?.enabled ? A.affinity.w : 0;
  for (const k of AXES) { const v = ((base[k] ?? 0) + (k === 'affinity' ? aff : 0)) * (D?.wMul?.[k] ?? 1) + (D?.wAdd?.[k] ?? 0) + (M?.wAdd?.[k] ?? 0) + (T?.w?.[k] ?? 0); out[k] = v > 0 ? v : 0; }
  return out;
}

/** «약한 아군»(보호 우선의 보호 대상 · allyThreat 축의 기준): 체력 비율 × (원거리면 weakRangedMul) 가 가장 작은 살아 있는 아군(자기 제외 · 동점 id). 없으면 null. */
export function weakAlly(w: World, u: Unit): Unit | null {
  const A = w.rules.arena!; let best: Unit | null = null, bk = Infinity;
  for (const o of w.units) {
    if (o === u || o.disp < 0 || o.team !== u.team || o.state === 'dead') continue;
    const ut = w.rules.unitTypes[o.type], k = (o.hp / ut.hp) * (isRanged(ut) ? A.axes.weakRangedMul : 1);
    if (k < bk) { bk = k; best = o; }
  }
  return best;
}

/** 가장 앞 아군(후방 유지가 뒤에 설 기준): 적 쪽으로 가장 나간 살아 있는 아군 — 자기·뒤에 서는 중·물러서는 중인 아군은 빼서 둘이 서로 뒤로 물러나는 고리가 없게. */
export function frontAlly(w: World, u: Unit): Unit | null {
  const dir = u.team === 0 ? 1 : -1; let best: Unit | null = null, bx = -Infinity;
  for (const o of w.units) {
    if (o === u || o.disp < 0 || o.team !== u.team || o.state === 'dead' || o.mode === MODE_REAR || o.mode === MODE_RETREAT) continue;
    if (o.x * dir > bx) { bx = o.x * dir; best = o; }
  }
  return best;
}

/** 후방 유지(근접)가 설 자리: 가장 앞 아군보다 rearDist 뒤(자기 진영 쪽) · 없으면 앵커. */
export function rearPoint(w: World, u: Unit): [number, number] {
  const D = dispositionOf(w, u), F = frontAlly(w, u), dir = u.team === 0 ? 1 : -1;
  if (!F || !D) return [u.anchorX, u.anchorZ];
  return clampField(w, F.x - dir * (D.rearDist ?? 0), F.z);
}

/** 보호 우선이 설 자리: 보호 대상에서 «그 대상에게 가장 가까운 적» 쪽으로 guardDist(막아섬) — 원거리 보호자는 반대쪽(대상 뒤 곁). 대상이 없으면 제자리. */
export function guardPoint(w: World, u: Unit): [number, number] {
  const D = dispositionOf(w, u), W = u.guardOf >= 0 ? w.units[u.guardOf] : null;
  if (!W || W.state === 'dead' || !D) return [u.x, u.z];
  let e: Unit | null = null, bd = Infinity;
  for (const o of enemiesOf(w, u)) { const d = dist(o.x, o.z, W.x, W.z); if (d < bd) { bd = d; e = o; } }
  if (!e || bd < 1e-6) return [W.x, W.z];
  const s = (isRanged(w.rules.unitTypes[u.type]) ? -1 : 1) * (D.guardDist ?? 0);
  return clampField(w, W.x + (e.x - W.x) / bd * s, W.z + (e.z - W.z) / bd * s);
}

/** 진형 이동량(판단 명세 2-10 ② ⚑): 그 팀의 살아 있는 근접 기사(원거리가 아닌 · 자기 포함)가 처음 자리에서 옮겨 간 평균 · 근접이 없으면 살아 있는 팀원 전부의 평균. 순수 · id 순. */
export function formationShift(w: World, team: number): [number, number] {
  let dx = 0, dz = 0, n = 0, ax = 0, az = 0, an = 0;
  for (const o of w.units) {
    if (o.disp < 0 || o.team !== team || o.state === 'dead') continue;
    ax += o.x - o.anchorX; az += o.z - o.anchorZ; an++;
    if (!isRanged(w.rules.unitTypes[o.type])) { dx += o.x - o.anchorX; dz += o.z - o.anchorZ; n++; }
  }
  return n ? [dx / n, dz / n] : an ? [ax / an, az / an] : [0, 0];
}
/** 팀이 맞붙었나(판단 명세 2-10 ③ ⚑): 그 팀의 살아 있는 기사 누구든 살아 있는 적과 맞붙음(1-4 — 근접 사거리 긴 쪽 + 두 반경 + arena.counter.slack · 원거리 사거리는 안 셈). */
export function teamContact(w: World, team: number): boolean {
  const slack = w.rules.arena!.counter?.slack ?? 0;
  for (const u of w.units) {
    if (u.disp < 0 || u.team !== team || u.state === 'dead') continue;
    for (const e of w.units) if (e.disp >= 0 && e.team !== team && e.state !== 'dead' && engagedWith(w, u, e, slack)) return true;
  }
  return false;
}
/** 진형 안의 내 칸(판단 명세 2-10 ② + ③ ⚑) = 처음 자리 + 진형 이동량 · 팀이 맞붙지 않았으면 적 가운데(살아 있는 상대 기사 평균) 쪽으로 advanceStep 더 · 경기장 안으로 자름.
 *  shift · contact 는 팀마다 한 번 셈해 넘긴다(틱 시작 자리 — 같은 틱에 앞 번호가 움직인 것을 안 봄). */
export function slotOf(w: World, u: Unit, shift: readonly [number, number], contact: boolean, step: number): [number, number] {
  let x = u.anchorX + shift[0], z = u.anchorZ + shift[1];
  if (!contact) {
    let cx = 0, cz = 0, n = 0;
    for (const e of w.units) if (e.disp >= 0 && e.team !== u.team && e.state !== 'dead') { cx += e.x; cz += e.z; n++; }
    if (n) { cx /= n; cz /= n; const d = dist(x, z, cx, cz); if (d > 1e-9) { x += (cx - x) / d * step; z += (cz - z) / d * step; } }
  }
  return clampField(w, x, z);
}
/** 틱 시작에 모든 기사의 칸을 다시 셈(arena.formation 이 있을 때만 — 없으면 아무것도 안 함 = 옛 판). 먼저 두 팀의 이동량 · 맞붙음을 다 구한 뒤 칸을 쓴다(거울 판 공정성). */
export function updateSlots(w: World): void {
  const F = w.rules.arena?.formation; if (!F) return;
  const sh = [formationShift(w, 0), formationShift(w, 1)] as const, ct = [teamContact(w, 0), teamContact(w, 1)];
  for (const u of w.units) {
    if (u.disp < 0 || u.state === 'dead' || (u.team !== 0 && u.team !== 1)) continue;
    const [x, z] = slotOf(w, u, sh[u.team], ct[u.team], F.advanceStep); u.slotX = x; u.slotZ = z;
  }
}
/** 이웃 돕기(판단 명세 2-10 ④ ⚑): 팀이 맞붙었을 때 칸 둘레 helpRadius 안에서 «나 아닌 우리 편»과 맞붙은(1-4) 적 가운데 칸에 가장 가까운 하나(동점 = id 작은 쪽) · 없으면 null.
 *  «내 구역에 적이 없음»은 부르는 쪽(decide — 자리 지킴으로 설 참이었을 때만)이 본다. */
export function helpTarget(w: World, u: Unit, radius: number): Unit | null {
  if (!teamContact(w, u.team)) return null;
  const slack = w.rules.arena!.counter?.slack ?? 0, [sx, sz] = homeOf(w, u); let best: Unit | null = null, bd = Infinity;
  for (const e of enemiesOf(w, u)) {
    const d = dist(e.x, e.z, sx, sz); if (d > radius || d >= bd) continue;
    let eng = false; for (const a of w.units) if (a !== u && a.disp >= 0 && a.team === u.team && a.state !== 'dead' && engagedWith(w, a, e, slack)) { eng = true; break; }
    if (eng) { bd = d; best = e; }
  }
  return best;
}
/** 보호 우선의 곁 / 앞줄 상태 바꿈(판단 명세 2-11 ② guardState — 순수 · 0번 난수): prev 1 = 앞줄 · threat = 위협 반경 안에 적 · near = 위협 반경 + 떨림 막이 안에 적. 1 = 앞줄 · 0 = 곁. */
export function guardFront(prev: number, threat: boolean, near: boolean): number { return prev ? (threat ? 0 : 1) : (near ? 0 : 1); }

/** 칸(구역 가운데 · 자리 지킴의 갈 곳): arena.formation 이 있으면 진형 안의 칸 · 없으면 처음 자리(옛 판). */
export function homeOf(w: World, u: Unit): [number, number] { return w.rules.arena?.formation ? [u.slotX, u.slotZ] : [u.anchorX, u.anchorZ]; }

/** 물러설 자리(시작 때 한 번): 자기 진영 쪽으로 retreat.dist · 살아 있는 아군(물러서는 중 제외) 무리가 있으면 그 무리보다 behind 더 뒤 + 무리의 z(아군이 적과 나 사이에 오게). */
function retreatPoint(w: World, A: ArenaRule, u: Unit): [number, number] {
  const dir = u.team === 0 ? 1 : -1; let bx = u.x - dir * A.retreat.dist, bz = u.z, n = 0, cx = 0, cz = 0;
  for (const o of w.units) { if (o === u || o.disp < 0 || o.team !== u.team || o.state === 'dead' || o.mode === MODE_RETREAT) continue; n++; cx += o.x; cz += o.z; }
  if (n > 0) { cx /= n; cz /= n; const ax = cx - dir * A.retreat.behind; bx = dir > 0 ? Math.min(bx, ax) : Math.max(bx, ax); bz = cz; }
  return clampField(w, bx, bz);
}

/** 후방 유지 원거리(캐스터 등)의 거리 유지 = 기존 후퇴(combat.kite) 재사용, 거리만 성향 값(사거리 × kiteStartMul 안에 오면 사거리 × kiteStopMul 까지).
 *  물러서는 중이면 [0, 0](후퇴 안 함 — 물러섬이 이미 달림). 성향 값이 없으면 null(기본 kite 거리). tickKite 가 부른다. */
export function arenaKiteDist(w: World, u: Unit): [number, number] | null {
  if (u.disp < 0 || !arenaRule(w)) return null;
  if (u.mode === MODE_RETREAT) return [0, 0];
  const D = dispositionOf(w, u); if (!D || D.move !== 'rear' || D.kiteStartMul === undefined || D.kiteStopMul === undefined) return null;
  const ut = w.rules.unitTypes[u.type]; if (!isRanged(ut)) return null;
  const r = attackRange(ut); return [r * D.kiteStartMul, r * D.kiteStopMul];
}

/** 물러서는 중인가(fleeing 축 — 볼트 «표적_도주붕괴상태 = 확정 ⑨ 일시 회피 상태의 직독»): 지난 틱까지 시작된 물러섬이 이번 틱에도 이어지는가.
 *  mode 를 바로 읽지 않는 까닭: 같은 틱 안에서 번호가 앞인 유닛의 판단이 먼저 mode 를 바꾸므로 팀마다 다른 값을 보게 된다(거울 판 공정성). retreatUntil 만 보면 틱 안에서 안 바뀐다. */
function fleeingNow(w: World, A: ArenaRule, e: Unit): boolean { return e.retreatUntil > w.tick && e.retreatUntil - secToTicks(A.retreat.sec, 1) < w.tick; }

/** 결투 «강함» 축의 잣대: maxHp = 기사 종류의 최대 체력(다쳐도 안 바뀜 — 결투 상대를 «끝까지») · hp(옛) = 지금 체력. */
function strengthOf(w: World, e: Unit): number { return w.rules.arena!.axes.strengthBy === 'maxHp' ? w.rules.unitTypes[e.type].hp : e.hp; }

/** 표적 후보 하나의 축 값(0~1). ctx = 이번 판단의 공통 값(정규화 반경 R · 적 x 범위 · 적 «강함» 최댓값 · 약한 아군).
 *  R = 경기장 대각선(후보 = 살아 있는 적 전부일 때의 수집 반경). 게이트가 후보를 좁히는 갈래(라인 고수 · 근접 후방 유지 · 보호 우선의 위협 후보)에선
 *  후보가 R 보다 훨씬 가까워 거리 축이 압축된다 — 볼트 축 목록 §3-주 «정규화 반경 ≫ 후보 최대 거리 = 변별력만 약해짐(덜 심각)» 쪽으로 감수(검토 지적 2026-11-02 · 낮음). */
type Ctx = { R: number; enemies: Unit[]; minX: number; maxX: number; maxStr: number; weak: Unit | null };
function ctxOf(w: World, u: Unit, enemies: Unit[], weak: Unit | null): Ctx {
  const B = w.rules.battle, R = Math.sqrt(4 * B.halfW * B.halfW + 4 * B.halfD * B.halfD);
  let minX = Infinity, maxX = -Infinity, maxStr = 0;
  for (const e of enemies) { if (e.x < minX) minX = e.x; if (e.x > maxX) maxX = e.x; const s = strengthOf(w, e); if (s > maxStr) maxStr = s; }
  return { R, enemies, minX, maxX, maxStr, weak };
}
function axisValues(w: World, A: ArenaRule, u: Unit, e: Unit, c: Ctx): Record<ArenaAxis, number> {
  const cr = A.axes.clusterRadius; let n = 0;
  for (const o of c.enemies) if (dist(o.x, o.z, e.x, e.z) <= cr) n++;
  const span = Math.max(c.maxX - c.minX, A.axes.depthMinSpan);
  const ut = w.rules.unitTypes[u.type], et = w.rules.unitTypes[e.type], d = dist(u.x, u.z, e.x, e.z);
  return {
    dist: clamp01(1 - d / c.R),
    hpLack: clamp01(1 - e.hp / et.hp),
    keep: e.id === u.target ? 1 : 0,
    cluster: clamp01(n / A.axes.clusterMax),
    depth: clamp01(u.team === 0 ? (e.x - c.minX) / span : (c.maxX - e.x) / span),
    allyThreat: c.weak ? clamp01(1 - dist(e.x, e.z, c.weak.x, c.weak.z) / c.R) : 0,
    strength: c.maxStr > 0 ? clamp01(strengthOf(w, e) / c.maxStr) : 0,
    fleeing: fleeingNow(w, A, e) ? 1 : 0,
    ranged: isRanged(et) && d <= attackRange(ut) ? 1 : 0,
    affinity: affinityOf(w, u, e, d),
  };
}
/** 상성 축(명세 맞춤 2026-11-16 · 밸런스 기준 2-9 🔵 원칙): 교전권 안(맞붙음 · 원거리는 내 사거리 안)에서만 우위 adv / 열위 dis · 그 밖 = neutral(모든 후보가 같은 값 — 순서를 바꾸지 않음).
 *  세 변 같은 세기(adv·dis 한 쌍) · 값이 [dis, adv] 안이라 위·아래 한계가 있다. 꺼짐 = 0(가중치도 0 — 옛 판). */
function affinityOf(w: World, u: Unit, e: Unit, d: number): number {
  const F = w.rules.arena!.affinity; if (!F?.enabled) return 0;
  const ub = w.rules.unitTypes[u.type].branch, eb = w.rules.unitTypes[e.type].branch, ut = w.rules.unitTypes[u.type];
  const close = isRanged(ut) ? d <= attackRange(ut) : engagedWith(w, u, e, w.rules.arena!.counter?.slack ?? 0);
  if (!close || !ub || !eb) return F.neutral;
  return F.beats[ub] === eb ? F.adv : F.beats[eb] === ub ? F.dis : F.neutral;
}
function scoreOf(x: Record<ArenaAxis, number>, wt: Record<ArenaAxis, number>): number {
  let num = 0, den = 0;
  for (const k of AXES) if (wt[k] > 0) { num += wt[k] * x[k]; den += wt[k]; }
  return den > 0 ? num / den : 0;
}
/** 이유 코드 = «왜 가장 가까운 후보가 아닌가»: 가장 가까운 후보(거리 축 최대 · 동점 id)면 nearest, 아니면 그 후보보다 가중값이 가장 크게 앞선 축(거리·유지 제외)의 이유.
 *  (검토 반영 2026-11-02: 옛 «가중값이 가장 큰 축»은 거리 축이 늘 0.8 넘게 커서 뭉침·원거리 우선 같은 선택도 nearest 로 적혔다 — 화면의 «왜 이 표적인가»가 틀리게 읽힘.) */
function reasonVs(x: Record<ArenaAxis, number>, near: Record<ArenaAxis, number>, wt: Record<ArenaAxis, number>, isNear: boolean): ArenaReason {
  if (isNear) return 'nearest';
  let best: ArenaAxis | null = null, bv = 0;
  for (const k of AXES) { if (k === 'keep' || k === 'dist') continue; const v = wt[k] * (x[k] - near[k]); if (v > bv) { bv = v; best = k; } }
  return best ? AXIS_REASON[best] : 'nearest';
}

export type TargetScore = { id: number; score: number; reason: ArenaReason; x: Record<ArenaAxis, number> };
/** 후보 전부의 점수(id 순) — 판단과 시험·화면(«왜 이 표적인가»)이 같은 계산을 쓴다. cand 없음 = 살아 있는 적 전부. */
export function scoreTargets(w: World, u: Unit, cand?: readonly Unit[], weak: Unit | null = weakAlly(w, u)): TargetScore[] {
  const A = w.rules.arena!, enemies = enemiesOf(w, u), c = ctxOf(w, u, enemies, weak), wt = weightsOf(w, u);
  const rows = (cand ?? enemies).map(e => ({ id: e.id, x: axisValues(w, A, u, e, c) }));
  let near: (typeof rows)[number] | null = null;
  for (const r of rows) if (!near || r.x.dist > near.x.dist) near = r;
  const Bo = w.rules.bold && u.bold < MENTAL_FULL ? w.rules.bold : null;
  return rows.map(r => ({ id: r.id, score: Bo ? boldScore(w, A, u, w.units[r.id], enemies, scoreOf(r.x, wt), Bo) : scoreOf(r.x, wt), reason: reasonVs(r.x, near!.x, wt, r === near), x: r.x }));
}
/** 대담성(정신 능력치 2026-11-26 — 명세 «정신-능력치-걸-자리» 1절 · 자리 = 3단계 공격 점수의 «위험 깎음»): 표적 둘레 clusterRadius 안 적 수(자기 포함) → 위험 → 점수에서 뺌(0 아래는 0).
 *  맞붙은 적은 깎지 않는다(이미 붙어 있다 — 받아들일지 고를 일이 아님). 가중합 밖에서 빼는 까닭: 안에 넣으면 성향 가중치(Σw)에 따라 깎는 크기가 달라진다(성향이 능력치를 비트는 꼴).
 *  ⚑ 눈금: 시뮬 점수는 0~1 · 명세 K 는 눈금 100 → ÷ 100(skill.ts 의 «× 100» 과 같은 읽기). 스킬(액티브 아낌 · 궁극기 표적)도 이 점수를 그대로 쓴다(두 번 깎지 않음). */
function boldScore(w: World, A: ArenaRule, u: Unit, e: Unit, enemies: readonly Unit[], s: number, Bo: NonNullable<World['rules']['bold']>): number {
  if (engagedWith(w, u, e, A.counter?.slack ?? 0)) return s;
  let n = 0; for (const o of enemies) if (dist(o.x, o.z, e.x, e.z) <= A.axes.clusterRadius) n++;
  const v = s - boldPenalty(riskOf(n, Bo), u.bold, Bo) / 100; return v > 0 ? v : 0;
}

/** 표적 고르기: 점수 최대(동점 = id 작은 쪽) · 지금 표적이 후보 안에 살아 있으면 «새 점수 > 지금 점수 + margin» 일 때만 바꾼다.
 *  표적이 그대로면 이유도 지난번 것(축 이유일 때) — 같은 상대를 계속 치는데 «가장 가까운가»만 오락가락해 의도 말이 깜박이지 않게. */
function pickTarget(w: World, A: ArenaRule, u: Unit, cand: readonly Unit[], weak: Unit | null): { id: number; reason: ArenaReason } {
  const list = scoreTargets(w, u, cand, weak);
  let best: TargetScore | null = null, cur: TargetScore | null = null;
  for (const s of list) { if (!best || s.score > best.score) best = s; if (s.id === u.target) cur = s; }
  if (!best) return { id: -1, reason: 'nearest' };
  const pick = cur && best.id !== cur.id && best.score <= cur.score + A.margin ? cur : best;
  const prev = u.why >= 0 ? REASONS[u.why] : null;
  return { id: pick.id, reason: pick.id === u.target && prev && AXIS_REASONS.has(prev) ? prev : pick.reason };
}
/** 축에서 나오는 이유(표적을 그대로 둘 때 지난번 이유를 이어 쓰는 대상 — 지킴·엄호·물러섬·반격 같은 의도 이유는 빼고). */
const AXIS_REASONS: ReadonlySet<ArenaReason> = new Set(Object.values(AXIS_REASON));

/** 의도 적용 — 의도·표적·이유가 바뀔 때만 intent 이벤트(표현·기록 줄). */
function setIntent(w: World, u: Unit, mode: number, target: number, reason: ArenaReason): void {
  const why = REASONS.indexOf(reason), changed = mode !== u.mode || target !== u.target || why !== u.why;
  u.mode = mode; u.target = target; u.why = why;
  if (changed) w.events.push({ t: w.tick, type: 'intent', id: u.id, mode: MODE_NAMES[mode], target, reason });
}

function startRetreat(w: World, A: ArenaRule, u: Unit): void {
  const [x, z] = retreatPoint(w, A, u);
  u.retX = x; u.retZ = z; u.retreatUntil = w.tick + secToTicks(A.retreat.sec, 1);
  w.events.push({ t: w.tick, type: 'retreat', id: u.id, phase: 'start' });
  setIntent(w, u, MODE_RETREAT, -1, 'retreat');
}

/** 한 유닛 판단(파이프라인 1~3단계): ① 물러섬(성향 문턱 + 전술 가산 · 후퇴 거부는 안 함) ② 후보·게이트(성향의 움직임마다) ③ 점수·히스테리시스 → 의도. */
function decide(w: World, A: ArenaRule, u: Unit): void {
  const D = dispositionOf(w, u)!, T = teamTacticOf(w, u.team), ut = w.rules.unitTypes[u.type], enemies = enemiesOf(w, u);
  if (!enemies.length) { setIntent(w, u, MODE_ENGAGE, -1, 'nearest'); return; }
  const C = A.counter?.enabled ? A.counter : null;
  // ① 물러섬 — 체력 문턱 아래 + 위협(둘레 triggerDist 안의 적 · retreat.engaged 면 맞붙은 적도) + 쿨 끝.
  //    문턱 = 성향 retreatHp(없으면 retreat.baseHp — 스위치, 기본 0 = 위험 회피만) + 전술 가산 · 후퇴 거부는 0.
  //    맞붙은 적도 위협으로 보는 까닭(검토 반영 2026-11-02): 칼끼리 맞붙으면 중심 거리가 1.75(검)·2.25(창)라 1.5 안에 거의 안 들어와, 칼에 맞고 있는 위험 회피 기사가 물러서지 못했다.
  let thr = D.noRetreat ? 0 : (D.retreatHp ?? A.retreat.baseHp ?? 0) + (T?.retreatHpAdd ?? 0);
  // 승부욕(정신 능력치 둘째 판 2026-11-28 — 명세 3′-1 retreatMul ⚑): 기본 문턱에만 m = (20 − 승부욕)/10 을 건다(성향 가산 · 전술 가산은 남김 · 후퇴 거부는 0).
  //   승부욕 10(없음) = m 1 = 옛 판 그대로(이 줄을 건너뜀) · 18 = 기본 문턱의 0.2 만 · 3 = 1.7 배 → 높으면 피가 바닥이어도 붙어 있고 낮으면 일찍 빠진다.
  if (u.ten !== TENACITY_MID) thr = retreatThreshold(A.retreat.baseHp ?? 0, D.retreatHp, T?.retreatHpAdd ?? 0, !!D.noRetreat, retreatMul(u.ten));
  const threat = (e: Unit) => dist(e.x, e.z, u.x, u.z) <= A.retreat.triggerDist || (!!A.retreat.engaged && engagedWith(w, u, e, C?.slack ?? 0));
  if (thr > 0 && u.hp < ut.hp * thr && w.tick >= u.retreatCd && enemies.some(threat)) { startRetreat(w, A, u); return; }
  // ② 후보(게이트 Π — 밖의 적은 실격). 라인 고수·후방 유지(근접)의 «구역»은 쫓아가기에만 건다: 맞붙은 적(반격 대상)은 구역 밖이어도 남긴다(counter 스위치 —
  //    검토 반영: 볼트 C-Epos §1 «행동을 강제로 뒤집지 않는다» · 지시서 «앵커 둘레 2.0 안 적만 쫓고» — 막는 것은 쫓아가기뿐. 옛 게이트는 나를 때리는 적에게도 반격하지 않았다).
  const leash = T?.leashAdd ?? 0, ranged = isRanged(ut);
  const weak = weakAlly(w, u), guardW = D.move === 'guard' ? weak : null;
  const counter = (e: Unit) => !!C && engagedWith(w, u, e, C.slack), GH = A.formation?.guardHyst;
  let cand: Unit[] = enemies, mode = MODE_ENGAGE, forced: ArenaReason | null = null, zone: Unit[] | null = null;
  if (D.move === 'hold') {
    const r = Math.max(0, (D.anchorRadius ?? 0) + leash) + (ranged ? attackRange(ut) : 0);
    const [hx, hz] = homeOf(w, u); zone = within(enemies, hx, hz, r); cand = enemies.filter(e => zone!.includes(e) || counter(e));
    if (!cand.length) { mode = MODE_HOLD; forced = 'hold'; }
  } else if (D.move === 'rear' && !ranged) {
    zone = within(enemies, u.x, u.z, Math.max(0, (D.engageRadius ?? 0) + leash)); cand = enemies.filter(e => zone!.includes(e) || counter(e));
    if (!cand.length) { if (frontAlly(w, u)) { mode = MODE_REAR; forced = 'hold'; } else { cand = enemies; zone = null; } }
  } else if (guardW) {
    const tr = Math.max(0, (D.threatRadius ?? 0) + leash), th = within(enemies, guardW.x, guardW.z, tr);
    // 곁 / 앞줄(판단 명세 2-11 — arena.formation.guardHyst 가 있을 때만): 앞줄 → 곁 = 위협(tr 안의 적)이 생김 · 곁 → 앞줄 = tr + guardHyst 안에 적이 하나도 없음 · 사이는 지금 상태를 이어 감(떨림 막이).
    //   앞줄이면 성향 구역 없이 교전(후보 = 적 전부 · 축 가중은 보호 우선 그대로 · 이유 = 3-8 점수) — 임무 구역은 아래 ②-2 가 그대로 건다. 곁이면 옛 규칙 그대로.
    if (GH !== undefined) u.guardFront = guardFront(u.guardFront, th.length > 0, within(enemies, guardW.x, guardW.z, tr + GH).length > 0);
    if (!(GH !== undefined && u.guardFront)) { if (th.length) { cand = th; forced = 'protect'; } else { mode = MODE_GUARD; forced = 'guard'; } }   // 앞줄이면 cand = 적 전부 그대로
  } else if (GH !== undefined && D.move === 'guard') u.guardFront = 1;   // 지킬 아군이 없으면(혼자 남음) 앞줄
  // ②-2 임무 구역(명세 맞춤 2026-11-16 — 판단 명세 2-3 · 2-5 · 제제 답 ⑧-2 🔵 «성향은 임무 구역을 넘지 못한다»): 임무에 leash 가 있고 chase 가 false 면
  //      배치 자리 둘레(leash + 전술 leashAdd · 원거리는 + 사거리) 밖의 적은 후보가 아니다 — 맞붙은 적은 반격으로 남긴다. 남는 후보가 없으면 자리를 지킨다(hold). 성향 구역과 겹쳐(그리고) 건다.
  const M = missionOf(w, u);
  if (M && typeof M.leash === 'number' && M.chase === false && (mode === MODE_ENGAGE || mode === MODE_GUARD) && cand.length) {
    const r = Math.max(0, M.leash + leash) + (ranged ? attackRange(ut) : 0), [mx, mzz] = homeOf(w, u), mz = within(enemies, mx, mzz, r);
    cand = cand.filter(e => mz.includes(e) || counter(e)); zone = zone ? zone.filter(e => mz.includes(e)) : mz;
    if (!cand.length) { mode = MODE_HOLD; forced = 'hold'; }
  }
  // ②-3 이웃 돕기(판단 명세 2-10 ④ — arena.formation.helpRadius 가 있을 때만): 칸 둘레 구역(라인 고수 · 임무 구역)이 비어 자리 지킴으로 설 참이면, 옆 동료와 맞붙은 적 하나를 표적 후보로(이유 help).
  const HR = A.formation?.helpRadius;
  if (HR !== undefined && mode === MODE_HOLD && (D.move === 'hold' || (M && typeof M.leash === 'number' && M.chase === false))) {
    const h = helpTarget(w, u, HR); if (h) { cand = [h]; zone = []; mode = MODE_ENGAGE; forced = 'help'; }
  }
  // ③ 표적(지킴·뒤에 섬은 표적 없음 — 게이트 안에 적이 없다) · 구역 밖인데 맞붙어서 고른 표적의 이유 = 반격(counter)
  let target = -1, reason: ArenaReason = forced ?? 'nearest';
  if (mode === MODE_ENGAGE || mode === MODE_GUARD) {
    const p = pickTarget(w, A, u, cand, weak); target = p.id; if (!forced) reason = p.reason;
    if (zone && target >= 0 && !zone.includes(w.units[target]) && forced !== 'help') reason = 'counter';
  }
  const g = guardW ? guardW.id : -1;
  if (g !== u.guardOf) { u.guardOf = g; if (g >= 0) w.events.push({ t: w.tick, type: 'guard', id: u.id, ally: g }); }
  setIntent(w, u, mode, target, reason);
}

/** 틱마다(표적 찾기 전): 물러섬 끝 → 판단 주기가 됐거나 표적·보호 대상이 쓰러졌으면 판단. 필살기 예고·돌진 중·그로기·공중이면 미룬다. */
export function tickDisposition(w: World, grid: Grid): void {
  const A = arenaRule(w); if (!A) return;
  const period = secToTicks(A.decisionSec, 1);
  updateSlots(w);   // 진형 안의 내 칸(판단 명세 2-10 ② ③ — arena.formation 이 있을 때만 · 틱 시작 자리로)
  for (const u of w.units) {
    if (u.disp < 0 || u.state === 'dead') continue;
    if (u.blk >= 0) blockEnd(w, u);   // 막기(스스로 고르는 첫 판 — rules.block 이 있을 때만 생김): 막던 강공격이 끝났으면 내림
    if (u.evd >= 0) evadeEnd(w, u);   // 대시로 피하기(첫 판 — rules.evade 가 있을 때만 생김): 피하던 강공격이 끝났으면 지움
    if (u.thr >= 0) threatEnd(w, u);   // 비켜섬(판단력의 첫 판 — rules.threat 이 있을 때만 생김): 위협이 끝났으면 곧 하던 일로
    if (u.mode === MODE_RETREAT) {
      if (w.tick < u.retreatUntil) continue;
      u.retreatCd = w.tick + secToTicks(A.retreat.cooldownSec, 1); u.mode = MODE_ENGAGE; u.why = -1; u.decideAt = w.tick;
      w.events.push({ t: w.tick, type: 'retreat', id: u.id, phase: 'end' });
    }
    if (u.groggy > 0 || u.airborne > 0 || (w.enemyUlts.length && ultOf(w, u)) || (w.dashes.length && dashOf(w, u))) continue;
    const t = u.target >= 0 ? w.units[u.target] : null, g = u.guardOf >= 0 ? w.units[u.guardOf] : null;
    if (w.tick < u.decideAt && !(t && t.state === 'dead') && !(g && g.state === 'dead')) continue;
    u.decideAt = w.tick + period;
    decide(w, A, u);
    if (w.rules.spot) chooseSpot(w, grid, u);   // 궁수의 사격 자리(둘째 판 — 규칙 있을 때만 · 한 판단 차례에 한 번)
    if (w.rules.threat) tickThreat(w, u);   // 필살기 예고 영역에서 비켜섬(판단력의 첫 판 — 규칙 있을 때만 · 판단 차례마다)
    if (w.rules.block) tickBlock(w, u);
    if (w.rules.evade) tickEvade(w, u);   // 나를 노린 예고 강공격을 대시로 피함(대시로 피하기의 첫 판 — 규칙 있을 때만 · 판단 차례마다 · 방패 든 기사는 막기만)   // 나를 노린 예고 강공격을 막음(막기를 스스로 고르는 첫 판 — 규칙 있을 때만 · 판단 차례마다)
  }
}

/** 팀 전술 전환(명령 teamTactic — 지금은 팀 0 만): 스위치 켜짐 · 있는 전술 · 지금과 다름 · 쿨 끝 · 전투 중. 판단은 다음 틱에 바로(이동은 걸어서). */
export function setTeamTactic(w: World, team: 0 | 1, id: string): boolean {
  const A = arenaRule(w), T = A?.tactics; if (!A || !T?.enabled || w.result) return false;
  const k = tacticKeys(A).indexOf(id); if (k < 0 || w.arenaTactic[team] === k || w.tick < w.arenaTacticCd[team]) return false;
  w.arenaTactic[team] = k; w.arenaTacticCd[team] = w.tick + secToTicks(T.cooldownSec, 1);
  w.events.push({ t: w.tick, type: 'teamTactic', team, tactic: id });
  for (const u of w.units) if (u.disp >= 0 && u.team === team && u.state !== 'dead' && u.decideAt > w.tick + 1) u.decideAt = w.tick + 1;
  return true;
}

/** 필살기 쓰는 때(파이프라인 4단계 «보류/발동», 성향의 ult): null = 지금 쓴다 · 'cluster' / 'save' = 아낀다(이유).
 *  cluster: 조준 범위(스매싱 반경 · 돌진은 경로 + 종점) 안 적 ≥ ultMin, 준비된 지 ultWaitSec 넘으면 그냥 · save: 표적 체력 ≤ saveHp 또는 아군 생존 < 적 생존 또는 남은 시간 ≤ saveTimeFrac. */
export function ultDecision(w: World, u: Unit, def: DeputySkillDef, t: Unit, grid: Grid): 'cluster' | 'save' | null {
  const D = dispositionOf(w, u), pol = D?.ult ?? 'now';
  if (pol === 'cluster') {
    if (u.ultWait >= secToTicks(D!.ultWaitSec ?? 0, 0)) return null;
    let n: number;
    if (def.effect === 'pathStrike') { const end = dashEnd(w, u, def, t.x, t.z); n = end ? dashTargets(w, u, def, end).length : 0; }
    else n = countFoes(w, u.team, t.x, t.z, def.radius, grid);
    return n >= (D!.ultMin ?? 1) ? null : 'cluster';
  }
  if (pol === 'save') {
    let a = 0, e = 0; for (const o of w.units) { if (o.disp < 0 || o.state === 'dead') continue; if (o.team === u.team) a++; else e++; }
    const lowTarget = t.hp <= w.rules.unitTypes[t.type].hp * (D!.saveHp ?? 0);
    const lateGame = w.ticks.battle - w.tick <= w.ticks.battle * (D!.saveTimeFrac ?? 0);
    return lowTarget || a < e || lateGame ? null : 'save';
  }
  return null;
}
