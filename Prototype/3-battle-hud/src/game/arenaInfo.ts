// 카드를 눌러 여는 기사 정보 창의 내용([통] 2026-11-28) — 순수(세계를 읽기만): 이름 · 체력 · 성향 · 지금 하는 일 · 궁극기(이름 · 효과 · 예시 · 찬 정도 · 상태).
// 정보만 — 지시는 없다. 숫자는 체력 %(정수)뿐.
import type { Unit, World } from '../sim/types.ts';
import { dispositionName } from '../sim/arena.ts';
import { knightName, ultCdFrac, ultView } from './arenaStats.ts';
import { intentWord, unitIntent } from './arenaReadModel.ts';
import type { ArenaText } from './arenaText.ts';
import type { KnightInfo } from '../ui/arenaHudClean.ts';
import type { DemoView } from '../ui/arenaUltDemoView.ts';
import { ultDemo } from './arenaUltDemo.ts';
import { arenaKnights } from '../sim/arena.ts';
import { ALLY_HEX, BOSS_HEX, ENEMY_HEX, MOB_HEX } from './present.ts';

/** 이 기사의 궁극기 예시: 표적은 지금 싸우는 상대 종류(살아 있는 적 먼저) — 밀림·공중이 이번 상대에게 실제로 생기는 대로 보인다. */
function demoOf(w: World, u: Unit, label: string): DemoView | null {
  const foes = arenaKnights(w, u.team === 0 ? 1 : 0), types = [...foes.filter(f => f.state !== 'dead'), ...foes.filter(f => f.state === 'dead')].map(f => f.type);
  const d = ultDemo(w.rules, u.type, types); if (!d) return null;
  return { ...d, label, units: d.units.map(x => ({ team: x.team, size: x.size, radius: x.radius, hit: x.hit, body: x.monster === 'boss' ? BOSS_HEX : x.monster === 'mob' ? MOB_HEX : x.team === 0 ? ALLY_HEX : ENEMY_HEX })) };
}

export function knightInfo(w: World, u: Unit, text: ArenaText): KnightInfo {
  const I = text.info, ut = w.rules.unitTypes[u.type], d = dispositionName(w.rules, u.disp), D = text.dispositions[d], dead = u.state === 'dead';
  const hp = dead ? 0 : Math.max(0, Math.min(1, u.hp / ut.hp));
  const { mode, reason } = unitIntent(u), word = intentWord(text, mode, reason), t = u.target >= 0 ? w.units[u.target] : null;
  const now = dead ? I.states.dead : t && t.state !== 'dead' && mode === 'engage' ? `${word} → ${knightName(w, t)}` : word;
  const skill = w.rules.deputy.skills.find(k => k.id === ut.enemyUlt), T = skill ? I.ults[skill.id] : undefined, v = ultView(w, u, text);
  return {
    name: knightName(w, u), icon: text.types[u.type]?.icon ?? 'sword', tag: w.rules.dispositions?.[d]?.label ?? D?.tag ?? d, color: D?.color ?? '#888', tagIcon: D?.icon ?? 'go', dispDesc: D?.desc ?? '',
    hp, hpText: I.hp.replace('{n}', String(dead ? 0 : Math.max(1, Math.round(hp * 100)))), nowLabel: I.now, now, dead,
    ult: skill && T ? { title: I.title, name: skill.name, icon: T.icon, effect: T.effect, demo: demoOf(w, u, T.effect), kind: v.kind, state: v.kind === 'none' ? '' : I.states[v.kind], frac: v.kind === 'cool' ? 1 - ultCdFrac(w, u) : v.kind === 'dead' ? 0 : 1 } : null,
    noUlt: I.noUlt, stopped: I.stopped, close: I.close,
  };
}
