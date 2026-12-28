import { api, link, CLOSED } from './api.js';
import { alive, closed } from './closed.js';
import * as D from './dates.js';
import { CURRENCIES } from './markets.js';
import { stats } from './stats.js';
import { shell } from './shell.js';
import { popups, blankClose } from './popups.js';
import { blankForm, editForm, untouched } from './pages/add.js';
import auth, { blankAuth } from './pages/auth.js';
import add from './pages/add.js';
import trades from './pages/trades.js';
import detail from './pages/detail.js';
import journal from './pages/journal.js';
import reports from './pages/reports.js';
import review from './pages/review.js';
import settings from './pages/settings.js';

const PARTS = ['currency', 'market', 'setups', 'reasons', 'mistakes'];
const none = () => ({});
const lost = (app, b, S) => ({
  lostAt: S.bad.slice(0, 80), lostHead: S.bad.startsWith('#/detail/') || S.bad.startsWith('#/edit/') ? 'That trade is not here' : 'There is no page at this address',
  lostText: S.bad.startsWith('#/detail/') || S.bad.startsWith('#/edit/') ? 'It may have been deleted. Your other trades are still in the list.' : 'It may be typed wrong. Your trades are not affected.',
});
const PAGES = { auth, add, trades, detail, journal, reports, review, settings, lost, charts: none, dashboard: none, calendar: none };

const fresh = () => ({
  page: 'auth', bad: '', user: null, trades: [], days: {}, weeks: {}, set: null,
  unit: '$', sym: 'All', setup: 'All', fac: 'All', rng: 'm', fo: false,
  sel: null, more: 12, hov: null, pt: null, q: '', quick: 'All', sort: 'i', dir: -1, pg: 0, di: null, tab: 'Time',
  day: D.today(), month: D.month(D.today()), wk: D.monday(D.today()),
  pop: null, pd: {}, popOut: false, vo: '50% 50%', dd: null, ddi: null, ddu: false, ddr: false, ddm: null,
  toast: null, tOut: false, canUndo: false, shk: 0, busy: false, saved: '',
  ac: 0, rs: '', ed: null, texts: {}, cx: blankClose(), cxMsg: '', fx: {}, ex: {}, acx: {}, pw: {}, a: blankAuth(),
  f: null, draft: null,
});

export class App {
  constructor(draw) {
    this.draw = draw;
    this.state = fresh();
    this.waiting = {};
    link.lost = () => this.gone();
  }

  setState(change) {
    this.state = { ...this.state, ...change };
    if (!this.due) { this.due = true; queueMicrotask(() => { this.due = false; this.render(); }); }
  }
  put(key, change) { this.setState({ [key]: { ...this.state[key], ...change } }); }
  render() {
    const S = this.state, theme = this.theme(), b = S.set ? stats(this) : {};
    document.documentElement.dataset.t = theme;
    this.draw({ ...b, theme, ...shell(this, b), ...PAGES[S.page](this, b, S), ...popups(this, b, S) });
  }

  theme() { return this.th ??= localStorage.getItem('theme') || 'light'; }
  setTheme(th) { this.th = th; localStorage.setItem('theme', th); this.setState({}); }

  closed() { return this.pick('closed'); }
  opens() { return this.pick('open'); }
  pick(status) {
    const T = this.state.trades;
    if (this.src !== T) { this.src = T; this.lists = { closed: T.filter(t => t.status === 'closed').sort((a, b) => a.date + a.exitT < b.date + b.exitT ? -1 : a.date + a.exitT > b.date + b.exitT ? 1 : a.id - b.id), open: T.filter(t => t.status === 'open') }; }
    return this.lists[status];
  }
  keep(t) {
    const typed = this.waiting['trade' + t.id]?.body;
    if (typed) t = { ...t, lesson: typed.lesson ?? t.lesson, emo: typed.emotion ?? t.emo };
    this.setState({ trades: [...this.state.trades.filter(x => x.id !== t.id), t] });
    return t;
  }
  filters() {
    const S = this.state, T = S.trades, symbols = [...new Set(T.map(t => t.sym))].sort(), real = (v, list) => (list.includes(v) ? v : 'All');
    const fac = real(S.fac, S.set.accounts.map(a => a.id)), own = x => fac === 'All' || x.acc === fac || x.acc === undefined, setups = [...new Set([...S.set.setups.filter(own).map(s => s.name), ...T.filter(own).map(t => t.setup)])];
    return { symbols, setups, sym: real(S.sym, symbols), setup: real(S.setup, setups), fac };
  }
  matches() { const { sym, setup, fac } = this.filters(); return t => (sym === 'All' || t.sym === sym) && (setup === 'All' || t.setup === setup) && (fac === 'All' || t.acc === fac); }
  drop(id) { this.setState({ trades: this.state.trades.filter(t => t.id !== id) }); }

  cs() { return CURRENCIES[this.state.set?.currency]?.[0] || '$'; }
  cash(v) {
    const a = Math.abs(v), small = a < 100 && Math.abs(a - Math.round(a)) > .004;
    return this.cs() + (small ? a.toFixed(2) : Math.round(a).toLocaleString('en-US'));
  }
  sign(v) { return v > 0 ? '+' : v < 0 ? '−' : ''; }
  money(v) { return this.sign(v) + this.cash(v); }
  inR(v) { return this.sign(v) + Math.abs(v).toFixed(2) + 'R'; }
  fmt(v) { return this.state.unit === 'R' ? this.inR(v) : this.money(v); }
  val(t) { return this.state.unit === 'R' ? t.r : t.net; }
  sum(list) { return list.reduce((a, t) => a + this.val(t), 0); }
  tone(v) { return v > 0 ? 'var(--up)' : v < 0 ? 'var(--down)' : 'var(--mute)'; }
  price(v) { const s = String(v); return Number(s).toLocaleString('en-US', { useGrouping: false, minimumFractionDigits: 2, maximumFractionDigits: 12 }); }

  go(page, x = {}, { back = false } = {}) {
    const S = this.state, editing = S.page === 'add' && !!S.f?.id;
    if (S.page === 'add' && (page !== 'add' || editing) && S.f?.dirty) {
      if (back) history.pushState(null, '', this.url());
      return this.open('leave', { page, x });
    }
    this.show(page, x, back);
  }
  show(page, x = {}, back = false) {
    this.flush();
    let { f, draft } = this.state;
    if (x.f) draft = f?.id ? draft : f;
    else if (f?.id) { f = draft; draft = null; }
    if (page === 'add' && (!f || untouched(f))) f = blankForm(this, f || {});
    this.setState({ page, fo: false, dd: null, pt: null, pop: null, popOut: false, saved: '', ed: null, f, draft, ...x });
    const url = this.url();
    if (location.hash !== url) history[back ? 'replaceState' : 'pushState'](null, '', url);
    window.scrollTo(0, 0);
  }
  url() {
    const { page, di, day, f, bad } = this.state;
    if (page === 'lost') return bad;
    return '#/' + (page === 'add' && f?.id ? 'edit/' + f.id : page + (page === 'detail' ? '/' + di : page === 'journal' ? '/' + day : ''));
  }
  edit(id) { this.go('add', { f: editForm(this, this.state.trades.find(t => t.id === id)) }); }
  fromUrl() {
    let [, page, x] = location.hash.split('/');
    if (page === 'edit') {
      if (this.state.f?.id === +x) return ['add', { f: this.state.f }];
      page = 'detail';
    }
    if (page === 'detail' && this.closed().some(t => t.id === +x)) return ['detail', { di: +x }];
    if (page === 'journal' && D.real(x || '')) return ['journal', { day: x }];
    if (!page || page === 'auth') return ['dashboard', {}];
    return PAGES[page] && !['detail', 'lost'].includes(page) && !(page === 'journal' && x) ? [page, {}] : ['lost', { bad: location.hash }];
  }

  async start() {
    try {
      const me = await api('GET', '/me');
      if (me.user && me.needCode) {
        this.setState({ a: { ...blankAuth(), user: me.user } });
        await new Promise(r => setTimeout(r));
        return await this.showCode();
      }
      if (me.user) return await this.enter(true);
      this.setState({ a: { ...blankAuth(), am: me.first ? 'up' : 'in' } });
    } catch (e) {
      if (e.status === 0 && await this.gone()) return this.start();
      this.setState({ a: { ...blankAuth(), msg: e.message } });
    }
  }
  async showCode() {
    const { code } = await api('POST', '/code/new', {});
    this.put('a', { theCode: code, cdSaved: false, cdDone: false, st: '' });
    this.open('code');
  }
  async enter(quick) {
    let got = await api('GET', '/all');
    if (this.last !== got.user) { this.waiting = {}; this.setState({ ...fresh(), a: this.state.a }); }
    else if (Object.keys(this.waiting).length) { await this.flush(); got = await api('GET', '/all'); }
    this.last = got.user;
    this.take(got);
    this.setState({ user: got.user, rs: got.settings.setups[0].name });
    this.fromLogin = !quick;
    this.setState({ a: blankAuth() });
    const [page, x] = this.fromUrl();
    this.show(page, x, true);
  }
  take(got) {
    this.base = got.settings;
    this.setState({ trades: got.trades, days: got.days, weeks: got.weeks, stale: got.stale !== false, set: got.settings });
  }
  async refresh() {
    const quiet = () => { const S = this.state; return S.set && S.page !== 'auth' && !S.pop && !S.busy && !S.ed && !this.sending && !Object.keys(this.waiting).length; };
    if (!quiet()) return;
    try {
      const got = await api('GET', '/all');
      if (got.user !== this.last) return location.reload();
      if (quiet()) this.take(got);
    } catch { }
  }
  async logOut() {
    await this.flush();
    try { await api('POST', '/logout', {}); } catch (e) { return this.say(e.message); }
    this.last = null; this.waiting = {};
    history.replaceState(null, '', '#/');
    this.setState(fresh());
  }
  gone() {
    return this.away ??= (async () => {
      if (await alive()) return false;
      await closed({ over: true });
      for (const k of ['f', 'fx', 'ex', 'acx', 'pw', 'a']) if (this.state[k]?.msg === CLOSED) this.put(k, { msg: '' });
      if (this.state.cxMsg === CLOSED) this.setState({ cxMsg: '' });
      if (this.state.set && this.state.page !== 'auth') { this.say('The journal is open again'); this.flush().then(() => this.refresh()); }
      return true;
    })().finally(() => { this.away = null; });
  }
  oops(e) {
    if (e.status === 0) return void this.gone().then(was => was || this.say(e.message));
    if (!e.login) return this.say(e.message);
    this.setState({ page: 'auth', pop: null, a: { ...blankAuth(), msg: 'Please log in again.' } });
  }

  later(key, url, body) {
    clearTimeout(this.waiting[key]?.timer);
    this.waiting[key] = { url, body, timer: setTimeout(() => this.send(key), 600) };
    if (this.state.saved) this.setState({ saved: '' });
  }
  async send(key, more) {
    const w = this.waiting[key];
    if (!w) return;
    clearTimeout(w.timer);
    delete this.waiting[key];
    this.sending = (this.sending || 0) + 1;
    try {
      await (key === 'settings' ? this.saveSettings(more) : api('PATCH', w.url, w.body, more));
      this.setState({ saved: 'Saved' });
    } catch (e) {
      const newer = this.waiting[key];
      if (e.status === 0 || e.login) {
        if (newer) newer.body = { ...w.body, ...newer.body };
        else this.waiting[key] = { ...w, timer: e.login ? 0 : setTimeout(() => this.send(key), 5000) };
      } else if (key === 'settings') {
        if (e.settings) this.base = e.settings;
        this.put('set', e.settings || Object.fromEntries(PARTS.map(k => [k, this.base[k]])));
      }
      this.oops(e);
    } finally { this.sending--; }
  }
  saveSettings(more) {
    const run = async () => {
      const { set } = this.state, base = this.base, keys = PARTS.filter(k => JSON.stringify(set[k]) !== JSON.stringify(base[k])), pick = o => Object.fromEntries(keys.map(k => [k, o[k]]));
      if (!keys.length) return;
      const got = await api('PATCH', '/settings', { change: pick(set), was: pick(base) }, more);
      this.base = { ...this.base, ...pick(got.settings) };
    };
    const now = this.queue ? this.queue.then(run) : run();
    const done = now.catch(() => {}).then(() => { if (this.queue === done) this.queue = null; });
    this.queue = done;
    return now;
  }
  flush(more) { return Promise.all(Object.keys(this.waiting).map(k => this.send(k, more))); }

  setSettings(change) { this.put('set', change); this.later('settings'); }
  setDay(change) {
    const { day, days } = this.state, d = { bias: '', levels: '', news: '', max: '', well: '', wrong: '', next: '', ...days[day], ...change };
    this.setState({ days: { ...days, [day]: d } });
    this.later('day' + day, '/days/' + day, { ...this.waiting['day' + day]?.body, ...change });
  }
  setWeek(change) {
    const { wk, weeks } = this.state, w = { rule: '', a: false, b: false, c: false, ...weeks[wk], ...change };
    this.setState({ weeks: { ...weeks, [wk]: w } });
    this.later('week' + wk, '/weeks/' + wk, { ...this.waiting['week' + wk]?.body, ...change });
  }
  setTrade(t, change) {
    const key = 'trade' + t.id, was = this.waiting[key]?.body || {};
    this.keep({ ...this.state.trades.find(x => x.id === t.id), ...('lesson' in change ? { lesson: change.lesson } : { emo: change.emotion }) });
    this.later(key, '/trades/' + t.id, { ...was, ...change });
  }

  open(pop, pd = {}, e, more = {}) {
    if (!this.state.pop) this.from = document.activeElement;
    this.setState({ pop, pd, popOut: false, dd: null, vo: e?.clientX ? `${e.clientX}px ${e.clientY}px` : '50% 50%', ...more });
    setTimeout(() => document.getElementById('dlg')?.focus({ preventScroll: true }), 40);
    clearInterval(this.ticking);
    if (pop === 'tries') this.ticking = setInterval(() => this.state.pop === 'tries' ? this.setState({}) : clearInterval(this.ticking), 500);
  }
  shut(then) {
    const end = () => { this.setState({ pop: null, popOut: false }); this.from?.focus?.({ preventScroll: true }); if (typeof then === 'function') then(); };
    if (this.calm()) return end();
    this.setState({ popOut: true });
    setTimeout(end, 150);
  }
  say(toast, undo) {
    clearTimeout(this.toastTimer);
    this.undo = undo;
    this.setState({ toast, canUndo: !!undo, tOut: false });
    this.toastTimer = setTimeout(() => { this.setState({ tOut: true }); this.toastTimer = setTimeout(() => this.setState({ toast: null }), 200); }, 6000);
  }
  async try(work) { try { await work(); } catch (e) { this.oops(e); } }
  openClose(o, e) { this.open('close', { id: o.id }, e, { cx: blankClose(), cxMsg: '' }); }
  shake(change = {}) { this.setState({ shk: this.state.shk + 1, ...change }); }

  calm() { return matchMedia('(prefers-reduced-motion: reduce)').matches; }
  tween(v) {
    const k = JSON.stringify(v), t = performance.now();
    if (this.tweenKey !== k) { this.tweenFrom = this.tweenKey && !this.calm() ? this.tweenNow : v; this.tweenKey = k; this.tweenAt = t; }
    const p = Math.min(1, (t - this.tweenAt) / 320), e = 1 - (1 - p) ** 3, o = {};
    for (const x in v) o[x] = p >= 1 ? v[x] : this.tweenFrom[x] + (v[x] - this.tweenFrom[x]) * e;
    if (p < 1 && this.tweenFrom !== v) requestAnimationFrame(() => this.setState({}));
    return (this.tweenNow = o);
  }

  spot(el, height) { const q = el.getBoundingClientRect(); return q.bottom + height > innerHeight && q.top > height; }
  right(el) { const q = el.getBoundingClientRect(); return q.left + Math.max(q.width, Math.min(312, innerWidth - 40)) > innerWidth - 8; }
  dd(k, val, options, pick) {
    const S = this.state, open = S.dd === k, at = Math.max(0, options.findIndex(o => o[0] === val)), n = options.length, i = open ? Math.min(n - 1, S.ddi ?? at) : at;
    const off = () => this.setState({ dd: null }), id = x => 'dd-' + k + '-' + x;
    const to = x => { this.setState({ ddi: x }); setTimeout(() => document.getElementById(id(x))?.scrollIntoView({ block: 'nearest' })); };
    const choose = x => { off(); if (options[x][0] !== val) pick(options[x][0]); };
    const show = el => this.setState({ dd: k, ddi: at, ddu: this.spot(el, Math.min(340, n * 46 + 14) + 8), ddr: this.right(el) });
    const key = e => {
      const c = e.key;
      if (!open) { if (c === 'ArrowDown' || c === 'ArrowUp') { e.preventDefault(); show(e.currentTarget); } return; }
      if (c === 'Tab') return off();
      if (c === 'Escape') { e.preventDefault(); e.stopPropagation(); return off(); }
      if (c === 'Enter' || c === ' ') { e.preventDefault(); return choose(i); }
      const letter = () => [...options.keys()].map(j => (i + 1 + j) % n).find(j => options[j][1].toLowerCase().startsWith(c.toLowerCase())) ?? -1;
      const x = { ArrowDown: Math.min(n - 1, i + 1), ArrowUp: Math.max(0, i - 1), Home: 0, End: n - 1 }[c] ?? (c.length === 1 ? letter() : -1);
      if (x >= 0) { e.preventDefault(); to(x); }
    };
    return { open, up: open && S.ddu ? 'up' : 'down', side: open && S.ddr ? 'right' : 'left', text: options[at]?.[1] ?? '', act: open ? id(i) : '', key, tap: e => (open ? off() : show(e.currentTarget)),
      o: options.map((o, x) => ({ id: id(x), t: o[1], s: o[2] || '', on: x === at, hi: x === i, over: () => { if (x !== i) this.setState({ ddi: x }); }, set: () => choose(x) })) };
  }
  date(k, val, pick) {
    const S = this.state, open = S.dd === k, m = open && S.ddm ? S.ddm : D.month(val), last = D.today();
    const off = () => this.setState({ dd: null }), show = el => this.setState({ dd: k, ddm: D.month(val), ddu: this.spot(el, 390), ddr: this.right(el) });
    const move = n => { const d = D.add(val, n); if (d <= last) { pick(d); this.setState({ ddm: D.month(d) }); } };
    const key = e => {
      const c = e.key, step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[c];
      if (!open) { if (c === 'ArrowDown' || c === 'ArrowUp') { e.preventDefault(); show(e.currentTarget); } return; }
      if (step) { e.preventDefault(); move(step); }
      if (c === 'Escape') { e.preventDefault(); e.stopPropagation(); off(); }
      if (c === 'Enter' || c === ' ') { e.preventDefault(); off(); }
    };
    const first = D.monday(m + '-01'), cells = Array.from({ length: 42 }, (_, i) => D.add(first, i)).map(d => ({
      n: D.num(d), out: D.month(d) !== m, on: d === val, off: d > last, a: D.long(d), set: () => { off(); pick(d); } }));
    return { open, up: open && S.ddu ? 'up' : 'down', side: open && S.ddr ? 'right' : 'left', text: val === last ? 'Today, ' + D.tick(val) : D.DAYS[D.weekday(val)].slice(0, 3) + ' ' + D.tick(val), title: D.monthYear(m), key,
      tap: e => (open ? off() : show(e.currentTarget)), prev: () => this.setState({ ddm: D.addMonth(m, -1) }), next: () => this.setState({ ddm: D.addMonth(m, 1) }), noNext: m >= D.month(last),
      names: ['M', 'T', 'W', 'T', 'F', 'S', 'S'], cells: cells.slice(0, D.month(cells[35].a && D.add(first, 35)) === m ? 42 : 35) };
  }
}
