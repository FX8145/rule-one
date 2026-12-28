import { rangeOptions } from './stats.js';
import { openExport } from './export.js';
import { today } from './dates.js';

const NAV = [
  ['dashboard', 'Dashboard', 82, 'M4 13h6V4H4zM14 20h6v-9h-6zM4 20h6v-3H4zM14 7h6V4h-6z'],
  ['charts', 'Charts', 48, 'M7 4v3M7 15v5M5 7h4v8H5zM17 4v5M17 17v3M15 9h4v8h-4z'],
  ['trades', 'Trades', 50, 'M4 6h16M4 12h16M4 18h16'],
  ['calendar', 'Calendar', 68, 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4'],
  ['journal', 'Daily journal', 92, 'M6 3h12v18H6zM9 8h6M9 12h6'],
  ['reports', 'Reports', 58, 'M5 20v-8M12 20V4M19 20v-5'],
  ['review', 'Weekly review', 106, 'M4 12l5 5L20 6'],
  ['settings', 'Settings', 64, 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4'],
];
const PAGES = ['auth', 'charts', 'dashboard', 'add', 'trades', 'detail', 'calendar', 'journal', 'reports', 'review', 'settings', 'lost'];

export function shell(app, b) {
  const S = app.state, set = S.set, cur = S.page === 'detail' ? 'trades' : S.page, at = NAV.findIndex(n => n[0] === cur);
  const out = {
    ...Object.fromEntries(PAGES.map(p => ['is_' + p, S.page === p])), notAuth: S.page !== 'auth', cs: app.cs(), shC: 'shk' + (S.shk % 2), saved: S.saved,
    stale: !!S.stale, hasToast: !!S.toast, toast: S.toast, tOut: S.tOut, canUndo: S.canUndo,
    doUndo: () => { const u = app.undo; clearTimeout(app.toastTimer); app.setState({ toast: null }); u?.(); },
  };
  if (!set) return out;

  const filt = !['add', 'settings', 'journal', 'lost'].includes(S.page), hasRng = !['calendar', 'review'].includes(S.page);
  const F = app.filters(), opens = app.opens().filter(app.matches());
  const count = (F.sym !== 'All') + (F.setup !== 'All') + (F.fac !== 'All') + (hasRng && S.rng !== 'm'), same = a => a.map(t => [t, t]);
  const filter = key => v => app.setState({ [key]: v, sel: null, pg: 0 });
  const account = v => { filter('fac')(v); if (app.filters().setup === 'All') app.setState({ setup: 'All' }); };
  return {
    ...out, filt, hasRng, dropH: !!app.fromLogin, fOpen: filt && S.fo, fToggle: () => app.setState({ fo: !S.fo, dd: null }), fOn: count > 0, fLabel: 'Filters' + (count ? ` (${count})` : ''),
    dRng: app.dd('rng', S.rng, rangeOptions(), filter('rng')),
    dFac: app.dd('fac', F.fac, [['All', 'All accounts'], ...set.accounts.map(a => [a.id, a.name || 'No name', a.broker])], account),
    dSym: app.dd('sym', F.sym, [['All', 'All symbols'], ...same(F.symbols)], filter('sym')),
    dSet: app.dd('set', F.setup, [['All', 'All setups'], ...same(F.setups)], filter('setup')),
    isMoney: S.unit === '$', isR: S.unit === 'R', money: () => app.setState({ unit: '$' }), rr: () => app.setState({ unit: 'R' }),
    nav: NAV.map(([p, label, w, d]) => ({ label, d, cur: p === cur ? 'page' : 'false', lw: p === cur ? w + 8 + 'px' : '0px', lo: p === cur ? 1 : 0, go: () => app.go(p, p === 'journal' && S.page === p ? { day: today() } : {}) })),
    pillL: Math.max(0, at) * 50 + 'px', pillW: at < 0 ? '48px' : 56 + NAV[at][2] + 'px', pillO: at < 0 ? 0 : 1,
    toAdd: () => app.go('add'), toHome: () => app.go('dashboard'), toTrades: () => app.go('trades'), toCal: () => app.go('calendar'), toJournal: () => app.go('journal'),
    exT: e => openExport(app, 'trades', e), exD: e => openExport(app, 'days', e), noEx: b.noTrades,
    hasOpens: app.opens().length > 0, noOpens: !opens.length,
    opens: opens.map(o => ({
      sym: o.sym, line: `${o.side} ${o.qty} at ${app.price(o.entry)}`, plan: `Stop ${app.price(o.stop)}, target ${app.price(o.target)}`, risk: 'Risk ' + app.cash(o.risk),
      close: e => app.openClose(o, e), edit: () => app.edit(o.id),
    })),
  };
}
