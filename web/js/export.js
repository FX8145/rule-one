import { api } from './api.js';
import * as D from './dates.js';
import { broken, byDay, card, plural, rangeOptions } from './stats.js';
import { shownTrades } from './pages/trades.js';

const SHOW = 5;
const GRID = 'M4 5h16v14H4zM4 10h16M4 14.500h16M10 5v14', PAPER = 'M6 3h9l4 4v14H6zM9 12h7M9 16h7';

export function openExport(app, kind, e) {
  app.open('export', {}, e, { ex: { kind, all: false, f: { xl: true, pdf: false }, view: 'xl', cols: { Reason: true, Mistake: true, Charts: true }, name: null, st: '', msg: '', done: [] } });
}

export function exportPopup(app, S, d, t, b) {
  const x = S.ex, trades = x.kind === 'trades', put = c => app.put('ex', { msg: '', ...c }), onTrades = S.page === 'trades', every = app.closed();
  const seen = onTrades ? shownTrades(app, b).map(c => every.find(t => t.id === c.i)) : b.T, src = x.all ? [...every].reverse() : onTrades ? seen : [...seen].reverse();
  const m = v => (v < 0 ? '-' : '') + app.cs() + Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), sum = a => a.reduce((s, t) => s + t.net, 0);
  const days = list => Object.entries(byDay(list)).sort((a, c) => (a[0] < c[0] ? -1 : 1)), net = sum(src), left = 'left', right = 'right', n = trades ? src.length : days(src).length;

  let head, rows, last;
  if (trades) {
    head = [['Date', left, t => t.date], ['Time', left, t => t.t], ['Symbol', left, t => t.sym], ['Side', left, t => t.side], ['Quantity', right, t => t.qty], ['Entry', right, t => app.price(t.entry)], ['Exit', right, t => (t.exit ? app.price(t.exit) : '')],
      ['Fees', right, t => m(+t.fees), 1], ['Net profit', right, t => m(t.net)], ['R', right, t => t.r.toFixed(2)], ['Setup', left, t => t.setup], ['Reason', left, t => t.why, 1], ['Mistake', left, t => t.mis.join(', '), 1], ['Lesson', left, t => t.lesson, 1]]
      .filter(h => !h[3] || x.cols[h[0]]);
    rows = src.slice(0, SHOW).map(t => head.map(h => h[2](t)));
    last = head.map(h => ({ Date: 'Total', 'Net profit': m(net), Fees: m(src.reduce((s, t) => s + +t.fees, 0)) })[h[0]] || '');
  } else {
    head = [['Date', left], ['Day', left], ['Trades', right], ['Won', right], ['Lost', right], ['Rules broken', right], ['Net profit', right], ['Total so far', right]];
    let run = 0;
    const count = a => [a.length, a.filter(t => t.net > 0).length, a.filter(t => t.net < 0).length, a.filter(broken).length];
    rows = days(src).slice(0, SHOW).map(([day, a]) => { run += sum(a); return [day, D.DAYS[D.weekday(day)], ...count(a), m(sum(a)), m(run)]; });
    last = ['Total', '', ...count(src), m(net), ''];
  }
  const cells = (r, w) => r.map((v, i) => ({ v, al: head[i][1], w })), blank = { k: '…', c: head.map(() => ({ v: '', al: left, w: 400 })) };

  const X = x.f.xl, P = x.f.pdf, both = X && P, view = both ? x.view : X ? 'xl' : 'pdf', word = trades ? 'trade' : 'day', pct = k => (src.length ? Math.round((k / src.length) * 100) + '%' : '0%');
  const when = x.all ? 'All time' : S.page === 'calendar' ? D.monthYear(S.month) : rangeOptions().find(r => r[0] === S.rng)[1], file = when.toLowerCase().replaceAll(' ', '-');
  const name = x.name ?? (trades ? 'trades-' : 'calendar-') + file, account = app.state.set.accounts.find(a => a.id === S.fac)?.name || (S.set.accounts.length > 1 ? 'all accounts' : S.set.accounts[0].name), subtitle = `${when}, ${account || 'No name'}`;
  const flip = k => () => { const f = { ...x.f, [k]: !x.f[k] }; if (f.xl || f.pdf) put({ f, view: f[k] ? k : k === 'xl' ? 'pdf' : 'xl' }); };
  const bars = days(src).slice(0, 12).map(([day, a]) => [day, a, sum(a)]), lo = Math.min(0, ...bars.map(r => r[2])), span = Math.max(0, ...bars.map(r => r[2])) - lo || 1;

  return {
    exTitle: x.st === 'done' ? (x.done.length > 1 ? 'Your 2 files are ready' : 'Your file is ready') : 'Export', exAsk: x.st !== 'done', exDone: x.st === 'done', exIdle: x.st !== 'busy', exBusy: x.st === 'busy', exMsg: x.msg, exNone: !n || x.st === 'busy',
    exTypes: [{ t: 'Excel', on: X, set: flip('xl'), d: GRID }, { t: 'PDF', on: P, set: flip('pdf'), d: PAPER }],
    exKinds: [['trades', 'Every trade'], ['days', 'Daily totals']].map(([kind, t]) => ({ t, on: x.kind === kind, set: () => put({ kind, name: null }) })),
    exScopes: [[false, `${onTrades ? 'What I see now' : when} (${trades ? seen.length : days(seen).length})`], [true, `Everything (${trades ? every.length : days(every).length})`]].map(([all, t]) => ({ t, on: x.all === all, set: () => put({ all, name: null }) })),
    exCols: ['Reason', 'Mistake', 'Lesson', 'Fees', ...(P ? ['Charts'] : [])].map(c => ({ t: c === 'Charts' && both ? 'Charts, PDF only' : c, on: !!x.cols[c], set: () => put({ cols: { ...x.cols, [c]: !x.cols[c] } }) })),
    exTrades: trades, exDays: !trades, exBoth: both, exViews: [['xl', 'Excel'], ['pdf', 'PDF']].map(([k, t]) => ({ t, on: view === k, set: () => put({ view: k }) })), exSheet: view === 'xl', exPaper: view === 'pdf',
    exLook: view === 'xl' ? 'How your Excel file will look' : 'How your PDF will look', exMore: view === 'pdf' ? 'The first page' : n > SHOW ? `First ${SHOW} of ${plural(n, word)}` : plural(n, word), exTab: trades ? 'Trades' : 'Daily totals',
    exHead: head.map((h, i) => ({ l: String.fromCharCode(65 + i), t: h[0], al: h[1] })), exRows: [...rows.map((r, i) => ({ k: i + 2, c: cells(r, 400) })), ...(n > SHOW ? [blank] : []), { k: n + 2, c: cells(last, 700) }],
    pdTitle: trades ? 'Trades' : 'Daily totals', pdSub: subtitle, pdKpi: [['Net profit', app.money(net), app.tone(net)], ['Trades', src.length, 'var(--ink)'], ['Win rate', pct(src.filter(t => t.net > 0).length), 'var(--ink)'], ['Rules followed', pct(src.filter(t => !broken(t)).length), 'var(--ink)']].map(([t, v, c]) => ({ t, v, c })),
    pdRows: trades ? src.slice(0, x.cols.Charts ? 6 : 12).map(t => { const c = card(app, t); return { ...c, pic: !!x.cols.Charts, net: app.money(t.net), line: `${D.full(t.date)}, ${t.t} to ${t.exitT}, ${c.entry} to ${t.exit ? c.exit : 'no exit price'}` + (x.cols.Fees ? ', fees ' + c.fees : ''), sWhy: !!x.cols.Reason, sMis: !!(x.cols.Mistake && t.mis.length), sLes: !!(x.cols.Lesson && t.lesson) }; }) : [],
    pdDays: trades ? [] : bars.map(([day, a, s]) => ({ day: D.DAYS[D.weekday(day)].slice(0, 3) + ' ' + D.full(day), n: plural(a.length), net: app.money(s), c: app.tone(s), left: ((Math.min(0, s) - lo) / span) * 100 + '%', w: (Math.abs(s) / span) * 100 + '%' })),
    exName: name, onExName: e => put({ name: e.target.value }), exBtn: both ? 'Export 2 files' : 'Export ' + plural(n, word), exFolder: x.folder,
    exFiles: x.done.map(f => ({ n: f.name, s: f.kind === 'xl' ? `Excel, ${x.count}` : `PDF, ${plural(f.pages, 'page')}, ${x.count}`, c: f.kind === 'xl' ? '#1a7f56' : '#b02a20', d: f.kind === 'xl' ? 'M10 40.700h38M10 51.300h38M22.700 30v32M35.300 30v32' : 'M16 39h26M16 46h26M16 53h16', open: () => app.try(() => api('POST', `/export/${f.key}/open`, {})) })),
    exAgain: () => put({ st: '', done: [] }),
    exGo: async () => {
      if (!n || x.st) return;
      put({ st: 'busy' });
      try {
        await app.flush();
        const [got] = await Promise.all([api('POST', '/export', { files: x.f, kind: x.kind, ids: src.map(t => t.id), cols: x.cols, name, subtitle }), new Promise(r => setTimeout(r, app.calm() ? 0 : 450))]);
        put({ st: 'done', done: got.files, folder: got.folder, count: `${plural(got.count, word)}, ${app.money(got.net)} in total` });
      } catch (e) { put({ st: '', msg: e.message }); app.shake(); }
    },
  };
}
