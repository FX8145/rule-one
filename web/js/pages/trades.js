import { plural } from '../stats.js';

const QUICK = { All: () => true, Winners: t => t.pnl > 0, Losers: t => t.pnl < 0, 'Rule broken': t => t.broke, 'Reason missing': t => !t.hasWhy };
const ROWS = 10;

export function shownTrades(app, b) {
  const S = app.state, q = S.q.trim().toLowerCase(), key = { i: t => t.iso + t.exitT, sym: t => t.sym, pnl: t => t.pnl }[S.sort];
  return b.all.map((t, at) => ({ t, at })).filter(({ t }) => QUICK[S.quick](t) && (!q || [t.sym, t.setup, t.why, t.misList, ...t.tags].join(' ').toLowerCase().includes(q)))
    .sort((x, y) => { const p = key(x.t), r = key(y.t); return (p > r ? 1 : p < r ? -1 : y.at - x.at) * S.dir; }).map(x => x.t);
}

export default function trades(app, b, S) {
  const L = shownTrades(app, b), max = Math.max(0, Math.ceil(L.length / ROWS) - 1), pg = Math.min(S.pg, max), sum = L.reduce((a, t) => a + t.pnl, 0);
  const by = k => () => app.setState({ sort: k, dir: S.sort === k ? -S.dir : -1, pg: 0 }), arrow = k => (S.sort === k ? (S.dir < 0 ? ' ↓' : ' ↑') : '');
  return {
    list: L.slice(pg * ROWS, pg * ROWS + ROWS), none: !L.length, noneT: b.noTrades ? 'No trades yet' : 'No trades match', noneS: b.noTrades ? 'Press Add trade to write down your first one.' : 'Try another word, choose All, or change the filters.',
    q: S.q, onQ: e => app.setState({ q: e.target.value, pg: 0 }), quicks: Object.keys(QUICK).map(t => ({ t, n: b.all.filter(QUICK[t]).length, on: S.quick === t, set: () => app.setState({ quick: t, pg: 0 }) })),
    title: plural(L.length), total: app.fmt(sum), totalC: app.tone(sum), byDate: by('i'), bySym: by('sym'), byNet: by('pnl'), aD: arrow('i'), aS: arrow('sym'), aN: arrow('pnl'),
    page: L.length ? `${pg * ROWS + 1} to ${Math.min(L.length, pg * ROWS + ROWS)} of ${L.length}` : '', first: pg === 0, last: pg === max, prev: () => app.setState({ pg: pg - 1 }), nextP: () => app.setState({ pg: pg + 1 }),
  };
}
