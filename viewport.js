/* viewport.js: makes the app fill the real screen, and shrink to the space above the on-screen keyboard. */
const Viewport = {
  start() {
    const v = globalThis.visualViewport,
      probe = document.body.appendChild(Object.assign(document.createElement('div'), { className: 'probe' })),
      set = (k, n) => document.documentElement.style.setProperty(k, Math.round(n) + 'px');
    const measure = () => {
      if (v && v.scale > 1.05) return; // pinched in: leave the layout alone
      const typing = /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName),
        covered = v ? innerHeight - v.height : 0,
        open = typing && covered > 120,
        safeTop = parseFloat(getComputedStyle(probe).paddingTop) || 0,
        missing = Math.max(screen.width, screen.height) - innerHeight,
        /* an installed iPhone app can be told it is shorter than the screen by exactly the height of the status bar,
           which leaves an empty band under the tab bar. Recognise that case and use the whole screen. */
        gap = !open && Pwa.installed && innerHeight > innerWidth && safeTop > 0 && Math.abs(missing - safeTop) <= 2 ? missing : 0;
      set('--app-h', open ? v.height : innerHeight + gap);
      set('--gap', gap);
      set('--kb', open ? Math.max(0, covered - v.offsetTop) : 0);
      set('--top', open ? v.offsetTop : 0);
      const was = document.body.classList.contains('keys');
      document.body.classList.toggle('keys', open);
      if (open) {
        if (scrollY) scrollTo(0, 0);
        requestAnimationFrame(() => {
          if (Editor.cur) return Editor.showCaret();
          const a = document.activeElement;
          if (!was && a?.closest('#view,dialog')) a.scrollIntoView({ block: 'nearest' });
        });
      }
    };
    v?.addEventListener('resize', measure);
    v?.addEventListener('scroll', measure);
    addEventListener('resize', measure);
    addEventListener('orientationchange', () => setTimeout(measure, 250));
    document.addEventListener('focusin', () => setTimeout(measure, 60));
    document.addEventListener('focusout', () => setTimeout(measure, 60));
    measure();
  }
};
