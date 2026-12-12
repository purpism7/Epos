// 명세 맞춤 판(2026-11-16 밤샘 시험판 — src/data/arenaSpec.json 덮개 · arenaSpecRules) 시험: 결정론·골든 · 제제 답 4 · 상성 · 판단력 아낌 · 호응 동시.
// 옛 판(arenaRulesFrom · arenaPlayRules)은 옛 시험·골든이 그대로 지킨다 — 이 파일은 덮은 판만 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import rulesJson from '../src/data/rules.json' with { type: 'json' };
import type { Rules } from '../src/sim/rules.ts';
import type { Unit } from '../src/sim/types.ts';
import { arenaPlayRules, runArena } from '../src/game/arenaRules.ts';
import { specPlacedRules } from '../src/game/arenaFormation.ts';
import { createWorld, step } from '../src/sim/world.ts';
import { runReplay } from '../src/sim/replay.ts';
import { arenaKnights, MODE_RETREAT } from '../src/sim/arena.ts';
import { scoreTargets } from '../src/sim/systems/disposition.ts';
import { skillHeld } from '../src/sim/systems/skill.ts';
import { secToTicks } from '../src/sim/time.ts';

const base = rulesJson as unknown as Rules;
// 2차: 화면과 같은 판 = 명세 덮개 + 팀 전술 기본 칸(specPlacedRules)
const spec = (): Rules => specPlacedRules(base);
const GOLDEN = new URL('./fixtures/golden-spec.json', import.meta.url);
const byName = (w: ReturnType<typeof createWorld>, R: Rules, name: string): Unit => { const i = R.arena!.teams.flat().findIndex(k => k.name === name); return arenaKnights(w)[i]; };

test('명세 판 ① 결정론·골든: 같은 시드 두 번 = 같은 해시 · 기록 다시 돌려도 같음 · 대표 판(시드 1~3) 요약 = tests/fixtures/golden-spec.json(의도한 변경이면 GOLDEN_UPDATE=1 node --test tests/arenaSpec.test.ts)', () => {
  const R = spec(), out: unknown[] = [];
  for (const seed of [1, 2, 3]) {
    const a = runArena(R, seed), b = runArena(R, seed);
    assert.equal(a.summary.stateHash, b.summary.stateHash); assert.equal(a.summary.eventsHash, b.summary.eventsHash);
    const again = runReplay(R, JSON.parse(JSON.stringify(a.log))); assert.equal(again.summary.stateHash, a.summary.stateHash);
    out.push({ seed, outcome: a.summary.outcome, endTick: a.summary.endTick, stateHash: a.summary.stateHash, eventsHash: a.summary.eventsHash, combo: a.summary.counts.combo ?? 0,
      knights: a.knights.map(k => ({ name: k.name, disp: k.disp, alive: k.alive, hp: Math.round(k.hp * 1000) / 1000, retreats: k.retreats })) });
  }
  if (process.env.GOLDEN_UPDATE === '1' || !existsSync(GOLDEN)) { writeFileSync(GOLDEN, JSON.stringify(out, null, 2) + '\n'); return; }
  assert.deepEqual(out, JSON.parse(readFileSync(GOLDEN, 'utf8')), '명세 판 대표 판이 바뀌었다 — 의도한 변경이면 GOLDEN_UPDATE=1, 아니면 회귀(버그)다.');
});

test('명세 판 ② 덮개는 옛 판을 안 건드린다: arenaPlayRules(시연 판)에 임무·상성·judgeSpec 이 없고 baseHp 0 · 덮은 판 = 세 인물 + 적 기사 A/B/C · 물러섬 15% · 규칙 검사 통과', () => {
  const P = arenaPlayRules(base), S = spec();
  assert.equal(P.arena!.missions, undefined); assert.equal(P.arena!.affinity, undefined); assert.equal(P.arena!.retreat.baseHp ?? 0, 0);
  assert.deepEqual(S.arena!.teams.map(t => t.map(k => k.name)), [['포치', '라디아', '노르테'], ['적 기사 A', '적 기사 B', '적 기사 C']]);
  assert.equal(S.arena!.retreat.baseHp, 0.15); assert.ok(S.deputy.skills.some(d => d.id === 'arrowRain'));
  for (const t of ['pochi', 'radia', 'norte', 'foeFighter', 'foeLancer', 'foeArcher']) { const j = S.unitTypes[t].stats!.judgment; assert.ok(Number.isInteger(j) && j >= 1 && j <= 20, `${t} 판단력 1~20 (${j})`); }
  createWorld(S, 1);   // validateArena
});

test('명세 판 ③ 제제 답 ③ «누구나 아주 낮은 체력에서 잠깐 물러서고 후퇴 거부만 버틴다»: 시드 1~12 에서 위험 회피가 아닌 기사도 물러섬이 보이고 · 적 기사 A 를 후퇴 거부로 바꾸면 그 기사는 한 번도 안 물러선다', () => {
  const R = spec(); let other = 0;
  for (let s = 1; s <= 12; s++) for (const k of runArena(R, s).knights) if (k.disp !== 'evasive') other += k.retreats;
  assert.ok(other > 0, `위험 회피가 아닌 기사의 물러섬 ${other}`);
  const N = spec(); N.arena!.teams[1][0].disp = 'noRetreat';
  for (let s = 1; s <= 12; s++) { const k = runArena(N, s).knights.find(x => x.name === '적 기사 A')!; assert.equal(k.retreats, 0, `시드 ${s}`); }
});

test('명세 판 ④ 제제 답 ② «임무 구역을 벗어나지 않는다»: 라디아(라인 가드 3.0 · 추격 없음)의 표적은 늘 배치 자리 둘레 3.0 안이거나 맞붙어 반격(counter) · 구역 밖 적만 남으면 자리 지킴', () => {
  const R = spec(), L = R.arena!.missions!.lineGuard.leash as number;
  let seen = 0, hold = 0;
  for (let s = 1; s <= 6; s++) {
    const w = createWorld(R, s), me = byName(w, R, '라디아');
    while (!w.result) { step(w, []); for (const e of w.events) {
      if (e.type !== 'intent' || e.id !== me.id) continue;
      if (e.mode === 'hold') { hold++; continue; }
      if (e.target < 0) continue; seen++;
      const t = w.units[e.target], d = Math.sqrt((t.x - me.anchorX) * (t.x - me.anchorX) + (t.z - me.anchorZ) * (t.z - me.anchorZ));
      assert.ok(d <= L + 1e-9 || e.reason === 'counter', `시드 ${s} 틱 ${w.tick}: 구역 밖 표적 ${d.toFixed(2)} · ${e.reason}`);
    } }
  }
  assert.ok(seen > 0 && hold > 0, `표적 ${seen} · 자리 지킴 ${hold}`);
});

test('명세 판 ⑤ 상성(원칙 🔵 · 값 ⚑): 교전권 안에서만 — 라디아(보병) ↔ 적 아처 0.65 · ↔ 적 랜서 0.35 · ↔ 적 파이터 0.5 · 멀면 모두 0.5 · 세 변 같은 세기 · 끄면 축 0', () => {
  const R = spec(), w = createWorld(R, 1), me = byName(w, R, '라디아'), [fA, fB, fC] = ['적 기사 A', '적 기사 B', '적 기사 C'].map(n => byName(w, R, n));
  const put = (u: Unit, x: number, z: number) => { u.x = x; u.z = z; };
  put(me, 0, 0); put(fA, 1.5, 0); put(fB, 0, 1.5); put(fC, -1.5, 0);
  const x = (id: number) => scoreTargets(w, me)[[fA, fB, fC].findIndex(u => u.id === id)].x.affinity;
  assert.deepEqual([x(fA.id), x(fB.id), x(fC.id)], [0.5, 0.35, 0.65]);
  put(fA, 6, 0); put(fB, 6, 2); put(fC, 6, -2); assert.deepEqual([x(fA.id), x(fB.id), x(fC.id)], [0.5, 0.5, 0.5]);
  const F = R.arena!.affinity!; assert.equal(F.adv - F.neutral, F.neutral - F.dis, '세 변 같은 세기(우위·열위 폭이 같다)');
  for (const [a, b] of Object.entries(F.beats)) assert.equal(F.beats[b] !== a, true, `${a} ↔ ${b} 는 한 방향`);
  F.enabled = false; assert.equal(scoreTargets(w, me)[0].x.affinity, 0);
});

test('명세 판 ⑥ 판단력 아낌(판단 명세 4-4 · 눈금 1~20): 궁극기 쿨 ≤ 3초면 — 판단력 20 은 액티브를 아끼고 2 는 써 버린다 · 쿨이 멀면 둘 다 쓴다 · 스위치 끄면 늘 아낌(옛 판)', () => {
  const R = spec(), w = createWorld(R, 1), me = byName(w, R, '포치'), t = byName(w, R, '적 기사 A');
  me.x = 0; me.z = 0; t.x = 1.5; t.z = 0; me.target = t.id;
  const held = (j: number, ultCd: number, on = true) => { R.unitTypes.pochi.stats!.judgment = j; me.ultCd = ultCd; R.arena!.skill!.judgeReserve = on; return skillHeld(w, me, t); };
  assert.equal(held(20, secToTicks(2)), true); assert.equal(held(2, secToTicks(2)), false);
  assert.equal(held(20, secToTicks(9)), false); assert.equal(held(2, secToTicks(9)), false);
  assert.equal(held(2, secToTicks(2), false), true);
});

test('명세 판 ⑦ 호응 동시(호응 명세 어긋난 곳 6 · 7 — 스위치 simul): 시드 1~10 의 호응이 판마다 보이고 · 따라 찍기 맞은 수 ≥ 0 · 끄면(옛 순서) 결과가 달라질 수 있어도 결정론은 같다 · 같은 시드 두 번 같은 해시', () => {
  const R = spec(); let combos = 0;
  for (let s = 1; s <= 10; s++) { const a = runArena(R, s); combos += a.summary.counts.combo ?? 0; }
  assert.ok(combos >= 10, `호응 ${combos}`);
  const O = spec(); O.arena!.combo!.simul = false;
  const a = runArena(O, 2), b = runArena(O, 2); assert.equal(a.summary.stateHash, b.summary.stateHash);
});

test('명세 판 ⑧ 성향이 읽히는 움직임(같은 판 안): 포치(보호 우선)는 약한 동료 곁(지킴·막아섬) · 라디아(라인 고수)는 자리 지킴 · 노르테(후방 유지)는 뒤에서 쏜다(가장 뒤 · 화살) — 시드 1~6 합', () => {
  const R = spec(); const c = { pochiGuard: 0, radiaHold: 0, norteBack: 0, ticks: 0, arrows: 0 };
  for (let s = 1; s <= 6; s++) {
    const w = createWorld(R, s), [po, ra, no] = ['포치', '라디아', '노르테'].map(n => byName(w, R, n));
    while (!w.result) {
      step(w, []); c.ticks++;
      for (const e of w.events) { if (e.type === 'intent' && e.id === po.id && (e.mode === 'guard' || e.reason === 'protect')) c.pochiGuard++; if (e.type === 'intent' && e.id === ra.id && e.mode === 'hold') c.radiaHold++; if (e.type === 'shoot' && e.src === no.id) c.arrows++; }
      const allies = [po, ra, no].filter(u => u.state !== 'dead' && u.mode !== MODE_RETREAT);
      if (no.state !== 'dead' && allies.length > 1 && allies.every(u => no.x <= u.x + 1e-9)) c.norteBack++;
    }
  }
  assert.ok(c.pochiGuard > 0 && c.radiaHold > 0 && c.arrows > 30, JSON.stringify(c));
  assert.ok(c.norteBack / c.ticks > 0.6, `노르테가 가장 뒤에 선 틱 비율 ${(c.norteBack / c.ticks).toFixed(2)}`);
});

test('명세 판 ⑨ 2차 — 팀 전술 칸이 전투로(원리 1절 🔵 «배치가 곧 전술»): 화면 길(formationRules + 칸) = 도구 길(specPlacedRules) — 기본 칸 · 포치 ↔ 노르테 칸 바꿈 모두 같은 결과 열쇠(같은 시드) · 칸을 바꾸면 결과가 달라진다 · 옛 판(칸 안 넘김)은 그대로', async () => {
  const { formationRules, defaultFormation, specPlacedRules, moveSlot } = await import('../src/game/arenaFormation.ts');
  const { initialTactics, moveKnight, TACTICS_DATA } = await import('../src/game/arenaTactics.ts');
  const { ARENA_SPEC, overlayRules, arenaRulesFrom } = await import('../src/game/arenaRules.ts');
  const { ARENA_TEXT } = await import('../src/game/arenaText.ts');
  const { SWAP } = await import('../tools/specBalance.ts');
  const A0 = overlayRules(arenaRulesFrom(base), ARENA_SPEC), f = defaultFormation(A0);
  const screen = (place: (st: ReturnType<typeof initialTactics>) => void) => { const st = initialTactics(TACTICS_DATA, f.ally.slice(0, f.size).map(p => p.type)); place(st); return formationRules(base, f, ARENA_TEXT, undefined, ARENA_SPEC, st.placed); };
  for (const seed of [1, 2, 3]) {
    assert.equal(runArena(screen(() => {}), seed).key, runArena(specPlacedRules(base), seed).key, `기본 칸 시드 ${seed}`);
    assert.equal(runArena(screen(SWAP), seed).key, runArena(specPlacedRules(base, () => {}, SWAP), seed).key, `칸 바꿈 시드 ${seed}`);
  }
  const sw = screen(SWAP).arena!.teams[0];
  assert.deepEqual(sw.map(k => [k.name, k.row, k.mission]), [['포치', 'back', 'marksman'], ['라디아', 'front', 'lineGuard'], ['노르테', 'front', 'lineGuard']]);
  const diff = [1, 2, 3, 4, 5].filter(s => runArena(screen(SWAP), s).key !== runArena(screen(() => {}), s).key).length;
  assert.ok(diff >= 3, `칸을 바꾸면 결과가 달라진다(${diff}/5)`);
  // 옮기기 규칙: 찬 칸·격자 밖은 안 옮김 · 열이 바뀌면 그 열에 없는 임무는 첫 임무
  const st = initialTactics(TACTICS_DATA, ['pochi', 'radia', 'norte']), p1 = { ...st.placed[1] };
  assert.equal(moveSlot(st, 0, 'front', p1.row), false, '찬 칸'); st.sel = 0; assert.equal(moveKnight(TACTICS_DATA, st, 9, 0), false, '격자 밖');
  assert.equal(moveSlot(st, 0, 'frontmost', 2), true); assert.equal(st.placed[0].mission, 'vanguard');
  // 옛 판: 칸을 안 넘기면 명단에 x·z 없음
  const old = formationRules(base, defaultFormation(arenaRulesFrom(base)), ARENA_TEXT);
  assert.ok(old.arena!.teams[0].every(k => k.x === undefined && k.z === undefined));
});
