import { closing } from '../web/js/closing.js';
import { multiplier, number } from '../web/js/markets.js';
import { drawChart, sample } from './sample.js';

const WEB = new URL('../web/', import.meta.url), USER = 'Demo trader', KINDS = ['before', 'during', 'after'];
const ONLY_DEMO = 'This is a demo. Log in with any name and password.';
const DAY = { bias: '', levels: '', news: '', max: '', well: '', wrong: '', next: '' }, WEEK = { rule: '', a: false, b: false, c: false };

const box = sample(), deleted = new Map(), pictures = new Map();
let inside = true, ids = box.trades.length;

export const trades = box.trades;

class Refused extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const find = id => {
  const t = box.trades.find(x => x.id === +id);
  if (!t) throw new Refused('That trade is not in the journal.', 404);
  return t;
};
const text = v => String(v ?? '').trim();
const plain = v => String(number(v));

function addPictures(t, form) {
  for (const kind of KINDS) {
    const file = form.get(kind);
    if (!file) continue;
    const id = `${t.id}-${kind}-${++ids}`;
    pictures.set(id, URL.createObjectURL(file));
    t.charts = { ...t.charts, [kind]: id };
  }
}

function closeWith(t, data) {
  const c = closing(data, { side: t.side, qty: +t.qty, entry: +t.entry, stop: +t.stop, target: +t.target, mult: t.mult });
  if (c.problem) throw new Refused(c.problem);
  const byPrice = !c.typed || c.byPrice, net = Math.round(c.net * 100) / 100;
  Object.assign(t, {
    status: 'closed', result: c.byPrice ? '' : data.result, exit: c.typed ? (text(data.exit) ? plain(data.exit) : '') : t[data.result], fees: byPrice && text(data.fees) ? plain(data.fees) : '0', net, r: t.risk ? net / t.risk : 0,
    date: data.exitDate, exitT: data.exitTime, xwhy: text(data.exitWhy), lesson: text(data.lesson), emo: data.emotion, mis: data.mistakes.filter(m => m !== 'None'), closedAt: Date.now() / 1000,
  });
}

function details(data, market) {
  const sym = text(data.symbol).toUpperCase(), mult = multiplier(market, sym, data.unit || ''), [qty, entry, stop, target] = ['qty', 'entry', 'stop', 'target'].map(k => plain(data[k]));
  return { acc: data.account, market, unit: data.unit || '1', mult, sym, side: data.side, qty, entry, stop, target, date: data.date, inDate: data.date, t: data.time, setup: data.setup, tf: data.timeframe, rules: data.rules, risk: Math.abs(entry - stop) * qty * mult };
}

const reason = data => ({ why: text(data.why), wrong: text(data.wrong), conf: data.confidence, tags: data.tags });

function saveTrade(form, old) {
  const data = JSON.parse(form.get('data')), t = { lesson: '', emo: null, mis: [], charts: {}, status: 'open', ...old, ...details(data, old?.market || box.settings.market) };
  if (old?.status !== 'closed') Object.assign(t, reason(data));
  if (data.closed || old?.status === 'closed') closeWith(t, data);
  t.id ??= ++ids;
  addPictures(t, form);
  if (old) box.trades[box.trades.indexOf(old)] = t;
  else box.trades.push(t);
  return t;
}

async function square(file) {
  let image;
  try { image = await createImageBitmap(file); } catch { throw new Refused('The journal cannot open that picture. Save it as JPG or PNG, then try again.'); }
  const side = Math.min(image.width, image.height), c = Object.assign(document.createElement('canvas'), { width: 512, height: 512 });
  c.getContext('2d').drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 512, 512);
  return c.toDataURL('image/webp').split(',')[1];
}

function saveAccount(form, old) {
  const { settings } = box, data = JSON.parse(form.get('data')), file = form.get('photo'), name = text(data.name);
  if (settings.accounts.some(a => a !== old && a.name.toLowerCase() === name.toLowerCase())) throw new Refused('Another account already has that name.');
  const a = { id: old?.id ?? ++ids, name, broker: text(data.broker), balance: text(data.balance), photo: data.noPhoto ? '' : old?.photo || '' };
  if (file) { a.photo = 'photo-' + ++ids; pictures.set(a.photo, URL.createObjectURL(file)); }
  if (old) { settings.accounts[settings.accounts.indexOf(old)] = a; return a; }
  const setups = settings.setups.filter(s => s.acc === data.like).map(s => ({ ...s, acc: a.id, rules: [...s.rules] }));
  settings.accounts.push(a);
  settings.setups.push(...setups);
  return { ...a, setups };
}

const account = id => box.settings.accounts.find(a => a.id === +id);
const merge = (table, key, empty, change) => { table[key] = { ...empty, ...table[key], ...change }; return { ok: true }; };

const ROUTES = [
  ['GET', /^\/ping$/, () => ({ app: 'trading-journal', page: true })],
  ['GET', /^\/me$/, () => (inside ? { user: USER, first: false, needCode: false } : { user: null, first: false })],
  ['POST', /^\/login$/, () => { inside = true; return { user: USER, needCode: false }; }],
  ['POST', /^\/logout$/, () => { inside = false; return { ok: true }; }],
  ['POST', /^\/(signup|forgot|code)/, () => { throw new Refused(ONLY_DEMO); }],
  ['GET', /^\/all$/, () => ({ user: USER, settings: box.settings, trades: box.trades, days: box.days, weeks: box.weeks, stale: false })],
  ['POST', /^\/trades$/, ({ body }) => saveTrade(body)],
  ['PUT', /^\/trades\/(\d+)$/, ({ body, id }) => saveTrade(body, find(id))],
  ['POST', /^\/trades\/(\d+)\/close$/, ({ body, id }) => { const t = find(id); closeWith(t, JSON.parse(body.get('data'))); addPictures(t, body); return t; }],
  ['POST', /^\/trades\/(\d+)\/reopen$/, ({ id }) => { const t = find(id), { after, ...charts } = t.charts; return Object.assign(t, { status: 'open', date: t.inDate, charts, mis: [], lesson: '', emo: null }); }],
  ['POST', /^\/trades\/(\d+)\/missing$/, ({ body, id }) => { const t = find(id); t.why ||= text(JSON.parse(body.get('data')).why); addPictures(t, body); return t; }],
  ['POST', /^\/trades\/(\d+)\/restore$/, ({ id }) => { const t = deleted.get(+id); if (!t) throw new Refused('It is too late to bring this trade back.', 404); deleted.delete(+id); box.trades.push(t); return t; }],
  ['PATCH', /^\/trades\/(\d+)$/, ({ body, id }) => {
    const t = find(id);
    if ('lesson' in body) t.lesson = body.lesson;
    if ('emotion' in body) t.emo = body.emotion;
    if ('rule' in body) t.rules = t.rules.map((r, i) => (i === body.rule ? { ...r, ok: body.kept } : r));
    return t;
  }],
  ['DELETE', /^\/trades\/(\d+)$/, ({ id }) => { const t = find(id); deleted.set(t.id, t); box.trades.splice(box.trades.indexOf(t), 1); return { ok: true }; }],
  ['PATCH', /^\/settings$/, ({ body }) => { Object.assign(box.settings, body.change); return { settings: box.settings }; }],
  ['POST', /^\/setups\/rename$/, ({ body }) => {
    const to = text(body.to), mine = box.settings.setups.filter(s => s.acc === body.account);
    if (!to) throw new Refused('Write a name for the setup.');
    if (mine.some(s => s.name !== body.from && s.name.toLowerCase() === to.toLowerCase())) throw new Refused('Another setup already has that name.');
    for (const s of mine) if (s.name === body.from) s.name = to;
    for (const t of box.trades) if (t.acc === body.account && t.setup === body.from) t.setup = to;
    return { name: to };
  }],
  ['POST', /^\/accounts\/preview$/, async ({ body }) => ({ image: await square(body.get('photo')) })],
  ['POST', /^\/accounts$/, ({ body }) => saveAccount(body)],
  ['PUT', /^\/accounts\/(\d+)$/, ({ body, id }) => saveAccount(body, account(id))],
  ['DELETE', /^\/accounts\/(\d+)$/, ({ id, query }) => {
    const { settings } = box, to = +query.get('to');
    for (const t of box.trades) if (t.acc === +id) t.acc = to;
    settings.accounts = settings.accounts.filter(a => a.id !== +id);
    settings.setups = settings.setups.filter(s => s.acc !== +id);
    return { to };
  }],
  ['PATCH', /^\/days\/([\d-]+)$/, ({ body, id }) => merge(box.days, id, DAY, body)],
  ['PATCH', /^\/weeks\/([\d-]+)$/, ({ body, id }) => merge(box.weeks, id, WEEK, body)],
  ['POST', /^\/export/, () => { throw new Refused('Excel and PDF files are made by the real journal, not by this demo.'); }],
];

async function answer(address, { method = 'GET', body } = {}) {
  const url = new URL(address, location.origin), path = url.pathname.slice(4);
  try {
    for (const [verb, pattern, work] of ROUTES) {
      const hit = verb === method && pattern.exec(path);
      if (hit) return [await work({ body: typeof body === 'string' ? JSON.parse(body) : body, id: hit[1], query: url.searchParams }), 200];
    }
    throw new Refused('This part is not in the demo.', 404);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    return [{ error: e.message }, e.status];
  }
}

function picture(address) {
  const url = new URL(address, location.origin), id = url.searchParams.get('v') || url.pathname.split('/').pop();
  if (pictures.has(id)) return pictures.get(id);
  const [, trade, kind] = /^(\d+)-(before|after)$/.exec(id) || [], t = trade && (box.trades.find(x => x.id === +trade) || deleted.get(+trade));
  if (!t) return '';
  pictures.set(id, drawChart(t, kind));
  return pictures.get(id);
}

const load = window.fetch.bind(window);
window.fetch = async (address, options) => {
  if (typeof address !== 'string') return load(address, options);
  if (address.startsWith('pages/')) return load(new URL(address, WEB), options);
  if (!address.startsWith('/api/')) return load(address, options);
  const [data, status] = await answer(address, options);
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
};
window.Worker = undefined;

const set = Element.prototype.setAttribute;
HTMLImageElement.prototype.setAttribute = function (name, value) {
  set.call(this, name, name === 'src' && String(value).startsWith('/api/') ? picture(value) : value);
};
