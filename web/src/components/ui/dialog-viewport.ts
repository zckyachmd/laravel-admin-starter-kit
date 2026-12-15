/** Keep modal geometry in the visual viewport when a software keyboard covers the layout viewport. */
export function observeDialogViewport() {
  const viewport = window.visualViewport;
  if (!viewport) return;

  const root = document.documentElement;
  let frame = 0;

  function update() {
    frame = 0;
    if (!viewport) return;
    const layoutHeight = Math.max(window.innerHeight, root.clientHeight);

    // Ignore the smaller changes from browser chrome and never counteract pinch zoom.
    if (viewport.scale !== 1 || layoutHeight - viewport.height < 64) {
      if (root.hasAttribute('data-dialog-viewport')) {
        root.removeAttribute('data-dialog-viewport');
        root.style.removeProperty('--dialog-viewport-top');
        root.style.removeProperty('--dialog-viewport-height');
      }
      return;
    }

    root.style.setProperty('--dialog-viewport-top', `${Math.round(viewport.offsetTop)}px`);
    root.style.setProperty('--dialog-viewport-height', `${Math.floor(viewport.height)}px`);
    root.setAttribute('data-dialog-viewport', '');

    const focused = document.activeElement;
    if (!(focused instanceof HTMLElement)) return;
    const dialog = focused.closest<HTMLElement>('.ui-dialog-content, dialog[open]:not(.portal-drawer)');
    if (!dialog || dialog.scrollHeight <= dialog.clientHeight) return;
    const field = focused.getBoundingClientRect();
    const bounds = dialog.getBoundingClientRect();
    if (field.bottom > bounds.bottom - 8) dialog.scrollTop += field.bottom - bounds.bottom + 8;
    else if (field.top < bounds.top + 8) dialog.scrollTop += field.top - bounds.top - 8;
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  viewport.addEventListener('resize', schedule);
  viewport.addEventListener('scroll', schedule);
  document.addEventListener('focusin', schedule);
  schedule();
}
