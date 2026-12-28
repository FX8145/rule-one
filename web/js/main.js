import { App } from './app.js';
import { loadTemplates, mount } from './view.js';
import { alive, closed, pulse } from './closed.js';

const NAMES = ['island', 'auth', 'charts', 'dashboard', 'add', 'trades', 'detail', 'calendar', 'journal', 'reports', 'review', 'settings', 'lost', 'popups', 'toast'];

const load = document.getElementById('load');
let pages;
try { pages = await loadTemplates(NAMES); }
catch (e) {
  if (await alive()) throw e;
  await closed();
  location.reload();
  await new Promise(() => {});
}

const root = document.getElementById('top'), app = new App(mount(root, pages));
if ('first' in document.documentElement.dataset && !app.calm()) {
  const wait = ms => new Promise(r => setTimeout(r, ms)), parts = load.getAnimations({ subtree: true }).filter(a => a.effect.getComputedTiming().endTime < 4000);
  await Promise.race([Promise.allSettled(parts.map(a => a.finished)), wait(5000)]);
  await wait(500);
}
try { sessionStorage.setItem('seen', '1'); } catch { }
await app.start();
app.setState({});
load.dataset.out = '';
setTimeout(() => load.remove(), 320);
pulse(ok => { if (!ok) app.gone(); });
navigator.serviceWorker?.register('/sw.js').catch(() => {});

document.addEventListener('paste', e => {
  const file = [...(e.clipboardData?.files || [])].find(f => f.type.startsWith('image/')), S = app.state;
  if (!file) return;
  e.preventDefault();
  if (['close', 'fix', 'acc'].includes(S.pop)) app.pastePicture(file);
  else if (!S.pop && S.page === 'add') app.addPicture(file);
});
for (const type of ['dragover', 'drop']) addEventListener(type, e => e.preventDefault());

document.addEventListener('pointerdown', e => { if (app.state.dd && !e.target.closest?.('.dd')) app.setState({ dd: null }); });
addEventListener('popstate', () => { if (app.state.set) { const [page, x] = app.fromUrl(); app.go(page, x, { back: true }); } });

addEventListener('pagehide', () => app.flush({ keepalive: true }));
document.addEventListener('visibilitychange', () => { document.hidden ? app.flush({ keepalive: true }) : app.refresh(); });
addEventListener('beforeunload', e => { if (app.state.f?.dirty) e.preventDefault(); });
