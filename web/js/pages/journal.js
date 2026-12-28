import * as D from '../dates.js';
import { byDay } from '../stats.js';

export default function journal(app, b, S) {
  const P = { bias: '', levels: '', news: '', max: '', well: '', wrong: '', next: '', ...S.days[S.day] }, typed = k => e => app.setDay({ [k]: e.target.value }), go = day => app.go('journal', { day });
  const g = byDay(app.closed()), used = d => g[d] || S.days[d], normal = d => !D.weekend(d) || used(d) || d === D.today();
  let last = D.add(D.today(), 1);
  while (D.weekend(last)) last = D.add(last, 1);
  const week = Array.from({ length: 7 }, (_, i) => D.add(D.monday(S.day), i)).filter(d => (normal(d) && d <= last) || d === S.day);

  const bad = b.dayT.filter(t => t.broke);
  return {
    ...P, onLevels: typed('levels'), onNews: typed('news'), onWell: typed('well'), onWrong: typed('wrong'), onNext: typed('next'), biasB: ['Bullish', 'Neutral', 'Bearish'].map(t => ({ t, on: P.bias === t, set: () => app.setDay({ bias: P.bias === t ? '' : t }) })),
    days: week.map(d => ({ d: D.DAYS[D.weekday(d)].slice(0, 3) + ' ' + D.num(d), net: g[d] ? app.fmt(app.sum(g[d])) : '', on: d === S.day, set: () => go(d) })), noDay: !b.dayT.length,
    broke: bad.length ? bad.map(t => `${t.sym}: ${t.misList.toLowerCase() || 'a rule was not kept'}`).join(', ') : b.dayT.length ? 'No rules broken' : 'No trades yet',
  };
}
