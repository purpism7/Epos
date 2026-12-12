// 군기 포인트 전과 이벤트(Round 21 F — 제제 제안 시스템, 채택·밸런스 미확정): «점수»는 없고 전과를 구별하는 이벤트 기록만 둔다(실제 전투 데이터로만 · 중복 정산 없음).
//   전과 종류: soldierKill(일반 병사 처치) · knightKill(기사급 격파 — knight·deputy·commander) · squadWipe(분대 전멸 — 그 분대의 마지막 병사가 죽은 틱에 한 번) · flankBlocked(우회 저지 — flank blocked 이벤트 한 번).
//   team = 전과를 올린 진영(아군·적 모두 기록). 과거 예시 수치(병사 30 · 분대 40 · 기사 100)는 쓰지 않는다 — 가중치 비교표는 보고서(제안)에서.
//   Order 회복·적 군세 감소·디버프와 연결하지 않는다(제제 금지). 스위치 merit.enabled(기본 false — 이벤트 해시 유지) 를 켜면 같은 틱 사건에서 바로 만든다.
import type { World } from '../types.ts';

export function tickMerit(w: World): void {
  const M = w.rules.merit; if (!M?.enabled) return;
  const evs = w.events, n = evs.length, wiped = new Set<number>();   // 이 틱에 이미 쌓인 사건만 본다(아래에서 추가하는 merit 는 다시 안 봄) · wiped = 이 틱에 이미 전멸로 센 분대(한 틱에 여럿 죽어도 한 번)
  for (let i = 0; i < n; i++) {
    const e = evs[i];
    if (e.type === 'death') {
      const u = w.units[e.id], by = e.byTeam ?? (e.by >= 0 ? w.units[e.by].team : -1); if (by !== 0 && by !== 1) continue; if (by === u.team) continue;   // 아군 오사·원인 불명은 전과 아님
      w.events.push({ t: w.tick, type: 'merit', kind: u.role === 'soldier' ? 'soldierKill' : 'knightKill', team: by, unit: u.id, squad: u.squad });
      if (u.role === 'soldier' && u.squad >= 0 && !wiped.has(u.squad) && !w.units.some(o => o.squad === u.squad && o.role === 'soldier' && o.state !== 'dead')) { wiped.add(u.squad); w.events.push({ t: w.tick, type: 'merit', kind: 'squadWipe', team: by, unit: u.id, squad: u.squad }); }   // 마지막 병사가 죽은 틱에 한 번(같은 틱에 여럿 죽어도 한 번 · 죽은 유닛은 되살아나지 않으므로 다음 틱 중복 없음)
    } else if (e.type === 'flank' && e.phase === 'blocked') w.events.push({ t: w.tick, type: 'merit', kind: 'flankBlocked', team: 0, unit: -1, squad: e.squad });
  }
}
