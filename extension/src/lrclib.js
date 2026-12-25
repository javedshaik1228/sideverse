// The only network code: song lookups on LRCLIB (https://lrclib.net).
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});
  const ENDPOINT = 'https://lrclib.net/api/search';
  const TIMEOUT_MS = 15000;
  const MAX_LOOKUPS = 5;
  // Far beyond any real song; anyone can submit records to LRCLIB.
  const MAX_NAME = 300;
  const MAX_LYRICS = 60000;

  const text = (value, limit) => (typeof value === 'string' ? value.slice(0, limit) : '');

  function cleanRecord(raw) {
    return {
      id: Number(raw?.id) || 0,
      trackName: text(raw?.trackName, MAX_NAME),
      artistName: text(raw?.artistName, MAX_NAME),
      albumName: text(raw?.albumName, MAX_NAME),
      duration: Number(raw?.duration) || 0,
      plainLyrics: text(raw?.plainLyrics, MAX_LYRICS),
      syncedLyrics: text(raw?.syncedLyrics, MAX_LYRICS),
    };
  }

  async function request(params) {
    const url = `${ENDPOINT}?${new URLSearchParams(params)}`;
    for (let attempt = 0; ; attempt++) {
      let refused = false; // asking again at once won't help, e.g. "too many requests"
      try {
        const response = await fetch(url, {
          signal: AbortSignal.timeout(TIMEOUT_MS),
          credentials: 'omit',
          referrerPolicy: 'no-referrer',
        });
        refused = response.status >= 400 && response.status < 500;
        if (!response.ok) throw new Error(`LRCLIB answered ${response.status}`);
        const body = await response.json();
        return Array.isArray(body) ? body.map(cleanRecord).filter((r) => r.syncedLyrics || r.plainLyrics) : [];
      } catch (error) {
        if (refused || attempt >= 1) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
  }

  /** Free-text search, for the search box. */
  const search = async (query) => Sideverse.correctLengths(await request({ q: query }));

  /** Tries each reading of the title until a record with fitting timing turns up. */
  async function findForVideo(video, isCurrent = () => true) {
    const guesses = Sideverse.guessSongs(video);
    const lookups = [];
    for (const { artist, title } of guesses) {
      if (artist) lookups.push({ track_name: title, artist_name: artist });
    }
    for (const title of new Set(guesses.map((g) => g.title))) lookups.push({ track_name: title });

    const records = new Map();
    let best = null;
    for (const params of lookups.slice(0, MAX_LOOKUPS)) {
      if (!isCurrent()) return null;
      for (const record of await request(params)) records.set(record.id, record);
      best = Sideverse.chooseRecord(Sideverse.correctLengths([...records.values()]), video, guesses);
      if (best && Sideverse.timingFits(best, video)) break;
    }
    return best;
  }

  Object.assign(Sideverse, { search, findForVideo });
})();
