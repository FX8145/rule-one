import * as D from './dates.js';

export const plural = (n, word = 'trade') => n + ' ' + word + (n === 1 ? '' : 's');
export const broken = t => t.mis.length > 0 || t.rules.some(r => !r.ok);
export const chartOf = t => t.charts.after || t.charts.before || t.charts.during;
export const picture = (id, small) => (id ? '/api/charts/' + id + (small ? '?small=1' : '') : '');

export const byDay = list => { const g = {}; for (const t of list) (g[t.date] ??= []).push(t); return g; };

const inRange = (rng, d) => {
  const t = D.today(), wk = D.monday(t);
  return { m: D.month(d) === D.month(t), p: D.month(d) === D.addMonth(D.month(t), -1), w: d >= wk && d <= D.add(wk, 6), l: d >= D.add(wk, -7) && d < wk, t: d === t, a: true }[rng];
};

export function rangeOptions() {
  const t = D.today(), m = D.month(t), wk = D.monday(t);
  return [['m', D.monthYear(m)], ['p', D.monthYear(D.addMonth(m, -1))], ['w', 'This week', D.num(wk) + ' to ' + D.num(D.add(wk, 6))], ['l', 'Last week', D.num(D.add(wk, -7)) + ' to ' + D.num(D.add(wk, -1))], ['t', 'Today', String(D.num(t))], ['a', 'All time']];
}

const nice = x => { const p = 10 ** Math.floor(Math.log10(x)), k = x / p; return (k <= 1 ? 1 : k <= 2 ? 2 : k <= 5 ? 5 : 10) * p; };

const GAPS = {
  both: { gap: 'Reason and chart missing', gapText: 'Nothing was saved for this trade. Add both while you still remember it.', gapBtn: 'Add reason and chart' },
  pic: { gap: 'Chart missing', gapText: 'The picture is not in the charts folder any more. Add it again if you still have it.', gapBtn: 'Add chart' },
  why: { gap: 'Reason missing', gapText: 'Write it down while you still remember it.', gapBtn: 'Add reason' },
};

export function card(app, t) {
  const S = app.state, f = v => app.fmt(v), pic = chartOf(t), i = t.id, gap = t.why ? (pic ? '' : 'pic') : pic ? 'why' : 'both';
  return {
    ...t, i, pnl: app.val(t), date: D.short(t.date), iso: t.date, aria: `${t.sym}, ${D.long(t.date)}, ${f(app.val(t))}`,
    net: f(app.val(t)), r: S.unit === 'R' ? app.money(t.net) : app.inR(t.r), color: app.tone(t.net),
    entry: app.price(t.entry), exit: t.exit ? app.price(t.exit) : '–', stop: app.price(t.stop), target: app.price(t.target),
    fees: app.cs() + (+t.fees).toFixed(2), hold: D.held(t.inDate, t.t, t.date, t.exitT),
    whyText: t.why || 'Reason missing', whyColor: t.why ? 'var(--ink)' : 'var(--mute)', hasWhy: !!t.why, hasPic: !!pic, noPic: !pic, ...(gap && GAPS[gap]),
    misList: t.mis.join(', '), misText: t.mis.join(', ') || 'None', broke: broken(t), ruleText: broken(t) ? 'Broken' : 'Followed',
    ch: picture(pic, true), big: picture(pic), chB: picture(t.charts.before), chA: picture(t.charts.after),
    ring: 'none', pick: e => (matchMedia('(max-width: 1039px)').matches ? app.open('quick', { i }, e) : (app.setState({ sel: i }), setTimeout(() => document.querySelector('.dtl')?.scrollTo(0, 0)))),
    quick: e => app.open('quick', { i }, e), openT: () => app.go('detail', { di: i }), del: e => app.open('del', { i }, e),
    viewA: e => app.open('view', { i, k: t.charts.after ? 'after' : t.charts.before ? 'before' : 'during', z: 1 }, e),
    viewB: e => app.open('view', { i, k: 'before', z: 1 }, e),
    fix: e => app.open('fix', { i }, e, { fx: { why: '', file: null, url: '', msg: '' } }),
  };
}

const brief = (app, v) => { const a = Math.abs(v); return app.sign(v) + (app.state.unit === 'R' || a < 10 ? +a.toFixed(1) : a < 1000 ? Math.round(a) : +(a / 1000).toFixed(a < 1e4 ? 1 : 0) + 'k'); };

export function monthGrid(app, month, list, chosen, seven) {
  const inMonth = list.filter(t => D.month(t.date) === month), g = byDay(inMonth), long = seven || inMonth.some(t => D.weekend(t.date)), n = long ? 7 : 5;
  const top = Math.max(...Object.values(g).map(a => Math.abs(app.sum(a))), 1e-9), weeks = [];
  for (let m = D.monday(month + '-01'); D.month(m) <= month; m = D.add(m, 7)) {
    const days = Array.from({ length: n }, (_, i) => D.add(m, i));
    if (!days.some(d => D.month(d) === month)) continue;
    const ts = days.flatMap(d => g[d] || []), total = app.sum(ts), mine = days.filter(d => D.month(d) === month), from = D.num(mine[0]), to = D.num(mine.at(-1));
    weeks.push({
      range: (from === to ? '' : from + ' to ') + to + ' ' + D.monthName(month).slice(0, 3),
      total: ts.length ? app.fmt(total) : '–', color: ts.length ? app.tone(total) : 'var(--mute)', n: plural(ts.length),
      cells: days.map(d => {
        const a = g[d] || [], v = app.sum(a), has = a.length > 0, out = D.month(d) !== month;
        return { num: D.num(d), has, pnl: has ? app.fmt(v) : '', short: has ? brief(app, v) : '', n: plural(a.length), note: d === D.today() ? (has ? '' : 'Today') : '', dis: out,
          bg: has ? `color-mix(in srgb, ${app.tone(v)} ${Math.round(16 + 40 * Math.abs(v) / top)}%, var(--panel))` : 'var(--cell)', op: out ? .45 : 1,
          ring: d === chosen ? 'inset 0 0 0 3px var(--ink)' : 'none', aria: D.long(d) + (has ? ', ' + app.fmt(v) : ', no trades'), pick: () => app.setState({ day: d }) };
      }),
    });
  }
  return { weeks, list: inMonth, cols: `repeat(${n}, minmax(0, 1fr))`, names: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].slice(0, n) };
}

export function stats(app) {
  const S = app.state, all = app.closed(), f = v => app.fmt(v), sum = a => app.sum(a), page = S.page;
  const match = all.filter(app.matches());
  const cal = page === 'calendar', week = page === 'review';
  const T = match.filter(t => (cal ? D.month(t.date) === S.month : week ? D.monday(t.date) === S.wk : inRange(S.rng, t.date)));
  const W = T.filter(t => t.net > 0), L = T.filter(t => t.net < 0), n = T.length, net = sum(T), won = sum(W), lost = -sum(L), good = T.filter(t => !broken(t)).length;

  let c = 0, peak = 0, fall = 0;
  const run = [0, ...T.map(t => { c += app.val(t); peak = Math.max(peak, c); fall = Math.max(fall, peak - c); return c; })];
  const most = Math.max(...run), least = Math.min(...run), step = nice((most - least || (S.unit === 'R' ? 4 : 400)) / 4);
  const lo = Math.floor(least / step) * step, hi = Math.max(Math.ceil(most / step) * step, lo + step), y = v => ((hi - v) / (hi - lo)) * 100;
  const line = 'M' + run.map((v, i) => `${(run.length > 1 ? (i / (run.length - 1)) * 1000 : 0).toFixed(1)} ${(y(v) * 3).toFixed(1)}`).join('L');
  const ticks = [];
  for (let k = 0; lo + k * step <= hi + step / 2; k++) { const v = lo + k * step; ticks.push({ top: y(v) + '%', label: Math.abs(v) < step / 2 ? '0' : f(v).replace('+', '').replace('.00', '') }); }

  const k = S.pt == null ? 0 : T.findIndex(t => t.id === S.pt) + 1, p = T[k - 1], toPt = i => { const id = T[Math.min(n, Math.max(1, i)) - 1]?.id ?? null; if (id !== app.state.pt) app.setState({ pt: id }); };
  const over = e => { const b = e.currentTarget.getBoundingClientRect(); toPt(Math.round(((e.clientX - b.left - 8) / (b.width - 16)) * n)); }, noPt = () => app.setState({ pt: null });
  const sameDay = p ? T.filter(t => t.date === p.date) : [], left = (k / (n || 1)) * 100 + '%';
  const point = {
    hasPt: !!p, ptOver: over, ptOut: e => e.pointerType !== 'touch' && noPt(), ptOff: noPt, ptOn: () => app.state.pt == null && toPt(n),
    ptKey: e => { const at = k || n, to = { ArrowLeft: at - 1, ArrowDown: at - 1, ArrowRight: at + 1, ArrowUp: at + 1, Home: 1, End: n }[e.key]; if (to !== undefined) { e.preventDefault(); toPt(to); } else if (e.key === 'Escape') noPt(); },
    ptNum: k || n, ptMax: n, ptLeft: left, ptTop: y(run[k]) + '%', ptSpot: y(run[k]) < 50 ? 'bottom: -8px' : 'top: -8px',
    ptHint: n ? 'Point at the line for details' : '',
    ...(p && { ptDate: D.long(p.date), ptTime: p.exitT, ptName: `${p.sym} ${p.side}`, ptNet: f(app.val(p)), ptColor: app.tone(p.net), ptSum: f(run[k]), ptMany: sameDay.length > 1, ptDayN: `That day, ${plural(sameDay.length)}`, ptDay: f(sum(sameDay)),
      ptSay: `${D.long(p.date)}, ${p.sym} ${p.side}, ${f(app.val(p))}, total so far ${f(run[k])}` }),
  };

  const g = byDay(T), dates = Object.keys(g).slice(-60), sums = dates.map(d => sum(g[d]));
  const up = Math.max(0, ...sums), dn = Math.max(0, ...sums.map(v => -v)), span = up + dn || 1;
  const bars = dates.map((d, k) => { const v = sums[k], on = () => app.setState({ hov: d }), off = () => app.setState({ hov: null });
    return { dl: k * 12 + 'ms', org: v > 0 ? 'bottom' : 'top', color: app.tone(v), top: ((v > 0 ? up - v : up) / span) * 100 + '%', h: (Math.abs(v) / span) * 100 + '%', r: v > 0 ? '4px 4px 0 0' : '0 0 4px 4px', on, off, aria: D.long(d) + ', ' + f(v) }; });

  const K = app.tween({ net, wr: n ? (W.length / n) * 100 : 0, pf: lost ? won / lost : 0, avgW: W.length ? won / W.length : 0, avgL: L.length ? -lost / L.length : 0, dd: -fall, rules: n ? (good / n) * 100 : 0 });
  const list = [...T].reverse().map(t => card(app, t)), rec = list.slice(0, S.more), cur = rec.find(t => t.i === S.sel) || rec[0];
  if (cur) cur.ring = '0 0 0 3px var(--ink)';

  const thisMonth = D.month(D.today()), mini = page === 'dashboard' ? monthGrid(app, thisMonth, match) : null, grid = cal ? monthGrid(app, S.month, match, S.day, true) : mini;
  const dayT = (page === 'journal' ? all : match).filter(t => t.date === S.day), dayNet = sum(dayT);
  return {
    match, T, all: list, rec, rec5: list.slice(0, 5), noRec: !list.length, cur, hasCur: !!cur, noTrades: !all.length, noMatch: all.length > 0 && !n, anyT: n > 0, moreRec: list.length > S.more, showMore: () => app.setState({ more: S.more + 12 }),
    showAll: () => app.setState({ sym: 'All', setup: 'All', fac: 'All', rng: 'a' }),
    net: f(Math.abs(K.net) < .005 ? 0 : S.unit === 'R' ? K.net : net === K.net ? net : Math.round(K.net)), netColor: app.tone(net), n: plural(n, 'closed trade'),
    wr: Math.round(K.wr) + '%', wl: W.length + ' won, ' + L.length + ' lost', pf: lost ? K.pf.toFixed(2) : '–', avgW: f(K.avgW), avgL: f(K.avgL), dd: f(K.dd), rules: Math.round(K.rules) + '%', kept: good + ' of ' + plural(n),
    ...point, line, area: line + `L1000 ${y(0) * 3}L0 ${y(0) * 3}Z`, ticks, endTop: y(c) + '%', xFrom: n ? D.tick(T[0].date) : '', xTo: n ? D.tick(T[n - 1].date) : '',
    bars, bFrom: dates.length ? D.tick(dates[0]) : '', bTo: dates.length ? D.tick(dates.at(-1)) : '', zero: (up / span) * 100 + '%', hovText: S.hov && g[S.hov] ? D.tick(S.hov) + '  ' + f(sum(g[S.hov])) : n ? 'Hover a bar for its value' : '',
    monthName: D.monthName(thisMonth), weeks: grid?.weeks, wkCols: grid?.cols, wkNames: grid?.names, title: D.monthYear(S.month), prevM: () => app.setState({ month: D.addMonth(S.month, -1) }), nextM: () => app.setState({ month: D.addMonth(S.month, 1) }), prevMN: D.monthName(D.addMonth(S.month, -1)), nextMN: D.monthName(D.addMonth(S.month, 1)), lastM: S.month >= thisMonth,
    dayName: D.long(S.day), dayT: dayT.map(t => card(app, t)), dayNet: dayT.length ? f(dayNet) : 'No trades', dayColor: app.tone(dayNet)
  };
}
