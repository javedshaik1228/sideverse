import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/src/lrc.js';
import '../extension/src/match.js';
import '../extension/src/lrclib.js';

const S = globalThis.Sideverse;
const video = (v) => ({ title: '', author: '', description: '', category: 'Music', duration: 200, isLive: false, ...v });
const record = (r) => ({ id: 1, trackName: '', artistName: '', albumName: '', duration: 200, plainLyrics: 'la', syncedLyrics: '[00:01.00]la', ...r });
const top = (v) => S.guessSongs(video(v))[0];

test('parses timestamps, repeats, offsets and word tags', () => {
  const lines = S.parseLrc('[ar:x]\n[00:12.50]two\n[00:01.05][00:20.5]one\n[00:15.00]<00:15.00> three <00:15.90>');
  assert.deepEqual(lines.map((l) => [l.time, l.text]), [[1.05, 'one'], [12.5, 'two'], [15, 'three'], [20.5, 'one']]);
  assert.equal(S.parseLrc('[offset:500]\n[00:02.00]a')[0].time, 1.5);
  assert.deepEqual(S.parseLrc('plain words'), []);
  assert.deepEqual(S.parseLrc('[00:01.00]'), []);
});

test('marks long silences only', () => {
  const lines = S.parseLrc('[00:10.00]a\n[00:12.00]\n[00:14.00]b\n[00:16.00]\n[00:30.00]c\n[00:33.00]');
  assert.deepEqual(lines.map((l) => (l.isBreak ? `break@${l.time}` : l.text)), ['break@0', 'a', 'b', 'break@16', 'c']);
});

test('finds the current line', () => {
  const lines = [{ time: 1 }, { time: 5 }, { time: 9 }];
  assert.deepEqual([0, 1, 4.9, 5, 100].map((t) => S.lineAt(lines, t)), [-1, 0, 0, 1, 2]);
  assert.equal(S.lineAt([], 3), -1);
});

test('cleans titles without eating real words', () => {
  const cases = {
    'Reptilia (Official HD Video)': 'Reptilia',
    'Blinding Lights (Official Video) ft. Nobody': 'Blinding Lights',
    "(I Can't Get No) Satisfaction [Lyrics]": "(I Can't Get No) Satisfaction",
    'Wonderwall - Remastered 2014': 'Wonderwall',
    'Live Forever': 'Live Forever',
    'Video Games': 'Video Games',
    'Cover Me Up': 'Cover Me Up',
    'Lyrics': 'Lyrics',
    'Someday Official Music Video': 'Someday',
  };
  for (const [raw, want] of Object.entries(cases)) assert.equal(S.baseTitle(raw), want, raw);
});

test('recognises versions, not titles that contain the words', () => {
  assert.deepEqual([...S.versionTags('Oasis - Live Forever')], []);
  assert.deepEqual([...S.versionTags('Reptilia (Live at Reading)')], ['live']);
  assert.deepEqual([...S.versionTags('Song - Acoustic')], ['acoustic']);
  assert.deepEqual([...S.versionTags('Song (T in The Park 2006)')], ['live']);
  assert.deepEqual([...S.versionTags('Song (2009 Remaster)')], []);
  assert.deepEqual([...S.versionTags('Song (slowed + reverb)')], ['speed']);
});

test('reads artist and title from common video titles', () => {
  assert.deepEqual(top({ title: 'The Strokes - Reptilia (Official HD Video)', author: 'TheStrokesVEVO' }), { artist: 'The Strokes', title: 'Reptilia' });
  assert.deepEqual(top({ title: 'Someday', author: 'TheStrokesVEVO' }), { artist: 'The Strokes', title: 'Someday' });
  assert.deepEqual(top({ title: 'Bags - Clairo', author: 'Clairo' }), { artist: 'Clairo', title: 'Bags' });
  assert.deepEqual(top({ title: "NewJeans (뉴진스) 'Ditto' Official MV", author: 'HYBE LABELS' }), { artist: 'NewJeans (뉴진스)', title: 'Ditto' });
  assert.deepEqual(
    top({ title: 'Call It Fate, Call It Karma', author: 'The Strokes - Topic', description: 'Provided to YouTube by RCA Records Label\n\nCall It Fate, Call It Karma · The Strokes\n\nComedown Machine' }),
    { artist: 'The Strokes', title: 'Call It Fate, Call It Karma' }
  );
});

test('only treats song-like videos as songs', () => {
  assert.ok(S.looksLikeSong(video({ title: 'Anything', category: 'Music' })));
  assert.ok(!S.looksLikeSong(video({ title: 'React - Full Course', category: 'Education', duration: 800 })));
  assert.ok(S.looksLikeSong(video({ title: 'Artist - Song (Lyrics)', category: 'Entertainment' })));
  assert.ok(!S.looksLikeSong(video({ title: 'Indie mix', duration: 2968 })));
  assert.ok(!S.looksLikeSong(video({ title: 'Radio', isLive: true })));
});

test('chooses the right artist and the closest length', () => {
  const v = video({ title: 'The Strokes - Reptilia (Official HD Video)', author: 'TheStrokesVEVO', duration: 219 });
  const chosen = S.chooseRecord([
    record({ id: 1, trackName: 'Reptilia', artistName: 'Some Cover Band', duration: 219 }),
    record({ id: 2, trackName: 'Reptilia', artistName: 'The Strokes', duration: 260 }),
    record({ id: 3, trackName: 'Reptilia', artistName: 'The Strokes', duration: 220 }),
    record({ id: 4, trackName: 'Reptilia - Live', artistName: 'The Strokes', duration: 219 }),
    record({ id: 5, trackName: '12:51', artistName: 'The Strokes', duration: 219 }),
  ], v);
  assert.equal(chosen.id, 3);
  assert.equal(S.chooseRecord([record({ trackName: 'Reptilia', artistName: 'Some Cover Band' })], v), null);
});

test('finds the singer among film-song credits', () => {
  const v = video({ title: 'Kesariya - Brahmāstra | Ranbir Kapoor | Alia Bhatt | Pritam | Arijit Singh', author: 'Sony Music India' });
  assert.equal(S.chooseRecord([record({ id: 7, trackName: 'Kesariya (From "Brahmastra")', artistName: 'Pritam, Arijit Singh' })], v)?.id, 7);
});

test('does not trust timing across versions or lengths', () => {
  const live = video({ title: 'The Strokes - Reptilia (Live)', duration: 200 });
  assert.equal(S.timingFits(record({ trackName: 'Reptilia' }), live), false);
  assert.equal(S.timingFits(record({ trackName: 'Reptilia (Live)' }), live), true);
  assert.equal(S.timingFits(record({ trackName: 'Reptilia', duration: 215 }), video({ title: 'Reptilia' })), false);
  assert.equal(S.timingFits(record({ syncedLyrics: '' }), video({})), false);
});

test('does not mistake the artist for the song because of a set list', () => {
  const v = video({ title: 'The Strokes - Reptilia (T in The Park 2006) (10)', author: 'MrHG94', description: 'Set list: Heart In a Cage, Reptilia', duration: 225 });
  const wrong = record({ id: 1, trackName: 'The Strokes', artistName: 'Heart In a Cage', duration: 225 });
  assert.equal(S.chooseRecord([wrong], v), null);
  assert.equal(S.chooseRecord([wrong, record({ id: 2, trackName: 'Reptilia', artistName: 'The Strokes', duration: 219 })], v).id, 2);
});

test('spots album timings filed under a music video length', () => {
  const album = '[00:05.80]a\n[04:32.50]b';
  const [mislabelled, ...rest] = S.correctLengths([
    record({ duration: 366, syncedLyrics: album }),
    record({ duration: 296, syncedLyrics: album }),
    record({ duration: 295, syncedLyrics: album }),
    record({ duration: 366, syncedLyrics: '[01:15.00]a\n[05:42.00]b' }),
  ]);
  assert.equal(mislabelled.duration, 296);
  assert.deepEqual(rest.map((r) => r.duration), [296, 295, 366]);
});
