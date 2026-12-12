// «더 있음» 표시([전투] 다듬기 2차 2026-11-16 — 검수: 낮은 화면에서 가운데 묶음이 아래로 잘려 끌어야 하는데 그 표시가 없다):
//   세로로 끌리는 묶음에 붙인다 — 아래에 안 보이는 것이 남아 있으면 그 묶음의 아래 가장자리에 그림자 + ▾ 를 얹는다(끝까지 내렸거나 다 보이면 숨김).
//   표시는 묶음 «안»이 아니라 묶음의 부모에 따로 얹는 조각(.ar-more)이다 — 묶음 안에 넣으면 그 높이만큼 내용이 늘어 «끌 것이 없던 화면»까지 끌리게 된다(실측: 인카운트 844×390).
//   끌 때 · 크기가 바뀔 때 · 안의 내용이 바뀔 때 다시 잰다. 누를 수 없고(pointer-events 없음) 자리를 차지하지 않는다. UI 층 — 화면만.
export function watchMore(el: HTMLElement, slackPx = 6): void {
  let queued = false, hint: HTMLElement | null = null;
  const check = () => {
    queued = false;
    const host = el.parentElement; if (!host || !el.isConnected) { hint?.remove(); hint = null; return; }
    const more = el.clientHeight > 0 && el.scrollHeight - el.clientHeight - el.scrollTop > slackPx;
    el.dataset.more = more ? '1' : '0';
    if (!more) { if (hint) hint.classList.remove('on'); return; }
    if (!hint || hint.parentElement !== host) { hint?.remove(); hint = document.createElement('div'); hint.className = 'ar-more'; hint.textContent = '▾'; hint.setAttribute('aria-hidden', 'true'); host.appendChild(hint); }
    // 묶음의 아래 가장자리에 맞춘다(부모 기준 — 부모가 자리 기준이 아니면 CSS 가 position: relative 를 준다)
    const a = el.getBoundingClientRect(), b = host.getBoundingClientRect();
    hint.style.left = `${a.left - b.left + host.scrollLeft}px`; hint.style.width = `${a.width}px`; hint.style.top = `${a.bottom - b.top + host.scrollTop - hint.offsetHeight}px`;
    hint.classList.add('on');
  };
  const ask = () => { if (queued) return; queued = true; requestAnimationFrame(check); };
  el.addEventListener('scroll', ask, { passive: true });
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(ask).observe(el);
  if (typeof MutationObserver !== 'undefined') new MutationObserver(ask).observe(el, { childList: true, subtree: true });
  ask();
}
