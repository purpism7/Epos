import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 추출 그림을 읽던 개발 서버 길은 2026-11-16 제제 결정으로 뺐다 — 02_시스템설계/추출그림-끊기-2026-11-16.md

// 팀 전달용 실행본(dist·dist-single)에서는 src/data/*.json 의 «_source»(출처 주석) 를 모든 깊이에서 뺀다 — 2026-10-27 제제 결정
// «참고 자료에서 온 수치 처리: 출처 문장·라벨만 제거, 수치 유지». 수치·키·순서는 그대로(JSON.parse 순서 유지, 정렬 없음 = 결정론).
// 개발 서버(apply: 'build' 라 serve 에선 안 돎)·Node 시험(tests/*.test.ts 는 파일을 직접 읽음)에서는 _source 가 그대로 — 제제의 작업 기록.
// transform 이 아니라 load(enforce: 'pre') 로 «원문» 자체를 바꾸는 이유: 소스맵 sourcesContent 에도 원문이 남지 않게.
function stripSourceNotes(): Plugin {
  const dataDir = fileURLToPath(new URL('./src/data/', import.meta.url));
  const strip = (v: unknown): unknown => Array.isArray(v) ? v.map(strip)
    : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== '_source').map(([k, x]) => [k, strip(x)]))
    : v;
  return {
    name: 'strip-source-notes',
    apply: 'build',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0];
      if (!file.startsWith(dataDir) || !file.endsWith('.json')) return null;
      return JSON.stringify(strip(JSON.parse(readFileSync(file, 'utf8'))));
    },
  };
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [stripSourceNotes(), ...(mode === 'single' ? [viteSingleFile()] : [])],
  build: {
    outDir: mode === 'single' ? 'dist-single' : 'dist', target: 'es2022', sourcemap: mode !== 'single',
    // 소스맵에 소스 «원문»(sourcesContent — TS 주석의 출처 문장까지 통째로)을 넣지 않는다(같은 2026-10-27 결정). 파일·줄 대응(mappings)은 남아 디버깅은 됨.
    rolldownOptions: { output: { sourcemapExcludeSources: true } },
  },
  server: { port: 5198, strictPort: true, host: '127.0.0.1' },
}));
