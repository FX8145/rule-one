import { trades } from './server.js';
import { App } from '../web/js/app.js';
import * as D from '../web/js/dates.js';
import { loadTemplates, mount } from '../web/js/view.js';

const NAMES = ['island', 'auth', 'charts', 'dashboard', 'add', 'trades', 'detail', 'calendar', 'journal', 'reports', 'review', 'settings', 'lost', 'popups', 'toast'];
const load = document.getElementById('load'), wait = ms => new Promise(r => setTimeout(r, ms));
const app = new App(mount(document.getElementById('top'), await loadTemplates(NAMES)));

if ('first' in document.documentElement.dataset && !app.calm()) {
  const parts = load.getAnimations({ subtree: true }).filter(a => a.effect.getComputedTiming().endTime < 4000);
  await Promise.race([Promise.allSettled(parts.map(a => a.finished)), wait(5000)]);
  await wait(500);
}
try { sessionStorage.setItem('seen', '1'); } catch { }

const enter = app.enter.bind(app);
app.enter = async quick => {
  await enter(quick);
  const last = trades.reduce((d, t) => (t.date > d ? t.date : d), ''), few = trades.filter(t => D.month(t.date) === D.month(D.today())).length < 5;
  app.setState({ rng: 'a', wk: D.monday(last), month: few ? D.addMonth(D.month(D.today()), -1) : app.state.month, ...(app.state.day === D.today() && { day: last }) });
};

await app.start();
load.dataset.out = '';
setTimeout(() => load.remove(), 320);
app.say('This is a demo with made-up trades. Click anything');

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
