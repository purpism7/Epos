// 고정 틱 루프 — 시뮬은 늘 1/60초 단위(틱)로만 진행한다. 화면(프레임)은 몇 Hz 든 상관없다.
// ★ 시뮬 결과는 «몇 번째 틱인가»에만 의존한다. 감속·정지는 «실제 1초에 틱을 몇 번 돌리나»(simScale)만 바꾸고 결과는 안 바꾼다.
import { DT, TICK } from '../sim/time.ts';
export { DT };
export const TICK_HZ = TICK;

export class FixedLoop {
  /** 1 = 정상, 0 = 정지, 그 사이 = 감속. 표현 시계 쪽 값 — 시뮬은 모른다. */
  simScale = 1;
  /** 한 프레임에 돌릴 최대 틱(느린 기기에서 멈춤 방지). 넘치면 나머지는 버린다(결과는 그대로, 체감 속도만 느려짐). */
  maxTicksPerFrame = 6;
  private acc = 0;
  droppedTicks = 0;

  /** 실제 경과 시간(초)을 넣으면 이번 프레임에 돌릴 틱 수를 돌려준다. */
  advance(realDt: number): number {
    this.acc += Math.min(realDt, 0.25) * this.simScale;
    let n = Math.floor(this.acc / DT);
    this.acc -= n * DT;
    if (n > this.maxTicksPerFrame) { this.droppedTicks += n - this.maxTicksPerFrame; n = this.maxTicksPerFrame; this.acc = 0; }
    return n;
  }

  /** 누산기 비우기 — 속도가 바뀌는 순간(예: 감속 진입) 남은 «정상 속도 몫»이 새 속도로 소비되지 않게. 표현 시계만 바꾸고 시뮬 결과는 그대로. */
  resetAccumulator(): void { this.acc = 0; }

  /** 내준 틱 한 개 되돌려 받기 — advance 가 내준 틱을 시뮬이 진행하지 않았을 때(그 틱에서 정지(aiming)에 들어감) 그 실제 시간을 누산기에 돌려준다.
   *  안 돌려주면 보간 계수가 최대 ~0.6틱 줄어 날던 화살·유닛이 정지 내내 뒤로 물러나 있다(144Hz 실측 — 적대검증 2026-10-11, 60Hz 에선 안 보임).
   *  단 한 틱 «직전»에서 멈춘다: 한 틱 이상 남기면 정지(simScale 0) 중에도 advance 가 틱을 또 내준다(★5). 화면은 시뮬이 멈춘 그 틱(보간 계수 ≈1)에 선다. */
  refund(): void { this.acc = Math.min(this.acc + DT, DT * (1 - 1e-9)); }

  /** 화면 보간 계수(0~1): 직전 틱과 현재 틱 사이 어디쯤인가. 정지 중엔 고정. */
  get alpha(): number { return this.acc / DT; }
}
