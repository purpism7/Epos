// 조언의 까닭(2026-11-28 검수 반영): 권하는 방침이 «지금» 좋은 이유를 지금 판에서 읽히는 사실로만 댄다 — 댈 사실이 없으면 그 제안은 내지 않는다(지어내지 않는다).
//   방침이 실제로 하는 일(arena.json tactics)에 이어지는 사실만: 방어형 = 곁의 아군을 지키고 일찍 물러선다 · 공격형 = 뒤쪽·다친 적을 노리고 깊이 쫓는다 · 유연형 = 저마다 판단.
//   순수(DOM·three 없음) — 세계는 읽기만.
import type { Unit, World } from '../sim/types.ts';
import { arenaKnights, isRanged, teamHpRatio } from '../sim/arena.ts';
import { ticksToSec } from '../sim/time.ts';
import { knightName } from './arenaStats.ts';
import { fillKo, type ArenaText } from './arenaText.ts';

export type WhyCfg = { diveDist: number; hurtHp: number; spreadDist: number; lateSec: number; aheadGap: number };
export type Reason = { id: string; line: string };

const dist = (a: Unit, b: Unit): number => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.z - b.z) * (a.z - b.z));
const frac = (w: World, u: Unit): number => u.hp / w.rules.unitTypes[u.type].hp;
const lowest = (w: World, list: Unit[]): Unit | undefined => list.reduce<Unit | undefined>((a, b) => (!a || frac(w, b) < frac(w, a) ? b : a), undefined);
const spread = (list: Unit[]): number => list.reduce((m, a) => Math.max(m, ...list.map(b => dist(a, b))), 0);
/** 적의 광역 궁극기(내려치기·화살비)가 바닥에 예고돼 있나 — 그 원이 떠 있는 동안엔 «파고들자»를 권하지 않는다. */
function enemyBlastUp(w: World): boolean { return w.enemyUlts.some(e => w.units[e.id]?.team === 1); }

/** key 방침을 권할 사실 까닭(가장 급한 것 하나) — 없으면 null. */
export function reasonFor(w: World, key: string, cfg: WhyCfg, text: ArenaText): Reason | null {
  const R = text.commentary.why, ours = arenaKnights(w, 0, true), foes = arenaKnights(w, 1, true);
  if (!ours.length || !foes.length) return null;
  const say = (id: keyof typeof R, vars: Record<string, string | number> = {}): Reason => ({ id, line: fillKo(R[id], vars) });
  const gap = (teamHpRatio(w, 0) - teamHpRatio(w, 1)) / Math.max(arenaKnights(w, 0).length, arenaKnights(w, 1).length);   // 판정과 같은 «남은 체력 합» 기준
  const late = ticksToSec(w.ticks.battle - w.tick) <= cfg.lateSec;
  if (key === 'defend') {
    const back = ours.filter(u => text.types[u.type]?.row === 'back');
    const hunted = back.find(t => foes.some(e => e.target === t.id && !isRanged(w.rules.unitTypes[e.type]) && dist(e, t) <= cfg.diveDist));
    if (hunted) return say('backDanger', { name: knightName(w, hunted) });
    const hurt = lowest(w, ours);
    if (hurt && ours.length > 1 && frac(w, hurt) < cfg.hurtHp) return say('allyHurt', { name: knightName(w, hurt) });
    if (ours.length < foes.length && gap < 0) return say('outnumbered');
    if (late && gap > cfg.aheadGap) return say('holdLead');
    if (ours.length > 1 && spread(ours) > cfg.spreadDist) return say('weSpread');
    return null;
  }
  if (key === 'attack') {
    if (enemyBlastUp(w)) return null;
    const weak = lowest(w, foes);
    if (weak && frac(w, weak) < cfg.hurtHp) return say('foeHurt');
    if (foes.some(u => isRanged(w.rules.unitTypes[u.type]))) return say('foeShooter');
    if (late && gap < 0) return say('behindLate');
    if (ours.length > foes.length) return say('moreOfUs');
    return null;
  }
  // 유연형(저마다 판단): 적이 흩어져 한 덩어리로 맞설 것이 없을 때
  return foes.length > 1 && spread(foes) > cfg.spreadDist ? say('foeSpread') : null;
}
