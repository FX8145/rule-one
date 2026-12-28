const LOGO = `<svg class="rl rlgo" viewBox="0 0 64 64" width="26" height="26" aria-hidden="true"><mask id="r1-closed" maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64"><rect width="64" height="64" fill="#fff"/><rect class="nk nk0" x="37" y="45.4" width="12" height="3.2" fill="#000"/><rect class="nk nk1" x="42" y="36.9" width="7" height="3.2" fill="#000"/><rect class="nk nk2" x="37" y="28.4" width="12" height="3.2" fill="#000"/><rect class="nk nk3" x="42" y="19.9" width="7" height="3.2" fill="#000"/><rect class="nk nk4" x="37" y="11.4" width="12" height="3.2" fill="#000"/></mask><g mask="url(#r1-closed)"><path class="bd" d="M11 21L29 4H48V60H28.5V25L18.5 33.5Z" fill="currentColor"/></g></svg>`;
const TICK = '<svg class="ok" viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="3" aria-hidden="true"><path class="tk" d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

const card = over => `<div class="stc" ${over ? 'role="alertdialog" aria-modal="true" aria-labelledby="cl-h" aria-describedby="cl-p"' : ''}>
<h2 id="cl-h">Rule One is offline</h2><p id="cl-p">${over ? 'What you typed is still here. Keep this page open, and carry on as soon as the journal is back.' : 'Your trades are safe. Everything will be here, just as you left it, as soon as the journal is back.'}</p>
<div class="row"><button type="button" class="pri">Try again</button></div><div class="wait" role="status"><span class="ic">${LOGO}</span><span class="tx">Checking again every few seconds</span></div></div>`;
const page = `<main class="st"><h1><span>Taking</span><span>a break.</span></h1>
<svg class="flat" viewBox="0 0 600 200" preserveAspectRatio="none" aria-hidden="true"><path pathLength="1" d="M0 150L28 96L50 122L82 40L108 88L132 58L166 146L190 112L216 160L246 90L270 124H600"/></svg><span class="flatd" aria-hidden="true"></span>${card(false)}</main>`;

export async function alive() {
  try { const r = await fetch('/api/ping?page', { cache: 'no-store' }); return r.ok && (await r.json()).app === 'trading-journal'; } catch { return false; }
}

const pause = ms => new Promise(r => setTimeout(r, ms));

const listeners = new Set();
let started = false;
export function pulse(fn) {
  listeners.add(fn);
  if (!started) {
    started = true;
    const tell = ok => { for (const f of [...listeners]) f(ok); }, plain = async () => { while (true) { await pause(2000); tell(await alive()); } };
    try { const w = new Worker('/js/pulse.js'); w.onmessage = e => tell(e.data); w.onerror = () => { w.terminate(); plain(); }; } catch { plain(); }
  }
  return () => listeners.delete(fn);
}

export async function closed({ over = false } = {}) {
  const box = document.createElement('div'), top = document.getElementById('top'), from = document.activeElement;
  box.innerHTML = over ? card(true) : page;
  if (over) { box.className = 'ovr'; if (top) top.inert = true; }
  document.body.append(box);
  const c = box.querySelector('.stc'), button = c.querySelector('button'), text = c.querySelector('.tx');
  if (over) button.focus({ preventScroll: true });

  let wake, n = 0;
  button.onclick = async () => {
    if (await alive()) return wake();
    text.textContent = 'Still offline. This page keeps checking for you.';
    c.dataset.no = n++ % 2;
  };
  let stop;
  await new Promise(done => { wake = done; stop = pulse(ok => ok && done()); });
  stop();

  c.querySelector('.ic').innerHTML = TICK;
  text.textContent = 'Welcome back.';
  await pause(700);
  if (!over) return;
  if (top) top.inert = false;
  from?.focus?.({ preventScroll: true });
  box.dataset.out = '';
  setTimeout(() => box.remove(), 320);
}
