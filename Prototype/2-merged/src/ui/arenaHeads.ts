// 아레나 머리 위 «읽힘 층»(v0 화면 2단계 — 지시서 3-2·3-4 · 경험 대장 2-7 R-1): 기사마다 머리 위 한 줄에
//   [성향 꼬리표(성향 색 알약 + 성향 그림 + 짧은 글)] + 그 왼쪽에 [의도 그림(둥근 판 — 테두리 = 팀 색: 아군 파랑 · 적 빨강)] · 그 위에 (보조 글) 의도가 바뀐 직후 짧은 말 ·
//   필살기 준비 점(체력 막대 오른쪽 끝 — 준비되면 반짝) · 판단 보기 후보 순위(1·2·3).
// 의도 그림은 «보일 때만» 뜬다(게임 층이 규칙으로 고름 — 빈 그림 = 숨김, 자리는 꼬리표 왼쪽 바깥이라 꼬리표가 흔들리지 않는다 · 검토 반영 2026-11-02).
// 적 팀(오른쪽에서 왼쪽으로 온다)은 방향 있는 그림(→ · ← · ←│ · » · 활)을 좌우로 뒤집는다(검토 반영: 적의 «→»가 «뒤로 간다»로 읽혔음).
// 판 크기 = 화면 높이에 맞춘 배율(scale) · 다른 판과 겹치면 꼬리표를 그림 알약만(compact — 4 대 4 카드와 같은 방식).
// 그림·색이 먼저, 글은 보조(작게 · 켜기·끄기). 체력 막대(아군 초록 · 적 빨강)는 겹 표시(Overlays.bar)가 그대로 그린다 — 이 판은 그 바로 위에 선다.
// UI 층 — 시뮬을 모른다: 게임 층(src/game/arenaRead.ts)이 기사 목록(setKnights)과 프레임마다 화면 좌표·그림 이름·글(update)을 넘긴다. 값이 바뀔 때만 DOM 을 쓴다.
import { h, setStyle, setText, toggle } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type HeadSpec = { id: number; team: 0 | 1; name: string; tag: string; color: string; icon: string };
export type HeadState = {
  /** 체력 막대 기준점(머리 위 — 화면 px) · null = 숨김(화면 밖·쓰러짐) */
  at: { x: number; y: number } | null;
  /** 지금 보일 의도 그림 이름(src/ui/arenaIcons.ts — '' = 숨김) */
  intentIcon: string;
  /** 의도 그림 크기 배율(바뀐 직후 커졌다 돌아옴 — 게임 층이 시뮬 틱으로 계산 ★6) */
  intentScale: number;
  /** 보조 글(의도가 바뀐 직후만 — 빈 글 = 없음) · 투명도 0~1 */
  say: string; sayAlpha: number;
  /** 필살기 상태(none · ready · casting · cool · hold · dead) */
  ult: string;
  /** 판단 보기 후보 순위(0 = 없음) · 판단 보기로 고른 기사 */
  rank: number; picked: boolean;
  /** 다른 판과 겹침 → 꼬리표를 그림 알약만 */
  compact: boolean;
};
/** scale = 판 크기 배율(게임 층 — 화면 높이에 맞춤) */
export type HeadShow = { tags: boolean; intent: boolean; words: boolean; name: boolean; scale: number };
/** 자리(px — 게임 층이 화면 값 DEFAULT_VIEW.arena.heads 에서 넘긴다): plateUp = 체력 막대 위로 · ultDx·ultDy = 필살기 점(막대 오른쪽 끝 옆) */
export type HeadLayout = { plateUp: number; ultDx: number; ultDy: number };

type El = { root: HTMLElement; say: HTMLElement; rank: HTMLElement; intent: HTMLElement; tag: HTMLElement; name: HTMLElement; ult: HTMLElement; icon: string; flip: boolean };

export class ArenaHeads {
  readonly layer: HTMLElement;
  private els: El[] = [];
  private show: HeadShow = { tags: true, intent: true, words: true, name: false, scale: 1 };
  private lay: HeadLayout;
  constructor(parent: HTMLElement, layout: HeadLayout) {
    this.lay = layout;
    // 겹 표시(피해 숫자·말풍선)보다 아래에 깔리게 #ui 맨 앞에 둔다
    this.layer = h('div', 'ah-layer');
    parent.prepend(this.layer);
  }
  /** 새 판: 기사 목록(게임 층이 고른 순서 — update 도 같은 순서). */
  setKnights(specs: readonly HeadSpec[]): void {
    this.layer.replaceChildren(); this.els = [];
    for (const s of specs) {
      const flip = s.team === 1;
      const root = h('div', 'ah ' + (s.team === 0 ? 'ally' : 'enemy'), this.layer); root.dataset.id = String(s.id); root.dataset.item = 'head';
      const say = h('div', 'ah-say', root); say.dataset.cue = 'icon';
      const row = h('div', 'ah-row', root);
      const intent = h('div', 'ah-intent', row); intent.dataset.cue = 'icon';
      const tag = h('div', 'ah-tag' + (s.tag ? '' : ' none'), row); tag.dataset.cue = 'icon'; tag.style.setProperty('--tag', s.color); tag.title = s.tag;   // 꼬리표 없음(던전 몬스터) = 안 그림(.none)
      const ti = h('i', '', tag); ti.innerHTML = iconSvg(s.icon, flip); h('b', '', tag, s.tag);
      const rank = h('div', 'ah-rank', row);
      const name = h('div', 'ah-name', root, s.name);
      const ult = h('div', 'ah-ult ' + (s.team === 0 ? 'ally' : 'enemy'), this.layer); ult.dataset.cue = 'shape'; ult.dataset.item = 'head-ult';
      this.els.push({ root, say, rank, intent, tag, name, ult, icon: '-', flip });
    }
    this.applyShow();
  }
  setShow(s: HeadShow): void {
    const changed = s.tags !== this.show.tags || s.intent !== this.show.intent || s.words !== this.show.words || s.name !== this.show.name;
    this.show = { ...s }; if (changed) this.applyShow();
  }
  private applyShow(): void {
    // 8단계(1초 층 2026-11-03): 성향 꼬리표 기본 = 그림 알약만(iconly) — 글은 보조 글 G 를 켜면(연구 노트 3절 ③ «꼬리표를 아이콘만으로»)
    for (const e of this.els) { toggle(e.tag, 'off', !this.show.tags); toggle(e.tag, 'iconly', !this.show.words); toggle(e.root, 'notag', !this.show.tags); toggle(e.intent, 'off', !this.show.intent); toggle(e.name, 'off', !this.show.name); }
  }
  get visible(): boolean { return !this.layer.classList.contains('hidden'); }
  hide(): void { this.layer.classList.add('hidden'); }
  /** 프레임마다(실제 시간 — 정지 중에도 자리는 따라감): 기준점 · 의도 그림 · 보조 글 · 필살기 점 · 판단 보기 순위 · 겹침. */
  update(states: readonly HeadState[]): void {
    this.layer.classList.remove('hidden');
    const k = this.show.scale, L = this.lay;
    states.forEach((s, i) => {
      const e = this.els[i]; if (!e) return;
      if (!s.at) { setStyle(e.root, 'display', 'none'); setStyle(e.ult, 'display', 'none'); return; }
      setStyle(e.root, 'display', 'flex'); setStyle(e.ult, 'display', s.ult === 'none' ? 'none' : 'block');
      setStyle(e.root, 'transform', `translate(${s.at.x.toFixed(0)}px, ${(s.at.y - L.plateUp * k).toFixed(0)}px) translate(-50%, -100%) scale(${k.toFixed(3)})`);
      setStyle(e.ult, 'transform', `translate(${(s.at.x + L.ultDx).toFixed(0)}px, ${(s.at.y + L.ultDy).toFixed(0)}px) translate(-50%, -50%)`);
      if (e.ult.dataset.kind !== s.ult) e.ult.dataset.kind = s.ult;
      if (e.icon !== s.intentIcon) { e.icon = s.intentIcon; e.intent.innerHTML = s.intentIcon ? iconSvg(s.intentIcon, e.flip) : ''; e.intent.dataset.icon = s.intentIcon; toggle(e.intent, 'empty', !s.intentIcon); }
      setStyle(e.intent, 'transform', s.intentScale > 1.001 ? `scale(${s.intentScale.toFixed(3)})` : 'none');
      const say = this.show.words && s.say ? s.say : '';
      setText(e.say, say); setStyle(e.say, 'opacity', say ? s.sayAlpha.toFixed(2) : '0'); toggle(e.say, 'on', !!say);
      setText(e.rank, s.rank > 0 ? String(s.rank) : ''); toggle(e.rank, 'on', s.rank > 0);
      toggle(e.root, 'picked', s.picked); toggle(e.root, 'compact', s.compact);
    });
  }
}
