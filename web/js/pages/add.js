import { api, tradeForm } from '../api.js';
import * as D from '../dates.js';
import { setupsOf } from '../accounts.js';
import { closingPart } from '../closing.js';
import { COMMON, CURRENCIES, MARKETS, amount, commaTip, multiplier, number, unitQuestion } from '../markets.js';
import { afterClose, chosen, mistakeButtons, pickPicture } from '../popups.js';

const SHOTS = [['before', 'Before entry'], ['during', 'During'], ['after', 'After exit']];
const SURE = ['Forced it', 'Unsure', 'Reasonable', 'Strong', 'A+ setup'], MOOD = ['Calm', 'Settled', 'Uneasy', 'Tense', 'Stressed'], OWN = '+';
const TIMEFRAMES = ['1 minute', '5 minutes', '15 minutes', '1 hour', 'Daily'];

export const blankForm = (app, last = {}) => {
  const { accounts } = app.state.set, acc = (accounts.find(a => a.id === last.acc) || accounts[0]).id, mine = setupsOf(app.state.set, acc);
  return {
  symbol: '', side: 'Buy', qty: '', unit: '', entry: '', stop: '', target: '', date: D.today(), time: D.now(), why: '', wrong: '', tags: {}, conf: 3, checks: {},
  pics: {}, shot: 'before', closed: true, result: '', amount: '', own: false, askUnit: false, ruled: null, exit: '', exitDate: D.today(), exitTime: D.now(), fees: '', exitWhy: '', lesson: '', mist: {}, emo: 2, dirty: false, msg: '', tick: false,
  tf: last.tf || '5 minutes', setup: (mine.find(s => s.name === last.setup) || mine[0]).name, acc,
  };
};

export const untouched = f => !f.id && !f.dirty && !f.symbol && !f.why && !Object.keys(f.pics).length;

export const tickKey = (setup, rule) => setup + '\n' + rule;

const ticked = list => Object.fromEntries(list.map(t => [t, true]));
export const editForm = (app, t) => ({
  ...blankForm(app), id: t.id, market: t.market, have: t.charts, was: { name: t.setup, rules: t.rules.map(r => r.t) }, closed: t.status === 'closed',
  symbol: t.sym, side: t.side, qty: t.qty, unit: unitQuestion(t.market, t.sym, app.state.set.currency, t.entry, []) ? t.unit : '', entry: t.entry, stop: t.stop, target: t.target, date: t.inDate, time: t.t,
  why: t.why, wrong: t.wrong, tags: ticked(t.tags), conf: t.conf, tf: t.tf, setup: t.setup, acc: t.acc, checks: Object.fromEntries(t.rules.map(r => [tickKey(t.setup, r.t), r.ok])), shot: SHOTS.map(s => s[0]).find(k => t.charts[k]) || 'before',
  ruled: t.rules.length ? (t.rules.every(r => r.ok) ? 'yes' : 'no') : null,
  ...(t.status === 'closed' && { result: t.result || 'amount', amount: ['amount', 'breakeven'].includes(t.result) ? String(t.net) : '', exit: ['target', 'stop'].includes(t.result) ? '' : t.exit, exitDate: t.date, exitTime: t.exitT, fees: +t.fees ? t.fees : '', exitWhy: t.xwhy, lesson: t.lesson, mist: ticked(t.mis), emo: t.emo }),
});

async function takeBack(app, t, f) {
  await app.flush();
  await api('DELETE', '/trades/' + t.id);
  app.drop(t.id);
  const S = app.state, other = S.f?.id ? S.draft : S.f, pics = Object.fromEntries(Object.entries(f.pics).map(([k, p]) => [k, { file: p.file, url: URL.createObjectURL(p.file) }]));
  const again = { ...f, pics, dirty: true, tick: false, msg: '', next: other && !untouched(other) ? other : null };
  if (S.f?.id && S.f.id !== t.id) app.setState({ draft: again });
  else app.show('add', { f: again, draft: null });
  app.say(t.sym + ' is back in Add trade, not saved yet');
}

export default function add(app, b, S) {
  const f = S.f, editing = !!f.id, locked = editing && f.closed, market = f.market || S.set.market, M = MARKETS[market], put = x => app.put('f', { msg: '', dirty: true, ...x }), typed = k => e => put({ [k]: e.target.value }), n = k => number(f[k]);
  const long = f.side === 'Buy', ask = unitQuestion(market, f.symbol, S.set.currency, f.entry, S.trades), unit = f.unit || ask?.known || '', mult = multiplier(market, f.symbol, ask ? unit : ''), size = n('qty') * mult;
  const risk = Math.abs(n('entry') - n('stop')) * size, gain = Math.abs(n('target') - n('entry')) * size;
  const good = isFinite(risk) && risk > 0, both = good && isFinite(gain) && (n('target') > n('entry')) === long, badStop = n('stop') > 0 && n('entry') > 0 && (long ? n('stop') >= n('entry') : n('stop') <= n('entry'));
  const badTarget = n('target') > 0 && n('entry') > 0 && (long ? n('target') <= n('entry') : n('target') >= n('entry'));
  const comma = [f.qty, f.unit, f.entry, f.stop, f.target].map(commaTip).find(Boolean) || '';
  const mine = setupsOf(S.set, f.acc), setups = editing ? [f.was, ...mine.filter(s => s.name !== f.was.name)] : mine, reasons = [...new Set([...S.set.reasons, ...Object.keys(f.tags)])];
  const toAccount = acc => {
    const theirs = setupsOf(S.set, acc), next = (editing && f.setup === f.was.name ? f.was : theirs.find(s => s.name === f.setup)) || theirs[0];
    put({ acc, setup: next.name, ruled: String(next.rules) === String(setup.rules) ? f.ruled : null });
  };
  const setup = setups.find(s => s.name === f.setup) || { name: '', rules: [] }, time = D.clock(f.time), exitTime = D.clock(f.exitTime), pics = Object.keys(f.pics).filter(k => k !== 'after' || f.closed), shots = SHOTS.filter(([k]) => k !== 'after' || f.closed);
  const shot = f.shot === 'after' && !f.closed ? 'before' : f.shot, pic = f.pics[shot], has = k => !!(f.pics[k] || f.have?.[k]), anyPic = shots.some(([k]) => has(k)), img = pic?.url || (f.have?.[shot] && '/api/charts/' + f.have[shot]);

  const [sign, code] = CURRENCIES[S.set.currency], size1 = market === 'Futures' ? 'Lots / contracts' : M.size, sym = f.symbol.trim().toUpperCase(), seen = new Map(), worth = u => (market === 'Futures' && u ? `${sign}${u} a point` : '');
  for (const t of [...S.trades].reverse()) if (t.market === market && !seen.has(t.sym)) seen.set(t.sym, worth(t.unit));
  const common = COMMON[market].filter(c => !seen.has(c[0])), list = [['', 'Choose one'], ...[...seen].map(([s, w]) => [s, s, w]), ...common.map(([s, name, u]) => [s, s, name + (u && code === 'USD' ? ', ' + worth(u) : '')]), [OWN, 'Another one…', 'type it yourself']];
  const own = f.own || (sym && !list.some(o => o[0] === sym)), known = !!ask?.known && market !== 'Forex', showUnit = !!ask && (!known || f.askUnit || !!f.unit) && (!!sym || own);
  const choose = v => { put(v === OWN ? { own: true, symbol: '', unit: '', askUnit: false } : { own: false, symbol: v, unit: '', askUnit: false }); if (v === OWN) setTimeout(() => document.getElementById('j-sym')?.focus(), 40); };

  const numbers = { side: f.side, qty: n('qty'), entry: n('entry'), stop: n('stop'), target: n('target'), mult }, shutHow = f.closed ? f.result : '';
  const part = closingPart({ ...f, result: shutHow }, numbers, put, { hint: 'Choose one to see the result.', date: app.date('xd', f.exitDate, exitDate => put({ exitDate })), time: f.exitTime, onTime: typed('exitTime'), timeOk: () => exitTime && put({ exitTime, dirty: f.dirty }) });
  const net = f.closed ? part.r.net : NaN, account = S.set.accounts.find(a => a.id === f.acc), held = amount(account?.balance) + app.closed().filter(t => t.acc === f.acc && t.id !== f.id).reduce((a, t) => a + t.net, 0), share = good && held > 0 ? (risk / held) * 100 : NaN;
  const when = f.closed ? f.exitDate : f.date, day = app.closed().filter(t => t.date === when && t.id !== f.id), dayNet = day.reduce((a, t) => a + t.net, 0), dayR = day.reduce((a, t) => a + t.r, 0);
  const answer = ruled => put({ ruled, checks: { ...f.checks, ...Object.fromEntries(setup.rules.map(t => [tickKey(setup.name, t), ruled === 'yes' || (!setup.rules.every(x => f.checks[tickKey(setup.name, x)]) && !!f.checks[tickKey(setup.name, t)])])) } });

  const problem = () => {
    if (!f.symbol.trim()) return 'Choose the instrument before saving.';
    if (comma) return comma;
    if (!['qty', 'entry', 'stop', 'target'].every(k => n(k) > 0)) return `Add ${size1.toLowerCase()}, entry, stop loss and take profit before saving.`;
    if (!(mult > 0)) return `Fill in "${ask.label}" before saving.`;
    if (badStop) return long ? 'Move the stop below the entry before saving.' : 'Move the stop above the entry before saving.';
    if (badTarget) return long ? 'Move the take profit above the entry before saving.' : 'Move the take profit below the entry before saving.';
    if (!time) return 'Write the entry time like 09:45.';
    if (D.later(f.date, time)) return 'The entry time is later than now. Check the time.';
    if (!locked && (!anyPic || !f.why.trim())) return anyPic ? 'Add your reason before saving.' : f.why.trim() ? 'Add a chart screenshot before saving.' : 'Add your reason and a chart screenshot before saving.';
    if (!account) return 'Choose an account before saving. The one you had was deleted in Settings.';
    if (!setup.name) return 'Choose a setup before saving. The one you had was removed in Settings.';
    if (setup.rules.length && !f.ruled) return 'Say if you followed your rules before saving.';
    if (!f.closed) return '';
    if (part.r.problem) return part.r.problem;
    if (!exitTime) return 'Write the exit time like 11:20.';
    if (f.exitDate + exitTime < f.date + time) return 'The exit is before the entry. Check the dates and times.';
    return D.later(f.exitDate, exitTime) ? 'The exit time is later than now. Check the time.' : '';
  };
  const save = more => e => {
    if (S.busy || f.tick) return;
    const m = problem();
    if (m) return app.shake({ f: { ...f, msg: m } });
    f.closed && !editing ? app.open('lock', { kind: 'add', more }, e) : app.commit(more);
  };

  app.commit = async more => {
    app.setState({ busy: true });
    const data = {
      symbol: f.symbol, side: f.side, qty: f.qty, unit, entry: f.entry, stop: f.stop, target: f.target, date: f.date, time, setup: setup.name, account: f.acc, why: f.why, wrong: f.wrong, confidence: f.conf, timeframe: f.tf,
      tags: reasons.filter(t => f.tags[t]), rules: setup.rules.map(t => ({ t, ok: f.ruled === 'yes' || !!f.checks[tickKey(setup.name, t)] })),
      closed: f.closed, result: f.result, amount: f.amount, exit: f.exit, exitDate: f.exitDate, exitTime, fees: f.fees, exitWhy: f.exitWhy, lesson: f.lesson, emotion: f.emo, mistakes: chosen(f.mist),
    };
    try {
      await app.flush();
      const t = await api(editing ? 'PUT' : 'POST', editing ? '/trades/' + f.id : '/trades', tradeForm(data, Object.fromEntries(pics.map(k => [k, f.pics[k].file]))));
      app.setState({ pop: null, popOut: false, f: { ...f, tick: true, msg: '' } });
      setTimeout(() => {
        for (const p of Object.values(f.pics)) URL.revokeObjectURL(p.url);
        app.keep(t);
        if (editing) {
          app.setState({ busy: false });
          app.show(f.closed ? 'detail' : 'dashboard', { di: t.id });
          return app.say('Changes to ' + t.sym + ' saved');
        }
        app.setState({ busy: false, f: f.next || blankForm(app, f), sel: null, di: t.id });
        if (!more) app.show('dashboard'); else window.scrollTo(0, 0);
        afterClose(app, t, () => app.try(() => takeBack(app, t, f)));
      }, app.calm() ? 0 : 700);
    } catch (e) {
      app.shake({ busy: false, pop: null, f: { ...f, msg: e.message } });
      if (e.login) app.oops(e);
    }
  };
  app.addPicture = file => pickPicture(app, file, p => put({ pics: { ...f.pics, [shot]: p } }));

  return {
    isNew: !editing, editing, locked, heading: editing ? 'Edit ' + app.state.trades.find(t => t.id === f.id)?.sym : 'Add trade', cancel: () => app.go(f.closed ? 'detail' : 'dashboard', { di: f.id }),
    isClosed: f.closed, showClose: !editing || f.closed, jPart: part, clear: () => { const was = f; app.setState({ f: f.next || blankForm(app, f) }); window.scrollTo(0, 0); if (!untouched(was)) app.say('Form cleared', () => app.setState({ f: was })); },
    dIn: app.dd('in', own ? OWN : sym, list, choose), own, showUnit, noInst: !sym && !own, unitHint: known && !showUnit && sym ? (market === 'Futures' ? `${sign}${ask.known} per point for one` : `${ask.known} shares in one`) : '', unitEdit: () => { put({ askUnit: true, unit: ask.known }); setTimeout(() => document.getElementById('j-pv')?.focus(), 40); },
    dConf: app.dd('conf', f.conf, SURE.map((t, i) => [i + 1, `${i + 1} · ${t}`]), conf => put({ conf })), confText: `${f.conf} · ${SURE[f.conf - 1]}`, unlocked: !locked, dEmo: app.dd('emo', f.emo, MOOD.map((t, i) => [i + 1, `${i + 1} · ${t}`]), emo => put({ emo })),
    ruleYes: f.ruled === 'yes', ruleNo: f.ruled === 'no', sayYes: () => answer('yes'), sayNo: () => answer('no'), netText: isFinite(net) ? app.money(net) : '–', netColor: app.tone(net || 0), rText: isFinite(net) && good ? app.inR(net / risk) : '–', planText: both ? (gain / risk).toFixed(2) + ' : 1' : '–',
    shareText: isFinite(share) ? share.toFixed(share < 10 ? 2 : 1) + '%' : '–', shareTip: isFinite(share) || !good || !account ? '' : 'Add a starting balance in Settings to see this.', dayText: day.length ? `${day.length} ${day.length === 1 ? 'trade' : 'trades'}, ${app.money(dayNet)}, ${app.inR(dayR)}` : 'Nothing logged for this day yet.', dayColor: app.tone(dayNet),
    dTf: app.dd('tf', f.tf, TIMEFRAMES.map(t => [t, t]), tf => put({ tf })), shots: shots.map(([k, t]) => ({ t: t + (has(k) ? ' ✓' : ''), on: k === shot, set: () => put({ shot: k, dirty: f.dirty }) })),
    hasImg: !!img, noShot: !img, img, canRemove: !!pic, remove: () => { const { [shot]: gone, ...rest } = f.pics; URL.revokeObjectURL(gone.url); put({ pics: rest }); },
    onFile: e => { app.addPicture(e.target.files[0]); e.target.value = ''; }, over: e => e.preventDefault(), drop: e => { e.preventDefault(); app.addPicture(e.dataTransfer.files[0]); },
    tags: reasons.map(t => ({ t, on: !!f.tags[t], flip: () => put({ tags: { ...f.tags, [t]: !f.tags[t] } }) })), why: f.why, onWhy: typed('why'), wrong: f.wrong, onWrong: typed('wrong'),
    xwhy: f.exitWhy, onXwhy: typed('exitWhy'), alesson: f.lesson, onAlesson: typed('lesson'), mistakes: mistakeButtons(app, f.mist, mist => put({ mist })),
    isBuy: long, isSell: !long, buy: () => put({ side: 'Buy' }), sell: () => put({ side: 'Sell' }), qLab: size1, symbol: f.symbol, onSymbol: typed('symbol'), qty: f.qty, onQty: typed('qty'),
    uLab: ask?.label, unit: f.unit, onUnit: typed('unit'), uKnown: ask?.known, entry: f.entry, onEntry: typed('entry'), dDt: app.date('dt', f.date, date => put({ date, exitDate: f.exitDate < date || f.exitDate === f.date ? date : f.exitDate })),
    time: f.time, onTime: typed('time'), timeOk: () => time && put({ time, dirty: f.dirty }), stop: f.stop, onStop: typed('stop'), target: f.target, onTarget: typed('target'), stopMsg: comma || (badStop ? (long ? 'For a buy, the stop goes below the entry.' : 'For a sell, the stop goes above the entry.') : badTarget ? (long ? 'For a buy, the take profit goes above the entry.' : 'For a sell, the take profit goes below the entry.') : ''),
    dFs: app.dd('fs', setup.name, [...(setup.name ? [] : [['', 'Choose a setup']]), ...setups.map(s => [s.name, s.name])], name => put({ setup: name, ruled: null })), dAcc: app.dd('acc', account ? f.acc : '', [...(account ? [] : [['', 'Choose an account']]), ...S.set.accounts.map(a => [a.id, a.name || 'No name', a.broker])], toAccount),
    risk: good ? app.cash(risk) : '–', rewW: both ? Math.min(100, (gain / (risk + gain)) * 100) + '%' : '50%',
    fsetup: setup.name, hasRules: setup.rules.length > 0, checks: setup.rules.map((t, i) => { const k = tickKey(setup.name, t); return { k: 'rule-' + i, t, on: !!f.checks[k], flip: () => put({ checks: { ...f.checks, [k]: !f.checks[k] } }) }; }),
    noTick: !f.tick, tick: f.tick, saving: S.busy, saveText: editing ? 'Save changes' : 'Save trade', save: save(false), saveMore: save(true), msg: f.msg,
  };
}
