// 전투 기록 집계(결과 화면용) — 시뮬이 이미 내는 이벤트(death·tactic·deputySkill/Land·hit·order·deputyCastCancel)와 끝난 세계만 읽어
// «무엇이 있었나»를 숫자로 적는다(제제 2026-10-17 D: 기록된 정보만 · 상관관계를 원인처럼 말하지 않음). 규칙·시뮬에는 손대지 않는다(게임 층, 읽기 전용).
import type { World, SimEvent } from '../sim/types.ts';
import { ticksToSec } from '../sim/time.ts';
import { goalText } from '../ui/hud.ts';
import { strengthView } from '../sim/strength.ts';

const effectOf = (w: World, skillId: string) => w.rules.deputy.skills.find(k => k.id === skillId)?.effect ?? 'areaDamage';

export class BattleStats {
  private allySoldiers0 = 0; private enemySoldiers0 = 0; private started = false;
  allySoldierDead = 0; enemySoldierDead = 0;
  tactics = new Map<string, { n: number; affected: number }>();
  smashAccepted = 0; smashCast = 0; smashLand = 0; smashHits = 0; smashDmg = 0; refund = 0;
  healAccepted = 0; healCast = 0; healLand = 0; healTargets = 0; healHealed = 0; healAmount = 0;   // 범위 회복(Round 6, 코드만 남음): 접수 → 시전 → 실행(대상 수 · 실제 회복 수 · 회복량)
  dashCount = 0; dashHits = 0; dashEndHits = 0; dashClash = 0; dashCancel = 0;   // 관통 돌진(Round 13, 아군 부관만): 출발 · 경로 적중 합 · 종점 적중 합 · 충돌 · 중단(충돌 외)
  shieldUses = 0; shieldTargets = 0; shieldGranted = 0; shieldAbsorbed = 0; shieldBroken = 0; shieldExpired = 0;   // 베리어(Round 6 수정): 사용 · 적용 인원 · 부여 합 · 실제 흡수 · 소진 · 만료 — 부여와 흡수는 다른 숫자   // 접수(Order 소비) → 시전 시작(deputySkill) → 착탄(deputyLand) — 전투가 끝나면 접수만 되고 착탄이 없을 수 있다(2026-10-17 실측)
  orderGain = new Map<string, number>(); orderSpent = 0;
  flankStart = 0; flankReached = 0; flankBlocked = 0; flankAbandon = 0;   // 적 우회(Round 21 B): 실제 이벤트 수
  merit = new Map<string, number>();   // 군기 전과(Round 21 F, merit 켰을 때만): kind|team → 수
  commands = 0;   // Q·R 로 확정한 명령 수(전법·병사 이동·부관 파견·필살기)

  reset(): void {
    this.started = false; this.allySoldierDead = this.enemySoldierDead = 0; this.tactics.clear(); this.smashAccepted = this.smashCast = this.smashLand = this.smashHits = this.smashDmg = this.refund = 0;
    this.healAccepted = this.healCast = this.healLand = this.healTargets = this.healHealed = this.healAmount = 0;
    this.shieldUses = this.shieldTargets = this.shieldGranted = this.shieldAbsorbed = this.shieldBroken = this.shieldExpired = 0; this.dashCount = this.dashHits = this.dashEndHits = this.dashClash = this.dashCancel = 0;
    this.orderGain.clear(); this.orderSpent = 0; this.commands = 0; this.flankStart = this.flankReached = this.flankBlocked = this.flankAbandon = 0; this.merit.clear();
  }
  /** 매 프레임: 이번 프레임에 모인 이벤트(session.events)와 세계. 첫 호출에서 처음 병력 수를 센다. */
  feed(events: readonly SimEvent[], w: World): void {
    if (!this.started) {
      this.started = true;
      for (const u of w.units) { if (u.role === 'soldier') { if (u.team === 0) this.allySoldiers0++; else this.enemySoldiers0++; } }
    }
    for (const e of events) {
      if (e.type === 'death') { const u = w.units[e.id]; if (u.role === 'soldier') { if (u.team === 0) this.allySoldierDead++; else this.enemySoldierDead++; } }
      else if (e.type === 'tactic') { const t = this.tactics.get(e.tactic) ?? { n: 0, affected: 0 }; t.n++; t.affected += e.affected; this.tactics.set(e.tactic, t); this.commands++; }
      else if (e.type === 'deputySkill') { const ef = effectOf(w, e.skill); if (ef === 'areaHeal') this.healCast++; else if (ef === 'areaDamage') this.smashCast++; }
      else if (e.type === 'deputyLand') { this.smashLand++; this.smashHits += e.hits; }
      else if (e.type === 'dashStart') { if (e.d >= 0) this.dashCount++; }
      else if (e.type === 'dashEnd') { if (e.d >= 0) { this.dashHits += e.hits; this.dashEndHits += e.endHits; } }
      else if (e.type === 'dashClash') { if (w.units[e.a].team === 0 || w.units[e.b].team === 0) this.dashClash++; }
      else if (e.type === 'dashCancel') { if (e.d >= 0 && e.reason !== 'clash') this.dashCancel++; }
      else if (e.type === 'deputyHeal') { this.healLand++; this.healTargets += e.targets; this.healHealed += e.healed; this.healAmount += e.amount; }
      else if (e.type === 'deputyShield') { this.shieldUses++; this.shieldTargets += e.targets; this.shieldGranted += e.amount; }
      else if (e.type === 'shieldAbsorb') this.shieldAbsorbed += e.amount;
      else if (e.type === 'shieldEnd') { if (e.reason === 'broken') this.shieldBroken++; else this.shieldExpired++; }
      else if (e.type === 'hit' && e.kind === 'deputy') this.smashDmg += e.dmg;
      else if (e.type === 'order') { if (e.amount > 0 && !e.reason.startsWith('refund:')) this.orderGain.set(e.reason, (this.orderGain.get(e.reason) ?? 0) + e.amount); else if (e.amount < 0) { this.orderSpent -= e.amount; if (w.rules.deputy.skills.some(k => k.id === e.reason)) { const ef = effectOf(w, e.reason); if (ef === 'areaHeal') this.healAccepted++; else if (ef === 'areaDamage') this.smashAccepted++; this.commands++; } } }   // 필살기 접수 = Order 소비 이벤트(Round 24 확정 규칙)
      else if (e.type === 'deputyCastCancel') this.refund += e.refund;
      else if (e.type === 'soldierOrder' || e.type === 'deputyOrder') this.commands++;
      else if (e.type === 'merit') { const k = `${e.kind}|${e.team}`; this.merit.set(k, (this.merit.get(k) ?? 0) + 1); }
      else if (e.type === 'flank') { if (e.phase === 'start') this.flankStart++; else if (e.phase === 'reached') this.flankReached++; else if (e.phase === 'blocked') this.flankBlocked++; else if (e.phase === 'abandon') this.flankAbandon++; }
    }
  }
  /** 결과 화면 줄(사실만). */
  lines(w: World): string[] {
    const R = w.rules, out: string[] = [];
    const c = w.units[w.commanderId];
    // 임무
    const req = R.mission ? Object.entries(R.mission.required).filter(([, v]) => v > 0).map(([k]) => k) : [];
    const alive = (t: string) => w.units.filter(u => u.type === t && u.state !== 'dead').length, total = (t: string) => w.units.filter(u => u.type === t).length;
    const nm = (k: string) => { const u = R.unitTypes[k]; const cl = u?.cls ? R.classes?.[u.cls]?.name : undefined; return k === 'hero' ? '적 기사' : cl ? `적 ${cl}` : `적 ${k}`; };
    let enemyAll = 0, enemyAlive = 0; for (const u of w.units) if (u.team === 1) { enemyAll++; if (u.state !== 'dead') enemyAlive++; }
    const ratio = enemyAll ? Math.round(enemyAlive / enemyAll * 100) : 0;
    out.push(`${goalText(w).replace('목표: ', '임무 — ')} → ${req.map(k => `${nm(k)} 격파 ${total(k) - alive(k)}/${total(k)}`).join(' · ')}${req.length ? ' · ' : ''}적 ${ratio}% 남음`);
    // 병력
    out.push(`아군 병사 ${this.allySoldiers0 - this.allySoldierDead}/${this.allySoldiers0} 생존(손실 ${this.allySoldierDead}) · 적 병사 격파 ${this.enemySoldierDead}/${this.enemySoldiers0}`);
    // 기사급
    // 기사급은 종류별로(heroic 유닛 종류마다 격파 n/m — enemyHeroesDown 은 소서리스까지 합친 수라 «적 기사 1/3» 처럼 읽혀 혼동, 2026-10-17 실측)
    const heroic = Object.keys(R.unitTypes).filter(k => R.unitTypes[k].heroic && total(k) > 0).map(k => `${nm(k)} 격파 ${total(k) - alive(k)}/${total(k)}`);
    out.push(`${heroic.join(' · ') || '기사급 없음'} · 지휘관 ${c.state === 'dead' ? '쓰러짐' : `생존(HP ${Math.round(c.hp)}/${R.unitTypes[c.type].hp})`} · 부관 ${w.deputyIds.filter(id => w.units[id].state !== 'dead').length}/${w.deputyIds.length} 생존`);
    // 전법
    const tac = [...this.tactics.entries()].map(([id, t]) => `${R.tactics.defs.find(d => d.id === id)?.name ?? id} ×${t.n}(받은 병사 합 ${t.affected})`);
    out.push(`전법 ${tac.length ? tac.join(' · ') : '사용 없음'}`);
    // 필살기
    const sk = R.deputy.skills[0]?.name ?? '궁극기';
    out.push(`${sk} 접수 ${this.smashAccepted}회(Order 소비) · 착탄 ${this.smashLand}회 · 명중 합 ${this.smashHits}명 · 피해 합 ${Math.round(this.smashDmg)}${this.refund ? ` · 취소 환급 ${this.refund}` : ''}${this.smashAccepted > this.smashLand ? ' · 착탄 전 종료·취소 ' + (this.smashAccepted - this.smashLand) + '회' : ''}`);
    const lk = R.deputy.skills.find(k => (k.effect ?? 'areaDamage') === 'pathStrike');
    if (lk) out.push(`${lk.name} ${this.dashCount}회(Order 소비 ${this.dashCount * lk.cost}) · 경로 적중 합 ${this.dashHits}명 · 종점 적중 합 ${this.dashEndHits}명 · 충돌 ${this.dashClash}회 · 중단 ${this.dashCancel}회`);
    const bk = R.deputy.skills.find(k => (k.effect ?? 'areaDamage') === 'areaShield');
    if (bk) out.push(`${bk.name} 사용 ${this.shieldUses}회(Order 소비 ${this.shieldUses * bk.cost}) · 적용 인원 합 ${this.shieldTargets} · 부여 보호막 합 ${Math.round(this.shieldGranted)} · 실제 흡수 피해 ${Math.round(this.shieldAbsorbed)} · 소진 ${this.shieldBroken} · 만료 ${this.shieldExpired}`);
    if (R.deputy.skills.some(k => (k.effect ?? 'areaDamage') === 'areaHeal')) {
      const hk = R.deputy.skills.find(k => (k.effect ?? 'areaDamage') === 'areaHeal')!;
      out.push(`${hk.name} 접수 ${this.healAccepted}회(Order 소비) · 실행 ${this.healLand}회 · 범위 안 아군 합 ${this.healTargets} · 실제 회복 ${this.healHealed}명 · 회복량 합 ${Math.round(this.healAmount)}${this.healAccepted > this.healLand ? ' · 실행 전 종료·취소 ' + (this.healAccepted - this.healLand) + '회' : ''}`);
    }
    // Order
    const label: Record<string, string> = { commanderHit: '지휘관 타격', tacticHit: '돌파 타격', heroFirstKill: '기사 격파' };
    const gains = [...this.orderGain.entries()].map(([k, v]) => `${label[k] ?? k} ${v}`);
    const gainSum = [...this.orderGain.values()].reduce((a, b) => a + b, 0);
    out.push(`Order 획득 ${gainSum}${gains.length ? `(${gains.join(' · ')})` : ''} · 소비 ${this.orderSpent} · 남음 ${Math.floor(w.order)}/${R.order.max}`);
    if (this.flankStart) out.push(`적 우회 ${this.flankStart}회 · 후열 도달 ${this.flankReached} · 저지 ${this.flankBlocked} · 포기 ${this.flankAbandon}`);   // 우회가 실제로 있었던 판에만(Round 21 B)
    if (R.strength?.enabled) { const v = strengthView(w), p = (k: number) => `${Math.round(k * 100)}%`; out.push(`군세(초기 전력 대비 보존율) — 기사 가중: 아군 ${p(v.weighted[0].keep)} · 적 ${p(v.weighted[1].keep)} / 머릿수: 아군 ${p(v.count[0].keep)}(${v.count[0].now}/${v.count[0].start}) · 적 ${p(v.count[1].keep)}(${v.count[1].now}/${v.count[1].start})${w.result?.rout !== undefined ? ` · 군세 0 종료(${w.result.rout === 1 ? '적' : '아군'} 패주)` : ''}`); }   // Round 21 D(두 기준 모두 — 확정 가중치 없음)
    if (this.merit.size) { const nm: Record<string, string> = { soldierKill: '병사 처치', knightKill: '기사 격파', squadWipe: '분대 전멸', flankBlocked: '우회 저지' }; const side = (t: number) => [...this.merit.entries()].filter(([k]) => k.endsWith(`|${t}`)).map(([k, v]) => `${nm[k.split('|')[0]] ?? k} ${v}`).join(' · '); out.push(`군기 전과(이벤트 기록만 — 점수 없음) 아군: ${side(0) || '없음'} / 적: ${side(1) || '없음'}`); }
    out.push(`내린 명령 ${this.commands}회 · ${ticksToSec(w.tick).toFixed(1)}초`);
    return out;
  }
}
