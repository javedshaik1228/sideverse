// Connects YouTube, the lyrics lookup and the panel.
(() => {
  const { store, createPanel, createToggle, createStage, guessSongs, looksLikeSong, timingFits, findForVideo, search, parseLrc, lineAt } = globalThis.Sideverse;

  let autoOpen = true;
  let video = null; // details of the current video
  let saved = {}; // what is remembered for it
  let lines = [];
  let synced = false;
  let status = 'idle'; // idle | loading | ready | none | error
  let open = false;
  let visit = 0; // goes up on every video change, so late answers are dropped
  let player = null; // the <video> element

  let saving = 0;

  // Firefox restarts content scripts in open tabs when the extension is updated
  // or re-enabled, and what the previous copy added to the page is still there.
  for (const old of document.querySelectorAll('#sideverse-panel, #sideverse-toggle')) old.remove();
  if (document.documentElement.classList.contains('sideverse-stage')) {
    document.documentElement.classList.remove('sideverse-stage', 'sideverse-idle', 'sideverse-wide', 'sideverse-dragging');
    document.documentElement.style.removeProperty('--sv-split');
    document.querySelector('ytd-player[popover]')?.removeAttribute('popover');
    if (document.fullscreenElement === document.body) document.exitFullscreen().catch(() => {});
  }

  /** Redraws, without dropping keyboard focus when the used button goes away. */
  function renderKeepingFocus() {
    const byKeyboard = panel.hasKeyboardFocus;
    render();
    if (byKeyboard) panel.focusSearch();
  }

  const panel = createPanel({
    close() {
      const byKeyboard = panel.hasKeyboardFocus;
      setOpen(false);
      if (byKeyboard) toggle.focus({ preventScroll: true });
      autoOpen = false;
      store.saveSettings({ autoOpen });
    },
    toggleStage,
    openSearch() {
      searching = true;
      render();
    },
    closeSearch() {
      searching = false;
      renderKeepingFocus();
    },
    search,
    pick(record) {
      saved = { record, picked: true, offset: 0, forceSync: false };
      status = 'ready';
      searching = false;
      store.saveVideo(video.id, saved);
      renderKeepingFocus();
    },
    seek(time) {
      if (!player || inAd()) return false;
      player.currentTime = Math.max(0, time + offset());
      tick();
      return true;
    },
    nudge(delta) {
      saved.offset = Math.max(-600, Math.min(600, offset() + delta));
      // Holding the button calls this rapidly, so save once it settles.
      const [id, data] = [video.id, saved];
      clearTimeout(saving);
      saving = setTimeout(() => store.saveVideo(id, data), 200);
      panel.setOffset(offset());
      tick();
    },
    syncAnyway() {
      saved.forceSync = true;
      store.saveVideo(video.id, saved);
      render();
    },
  });

  const toggle = createToggle(() => {
    if (!video) return; // the player lives on in YouTube's mini player
    if (open) {
      setOpen(false);
      autoOpen = false;
      store.saveSettings({ autoOpen });
    } else {
      openByHand();
    }
  });

  function openByHand() {
    autoOpen = true;
    store.saveSettings({ autoOpen });
    setOpen(true);
    if (status === 'idle' && looksLikeSong(video)) lookUp();
    else render();
  }

  // ---- Lyric mode ----

  const stage = createStage(panel.el, {
    onSplit(split) {
      store.saveSettings({ split });
      panel.recenter();
    },
    onLeave() {
      panel.setStage(false);
      // Nothing to show beside the video, so don't leave an empty panel behind.
      if (status !== 'ready' && status !== 'loading' && !searching) setOpen(false);
      place();
      panel.recenter();
    },
  });

  function toggleStage() {
    if (!video) return;
    if (stage.active) return stage.leave();
    stage.enter();
    panel.setStage(true);
    if (open) render();
    else openByHand();
    panel.recenter();
  }

  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyL' || !e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !video) return;
    const target = e.composedPath()[0];
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
    // YouTube would treat this as "skip ahead".
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) toggleStage();
  }, true);

  const offset = () => saved.offset ?? 0;
  const inAd = () => Boolean(document.querySelector('#movie_player.ad-showing'));

  // ---- What to show ----

  function render() {
    synced = false;
    if (!video) return;
    stage.setWide(!searching && (status === 'none' || status === 'idle'));
    if (searching) return showSearch(true);
    if (status === 'loading') return panel.showLoading();
    if (status === 'error') {
      return panel.showMessage('LRCLIB didn’t respond, so the lyrics couldn’t be loaded.', { label: 'Try again', run: lookUp });
    }
    if (status !== 'ready') return showSearch(false);

    const { record, forceSync } = saved;
    lines = parseLrc(record.syncedLyrics);
    const canSync = lines.length > 0;
    synced = canSync && (forceSync || timingFits(record, video));
    panel.setSong({ title: record.trackName, artist: record.artistName });
    panel.showLyrics({
      lines,
      plain: record.plainLyrics,
      isSynced: synced,
      canSync,
      message: synced ? '' : canSync ? 'Timed for a different version' : 'These lyrics aren’t synced',
    });
    panel.setOffset(offset());
    tick(true);
  }

  function showSearch(byRequest) {
    synced = false;
    const [guess] = guessSongs(video);
    if (!byRequest) panel.setSong({ title: 'Lyrics', artist: '' });
    const box = panel.showSearch({
      query: [guess?.artist, guess?.title].filter(Boolean).join(' '),
      intro: status === 'none' ? 'No matching lyrics found for this video.' : '',
      backLabel: status === 'ready' ? 'Back to lyrics' : byRequest && stage.active ? 'Close search' : '',
    });
    if (byRequest) box.focus();
  }

  async function lookUp() {
    const mine = visit;
    status = 'loading';
    if (open) render();
    try {
      const record = await findForVideo(video, () => mine === visit);
      if (mine !== visit || status !== 'loading') return;
      status = record ? 'ready' : 'none';
      if (record) {
        saved = { record, picked: false, offset: 0, forceSync: false };
        store.saveVideo(video.id, saved);
      }
    } catch (error) {
      if (mine !== visit || status !== 'loading') return;
      console.warn('[Sideverse] lyrics lookup failed:', error);
      status = 'error';
    }
    settle();
  }

  /** After a lookup: open on a match, stay out of the way otherwise. */
  function settle() {
    if (status === 'ready' && autoOpen) setOpen(true);
    else if (status !== 'ready' && !openedHere && !stage.active) setOpen(false);
    if (open) render();
  }

  let openedHere = false; // opened by hand on this very video

  let searching = false; // the search box was asked for

  function setOpen(next) {
    open = next;
    if (!open) {
      searching = false;
      stage.leave();
    }
    openedHere = next && status !== 'ready';
    toggle.setAttribute('aria-pressed', String(open));
    place();
    updateMotion();
  }

  // ---- Following the video ----

  function tick(instant = false) {
    if (!synced || !player || inAd()) return;
    panel.setActive(lineAt(lines, player.currentTime - offset() + 0.12), instant === true);
  }

  let frame = 0;
  function loop() {
    cancelAnimationFrame(frame);
    if (!open || !video || !player || player.paused || document.hidden) return;
    tick();
    frame = requestAnimationFrame(loop);
  }

  function updateMotion() {
    panel.setMoving(open && Boolean(player) && !player.paused && !document.hidden);
    loop();
  }

  function attachPlayer() {
    const next = document.querySelector('#movie_player video.html5-main-video, #movie_player video');
    if (next === player) return;
    const events = { play: updateMotion, playing: updateMotion, pause: updateMotion, seeked: tick, seeking: tick, timeupdate: tick };
    for (const [name, run] of Object.entries(events)) {
      player?.removeEventListener(name, run);
      next?.addEventListener(name, run);
    }
    player = next;
    updateMotion();
  }

  // ---- Living inside YouTube's page ----

  let retry = 0;
  function place() {
    const flexy = document.querySelector('ytd-watch-flexy');
    if (!video) return;
    // On a fresh load the player can be ready before the layout around it.
    if (!flexy?.querySelector('#secondary-inner, #below')) {
      clearTimeout(retry);
      retry = setTimeout(schedulePlace, 250);
      return;
    }
    watchLayout(flexy);

    const controls = flexy.querySelector('.ytp-right-controls-left') ?? flexy.querySelector('.ytp-right-controls');
    if (controls && toggle.parentElement !== controls) {
      const settings = controls.querySelector(':scope > .ytp-settings-button');
      controls.insertBefore(toggle, settings);
    }

    if (stage.active) return stage.arrange();
    if (!open) return panel.el.remove();
    // In narrow windows YouTube hides the right column and stacks everything below.
    const column = flexy.querySelector(flexy.hasAttribute('is-two-columns_') ? '#secondary-inner' : '#below');
    if (column && (panel.el.parentElement !== column || column.firstElementChild !== panel.el)) {
      column.prepend(panel.el);
      panel.recenter();
    }
    fitHeight(flexy);
  }

  function fitHeight(flexy) {
    const beside = flexy.hasAttribute('is-two-columns_') && !flexy.hasAttribute('theater');
    const playerHeight = document.getElementById('movie_player')?.offsetHeight ?? 0;
    const height = beside ? Math.min(Math.max(playerHeight, 360), innerHeight - 80) : 380;
    panel.el.style.setProperty('--sv-height', `${Math.max(280, Math.round(height))}px`);
  }

  let placing = 0;
  const schedulePlace = () => {
    placing ||= requestAnimationFrame(() => {
      placing = 0;
      attachPlayer();
      place();
    });
  };

  let watched = [];
  const layout = new MutationObserver(schedulePlace);
  const sizes = new ResizeObserver(schedulePlace);
  function watchLayout(flexy) {
    // YouTube builds these one by one, so some can be missing at first.
    const found = [flexy, flexy.querySelector('#secondary-inner'), flexy.querySelector('#below'), document.getElementById('movie_player')];
    if (found.every((node, i) => node === watched[i])) return;
    layout.disconnect();
    sizes.disconnect();
    watched = found;
    layout.observe(flexy, { attributes: true, attributeFilter: ['is-two-columns_', 'theater', 'fullscreen'] });
    const [, secondary, below, box] = found;
    if (secondary) layout.observe(secondary, { childList: true });
    if (below) layout.observe(below, { childList: true });
    if (box) sizes.observe(box);
  }

  // ---- Video changes ----

  const string = (value) => (typeof value === 'string' ? value : '');

  async function onVideo(event) {
    let next;
    try {
      const raw = JSON.parse(event.detail);
      next = {
        id: string(raw.id), title: string(raw.title), author: string(raw.author),
        description: string(raw.description), category: string(raw.category),
        duration: Number(raw.duration) || 0, isLive: raw.isLive === true,
      };
    } catch {
      return;
    }
    if (!/^[\w-]{6,20}$/.test(next.id) || next.id === video?.id) return;

    const mine = ++visit;
    video = next;
    saved = {};
    lines = [];
    synced = false;
    openedHere = false;
    searching = false;
    status = 'loading';
    panel.setArt(video.id);
    const [guess] = guessSongs(video);
    panel.setSong({ title: guess?.title ?? video.title, artist: guess?.artist ?? '' });
    attachPlayer();
    place();
    updateMotion();
    if (open) render();

    const known = await store.loadVideo(video.id).catch(() => ({}));
    if (mine !== visit) return;
    if (known.record) {
      saved = known;
      status = 'ready';
      return settle();
    }
    if (looksLikeSong(video) && autoOpen) return lookUp();
    status = 'idle';
    if (open) settle();
  }

  document.addEventListener('sideverse:video', onVideo);
  document.addEventListener('visibilitychange', () => {
    updateMotion();
    tick(true);
  });
  addEventListener('resize', schedulePlace);
  document.addEventListener('yt-navigate-finish', () => {
    if (location.pathname === '/watch') return;
    // Left the watch page: forget the video so coming back starts afresh.
    visit++;
    video = null;
    synced = false;
    status = 'idle';
    stage.leave();
    panel.el.remove();
  });

  store.loadSettings().catch(() => ({ autoOpen: true })).then((settings) => {
    autoOpen = settings.autoOpen;
    stage.setSplit(settings.split);
    document.dispatchEvent(new CustomEvent('sideverse:request'));
    store.prune().catch(() => {});
  });
})();
