// 금지 낱말 한 곳(2026-11-16 3차 — 그대로-쓴-곳 목록 ㉱9): 유출 검사(arch ⑤)와 화면 글 검사(아레나 문구·팀 전술·던전)가 모두 여기서 불러 쓴다.
// 검사기라 낱말 자체가 필요하다 — 이 파일은 저장소에만 있고 빌드에 안 들어간다(tests/).
// 2026-11-16: 로마자 참고작 이름을 소문자·대문자 모두(대소문자 무시) 보탬 — 빠져 있어 빌드 두 판에 9곳씩 남았는데도 초록불이었다(㉱1).
// 2026-11-21: 점 그림 틀(공유받은 그림 엔진)의 원래 이름도 다른 게임의 이름이라 보탬 — 화면·빌드·우리 글에는 «점 그림 틀»이라고만 쓴다(사용 조건 파일 pixel/ThirdParty·pixel/assets/fonts 는 법적 표기라 그대로).

/** 참고작·분석 표시 이름(화면 글에도 빌드에도 나오면 안 됨) — 대소문자 무시. */
export const NAME_WORDS: readonly RegExp[] = [/eslabong/i, /에슬라봉/, /애슬라봉/, /크럼블/, /crumble/i, /cookie ?run/i, /쿠키런/, /원작/, /RG-\d/, /pixel[ _-]?q(?![a-z])/i];
/** 화면 글 검사용 한 줄 꼴(위 목록을 하나로). */
export const NAME_RE = new RegExp(NAME_WORDS.map(r => r.source).join('|'), 'i');
/** 빌드 유출 검사(arch ⑤): 이름 + 분석 흔적(경로·도구·출처 주석). */
export const LEAK_WORDS: (string | RegExp)[] = ['_역개발작업', '쿠키런크럼블', '/crumble/png', '/crumble/pack', 'crumbleRoot', '역개발', 'Ghidra', '디컴파일', /\b_source\b/, 'RG-', '크럼블', '원작', /eslabong/i, '에슬라봉', '애슬라봉', /crumble/i, /cookie ?run/i, /pixel[ _-]?q(?![a-z])/i];
