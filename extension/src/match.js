// Works out which song a video is, and which lyrics record fits it.
// Everything here is plain text rules and arithmetic.
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});

  // Lyrics timed for a recording this close in length are trusted to line up.
  const LENGTH_TOLERANCE = 8;
  const MIN_SONG_SECONDS = 45;
  const MAX_SONG_SECONDS = 15 * 60;

  const NOISE =
    /\b(official|video|audio|lyrics?|lyrical|visuali[sz]er|hd|hq|uhd|4k|8k|1080p|720p|mv|m\/v|remaster(?:ed)?|explicit|uncensored|full song|prod\.?|colou?r coded|eng sub|with lyrics|soundtrack|ost|out now|premiere|album version|single version)\b/i;
  const FEATURE = /^\s*(?:feat\.?|ft\.?|featuring|with)\s/i;
  const FROM_FILM = /^\s*from\s/i;

  const VERSION_WORDS = {
    live: /\blive\b/i,
    acoustic: /\b(acoustic|unplugged)\b/i,
    remix: /\b(remix|mashup|bootleg|rework|vip mix)\b/i,
    cover: /\bcover(?:ed)?\b/i,
    karaoke: /\b(karaoke|instrumental|backing track)\b/i,
    speed: /\b(sped[- ]up|speed up|slowed|nightcore|reverb|8d)\b/i,
    demo: /\bdemo\b/i,
    extended: /\bextended\b/i,
    rerecorded: /\btaylor['’]?s version\b/i,
  };
  // Safe to look for anywhere, since they rarely occur in a plain song title.
  const VERSION_PHRASES = {
    live: /\blive (?:at|from|on|session|performance|version)\b/i,
    acoustic: /\bacoustic (?:version|session|cover)\b/i,
    cover: /\bcover by\b/i,
    karaoke: /\bkaraoke\b/i,
    speed: /\b(sped[- ]up|slowed (?:down|\+|and|&)|nightcore|8d audio)/i,
  };

  const BRACKETS = /[([{【（]([^()[\]{}【】（）]*)[)\]}】）]/g;
  const SEPARATOR = /\s+[-–—~]\s+|\s*[–—]\s*/;

  const tidy = (text) => text.replace(/\s+/g, ' ').replace(/^[\s\-–—|,:•]+|[\s\-–—|,:•]+$/g, '').trim();

  function normalize(text) {
    return String(text ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .normalize('NFC')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/['’‘`´]/g, '')
      .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
      .trim();
  }
  const compact = (text) => normalize(text).replace(/ /g, '');

  const isVersion = (text) => Object.values(VERSION_WORDS).some((re) => re.test(text));

  /** "Song (Live) [Official Video] ft. X" -> "Song" */
  function baseTitle(raw) {
    let text = String(raw ?? '').replace(BRACKETS, (whole, inner) =>
      NOISE.test(inner) || FEATURE.test(inner) || FROM_FILM.test(inner) || isVersion(inner) || !inner.trim()
        ? ' '
        : whole
    );
    // Trailing "- Remastered 2011", "- Live", "- Radio Edit"
    const segments = text.split(SEPARATOR);
    while (segments.length > 1) {
      const last = segments.at(-1);
      if (NOISE.test(last) || /^(?:live|acoustic|demo|radio edit|.*\bremix)$/i.test(last.trim()) || /\blive (?:at|from|in|on)\b/i.test(last)) {
        segments.pop();
      } else break;
    }
    text = segments.join(' - ');
    text = text.replace(/\s(?:feat\.?|ft\.?|featuring)\s.*$/i, '');
    text = text.replace(
      /\s+(?:(?:official|full|hd|hq|4k|lyrics?|lyrical|music|video|audio|visuali[sz]er|mv|m\/v|song)\s*)*(?:video|audio|lyrics?|visuali[sz]er|mv|m\/v|hd|hq|4k)\s*$/i,
      ''
    );
    return tidy(text) || tidy(String(raw ?? ''));
  }

  function versionTags(raw) {
    const text = String(raw ?? '');
    const asides = [...text.matchAll(BRACKETS)].map((m) => m[1]);
    const tail = text.split(SEPARATOR).slice(1).at(-1);
    if (tail && /^(?:live|acoustic|demo|instrumental|karaoke|cover|.*\bremix)$/i.test(tail.trim())) asides.push(tail);
    const tags = new Set();
    for (const [tag, re] of Object.entries(VERSION_WORDS)) if (asides.some((a) => re.test(a))) tags.add(tag);
    // "(T in the Park 2006)": a place and year means a concert recording.
    if (asides.some((a) => /\b(?:19|20)\d\d\b/.test(a) && /\p{L}{3}/u.test(a) && !NOISE.test(a))) tags.add('live');
    for (const [tag, re] of Object.entries(VERSION_PHRASES)) if (re.test(text)) tags.add(tag);
    return tags;
  }

  function channelArtist(author) {
    let name = String(author ?? '').replace(/\s+-\s+Topic$/i, '');
    if (/VEVO$/i.test(name)) {
      name = name.replace(/\s*VEVO$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
    }
    return tidy(name.replace(/\s+(?:official|official channel|official artist channel)$/i, ''));
  }

  /** YouTube's auto-generated credits: "Title · Artist · Artist" then the album. */
  function creditsFrom(description) {
    if (!/^\s*Provided to YouTube by/i.test(description ?? '')) return null;
    const blocks = description.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    const [title, ...artists] = (blocks[1] ?? '').split(' · ').map((s) => s.trim());
    return title && artists.length ? { title, artist: artists[0], album: blocks[2] ?? '' } : null;
  }

  /** Possible { artist, title } readings of a video, most likely first. */
  function guessSongs(video) {
    const guesses = readTitle(video);
    // Leftover brackets may be a venue or a track number, so also try without.
    const bare = guesses
      .filter((g) => !g.flipped)
      .map((g) => ({ ...g, title: tidy(g.title.replace(BRACKETS, ' ')) }))
      .filter((g) => normalize(g.title) && !guesses.some((other) => other.title === g.title));
    return [...guesses.slice(0, 1), ...bare, ...guesses.slice(1)];
  }

  function readTitle(video) {
    const guesses = [];
    // `flipped` marks the less likely "Title - Artist" readings.
    const add = (artist, title, flipped = false) => {
      const guess = { artist: baseTitle(artist || ''), title: baseTitle(title || ''), ...(flipped && { flipped }) };
      if (!normalize(guess.title)) return;
      const key = `${normalize(guess.artist)}|${normalize(guess.title)}`;
      if (!guesses.some((g) => `${normalize(g.artist)}|${normalize(g.title)}` === key)) guesses.push(guess);
    };

    const credits = creditsFrom(video.description);
    const channel = channelArtist(video.author);
    if (credits) {
      add(credits.artist, credits.title);
      return guesses;
    }
    if (/ - Topic$/i.test(video.author ?? '')) {
      add(channel, video.title);
      return guesses;
    }

    const pipes = String(video.title ?? '').split(/\s*[|｜]\s*/).filter(Boolean);
    const head = pipes[0] ?? '';
    const quoted = head.match(/^(.+?)\s+["“'‘「『](.+?)["”'’」』](?=\s|$|[([])/);
    const [first, ...rest] = baseTitle(head).split(SEPARATOR);
    if (rest.length) {
      add(first, rest.join(' - '));
      if (quoted) add(quoted[1], quoted[2]);
      // The channel's own name on the right means "Title - Artist".
      const flipped = { artist: rest.join(' - '), title: first };
      if (compact(flipped.artist) && compact(flipped.artist) === compact(channel)) {
        guesses.unshift({ artist: baseTitle(flipped.artist), title: baseTitle(first) });
      } else {
        add(flipped.artist, flipped.title, true);
      }
    } else {
      if (quoted) add(quoted[1], quoted[2]);
      add(channel, head);
      if (pipes[1] && !NOISE.test(pipes[1])) {
        add(pipes[1], head);
        add(head, pipes[1], true);
      }
    }
    return guesses;
  }

  /** Whether a video looks enough like a song to look up lyrics unprompted. */
  function looksLikeSong(video) {
    if (video.isLive) return false;
    if (!(video.duration >= MIN_SONG_SECONDS && video.duration <= MAX_SONG_SECONDS)) return false;
    if (/ - Topic$/i.test(video.author ?? '') || /VEVO$/i.test(video.author ?? '')) return true;
    if (creditsFrom(video.description)) return true;
    if (video.category) {
      if (video.category === 'Music') return true;
      // Other categories need an explicit hint, or tutorials would qualify.
      return SEPARATOR.test(video.title) &&
        /\b(official (?:music |lyric )?(?:video|audio)|lyrics?|lyric video|music video|m\/v|ft\.|feat\.)/i.test(video.title);
    }
    return SEPARATOR.test(video.title ?? '');
  }

  function similarity(a, b) {
    if (!a || !b) return 0;
    if (a === b || a.replace(/ /g, '') === b.replace(/ /g, '')) return 1;
    const left = new Set(a.split(' '));
    const right = new Set(b.split(' '));
    const shared = [...left].filter((word) => right.has(word)).length;
    return (2 * shared) / (left.size + right.size);
  }

  const containsPhrase = (text, phrase) => ` ${text} `.includes(` ${phrase} `);

  function artistEvidence(recordArtist, guess, video) {
    const names = [recordArtist, ...String(recordArtist ?? '').split(/\s*[,&;/]\s*|\s+(?:feat\.?|ft\.?|featuring|x|and|with)\s+/i)]
      .map(normalize)
      .filter((name) => name.length > 1);
    const guessed = normalize(guess.artist);
    const channel = normalize(channelArtist(video.author));
    // Leave the song's own name out, so it can't vouch for an artist.
    const surroundings = ` ${normalize(video.title)} `.replace(` ${normalize(guess.title)} `, ' ').trim();
    const description = normalize(video.description);
    let best = 0;
    for (const name of names) {
      if (similarity(name, guessed) === 1 || similarity(name, channel) === 1) return 1;
      if (containsPhrase(surroundings, name) || containsPhrase(channel, name)) best = Math.max(best, 0.95);
      else if (name.length > 3 && containsPhrase(description, name)) best = Math.max(best, 0.8);
    }
    return best;
  }

  const sameSet = (a, b) => a.size === b.size && [...a].every((item) => b.has(item));

  /** True when the record's timestamps can be trusted for this video. */
  function timingFits(record, video) {
    if (!record?.syncedLyrics) return false;
    if (Math.abs(record.duration - video.duration) > LENGTH_TOLERANCE) return false;
    return sameSet(
      versionTags(record.trackName),
      versionTags(video.title)
    );
  }

  /**
   * Some records carry one recording's timings under another's length. When at
   * least two others share a record's first and last timestamps, their usual
   * length is believed over its own.
   */
  function correctLengths(records) {
    const spans = records.map((record) => {
      const sung = Sideverse.parseLrc(record.syncedLyrics).filter((line) => line.text);
      return sung.length ? [sung[0].time, sung.at(-1).time] : null;
    });
    return records.map((record, i) => {
      if (!spans[i]) return record;
      const lengths = records
        .filter((_, j) => spans[j] && spans[i].every((time, end) => Math.abs(time - spans[j][end]) < 1))
        .map((twin) => twin.duration);
      const support = (length) => lengths.filter((other) => Math.abs(other - length) <= LENGTH_TOLERANCE).length;
      const usual = lengths.reduce((best, length) => (support(length) > support(best) ? length : best), record.duration);
      return support(usual) >= 2 && Math.abs(usual - record.duration) > LENGTH_TOLERANCE ? { ...record, duration: usual } : record;
    });
  }

  /** Best confident record for the video, or null. */
  function chooseRecord(records, video, guesses = guessSongs(video)) {
    const confident = [];
    for (const record of records) {
      if (!record.syncedLyrics && !record.plainLyrics) continue;
      const title = normalize(baseTitle(record.trackName));
      let score = 0;
      for (const guess of guesses) {
        const titleScore = similarity(title, normalize(guess.title));
        const artistScore = artistEvidence(record.artistName, guess, video);
        if (titleScore < 0.8 || artistScore < 0.8) continue;
        // A name found only in the description is weak evidence: it needs
        // an exact title, read the usual way round.
        if (artistScore < 0.9 && (titleScore < 1 || guess.flipped)) continue;
        score = Math.max(score, titleScore + artistScore);
      }
      if (score) confident.push({ record, score, fits: timingFits(record, video), gap: Math.abs(record.duration - video.duration) });
    }
    confident.sort(
      (a, b) =>
        b.fits - a.fits ||
        b.score - a.score ||
        Boolean(b.record.syncedLyrics) - Boolean(a.record.syncedLyrics) ||
        a.gap - b.gap
    );
    return confident[0]?.record ?? null;
  }

  Object.assign(Sideverse, {
    normalize, baseTitle, versionTags, channelArtist, guessSongs, looksLikeSong, timingFits, correctLengths, chooseRecord,
  });
})();
