// Everything the extension remembers, kept in this browser only.
(() => {
  const Sideverse = (globalThis.Sideverse ??= {});
  const api = globalThis.browser ?? globalThis.chrome;
  const area = api?.storage.local;
  // Private windows must leave no trace, so their videos are kept in memory only.
  const isPrivate = api?.extension?.inIncognitoContext === true;
  const privateVideos = new Map();
  const MAX_VIDEOS = 500;
  const key = (id) => `video:${id}`;

  async function loadSettings() {
    const { autoOpen = true, split } = await area.get(['autoOpen', 'split']);
    return { autoOpen, split };
  }
  const saveSettings = (settings) => write(settings);

  /**
   * Never fails: remembering is a convenience. It can't work when storage is
   * full, or in a tab left open while the extension was updated.
   */
  async function write(items) {
    try {
      await area.set(items);
    } catch (error) {
      console.warn('[Sideverse] could not save:', error);
    }
  }

  /** { record, picked, offset, forceSync, savedAt } or {} */
  const loadVideo = async (id) => privateVideos.get(id) ?? (await area.get(key(id)))[key(id)] ?? {};
  async function saveVideo(id, data) {
    if (isPrivate) privateVideos.set(id, { ...data });
    else await write({ [key(id)]: { ...data, savedAt: Date.now() } });
  }

  /** Forgets the oldest videos once there are too many. */
  async function prune() {
    const videos = Object.entries(await area.get(null)).filter(([k]) => k.startsWith('video:'));
    if (videos.length <= MAX_VIDEOS) return;
    videos.sort((a, b) => a[1].savedAt - b[1].savedAt);
    await area.remove(videos.slice(0, videos.length - MAX_VIDEOS).map(([k]) => k));
  }

  Sideverse.store = { loadSettings, saveSettings, loadVideo, saveVideo, prune };
})();
