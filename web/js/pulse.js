const beat = async () => {
  let ok = false;
  try { const r = await fetch('/api/ping?page', { cache: 'no-store' }); ok = r.ok && (await r.json()).app === 'trading-journal'; } catch { }
  postMessage(ok);
  setTimeout(beat, ok ? 2000 : 500);
};
beat();
