// 리플레이 파일 재생 — 결과 화면 «리플레이 기록 저장»으로 받은 JSON 을 Node 에서 다시 돌려 요약·해시를 비교한다.
// 쓰임: npm run replay -- ~/Downloads/epos-replay-seed1-tick1234.json
import { readFileSync } from 'node:fs';
import type { Rules } from '../src/sim/rules.ts';
import { runReplay, type ReplayLog, type BattleSummary } from '../src/sim/replay.ts';

const file = process.argv[2];
if (!file) { console.log('쓰임: npm run replay -- <리플레이.json>'); process.exit(2); }
const data = JSON.parse(readFileSync(file, 'utf8')) as { format?: string; rules?: Rules; log: ReplayLog; summary?: BattleSummary };
if (!data.rules) { console.log('이 파일에는 규칙이 없다(옛 형식) — 저장 당시 규칙과 지금 rules.json 이 같을 때만 재현된다.'); process.exit(1); }
const re = runReplay(data.rules, data.log);
const same = data.summary ? re.summary.stateHash === data.summary.stateHash && re.summary.eventsHash === data.summary.eventsHash : null;
console.log(JSON.stringify({ 재현: same === null ? '비교할 요약 없음' : same ? '같음' : '다름 ⚠', 틱: re.summary.endTick, 결과: re.summary.outcome, 상태해시: re.summary.stateHash, 이벤트해시: re.summary.eventsHash, 명령수: data.log.commands.length }, null, 1));
process.exit(same === false ? 1 : 0);
