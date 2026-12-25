// The lyrics panel: builds the DOM and draws whatever it is told to.
// It knows nothing about YouTube or where lyrics come from.
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});
  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    lyrics: 'M4 6h11M4 12h16M4 18h9',
    search: 'M11 4a7 7 0 1 0 0 14a7 7 0 0 0 0-14M16 16l4.5 4.5',
    close: 'M6 6l12 12M18 6L6 18',
    expand: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
    shrink: 'M20 10h-6V4M14 10l7-7M4 14h6v6M10 14l-7 7',
    back: 'M14 6l-6 6l6 6',
  };

  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [name, value] of Object.entries(props)) {
      if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
      else if (value !== undefined && value !== false) el.setAttribute(name, value === true ? '' : value);
    }
    el.append(...children);
    return el;
  }

  function icon(name) {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'sv-icon');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  }

  /** Runs on click, and keeps running while the button is held down. */
  function holdable(button, run) {
    let timer = 0;
    let held = false;
    const stop = () => { clearTimeout(timer); clearInterval(timer); };
    button.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      held = false;
      stop();
      timer = setTimeout(() => {
        held = true;
        timer = setInterval(() => (button.isConnected ? run() : stop()), 60);
      }, 400);
    });
    for (const name of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(name, stop);
    button.addEventListener('click', () => {
      if (!held) run();
      held = false;
    });
    return button;
  }

  function formatLength(seconds) {
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  }

  // Bundled with the extension, so nothing is fetched from a font service.
  function loadFonts() {
    const { runtime } = globalThis.browser ?? globalThis.chrome;
    const files = {
      'figtree-latin-wght-normal': 'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD',
      'figtree-latin-ext-wght-normal': 'U+0100-0130, U+0132-0151, U+0154-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF',
    };
    for (const [file, unicodeRange] of Object.entries(files)) {
      const source = `url("${runtime.getURL(`fonts/${file}.woff2`)}") format("woff2")`;
      document.fonts.add(new FontFace('Sideverse Figtree', source, { weight: '300 900', display: 'swap', unicodeRange }));
    }
  }

  /**
   * actions: close, toggleStage, openSearch, closeSearch, search(query), pick(record),
   *          seek(time), nudge(delta), syncAnyway, retry
   */
  function createPanel(actions) {
    loadFonts();
    let lineEls = [];
    const slides = new WeakMap(); // line -> its running slide
    let active = -1;
    let following = true;
    let synced = false;
    let onStage = false;

    const art = h('div', { class: 'sv-art', 'aria-hidden': 'true' }, h('i'), h('i'));
    const title = h('div', { class: 'sv-title' });
    const artist = h('div', { class: 'sv-artist' });
    const searchButton = h('button', { type: 'button', class: 'sv-round', 'aria-label': 'Wrong lyrics? Search', title: 'Wrong lyrics? Search', onclick: () => actions.openSearch() }, icon('search'));
    const closeButton = h('button', { type: 'button', class: 'sv-round', 'aria-label': 'Close lyrics', title: 'Close lyrics', onclick: () => actions.close() }, icon('close'));
    const stageButton = h('button', { type: 'button', class: 'sv-round', onclick: () => actions.toggleStage() });
    const header = h('header', { class: 'sv-header' }, h('div', { class: 'sv-names' }, title, artist), searchButton, stageButton, closeButton);

    const body = h('div', { class: 'sv-body' });
    const resume = h('button', { type: 'button', class: 'sv-resume', hidden: true, onclick: () => follow(true) }, 'Resume sync');
    const offsetLabel = h('output', { class: 'sv-offset' });
    const timing = h('div', { class: 'sv-timing', role: 'group', 'aria-label': 'Lyrics timing' },
      h('span', {}, 'Timing'),
      holdable(h('button', { type: 'button', class: 'sv-step', 'aria-label': 'Show lyrics half a second sooner', title: 'Show lyrics sooner (hold to go faster)' }, '−'), () => actions.nudge(-0.5)),
      offsetLabel,
      holdable(h('button', { type: 'button', class: 'sv-step', 'aria-label': 'Show lyrics half a second later', title: 'Show lyrics later (hold to go faster)' }, '+'), () => actions.nudge(0.5))
    );
    const note = h('span', { class: 'sv-note' });
    const syncAnyway = h('button', { type: 'button', class: 'sv-text-button', onclick: () => actions.syncAnyway() }, 'Sync anyway');
    const footer = h('footer', { class: 'sv-footer' }, note, syncAnyway, timing);

    const el = h('section', { id: 'sideverse-panel', 'aria-label': 'Lyrics' }, art, header, body, resume, footer);
    // YouTube takes Space for play/pause even on a button reached by keyboard.
    // After a mouse click it still should, so only that case is kept from it.
    el.addEventListener('keydown', (e) => {
      if (e.key === ' ' && e.target.closest('button')?.matches(':focus-visible')) e.stopPropagation();
    });

    function setView(name, ...content) {
      el.dataset.view = name;
      lineEls = [];
      active = -1;
      synced = false;
      el.classList.remove('sv-synced', 'sv-free');
      resume.hidden = true;
      footer.hidden = true;
      searchButton.hidden = name === 'search';
      body.replaceChildren(...content);
    }

    function follow(on) {
      following = on;
      resume.hidden = on || !synced;
      el.classList.toggle('sv-free', !on);
      if (on) scrollToActive();
    }

    function scrollToActive(instant = false) {
      const scroller = body.querySelector('.sv-lines');
      if (!scroller) return;
      const line = lineEls[active];
      // Rest near the top, leaving room for the line just sung.
      const rest = onStage ? scroller.clientHeight * 0.32 : Math.min(96, scroller.clientHeight * 0.25);
      const top = line ? line.offsetTop - rest : 0;
      const before = scroller.scrollTop;
      scroller.scrollTo({ top, behavior: 'instant' });
      const moved = scroller.scrollTop - before;
      if (!instant && moved) slide(scroller, moved);
    }

    /**
     * The scroll itself is instant; each line then glides from where it was to
     * its new place, with lower lines trailing slightly behind.
     */
    function slide(scroller, moved) {
      const distance = Math.sign(moved) * Math.min(Math.abs(moved), scroller.clientHeight);
      const viewTop = scroller.scrollTop - scroller.clientHeight;
      const viewBottom = scroller.scrollTop + scroller.clientHeight * 2;
      const inView = lineEls
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => line.offsetTop > viewTop && line.offsetTop < viewBottom)
        // If a slide is still running, continue from its current position.
        .map((item) => ({ ...item, left: parseFloat(getComputedStyle(item.line).translate.split(' ')[1]) || 0 }));
      for (const { line, i, left } of inView) {
        slides.get(line)?.cancel();
        slides.set(line, line.animate(
          { translate: [`0px ${distance + left}px`, '0px 0px'] },
          {
            duration: 700,
            delay: Math.min(Math.max(i - active + 1, 0), 8) * 40,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          }
        ));
      }
    }

    function setActive(index, instant = false) {
      if (!synced || index === active) return;
      active = index;
      lineEls.forEach((line, i) => {
        line.classList.toggle('sv-now', i === index);
        if (i === index) line.setAttribute('aria-current', 'true');
        else line.removeAttribute('aria-current');
        line.classList.toggle('sv-past', i < index);
        line.style.setProperty('--sv-away', Math.min(Math.abs(i - Math.max(index, 0)), 5));
      });
      if (following) scrollToActive(instant);
    }

    function userScrolled() {
      if (synced && following) follow(false);
    }

    function showLyrics({ lines, plain, isSynced, canSync, message }) {
      const scroller = h('div', {
        class: 'sv-lines',
        tabindex: '0',
        role: 'region',
        'aria-label': 'Lyrics text',
        onwheel: (e) => { if (e.deltaY) userScrolled(); },
        ontouchmove: userScrolled,
        onkeydown: (e) => {
          const scrollKeys = ['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '];
          if (!scrollKeys.includes(e.key)) return;
          e.stopPropagation(); // otherwise YouTube changes volume or pauses
          userScrolled();
        },
        onpointerdown: (e) => { if (e.target === scroller && e.offsetX > scroller.clientWidth) userScrolled(); },
      });
      setView('lyrics', scroller);
      synced = isSynced;
      el.classList.toggle('sv-synced', isSynced);

      const rows = isSynced || !plain ? lines.filter((l) => isSynced || !l.isBreak) : plain.trim().split(/\r?\n/).map((text) => ({ text: text.trim() }));
      lineEls = rows.map((row) => {
        if (row.isBreak) return h('p', { class: 'sv-line sv-break', role: 'img', 'aria-label': 'Instrumental' }, h('i'), h('i'), h('i'));
        const line = h('p', { class: 'sv-line', dir: 'auto' }, row.text || '\u00a0');
        if (isSynced) {
          line.addEventListener('click', () => {
            if (!getSelection()?.isCollapsed) return;
            if (actions.seek(row.time)) follow(true);
          });
        }
        return line;
      });
      scroller.append(...lineEls);
      footer.hidden = false;
      note.textContent = message ?? '';
      note.hidden = !message;
      syncAnyway.hidden = isSynced || !canSync;
      timing.hidden = !isSynced;
      follow(true);
    }

    function showMessage(text, button) {
      setView('message', h('div', { class: 'sv-message', role: 'status' }, h('p', {}, text),
        ...(button ? [h('button', { type: 'button', class: 'sv-pill', onclick: button.run }, button.label)] : [])));
    }

    function showLoading() {
      setView('loading', h('div', { class: 'sv-loading', role: 'status', 'aria-label': 'Finding lyrics' }, ...[70, 90, 55, 80, 62].map((w) => h('i', { style: `width:${w}%` }))));
    }

    function setStage(on) {
      onStage = on;
      const label = on ? 'Exit lyric mode (Esc)' : 'Lyric mode (Shift+L)';
      stageButton.replaceChildren(icon(on ? 'shrink' : 'expand'));
      stageButton.title = label;
      stageButton.setAttribute('aria-label', label);
      closeButton.hidden = on;
    }
    setStage(false);

    function showSearch({ query, intro, backLabel }) {
      const results = h('div', { class: 'sv-results', 'aria-live': 'polite' });
      const input = h('input', { type: 'search', class: 'sv-input', 'aria-label': 'Artist and song', placeholder: 'Artist and song', autocomplete: 'off', spellcheck: 'false' });
      input.value = query;
      const say = (text) => results.replaceChildren(h('p', { class: 'sv-hint' }, text));
      let latest = 0;
      const form = h('form', {
        class: 'sv-search',
        onsubmit: async (e) => {
          e.preventDefault();
          const text = input.value.trim();
          if (!text) return;
          const mine = ++latest;
          say('Searching…');
          try {
            const records = await actions.search(text);
            if (mine !== latest) return;
            if (!records.length) return say('Nothing found. Try just the song name, or check the spelling.');
            results.replaceChildren(...records.map((record) =>
              h('button', { type: 'button', class: 'sv-result', onclick: () => actions.pick(record) },
                h('b', {}, record.trackName),
                h('span', {}, [record.artistName, record.albumName].filter(Boolean).join(' · ')),
                h('span', { class: 'sv-meta' }, `${formatLength(record.duration)} · ${record.syncedLyrics ? 'Synced' : 'Not synced'}`))));
          } catch {
            if (mine === latest) say('LRCLIB didn’t respond. Try again in a moment.');
          }
        },
      }, input, h('button', { type: 'submit', class: 'sv-pill' }, 'Search'));
      const wrap = h('div', { class: 'sv-finder' });
      if (backLabel) wrap.append(h('button', { type: 'button', class: 'sv-text-button sv-back', onclick: () => actions.closeSearch() }, icon('back'), backLabel));
      if (intro) wrap.append(h('p', { class: 'sv-hint' }, intro));
      wrap.append(form, results);
      setView('search', wrap);
      return { focus: () => input.focus({ preventScroll: true }) };
    }

    return {
      el,
      showLyrics, showMessage, showLoading, showSearch, setActive, setStage,
      setSong(song) {
        title.textContent = song.title;
        artist.textContent = song.artist;
      },
      setArt(videoId) {
        el.style.setProperty('--sv-image', `url("https://i.ytimg.com/vi/${encodeURIComponent(videoId)}/mqdefault.jpg")`);
      },
      setOffset(seconds) {
        offsetLabel.textContent = `${seconds > 0 ? '+' : seconds < 0 ? '−' : ''}${Math.abs(seconds).toFixed(1)} s`;
      },
      setMoving(on) { el.classList.toggle('sv-moving', on); },
      /** True while someone is using the panel by keyboard. */
      get hasKeyboardFocus() { return Boolean(el.querySelector('button:focus-visible')); },
      focusSearch() { searchButton.focus({ preventScroll: true }); },
      recenter() { if (synced && following) scrollToActive(true); },
    };
  }

  function createToggle(onToggle) {
    const button = h('button', { type: 'button', id: 'sideverse-toggle', class: 'ytp-button', 'aria-label': 'Lyrics', title: 'Lyrics', 'aria-pressed': 'false', onclick: onToggle }, icon('lyrics'));
    return button;
  }

  Object.assign(Sideverse, { createPanel, createToggle, formatLength });
})();
