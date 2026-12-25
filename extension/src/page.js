// Runs in YouTube's own page context, only to read which video is loaded.
// It passes those details to the extension as a JSON string.
(() => {
  let timer = 0;

  function announce() {
    clearInterval(timer);
    const started = Date.now();
    const attempt = () => {
      const id = location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null;
      if (!id || Date.now() - started > 30000) return clearInterval(timer);
      const response = document.getElementById('movie_player')?.getPlayerResponse?.();
      const details = response?.videoDetails;
      if (details?.videoId !== id) return;
      clearInterval(timer);
      const video = {
        id,
        title: details.title ?? '',
        author: details.author ?? '',
        description: (details.shortDescription ?? '').slice(0, 3000),
        category: response.microformat?.playerMicroformatRenderer?.category ?? '',
        duration: Number(details.lengthSeconds) || 0,
        isLive: Boolean(details.isLive),
      };
      document.dispatchEvent(new CustomEvent('sideverse:video', { detail: JSON.stringify(video) }));
    };
    timer = setInterval(attempt, 250);
    attempt();
  }

  document.addEventListener('yt-navigate-finish', announce);
  document.addEventListener('sideverse:request', announce);
  announce();
})();
