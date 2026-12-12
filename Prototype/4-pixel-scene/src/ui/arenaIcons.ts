// 아레나 그림 아이콘(화면 지시서 2절 «기사 종류(검·창·마법 — 그림 아이콘)» + 2단계 «글 안 읽고 하기» — 경험 대장 2-7 R-1): 작은 SVG — 글꼴·이모지에 기대지 않아 기기마다 같은 모양.
// 문구 표(src/data/arenaText.json)가 이 이름을 가리킨다: 기사 종류(types.*.icon) · 성향(dispositions.*.icon) · 의도(intent.icon) · 전투 기록(logIcon) · 손맛 순간(moments.*.icon) · 보기 스위치(views.*.icon).
// 의도·성향은 같은 그림 체계를 쓴다(대장 2차 «편성 창 성향 아이콘도 같은 체계»): 방패 = 막아섬·보호 · 맞댄 두 칼 = 결투 · 뒤로 화살표 = 물러섬 · 깃발 = 자리 지킴 ·
// 과녁 = 마무리(약한 적) · 번개 = 돌파·뒤를 침 · 맞바꾸는 두 화살표 = 반격 · 앞 화살표 = 간다(가까운 적) · 겹 꺾쇠 = 쫓음 · 활 = 원거리부터 · 터짐 = 뭉친 곳 · 모래시계 = 아낌 · 닻 = 물러서지 않음 · «벽 ← » = 뒤에서 거리.
// 색 = currentColor(놓인 자리의 글자색을 따름) — 시험(tests/arenaRead.test.ts)이 문구 표의 아이콘 이름이 여기 다 있는지 본다.
// 방향 있는 그림(→ 간다 · ← 물러섬 · ←│ 뒤에서 거리 · » 쫓음 · 활)은 적 팀(오른쪽 → 왼쪽으로 온다)에선 좌우를 뒤집어 그린다(iconSvg 의 mirror — 검토 반영 2026-11-02: 적의 «→»가 «뒤로 간다»로 읽혔음).
const SVG = (body: string) => `<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const FILL = 'fill="currentColor" stroke="none"';

export const ICONS: Record<string, string> = {
  sword: SVG(`<path d="M20 4v3L9.6 17.4l-3-3L17 4z" ${FILL}/><path d="M4.6 12.6l6.8 6.8" stroke-width="2.4"/><path d="M7.4 16.6L3.6 20.4" stroke-width="2.6"/>`),
  lance: SVG(`<path d="M3.5 20.5L16 8" stroke-width="2.2"/><path d="M21 3l-1.6 6.4-4.8-4.8z" ${FILL}/><path d="M11.2 9.8l3 3" stroke-width="2"/>`),
  staff: SVG(`<path d="M12 22V10.5" stroke-width="2.4"/><circle cx="12" cy="6.4" r="3.4" ${FILL}/><path d="M5.5 4.5l1.6 1.6M18.5 4.5l-1.6 1.6M4.4 9.6h2.1M17.5 9.6h2.1" stroke-width="1.6"/>`),
  // 배속 줄의 정지·다시(글꼴의 ⏸ 는 기기마다 크기가 달라 그림으로)
  pause: SVG(`<rect x="6" y="5" width="4" height="14" rx="1" ${FILL}/><rect x="14" y="5" width="4" height="14" rx="1" ${FILL}/>`),
  play: SVG(`<path d="M7 5l12 7-12 7z" ${FILL}/>`),
  // 0.5× = 달팽이(검토 반영: 옛 «▶│»는 «다음·건너뛰기»로 읽혔음)
  slow: SVG(`<circle cx="14" cy="11.5" r="5.6" stroke-width="2.2"/><path d="M14 11.5a2.2 2.2 0 1 1 2.2 2.2" stroke-width="1.8"/><path d="M2.5 18.5h17.5c1.4 0 2.4-.9 2.4-2.2" stroke-width="2.4"/><path d="M4.6 18.2V13.6M7.2 18.2v-3.8" stroke-width="1.7"/>`),
  fast: SVG(`<path d="M2.5 5.5l9.5 6.5-9.5 6.5z" ${FILL}/><path d="M12 5.5l9.5 6.5-9.5 6.5z" ${FILL}/>`),
  // ── 영지(추측판 2026-11-16): 성 · 잔 · 허수아비 · 보석 · 손 ──
  castle: SVG(`<path d="M3 21V8.5h3V11h3V8.5h2V5.5h2v3h2V11h3V8.5h3V21z" ${FILL}/><path d="M10.2 21v-4.2a1.8 1.8 0 0 1 3.6 0V21" stroke="#000" stroke-opacity=".55" stroke-width="1.6"/><path d="M12 5.5V2.5h3.2l-1 1.2 1 1.2H12" stroke-width="1.4"/>`),
  mug: SVG(`<path d="M5 8h10v9.5a2.5 2.5 0 0 1-2.5 2.5h-5A2.5 2.5 0 0 1 5 17.5z" ${FILL}/><path d="M15 10.5h2.2a2.3 2.3 0 0 1 0 4.6H15" stroke-width="2"/><path d="M7.5 5.2c0-1.2 1-1.2 1-2.4M11.5 5.2c0-1.2 1-1.2 1-2.4" stroke-width="1.6"/>`),
  dummy: SVG(`<circle cx="12" cy="5.4" r="2.9" ${FILL}/><path d="M12 8.3V21" stroke-width="2.6"/><path d="M4.5 12h15" stroke-width="2.6"/><path d="M8 21h8" stroke-width="2.2"/>`),
  gem: SVG(`<path d="M7 3.5h10l4.2 5.2L12 21 2.8 8.7z" ${FILL}/><path d="M2.8 8.7h18.4M9 3.5L7.6 8.7 12 21l4.4-12.3L15 3.5" stroke="#000" stroke-opacity=".5" stroke-width="1.2"/>`),
  expand: SVG(`<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke-width="2.2"/>`),
  hand: SVG(`<circle cx="12" cy="12" r="8.8" stroke-width="2"/><circle cx="12" cy="12" r="3.6" ${FILL}/><path d="M12 5v1.6M12 17.4V19M5 12h1.6M17.4 12H19" stroke-width="1.8"/>`),
  // ── 의도·성향(같은 체계) ──
  go: SVG('<path d="M4 12h14" stroke-width="2.6"/><path d="M12.5 6l6 6-6 6" stroke-width="2.6"/>'),
  target: SVG(`<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="1.6" ${FILL}/>`),
  shield: SVG(`<path d="M12 2.5l8 3.2v5.6c0 4.8-3.3 8.6-8 10.4-4.7-1.8-8-5.6-8-10.4V5.7z" ${FILL}/>`),
  swords: SVG('<path d="M4 4l11 11M20 4L9 15" stroke-width="2.4"/><path d="M12.6 17.8l5.2-5.2M6.2 12.6l5.2 5.2" stroke-width="2.2"/><path d="M15.8 15.8l4.2 4.2M8.2 15.8L4 20" stroke-width="2.6"/>'),
  bolt: SVG(`<path d="M13.5 2L4.5 13.6h6.6L9.8 22l9.4-12.2h-6.6z" ${FILL}/>`),
  burst: SVG(`<path d="M12 1.8l2.1 5.6 5.1-3.2-2.1 5.7 5.6 2.1-5.6 2.1 2.1 5.7-5.1-3.2L12 22.2l-2.1-5.6-5.1 3.2 2.1-5.7L1.3 12l5.6-2.1-2.1-5.7 5.1 3.2z" ${FILL}/>`),
  back: SVG('<path d="M20 12H6" stroke-width="2.6"/><path d="M11 6l-6 6 6 6" stroke-width="2.6"/><path d="M16 7.5h5M16 16.5h5" stroke-width="1.7"/>'),
  flag: SVG(`<path d="M6 21.5V3" stroke-width="2.4"/><path d="M6.5 3.5h12l-3 4.2 3 4.3h-12z" ${FILL}/>`),
  rear: SVG('<path d="M19 3.5v17" stroke-width="3"/><path d="M14.5 12H3.5" stroke-width="2.4"/><path d="M8 7.5L3.5 12 8 16.5" stroke-width="2.4"/>'),
  hourglass: SVG(`<path d="M5 2.8h14M5 21.2h14" stroke-width="2.2"/><path d="M7 3.2h10l-5 8.8z"/><path d="M12 12l5 8.8H7z" ${FILL}/>`),
  anchor: SVG('<circle cx="12" cy="5" r="2.2"/><path d="M12 7.2V21" stroke-width="2.4"/><path d="M7.5 11h9"/><path d="M3.8 13.8c.4 4.2 3.9 7.2 8.2 7.2s7.8-3 8.2-7.2" stroke-width="2.2"/>'),
  chase: SVG('<path d="M4.5 5.5l6.5 6.5-6.5 6.5" stroke-width="2.6"/><path d="M12.5 5.5L19 12l-6.5 6.5" stroke-width="2.6"/>'),
  counter: SVG('<path d="M3.5 8.2h15" stroke-width="2.3"/><path d="M14.5 4l4.2 4.2-4.2 4.2" stroke-width="2.3"/><path d="M20.5 15.8h-15" stroke-width="2.3"/><path d="M9.5 11.6l-4.2 4.2 4.2 4.2" stroke-width="2.3"/>'),
  bow: SVG('<path d="M6.5 2.8c7.5 3.4 7.5 15 0 18.4" stroke-width="2.4"/><path d="M6.5 2.8v18.4" stroke-width="1.2"/><path d="M3.5 12h16.5" stroke-width="2"/><path d="M17 8.8l3.2 3.2-3.2 3.2" stroke-width="2"/>'),
  gather: SVG(`<circle cx="12" cy="12" r="2.4" ${FILL}/><path d="M3.5 3.5l4.8 4.8M20.5 3.5l-4.8 4.8M3.5 20.5l4.8-4.8M20.5 20.5l-4.8-4.8"/><path d="M8.6 4.4v4.2H4.4M15.4 4.4v4.2h4.2M8.6 19.6v-4.2H4.4M15.4 19.6v-4.2h4.2"/>`),
  // ── 전투 기록 줄 · 손맛 순간 ──
  down: SVG(`<path d="M12 2.6a7.4 7.4 0 0 0-7.4 7.4c0 2.7 1.4 5 3.4 6.3v3.6h8v-3.6c2-1.3 3.4-3.6 3.4-6.3A7.4 7.4 0 0 0 12 2.6z" ${FILL}/><circle cx="9.2" cy="10.6" r="1.9" fill="#000" fill-opacity=".72" stroke="none"/><circle cx="14.8" cy="10.6" r="1.9" fill="#000" fill-opacity=".72" stroke="none"/><path d="M10.2 19.6v-2.2M13.8 19.6v-2.2" stroke="#000" stroke-opacity=".6" stroke-width="1.3"/>`),
  star: SVG(`<path d="M12 2.4l2.9 6.2 6.7.8-5 4.6 1.4 6.6L12 17.3l-6 3.3 1.4-6.6-5-4.6 6.7-.8z" ${FILL}/>`),
  break: SVG('<circle cx="12" cy="12" r="8.6" stroke-width="2.4"/><path d="M6 18L18 6" stroke-width="2.6"/>'),
  tactic: SVG(`<path d="M3 9.6v4.8h4.2l9 5.1V4.5l-9 5.1z" ${FILL}/><path d="M19.3 8.6c1.3 1.6 1.3 5.2 0 6.8" stroke-width="2"/>`),
  sweep: SVG('<path d="M2.8 15.6C6.6 7.4 15.8 4.8 21 8.6" stroke-width="2.6"/><path d="M4.8 20C8.6 14.6 15.6 12.6 20 15.4" stroke-width="1.8"/><path d="M17.6 4.6l3.6 4.1-5 1.6" stroke-width="2.2"/>'),
  save: SVG('<path d="M12 2.5l8 3.2v5.6c0 4.8-3.3 8.6-8 10.4-4.7-1.8-8-5.6-8-10.4V5.7z" stroke-width="2.2"/><path d="M12 7.6v8M8 11.6h8" stroke-width="2.6"/>'),
  // ── 보기 스위치(성향 꼬리표 · 노리는 선 · 의도 아이콘 · 보조 글 · 말풍선 · 판단 보기 · 전투 기록) ──
  tag: SVG(`<path d="M3 4.5v6.3l9.7 9.7 7.8-7.8L10.8 3H4.5A1.5 1.5 0 0 0 3 4.5z" ${FILL}/><circle cx="7.6" cy="7.6" r="1.6" fill="#000" fill-opacity=".6" stroke="none"/>`),
  lines: SVG(`<circle cx="4.5" cy="18.5" r="2.4" ${FILL}/><path d="M6.5 16.5L18 5" stroke-width="2.2"/><path d="M12 5h6v6" stroke-width="2.2"/>`),
  intent: SVG('<circle cx="12" cy="12" r="9" stroke-width="2.2"/><path d="M7.5 12h8" stroke-width="2.4"/><path d="M12.5 8.2l3.8 3.8-3.8 3.8" stroke-width="2.4"/>'),
  words: SVG('<path d="M4 6h16M4 12h16M4 18h10" stroke-width="2.4"/>'),
  bubble: SVG(`<path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9a1.5 1.5 0 0 1-1.5 1.5h-8.5L6 21v-4.5H4A1.5 1.5 0 0 1 2.5 15V6A1.5 1.5 0 0 1 4 4.5z" ${FILL}/>`),
  judge: SVG('<circle cx="10.5" cy="10.5" r="6.5" stroke-width="2.4"/><path d="M15.4 15.4l5.6 5.6" stroke-width="2.8"/><path d="M7.8 10.5h5.4M10.5 7.8v5.4" stroke-width="1.8"/>'),
  // 행동 보기(4단계 2026-11-03 — 경험 대장 2-8 HG-2) = 목록에서 한 줄이 켜진 모양(위 줄 채움 = 지금 고른 행동)
  actions: SVG(`<rect x="3" y="3.5" width="18" height="6.2" rx="1.8" ${FILL}/><path d="M5 14h14M5 19h10" stroke-width="2.6"/>`),
  log: SVG(`<circle cx="4.5" cy="6" r="1.6" ${FILL}/><circle cx="4.5" cy="12" r="1.6" ${FILL}/><circle cx="4.5" cy="18" r="1.6" ${FILL}/><path d="M9 6h11M9 12h11M9 18h11" stroke-width="2.2"/>`),
  // ── 팀 전술(검토 반영: 옛 그림 → · 🛡 · 🏷 가 «간다»·«보호»·«성향 단추»와 겹쳤음) — 공격형 = 칼끝(위로 치켜든 칼) · 방어형 = 성벽 · 유연형 = 물결 ──
  tacAttack: SVG(`<path d="M12 21.5V9.5" stroke-width="2.6"/><path d="M12 1.8l4 7.4H8z" ${FILL}/><path d="M7 16.2h10" stroke-width="2.6"/>`),
  tacDefend: SVG(`<path d="M2.8 21V8.6h3.5v3h3.6v-3h4.2v3h3.6v-3h3.5V21z" ${FILL}/><path d="M9.8 21v-4.2a2.2 2.2 0 0 1 4.4 0V21" fill="#000" fill-opacity=".55" stroke="none"/>`),
  tacFlex: SVG('<path d="M2.5 9.5c2.4-3.2 4.8-3.2 7.2 0s4.8 3.2 7.2 0 3.6-2.4 4.6-1.6" stroke-width="2.4"/><path d="M2.5 16.5c2.4-3.2 4.8-3.2 7.2 0s4.8 3.2 7.2 0 3.6-2.4 4.6-1.6" stroke-width="2.4"/>'),
  // ── 결과 창(검토 반영: 승패를 글자 색으로만 알렸음) — 이김 = 왕관 · 짐 = 깨진 방패 · 무승부 = 저울 ──
  crown: SVG(`<path d="M3 18.2L1.8 7.6l5.4 4.2L12 4.6l4.8 7.2 5.4-4.2L21 18.2z" ${FILL}/><path d="M3.4 21h17.2" stroke-width="2.4"/>`),
  broken: SVG('<path d="M12 2.5l8 3.2v5.6c0 4.8-3.3 8.6-8 10.4-4.7-1.8-8-5.6-8-10.4V5.7z" stroke-width="2.2"/><path d="M12.6 3.2l-2.4 5.6 3.2 3-2.8 4.6 1 4.8" stroke-width="2.2"/>'),
  scales: SVG(`<path d="M12 3.2v17.6M6 21h12M4.6 6.4h14.8" stroke-width="2.2"/><path d="M4.6 6.6L2 13.2h5.2zM19.4 6.6l-2.6 6.6H22z" ${FILL}/>`),
  // ── 오른쪽 위 모서리 단추(검토 반영: 🔊·📊 그림 문자는 글 숨김에서 빈 단추가 됨) — 소리 · 소리 끔 · 성능 표 · 편성(기사 셋) ──
  sound: SVG(`<path d="M3.5 9h4.2l5.3-4.4v14.8L7.7 15H3.5z" ${FILL}/><path d="M16.2 8.6c1.6 1.9 1.6 4.9 0 6.8M18.8 6c3 3.4 3 8.6 0 12" stroke-width="2"/>`),
  mute: SVG(`<path d="M3.5 9h4.2l5.3-4.4v14.8L7.7 15H3.5z" ${FILL}/><path d="M16 9l5.5 6M21.5 9L16 15" stroke-width="2.2"/>`),
  chart: SVG('<path d="M3 21h18" stroke-width="2"/><path d="M6 18v-6M11 18V6M16 18v-9M20.5 18v-3.5" stroke-width="2.8"/>'),
  roster: SVG(`<circle cx="5.6" cy="8.4" r="2.4" ${FILL}/><circle cx="12" cy="6" r="2.4" ${FILL}/><circle cx="18.4" cy="8.4" r="2.4" ${FILL}/><path d="M2.4 18.6c0-3.2 1.4-5.4 3.2-5.4s3.2 2.2 3.2 5.4M8.8 16.2c0-3.2 1.4-5.4 3.2-5.4s3.2 2.2 3.2 5.4M15.2 18.6c0-3.2 1.4-5.4 3.2-5.4s3.2 2.2 3.2 5.4" stroke-width="1.9"/>`),
  // ── 편성 창 시드 «무작위»(옛 ↻ 글자는 글 숨김에서 사라짐) — 주사위 ──
  dice: SVG(`<rect x="3.2" y="3.2" width="17.6" height="17.6" rx="3.6" stroke-width="2.2"/><circle cx="8" cy="8" r="1.7" ${FILL}/><circle cx="16" cy="8" r="1.7" ${FILL}/><circle cx="12" cy="12" r="1.7" ${FILL}/><circle cx="8" cy="16" r="1.7" ${FILL}/><circle cx="16" cy="16" r="1.7" ${FILL}/>`),
  // ── 던전(7단계 2026-11-03 — 노드맵 칸·몬스터 카드 · 참고 그림의 체계: 불 = 전투 · » = 정예 · 하트 = 휴식 · ? = 이벤트 · 주머니 = 보물 · 해골 = 보스 · 덩어리 = 잡몹 · 장검·갑옷·반지 = 전리품 3부위 · 유물 = 빛나는 결정) ──
  fire: SVG(`<path d="M12 2.5c.6 3.2 3.4 4.6 4.6 7.4 1.4 3.2.2 6.6-2.4 8.6.4-2.2-.4-4-2.2-5.2-.2 2-1.4 3-2.6 4.2-1.2-2.4-.6-4.8 1-6.6-.4 1.2 0 2.2.8 2.8.6-3.6-1.4-6.6 .8-11.2z" ${FILL}/><path d="M12 21.5c-3.4 0-6-2.4-6-5.6 0-1.6.6-3 1.6-4.2" stroke-width="2"/>`),
  elite: SVG('<path d="M5 5l6.5 7L5 19" stroke-width="2.8"/><path d="M12.5 5l6.5 7-6.5 7" stroke-width="2.8"/>'),
  heart: SVG(`<path d="M12 20.6S3.4 15.2 3.4 9.2A4.6 4.6 0 0 1 12 6.6a4.6 4.6 0 0 1 8.6 2.6c0 6-8.6 11.4-8.6 11.4z" ${FILL}/>`),
  question: SVG(`<path d="M8.4 8.6a3.6 3.6 0 1 1 5.4 3.1c-1.2.8-1.8 1.6-1.8 3" stroke-width="2.6"/><circle cx="12" cy="18.8" r="1.6" ${FILL}/>`),
  pouch: SVG(`<path d="M8 5.5h8l-1.2 2.6c3 1.2 5 3.8 5 7 0 3.6-3.4 6.4-7.8 6.4S4.2 18.7 4.2 15.1c0-3.2 2-5.8 5-7z" ${FILL}/><path d="M9 8h6" stroke="#000" stroke-opacity=".55" stroke-width="1.6"/><path d="M10.5 14.2h3" stroke="#000" stroke-opacity=".5" stroke-width="1.6"/>`),
  skull: SVG(`<path d="M12 2.6a7.6 7.6 0 0 0-7.6 7.6c0 2.8 1.5 5.2 3.6 6.5V20h8v-3.3c2.1-1.3 3.6-3.7 3.6-6.5A7.6 7.6 0 0 0 12 2.6z" ${FILL}/><circle cx="9" cy="10.4" r="2" fill="#000" fill-opacity=".75" stroke="none"/><circle cx="15" cy="10.4" r="2" fill="#000" fill-opacity=".75" stroke="none"/><path d="M11 14.6l1-1.6 1 1.6z" fill="#000" fill-opacity=".6" stroke="none"/><path d="M10 20v-2.2M12 20v-2.2M14 20v-2.2" stroke="#000" stroke-opacity=".6" stroke-width="1.3"/>`),
  blob: SVG(`<path d="M12 4.2c4.2 0 7.4 3.4 7.4 7.8 0 2.2-.8 4.1-2.2 5.4l1.2 2.8-3.2-1.4c-1 .4-2.1.6-3.2.6s-2.2-.2-3.2-.6l-3.2 1.4 1.2-2.8A7.6 7.6 0 0 1 4.6 12c0-4.4 3.2-7.8 7.4-7.8z" ${FILL}/><circle cx="9.6" cy="11.6" r="1.4" fill="#000" fill-opacity=".7" stroke="none"/><circle cx="14.4" cy="11.6" r="1.4" fill="#000" fill-opacity=".7" stroke="none"/>`),
  armor: SVG(`<path d="M7 4.5L12 3l5 1.5 3 3.2-2.2 2.8-.8-.8V20H7V9.7l-.8.8L4 7.7z" ${FILL}/><path d="M12 9v9" stroke="#000" stroke-opacity=".5" stroke-width="1.6"/>`),
  ring: SVG(`<circle cx="12" cy="14" r="6" stroke-width="2.6"/><path d="M9.2 7.4L12 3.2l2.8 4.2z" ${FILL}/>`),
  relic: SVG(`<path d="M12 2.4l5 5.6-5 13.6-5-13.6z" ${FILL}/><path d="M7 8h10M12 2.4v18.2" stroke="#000" stroke-opacity=".45" stroke-width="1.4"/><path d="M3.5 6l1.6 1.6M20.5 6l-1.6 1.6M4.2 13.6h2M17.8 13.6h2" stroke-width="1.6"/>`),
  // ── 정지 중 예약된 팀 전술(검토 반영: 첫 누름에 아무 표시가 없었음) — 시계 ──
  clock: SVG('<circle cx="12" cy="12" r="8.6" stroke-width="2.2"/><path d="M12 7v5.2l3.4 2.2" stroke-width="2.2"/>'),
  // 9단계(연계): 고리 둘 = 연계(관계) · 퍼지는 원 = 넓히기(특화 짝 «공명 강타») · 작은 칼날 = 일반기 · 눈꽃 = 얼음 화살
  link: SVG('<path d="M10.2 13.8a4.2 4.2 0 0 0 5.9 0l3.2-3.2a4.2 4.2 0 0 0-5.9-5.9l-1.2 1.2" stroke-width="2.4"/><path d="M13.8 10.2a4.2 4.2 0 0 0-5.9 0l-3.2 3.2a4.2 4.2 0 0 0 5.9 5.9l1.2-1.2" stroke-width="2.4"/>'),
  widen: SVG(`<circle cx="12" cy="12" r="3" ${FILL}/><circle cx="12" cy="12" r="6.4" stroke-width="2"/><path d="M12 1.6v2.6M12 19.8v2.6M1.6 12h2.6M19.8 12h2.6M4.6 4.6l1.9 1.9M17.5 17.5l1.9 1.9M19.4 4.6l-1.9 1.9M6.5 17.5l-1.9 1.9" stroke-width="2.2"/>`),
  bash: SVG(`<path d="M8 4l6.5 2.4v4.4c0 3.7-2.6 6.6-6.5 7.8" stroke-width="2.2"/><path d="M16 12h5.5M18.6 8.8l2.9 3.2-2.9 3.2" stroke-width="2.4"/>`),
  thrust: SVG(`<path d="M3 12h13" stroke-width="2.6"/><path d="M21.5 12l-6.5 3.6V8.4z" ${FILL}/><path d="M5 8.2h4M5 15.8h4" stroke-width="1.8"/>`),
  frost: SVG('<path d="M12 2.5v19M3.8 7.2l16.4 9.6M20.2 7.2L3.8 16.8" stroke-width="2"/><path d="M9.6 4.4L12 6.6l2.4-2.2M9.6 19.6L12 17.4l2.4 2.2" stroke-width="1.8"/>'),
};

/** 방향 있는 그림 — 적 팀(오른쪽에서 왼쪽으로 온다)이면 좌우를 뒤집는다(mirror). */
export const DIRECTIONAL: ReadonlySet<string> = new Set(['go', 'back', 'rear', 'chase', 'bow']);

/** 이름 → SVG 글(모르는 이름이면 검). mirror = 적 팀 — 방향 있는 그림(DIRECTIONAL)만 좌우를 뒤집는다. */
export function iconSvg(name: string, mirror = false): string {
  const svg = ICONS[name] ?? ICONS.sword;
  return mirror && DIRECTIONAL.has(name) ? svg.replace('<svg ', '<svg style="transform:scaleX(-1)" ') : svg;
}
