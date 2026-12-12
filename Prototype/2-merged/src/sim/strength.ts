// 상대적 군세(Round 21 D, 제제 확정 «초기 보유 전력 대비 손실 비율 · 아군·적 쌍방향 · 100 대 1,000 에서도 뜻이 있게 · 아군 위기는 게이지 테두리 붉은 점멸만 · 군세 0 = 즉시 승패 + 패주 연출»):
// 읽기만 하는 모듈(상태를 바꾸지 않음) — 화면(HUD 게이지·결과 화면)과 시뮬(군세 0 종료, systems/result.ts)이 같은 계산을 쓴다.
// 전력 = 살아 있는 유닛의 가중치 합. 두 기준을 늘 같이 센다(제제: «한 가지 가중치로 확정하지 않음»): count = 모든 유닛 1 · weighted = rules.strength.weights(병사 1 · 기사급은 더 무겁게 — 시험값).
// 시작 전력 = 생성된 전원(죽어도 units 에서 지우지 않으므로 전원 합) · 보존율 keep = 지금/시작 · 손실률 = 1 − keep. 단계(stage)는 두 진영 보존율 차이로(시험 임계값 — 승인값 아님) · 게이지 몫 share = 아군 보존율 / (아군 + 적).
// 금지(제제): 군세로 공격력·방어력·속도·경직·스턴·패주·사기를 바꾸지 않는다 — 이 모듈은 숫자만 돌려준다.
import type { World } from './types.ts';

export type StrengthModel = 'count' | 'weighted';
export type StrengthWeights = { soldier: number; knight: number; deputy: number; commander: number };
export type StrengthRule = { enabled: boolean; model: StrengthModel; weights: StrengthWeights; stages: { dominate: number; lead: number }; collapse: { enabled: boolean; threshold: number } };
export type TeamStrength = { start: number; now: number; loss: number; keep: number; lossRate: number };
export type Stage = 'dominate' | 'lead' | 'even' | 'behind' | 'crisis';
export type StrengthView = { model: StrengthModel; ally: TeamStrength; enemy: TeamStrength; count: [TeamStrength, TeamStrength]; weighted: [TeamStrength, TeamStrength]; diff: number; share: number; stage: Stage };

export const DEFAULT_WEIGHTS: StrengthWeights = { soldier: 1, knight: 1, deputy: 1, commander: 1 };
export const STAGE_TEXT: Record<Stage, string> = { dominate: '장악', lead: '우세', even: '경합', behind: '열세', crisis: '위기' };

export function strengthRule(w: World): StrengthRule | null { const S = w.rules.strength; return S?.enabled ? S : null; }

/** 진영 t 의 전력(시작·지금·손실·보존율·손실률). weights 없음 = 전원 1. */
export function teamStrength(w: World, t: 0 | 1, weights: StrengthWeights = DEFAULT_WEIGHTS): TeamStrength {
  let start = 0, now = 0;
  for (const u of w.units) { if (u.team !== t) continue; const k = weights[u.role] ?? 1; start += k; if (u.state !== 'dead') now += k; }
  const keep = start > 0 ? now / start : 0;
  return { start, now, loss: start - now, keep, lossRate: 1 - keep };
}

/** 두 진영 보존율 차이 → 단계(시험 임계값): diff ≥ dominate 장악 · ≥ lead 우세 · > −lead 경합 · > −dominate 열세 · 그 아래 위기. */
export function stageOf(diff: number, st: { dominate: number; lead: number }): Stage {
  if (diff >= st.dominate) return 'dominate'; if (diff >= st.lead) return 'lead'; if (diff > -st.lead) return 'even'; if (diff > -st.dominate) return 'behind'; return 'crisis';
}

/** 화면·결과용 묶음: 두 기준 모두 + 표시 기준(model)으로 고른 차이·몫·단계. 규칙이 없으면 count 기준·기본 임계값. */
export function strengthView(w: World): StrengthView {
  const S = w.rules.strength, model: StrengthModel = S?.model ?? 'count', st = S?.stages ?? { dominate: 0.35, lead: 0.12 };
  const count: [TeamStrength, TeamStrength] = [teamStrength(w, 0), teamStrength(w, 1)];
  const weighted: [TeamStrength, TeamStrength] = S ? [teamStrength(w, 0, S.weights), teamStrength(w, 1, S.weights)] : count;
  const [ally, enemy] = model === 'weighted' ? weighted : count;
  const diff = ally.keep - enemy.keep, sum = ally.keep + enemy.keep, share = sum > 0 ? ally.keep / sum : 0.5;
  return { model, ally, enemy, count, weighted, diff, share, stage: stageOf(diff, st) };
}

/** 군세 0 붕괴(E-5, 독립 시연용 — 기본 전장은 꺼짐): 보존율 ≤ threshold 인 진영. 둘 다면 아군 패배 우선(지휘관 사망과 같은 규칙). 없으면 −1. */
export function collapsedTeam(w: World): -1 | 0 | 1 {
  const S = strengthRule(w); if (!S || !S.collapse.enabled) return -1;
  const a = teamStrength(w, 0, S.model === 'weighted' ? S.weights : DEFAULT_WEIGHTS), e = teamStrength(w, 1, S.model === 'weighted' ? S.weights : DEFAULT_WEIGHTS);
  if (a.start > 0 && a.keep <= S.collapse.threshold) return 0;
  if (e.start > 0 && e.keep <= S.collapse.threshold) return 1;
  return -1;
}
