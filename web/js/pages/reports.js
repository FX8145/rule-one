import * as D from '../dates.js';
import { broken, plural } from '../stats.js';

const TABS = ['Time', 'Setup', 'Symbol', 'Reason', 'Mistake', 'Risk'], WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export default function reports(app, b, S) {
  const A = b.T, f = v => app.fmt(v), sum = a => app.sum(a), tab = S.tab;
  const group = (key, order) => {
    const g = {};
    for (const t of A) for (const k of [].concat(key(t))) if (k) (g[k] ??= []).push(t);
    return Object.entries(g).map(([name, a]) => ({ name, a, v: sum(a) })).sort((x, y) => (order ? order(x.name) - order(y.name) : y.v - x.v));
  };
  const bars = (rows, val = r => r.v) => {
    const lo = Math.min(0, ...rows.map(val)), span = Math.max(0, ...rows.map(val)) - lo || 1;
    return rows.map(r => { const v = val(r); return { name: r.name, n: plural(r.a.length), net: f(v), left: ((Math.min(0, v) - lo) / span) * 100 + '%', w: (Math.abs(v) / span) * 100 + '%', zero: (-lo / span) * 100 + '%', c: v >= 0 ? 'var(--up)' : 'var(--down)', r: v >= 0 ? '0 4px 4px 0' : '4px 0 0 4px' }; });
  };
  const speak = x => (tab === 'Time' ? 'The ' + x + ' hour' : tab === 'Setup' ? x + ' trades' : x === 'No reason ticked' ? 'Trades with no reason ticked' : x);
  const best = rows => {
    const o = [...rows].sort((x, y) => y.v - x.v), top = o[0], low = o.at(-1);
    if (!top) return 'No trades in this filter.';
    return (top.v > 0 ? `${speak(top.name)} made the most: ${f(top.v)}.` : 'Nothing made money here.') + (low.v < 0 ? ` ${speak(low.name)} cost you ${f(low.v).replace('−', '')}.` : '');
  };
  const pair = {
    Time: () => [group(t => t.t.slice(0, 2) + ':00', x => parseInt(x)), 'By hour you entered', group(t => D.DAYS[D.weekday(t.date)], x => WEEK.indexOf(x)), 'By weekday'],
    Setup: () => [group(t => t.setup), 'Total by setup', group(t => t.setup), 'Average per trade', r => r.v / r.a.length],
    Symbol: () => [group(t => t.sym), 'By symbol', group(t => (t.side === 'Buy' ? 'Buying' : 'Selling')), 'Buying against selling'],
    Reason: () => [group(t => (t.tags.length ? t.tags : 'No reason ticked')), 'By reason you ticked', group(t => `Confidence ${t.conf}`, x => +x.slice(-1)), 'By how confident you were'],
    Mistake: () => [group(t => t.mis).reverse(), 'By mistake', group(t => (broken(t) ? 'Rules broken' : 'Rules followed')), 'Following your rules'],
  }[tab]?.();
  const out = { tabs: TABS.map(t => ({ t, on: tab === t, set: () => app.setState({ tab: t }) })), isRisk: !pair, notRisk: !!pair, few: A.length ? 'Groups under 30 trades are early signs, not proof.' : '' };
  if (pair) {
    const [one, ta, two, tb, val] = pair, worst = one[0];
    const mistake = !A.length ? 'No trades in this filter.' : !worst ? 'No mistakes in this filter.' : worst.v < 0 ? `${worst.name} cost you the most: ${f(worst.v).replace('−', '')} from ${plural(worst.a.length)}.` : 'No mistake cost you money here.';
    return { ...out, finding: tab === 'Mistake' ? mistake : best(one), ta, tb, ra: bars(one), rb: bars(two, val), noRa: !one.length };
  }

  let c = 0, peak = 0, run = 0, streak = 0, deep = 0;
  const falls = [0, ...A.map(t => { c += app.val(t); peak = Math.max(peak, c); deep = Math.max(deep, peak - c); run = t.net < 0 ? run + 1 : 0; streak = Math.max(streak, run); return peak - c; })];
  const pts = falls.map((v, i) => `${(falls.length > 1 ? (i / (falls.length - 1)) * 1000 : 0).toFixed(1)} ${((v / (deep || 1)) * 290).toFixed(1)}`).join('L');
  const B = [['Worse than −1R', r => r < -1.05], ['−1R to 0', r => r >= -1.05 && r < 0], ['0 to +1R', r => r >= 0 && r < 1], ['+1R to +2R', r => r >= 1 && r < 2], ['+2R or more', r => r >= 2]].map(([name, q], i) => ({ name, n: A.filter(t => q(t.r)).length, c: i < 2 ? 'var(--down)' : 'var(--up)' }));
  const top = Math.max(1, ...B.map(x => x.n)), worst = A.reduce((m, t) => (t.net < 0 && (!m || app.val(t) < app.val(m)) ? t : m), null);
  return {
    ...out, finding: !A.length ? 'No trades in this filter.' : B[0].n ? `${plural(B[0].n)} lost more than you planned to risk.` : 'No trade lost more than you planned.',
    ddA: `M0 0L${pts}L1000 0Z`, ddL: 'M' + pts, ddMax: f(-deep), streak: plural(streak, 'loss').replace('losss', 'losses') + ' in a row', worst: worst ? f(app.val(worst)) : f(0), worstOn: worst ? `${worst.sym}, ${D.short(worst.date)}` : 'No losses',
    buckets: B.map(x => ({ ...x, w: Math.max(x.n ? 2 : 0, (x.n / top) * 100) + '%' })),
  };
}
