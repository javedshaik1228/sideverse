// Lyric mode: the video and large lyrics side by side, filling the screen.
// YouTube's player stays where it is in the page. It is only raised to the
// browser's top layer (as a popover), so its controls and ads keep working.
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});
  const IDLE_MS = 2500;
  const root = document.documentElement;
  // Share of the width given to the video, in percent.
  const SPLIT = { min: 20, max: 80, normal: 60 };

  /**
   * onLeave runs after the mode ends, however it was ended.
   * onSplit(percent) runs when the divider has been moved.
   */
  function createStage(panelEl, { onLeave, onSplit }) {
    let active = false;
    let wentFullscreen = false;
    let raised = null;
    let idleTimer = 0;

    // The player lays out its controls only when told the window changed, and
    // can measure too early while full screen is still opening.
    let settle = 0;
    function nudgePlayer() {
      const notify = () => dispatchEvent(new Event('resize'));
      requestAnimationFrame(notify);
      clearTimeout(settle);
      settle = setTimeout(notify, 350);
    }

    // ---- Divider between video and lyrics ----

    let split = SPLIT.normal;
    const divider = document.createElement('div');
    divider.className = 'sv-divider';
    divider.tabIndex = 0;
    divider.title = 'Drag to resize. Double-click to reset.';
    for (const [name, value] of Object.entries({
      role: 'separator', 'aria-orientation': 'vertical', 'aria-label': 'Resize video and lyrics',
      'aria-valuemin': SPLIT.min, 'aria-valuemax': SPLIT.max,
    })) divider.setAttribute(name, value);
    panelEl.append(divider);

    function setSplit(percent, done = true) {
      const wanted = Number.isFinite(percent) ? percent : SPLIT.normal;
      split = Math.round(Math.min(Math.max(wanted, SPLIT.min), SPLIT.max) * 10) / 10;
      divider.setAttribute('aria-valuenow', split);
      if (!active) return;
      root.style.setProperty('--sv-split', `${split}vw`);
      nudgePlayer();
      if (done) onSplit(split);
    }

    divider.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      divider.focus({ preventScroll: true });
      divider.setPointerCapture(e.pointerId);
      root.classList.add('sideverse-dragging');
    });
    divider.addEventListener('pointermove', (e) => {
      if (divider.hasPointerCapture(e.pointerId)) setSplit((e.clientX / innerWidth) * 100, false);
    });
    divider.addEventListener('lostpointercapture', () => {
      root.classList.remove('sideverse-dragging');
      setSplit(split);
    });
    divider.addEventListener('dblclick', () => setSplit(SPLIT.normal));
    divider.addEventListener('keydown', (e) => {
      const step = { ArrowLeft: -2, ArrowRight: 2 }[e.key];
      if (!step) return;
      e.preventDefault();
      e.stopPropagation(); // otherwise YouTube seeks
      setSplit(split + step);
    });

    function show(el) {
      if (el.getAttribute('popover') !== 'manual') el.setAttribute('popover', 'manual');
      if (!el.matches(':popover-open')) el.showPopover();
    }
    function lower(el) {
      if (el.matches(':popover-open')) el.hidePopover();
      el.removeAttribute('popover');
    }

    /** Puts both halves in place, again if YouTube has moved the player. */
    function arrange() {
      if (!active) return;
      const holder = document.getElementById('movie_player')?.closest('ytd-player');
      if (raised && raised !== holder) lower(raised);
      raised = holder ?? null;
      if (panelEl.parentElement !== document.body) document.body.append(panelEl);
      if (!panelEl.matches(':popover-open')) {
        show(panelEl);
        // The player has to be raised after the panel to sit above it.
        if (raised) lower(raised);
      }
      if (raised && !raised.matches(':popover-open')) {
        show(raised);
        nudgePlayer();
      }
    }

    function wake() {
      root.classList.remove('sideverse-idle');
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => root.classList.add('sideverse-idle'), IDLE_MS);
    }

    function enter() {
      if (active) return;
      active = true;
      wentFullscreen = false;
      // Asked for first, while the click or key press still counts. The body is
      // used because YouTube takes a full-screen <html> for its own mode and
      // rearranges the player's controls.
      document.body.requestFullscreen({ navigationUI: 'hide' }).then(
        () => {
          if (!active) return void document.exitFullscreen().catch(() => {});
          wentFullscreen = true;
          // The newest top-layer element wins, and that is now the page itself,
          // so raise the panel (and with it the player) once more.
          panelEl.hidePopover();
          arrange();
        },
        () => {} // refused: the mode still fills the window, and Esc leaves it
      );
      root.classList.add('sideverse-stage');
      addEventListener('mousemove', wake, true);
      setSplit(split, false);
      wake();
      arrange();
    }

    function leave() {
      if (!active) return;
      active = false;
      removeEventListener('mousemove', wake, true);
      clearTimeout(idleTimer);
      root.classList.remove('sideverse-stage', 'sideverse-idle', 'sideverse-wide', 'sideverse-dragging');
      root.style.removeProperty('--sv-split');
      if (raised) lower(raised);
      raised = null;
      lower(panelEl);
      if (document.fullscreenElement === document.body) document.exitFullscreen().catch(() => {});
      nudgePlayer();
      onLeave();
    }

    document.addEventListener('fullscreenchange', () => {
      if (active) nudgePlayer();
      if (active && wentFullscreen && document.fullscreenElement !== document.body) leave();
    });
    addEventListener('keydown', (e) => {
      if (active && e.key === 'Escape' && !document.fullscreenElement) leave();
    }, true);

    return {
      enter, leave, arrange,
      setSplit,
      get active() { return active; },
      /** Without lyrics to show, the video gets the whole width. */
      setWide(on) {
        const wide = active && on;
        if (root.classList.contains('sideverse-wide') === wide) return;
        root.classList.toggle('sideverse-wide', wide);
        nudgePlayer();
      },
    };
  }

  Object.assign(Sideverse, { createStage });
})();
