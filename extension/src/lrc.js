// Parsing timed lyrics (LRC) and finding the line for a given moment.
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});

  // Silent stretches at least this long get their own "instrumental" row.
  const BREAK_SECONDS = 6;
  const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;

  /** Returns [{ time, text, isBreak }] sorted by time. */
  function parseLrc(source) {
    const raw = [];
    let shift = 0;
    for (const row of String(source ?? '').split(/\r?\n/)) {
      const offsetTag = row.match(/^\s*\[offset:\s*([+-]?\d+)\s*\]/i);
      if (offsetTag) {
        // LRC convention: a positive offset makes lyrics appear sooner.
        shift = -Number(offsetTag[1]) / 1000;
        continue;
      }
      const tags = [...row.matchAll(TIME_TAG)];
      if (!tags.length) continue;
      const text = row
        .replace(TIME_TAG, '')
        .replace(/<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g, '')
        .replace(/\s+/g, ' ')
        .trim();
      for (const [, min, sec, frac] of tags) {
        const time = Number(min) * 60 + Number(sec) + (frac ? Number(`0.${frac}`) : 0);
        raw.push({ time, text: /^[♪♫\s]*$/.test(text) ? '' : text });
      }
    }
    raw.sort((a, b) => a.time - b.time);
    if (!raw.some((line) => line.text)) return [];

    const lines = [];
    const firstSung = raw.find((line) => line.text);
    if (firstSung.time >= BREAK_SECONDS) lines.push({ time: 0, text: '', isBreak: true });
    raw.forEach((line, i) => {
      if (line.text) {
        lines.push({ time: line.time, text: line.text, isBreak: false });
      } else if (line.time >= firstSung.time && !lines.at(-1)?.isBreak) {
        const next = raw.slice(i + 1).find((l) => l.text);
        if (next && next.time - line.time >= BREAK_SECONDS) {
          lines.push({ time: line.time, text: '', isBreak: true });
        }
      }
    });
    for (const line of lines) line.time = Math.max(0, line.time + shift);
    return lines;
  }

  /** Index of the last line that has started, or -1 before the first one. */
  function lineAt(lines, time) {
    let low = 0;
    let high = lines.length - 1;
    let found = -1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (lines[mid].time <= time) {
        found = mid;
        low = mid + 1;
      } else {
        high = mid - 1;
      }
    }
    return found;
  }

  Object.assign(Sideverse, { parseLrc, lineAt });
})();
