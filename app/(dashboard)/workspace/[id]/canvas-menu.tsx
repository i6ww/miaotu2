import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Point } from './graph';
import s from './editor.module.css';

export function CanvasMenu({
  at, title, close, children,
}: {
  at: Point;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    const canvas = menu.parentElement!;
    const position = () => {
      const x = at.x + menu.offsetWidth + 12 <= canvas.clientWidth ? at.x + 4 : at.x - menu.offsetWidth - 4;
      const y = at.y + menu.offsetHeight + 12 <= canvas.clientHeight ? at.y + 4 : at.y - menu.offsetHeight - 4;
      menu.style.left = Math.max(8, Math.min(x, canvas.clientWidth - menu.offsetWidth - 8)) + 'px';
      menu.style.top = Math.max(8, Math.min(y, canvas.clientHeight - menu.offsetHeight - 8)) + 'px';
    };
    position();
    const resize = new ResizeObserver(position);
    resize.observe(canvas);
    resize.observe(menu);
    menu.focus({ preventScroll: true });
    return () => resize.disconnect();
  }, [at]);

  useLayoutEffect(() => {
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
      window.removeEventListener('blur', close);
    };
  }, [close]);

  return (
    <div
      className={s.contextMenu}
      ref={ref}
      role="menu"
      aria-label={title}
      tabIndex={-1}
      data-tool=""
      data-context=""
      onClick={(event) => {
        if ((event.target as HTMLElement).closest('[role="menuitem"]:not(:disabled)')) close();
      }}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          close();
          return;
        }
        if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)'));
        const index = items.indexOf(document.activeElement as HTMLElement);
        const last = items.length - 1;
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? last :
          event.key === 'ArrowDown' ? (index === last ? 0 : index + 1) : (index <= 0 ? last : index - 1);
        items[next]?.focus();
      }}
    >
      <strong>{title}</strong>
      {children}
    </div>
  );
}
