// 아레나 «자세·발자취»([전투] 다듬기 2026-11-16 ⚑ — 노하우 E절 «성향이 행동으로 드러난다(말 대신 움직임)» · 점검표 5 «성향이 움직임으로 구분되는가(말풍선 없이도)»):
//   시뮬이 이미 정한 것(지금 의도 = 모드·이유 · 지나온 자리)을 몸의 기울임과 바닥의 발자취로 옮긴다. 순수(DOM·three 없음 — Node 시험).
//   · 기울임: 물러서는 중 = 뒤로 젖힘 · 뒤로 빠지는 중(후방 유지) = 살짝 뒤로 · 달려드는 의도(뒤를 친다 · 도망 못 간다 · 결투 · 마무리)로 걷는 중 = 앞으로 숙임 · 자리 지킴·막아섬 = 꼿꼿이(0).
//   · 발자취: 지나온 자리에 성향 색 점(오래될수록 어둡게) — 제자리를 지키는 기사는 발자취가 없고, 돌파·추격은 길게, 거리 두는 궁수는 뒤로 끌린다.
// 능력치·판단을 바꾸지 않는다(성향은 선택만 기울인다) — 여기는 그 선택을 «보이게» 할 뿐. 시뮬은 읽기만(★9).

export type PoseCfg = {
  on: boolean;
  /** 기울임(라디안 — 앞쪽이 +): 물러섬 · 뒤로 빠짐 · 달려듦 */
  retreat: number; rear: number; charge: number;
  /** 달려드는 의도로 치는 이유(engage 일 때) */
  chargeReasons: string[];
  /** 기울임이 따라가는 시간(초 — 실제 시간) */
  easeSec: number;
  trail: { on: boolean; stepSec: number; points: number; minStep: number; dot: number; dotEnd: number; dim: number };
};

/** 지금 의도 → 기울임 목표(라디안 — 바라보는 쪽이 +). moving = 걷는 중인가. */
export function poseGoal(P: PoseCfg, mode: string, reason: string, moving: boolean): number {
  if (!P.on) return 0;
  if (mode === 'retreat') return P.retreat;
  if (mode === 'rear') return moving ? P.rear : 0;
  if (mode === 'engage' && moving && P.chargeReasons.includes(reason)) return P.charge;
  return 0;
}
/** 부드럽게 따라가기(실제 시간): cur → goal, easeSec 에 63%. */
export function poseEase(cur: number, goal: number, dt: number, easeSec: number): number {
  if (!(dt > 0)) return cur;
  if (easeSec <= 0) return goal;
  return cur + (goal - cur) * (1 - Math.exp(-dt / easeSec));
}

/** 발자취(기사마다 지나온 자리 — 시뮬 틱마다 stepTicks 간격 · minStep 보다 덜 움직였으면 안 찍음 · 가장 오래된 것부터 버림). */
export class Trails {
  private pts = new Map<number, { x: number; z: number; t: number }[]>();
  private last = new Map<number, number>(); private at = new Map<number, { x: number; z: number }>();
  clear(): void { this.pts.clear(); this.last.clear(); this.at.clear(); }
  drop(id: number): void { this.pts.delete(id); this.last.delete(id); this.at.delete(id); }
  /** 지금 자리 넣기: t = 시뮬 틱. keepTicks 보다 오래된 점은 지운다(멈춰 선 기사의 발자취는 스르르 사라진다). */
  sample(id: number, x: number, z: number, t: number, stepTicks: number, max: number, minStep: number, keepTicks: number): void {
    let l = this.pts.get(id); if (!l) { l = []; this.pts.set(id, l); }
    while (l.length && t - l[0].t > keepTicks) l.shift();
    const lastT = this.last.get(id) ?? -99999; if (t - lastT < stepTicks) return;
    this.last.set(id, t);
    const p = this.at.get(id);   // 마지막으로 찍은 자리(점이 사라진 뒤에도 기억 — 제자리에 선 기사에게 점이 다시 생기지 않게)
    if (p && (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < minStep * minStep) return;
    this.at.set(id, { x, z });
    l.push({ x, z, t }); while (l.length > max) l.shift();
  }
  /** 그 기사의 발자취(오래된 것 → 새 것). */
  of(id: number): readonly { x: number; z: number; t: number }[] { return this.pts.get(id) ?? []; }
}
