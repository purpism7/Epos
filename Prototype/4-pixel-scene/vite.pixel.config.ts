// 점 그림 장면(2026-11-21 시험 — 제제 결정 «통은 점 그림으로 입힌다»)의 둘째 입구. 지금 통(vite.config.ts · index.html · src/)은 그대로다.
// 뿌리 = pixel/ : 점 그림 틀의 그림 엔진(빌드 단계 없는 JS 모듈)과 우리 장면(pixel/scene/*.ts)이 같은 서버에서 돌고,
// 장면은 우리 시뮬(src/sim · src/game/arenaRules 등)을 «읽기만» 하는 얇은 층으로 바로 불러 쓴다(규칙 코드 복사 없음).
import { defineConfig, type Plugin } from 'vite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// 지금 통의 빌드(vite.config.ts)와 같은 약속: 실행본에서는 src/data/*.json 의 «_source»(출처 주석)를 뺀다 — 수치·키·순서는 그대로.
function stripSourceNotes(): Plugin {
  const dataDir = here('./src/data/');
  const strip = (v: unknown): unknown => Array.isArray(v) ? v.map(strip)
    : v !== null && typeof v === 'object' ? Object.fromEntries(Object.entries(v as Record<string, unknown>).filter(([k]) => k !== '_source').map(([k, x]) => [k, strip(x)]))
    : v;
  return {
    name: 'strip-source-notes', apply: 'build', enforce: 'pre',
    load(id) {
      const file = id.split('?')[0];
      if (!file.startsWith(dataDir) || !file.endsWith('.json')) return null;
      return JSON.stringify(strip(JSON.parse(readFileSync(file, 'utf8'))));
    },
  };
}

// 한글 점 글꼴(갈무리)의 사용 조건(SIL OFL 1.1) 전문을 실행본에 같이 싣는다(글꼴을 함께 나눌 때의 조건 — 화면에는 안 나온다).
function fontLicense(): Plugin {
  return { name: 'font-license', apply: 'build', generateBundle() { this.emitFile({ type: 'asset', fileName: 'fonts-OFL.txt', source: readFileSync(here('./pixel/assets/fonts/OFL.txt'), 'utf8') }); } };
}

export default defineConfig({
  root: here('./pixel'),
  base: './',
  publicDir: false,
  plugins: [stripSourceNotes(), fontLicense()],
  resolve: {
    // 점 그림 틀의 이펙트·그림 엔진이 쓰는 이름(틀은 importmap 으로 잇던 것)
    alias: [
      { find: /^pixelfx\/fx\/(.*)$/, replacement: here('./pixel/ThirdParty/pixelfx/src/fx/') + '$1' },
      { find: /^pixelfx$/, replacement: here('./pixel/ThirdParty/pixelfx/src/core/index.js') },
    ],
  },
  server: { port: 5197, strictPort: false, host: '127.0.0.1', fs: { allow: [here('.')] } },
  preview: { port: 5196, strictPort: false },
  build: {
    outDir: here('./dist-pixel'), emptyOutDir: true, target: 'es2022', sourcemap: false,
    rolldownOptions: { output: { legalComments: 'none' } },
  },
});
