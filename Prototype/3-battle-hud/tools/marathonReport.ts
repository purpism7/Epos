// 여러 판 자동 돌림 결과 보기(추측판 2단계) — `npm run marathon` 뒤에: node tools/marathonReport.ts → test-results/phone-marathon.json 을 한 판 한 줄로 찍는다.
import { readFileSync } from 'node:fs';
const r = JSON.parse(readFileSync('test-results/phone-marathon.json', 'utf8')).result as { ok: boolean; error?: string; summary?: unknown; rows?: unknown[] };
console.log(`ok ${r.ok}`); console.log(JSON.stringify(r.summary));
for (const x of r.rows ?? []) console.log(JSON.stringify(x));
if (r.error) console.log(r.error);
