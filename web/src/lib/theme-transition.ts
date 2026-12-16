import { flushSync } from 'react-dom';
import '@/styles/theme-transition.css';
import { prefersReducedMotion } from './motion-preference';

export type ThemeOrigin = { x: number; y: number };

export function themeOrigin(button: Element, pointer?: { clientX: number; clientY: number; detail: number }): ThemeOrigin {
  if (pointer && pointer.detail > 0) return { x: pointer.clientX, y: pointer.clientY };
  const bounds = button.getBoundingClientRect();
  return { x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 };
}

let active: { transition: ViewTransition; commit: () => void } | undefined;

export async function revealTheme(update: () => void, origin?: ThemeOrigin): Promise<void> {
  if (active) {
    active.transition.skipTransition();
    active.commit();
    update();
    return;
  }
  const start = document.startViewTransition;
  if (!start || document.visibilityState === 'hidden' || prefersReducedMotion()) {
    update();
    return;
  }

  const root = document.documentElement;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const x = Math.max(0, Math.min(width, origin?.x ?? width / 2));
  const y = Math.max(0, Math.min(height, origin?.y ?? height / 2));
  const radius = Math.ceil(Math.hypot(Math.max(x, width - x), Math.max(y, height - y)));
  let applied = false;
  const commit = () => {
    if (applied) return;
    applied = true;
    flushSync(update);
  };

  root.classList.add('portal-theme-reveal');
  let transition: ViewTransition;
  try {
    transition = start.call(document, commit);
  } catch {
    root.classList.remove('portal-theme-reveal');
    commit();
    return;
  }
  active = { transition, commit };

  void transition.ready.then(() => {
    root.animate(
      { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
      { duration: 480, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both', pseudoElement: '::view-transition-new(root)' },
    );
  }).catch(() => { transition.skipTransition(); });

  const finish = () => {
    if (active?.transition !== transition) return;
    active = undefined;
    root.classList.remove('portal-theme-reveal');
  };
  void transition.finished.then(finish, finish);
  await transition.updateCallbackDone;
  await transition.finished.catch(() => undefined);
}
