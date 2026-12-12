// «직접 움직일 기사» 고르기(조작 다듬기 2026-11-16 — 스위치 · 전투 앞 화면(인카운트)에 얹는다): 아래 단추 줄 맨 앞에 단추 하나 — 누를 때마다 지켜보기 → 첫 기사 → 둘째 … → 지켜보기.
// 고른 기사의 칸(내 기사 격자)에 흰 테. UI 층 — 흐름 화면(arenaFlowScreen.ts)을 고치지 않고 그 카드 위에 얹는다(영지 화면의 «조작» 단추와 같은 값을 게임 층이 맞춘다).
import { h } from './dom.ts';
import { iconSvg } from './arenaIcons.ts';

export type PilotPickModel = { cur: number; names: string[]; cellOf: string[]; labels: { pickHead: string; pickNone: string; pickOn: string; pickHint: string } };
export function mountPilotPick(root: HTMLElement, m: PilotPickModel, onPick: (slot: number) => void): void {
  const card = root.querySelector<HTMLElement>('.ar-flow-card[data-kind="encounter"]'), btns = card?.querySelector<HTMLElement>('.ar-fl-btns'); if (!card || !btns) return;
  card.querySelector('.pp-pick')?.remove();
  const b = h('button', 'btn pp-pick'); btns.insertBefore(b, btns.firstChild); b.title = m.labels.pickHint;
  const i = h('i', '', b); i.innerHTML = iconSvg('hand'); const small = h('small', '', b, m.labels.pickHead); const name = h('b', '', b); small.dataset.cue = 'text';
  let cur = m.cur >= 0 && m.cur < m.names.length ? m.cur : -1;
  const paint = () => {
    name.textContent = cur < 0 ? m.labels.pickNone : m.labels.pickOn.replace('{name}', m.names[cur]); b.classList.toggle('on', cur >= 0); b.dataset.slot = String(cur);
    card.querySelectorAll<HTMLElement>('.ar-fl-acell').forEach(el => el.classList.toggle('pilot', cur >= 0 && el.dataset.cell === m.cellOf[cur]));
  };
  b.addEventListener('click', () => { cur = cur + 1 >= m.names.length ? -1 : cur + 1; paint(); onPick(cur); });
  paint();
}
