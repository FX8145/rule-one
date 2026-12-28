import { api, tradeForm } from '../api.js';
import { wayName } from '../closing.js';
import { card } from '../stats.js';
import { pickPicture, scale } from '../popups.js';

const YES = 'M4 12l5 5L20 6', NO = 'M6 6l12 12M18 6L6 18';

export default function detail(app, b, S) {
  const A = b.all.some(x => x.i === S.di) ? b.all : [...app.closed()].reverse().map(t => card(app, t)), k = Math.max(0, A.findIndex(x => x.i === S.di)), t = A[k];
  if (!t) return { noD: true };
  const raw = app.state.trades.find(x => x.id === t.i), gap = Math.abs(raw.entry - raw.stop), way = t.side === 'Buy' ? 1 : -1, exitR = raw.exit ? ((raw.exit - raw.entry) * way) / gap : raw.r, targetR = ((raw.target - raw.entry) * way) / gap;
  const lo = Math.min(-1, Math.max(exitR, -3)) - .3, hi = Math.max(targetR, Math.min(exitR, targetR + 3), .5) + .3, pos = r => ((Math.max(lo + .1, Math.min(hi - .1, r)) - lo) / (hi - lo)) * 100, at = r => pos(r) + '%';
  const move = n => () => { const i = A[Math.min(A.length - 1, Math.max(0, k + n))].i; app.flush(); app.setState({ di: i }); history.replaceState(null, '', '#/detail/' + i); };
  const flip = i => app.try(async () => { await app.flush(); app.keep(await api('PATCH', '/trades/' + t.i, { rule: i, kept: !raw.rules[i].ok })); });
  return {
    how: wayName(raw.result), exitLab: raw.exit ? 'Exit ' + t.exit : 'Closed',
    d: t, hasD: true, hasB: !!t.chB, hasA: !!t.chA, hasM: !!raw.charts.during, chM: '/api/charts/' + raw.charts.during, viewM: e => app.open('view', { i: t.i, k: 'during', z: 1 }, e), noA: !t.chA,
    onAfter: e => { const file = e.target.files[0]; e.target.value = ''; pickPicture(app, file, p => app.try(async () => { await app.flush(); app.keep(await api('POST', `/trades/${t.i}/missing`, tradeForm({}, { after: p.file }))); URL.revokeObjectURL(p.url); app.say('Chart added to ' + t.sym); })); },
    dRules: raw.rules.map((r, i) => ({ x: r.t, s: r.ok ? 'Kept' : 'Broken', c: r.ok ? 'var(--ink)' : 'var(--down)', p: r.ok ? YES : NO, flip: () => flip(i), a: `${r.t}: ${r.ok ? 'kept' : 'broken'}. Click to change` })), noRules: !raw.rules.length,
    pS: at(-1), pE: at(0), pT: at(targetR), pX: at(exitR), barL: at(Math.min(0, exitR)), barW: Math.abs(pos(exitR) - pos(0)) + '%', planned: S.unit === 'R' ? app.inR(targetR) : app.money(Math.abs(raw.target - raw.entry) * raw.qty * raw.mult), actual: t.net,
    edit: () => app.edit(t.i), newer: move(-1), older: move(1), atNew: k === 0, atOld: k >= A.length - 1, where: `${k + 1} of ${A.length}`, xSide: t.side === 'Buy' ? 'Sell' : 'Buy', xwhy: raw.xwhy,
    moreText: [raw.tags.length && 'Reasons: ' + raw.tags.join(', '), `Confidence ${raw.conf} of 5`, raw.wrong && 'Wrong if: ' + raw.wrong].filter(Boolean).join('  ·  '),
    lesson: raw.lesson, onLesson: e => app.setTrade(raw, { lesson: e.target.value }), emoB: scale('Emotion', raw.emo, emotion => app.setTrade(raw, { emotion })),
  };
}
