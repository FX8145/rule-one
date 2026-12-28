import * as D from '../dates.js';
import { broken, card, plural } from '../stats.js';

const TODO = [['a', 'Looked at every losing chart'], ['b', 'Filled in missing reasons'], ['c', 'Updated the rules of one setup']];

export default function review(app, b, S) {
  const A = b.T, f = v => app.fmt(v), sum = a => app.sum(a), before = b.match.filter(t => D.monday(t.date) === D.add(S.wk, -7)), sorted = [...A].sort((x, y) => app.val(y) - app.val(x));
  const group = key => { const g = {}; for (const t of A) for (const k of [].concat(key(t))) (g[k] ??= []).push(t); return Object.entries(g).map(([n, a]) => ({ n, v: sum(a), c: a.length })).sort((x, y) => y.v - x.v); };
  const best = group(t => t.setup)[0], bad = group(t => t.mis).at(-1), first = app.closed()[0], start = first ? D.monday(first.date) : D.monday(D.today()), week = { rule: '', ...S.weeks[S.wk] };
  return {
    wTitle: D.range(S.wk, D.add(S.wk, A.some(t => D.weekend(t.date)) ? 6 : 4)), prevW: () => app.setState({ wk: D.add(S.wk, -7) }), nextW: () => app.setState({ wk: D.add(S.wk, 7) }), firstW: S.wk <= start, lastW: S.wk >= D.monday(D.today()),
    wNet: f(sum(A)), wC: app.tone(sum(A)), wN: A.length, wNw: A.length === 1 ? 'trade' : 'trades', wKept: `${A.filter(t => !broken(t)).length} of ${A.length}`, wDiff: S.wk <= start ? 'First week in this journal' : f(sum(A) - sum(before)) + ' against the week before',
    hasT: A.length > 0, noT: !A.length, best: A.length && card(app, sorted[0]), worstT: A.length && card(app, sorted.at(-1)),
    mName: bad ? `${bad.n}, ${f(bad.v)}` : 'No mistakes', mText: bad ? (bad.v < 0 ? 'from ' + plural(bad.c) : 'It still made money, but it broke your plan.') : A.length ? 'You ticked no mistakes this week.' : '', sName: best ? `${best.n}, ${f(best.v)}` : 'None', sText: best ? 'from ' + plural(best.c) : '',
    rule: week.rule, onRule: e => app.setWeek({ rule: e.target.value }), todo: TODO.map(([k, t]) => ({ k: 'wr-' + k, t, on: !!week[k], flip: () => app.setWeek({ [k]: !week[k] }) })),
  };
}
