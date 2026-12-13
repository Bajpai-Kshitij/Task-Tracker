// Long-press a task ([data-id]) and drag it onto a box ([data-q]).
// Uses touch events with passive: false, which Android WebView needs to stop
// the page scrolling while dragging. Mouse works too (for testing on a PC).
import { useEffect, useRef } from 'react';

const HOLD_MS = 300;

export function useDragToBox(onDrop) {
  const ref = useRef(null);
  const dropRef = useRef(onDrop);
  dropRef.current = onDrop;

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let timer = null;
    let drag = null;
    let start = null;
    let swallowClick = false;
    const ghost = document.createElement('div');
    ghost.className = 'drag-ghost';

    const boxes = () => el.querySelectorAll('[data-q]');
    const move = (x, y) => {
      ghost.style.transform = `translate(${x - 60}px, ${y - 28}px)`;
      const box = document.elementFromPoint(x, y)?.closest('[data-q]');
      boxes().forEach((b) => b.classList.toggle('drop', b === box));
      drag.q = box ? Number(box.dataset.q) : null;
    };
    const begin = (item, x, y) => {
      drag = { id: item.dataset.id, from: Number(item.dataset.from), item, q: null };
      ghost.textContent = item.dataset.title;
      document.body.appendChild(ghost);
      item.classList.add('dragging');
      navigator.vibrate?.(15);
      move(x, y);
    };
    const end = () => {
      clearTimeout(timer);
      if (drag) {
        ghost.remove();
        drag.item.classList.remove('dragging');
        boxes().forEach((b) => b.classList.remove('drop'));
        if (drag.q && drag.q !== drag.from) dropRef.current(drag.id, drag.q);
        swallowClick = true;
        setTimeout(() => { swallowClick = false; }, 300);
      }
      drag = null;
    };
    const down = (target, x, y) => {
      const item = target.closest('[data-id]');
      if (!item || target.closest('input, button, textarea')) return;
      start = { x, y };
      timer = setTimeout(() => begin(item, x, y), HOLD_MS);
    };
    const moved = (e, x, y) => {
      if (drag) { e.preventDefault(); move(x, y); } else if (start && Math.hypot(x - start.x, y - start.y) > 10) clearTimeout(timer);
    };

    const onTouchStart = (e) => down(e.target, e.touches[0].clientX, e.touches[0].clientY);
    const onTouchMove = (e) => moved(e, e.touches[0].clientX, e.touches[0].clientY);
    const onMouseDown = (e) => { if (e.button === 0) down(e.target, e.clientX, e.clientY); };
    const onMouseMove = (e) => moved(e, e.clientX, e.clientY);
    const onClick = (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } };
    const onContext = (e) => { if (drag || timer) e.preventDefault(); };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    el.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', end);
    el.addEventListener('click', onClick, true);
    el.addEventListener('contextmenu', onContext);
    return () => {
      end();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
      el.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', end);
      el.removeEventListener('click', onClick, true);
      el.removeEventListener('contextmenu', onContext);
    };
  }, []);

  return ref;
}
