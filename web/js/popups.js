import { accountDelete, accountPopup } from './accounts.js';
import { api, tradeForm } from './api.js';
import { closingPart } from './closing.js';
import * as D from './dates.js';
import { exportPopup } from './export.js';
import { blankAuth } from './pages/auth.js';
import { passwordPopup } from './password.js';
import { card } from './stats.js';

const NAMES = ['close', 'view', 'fix', 'quick', 'del', 'leave', 'lock', 'export', 'code', 'tries', 'out', 'acc', 'accdel', 'pass'];
const KINDS = [['before', 'Before entry'], ['during', 'During'], ['after', 'After exit']];

export const blankClose = () => ({ result: '', amount: '', exit: '', date: D.today(), time: D.now(), fees: '', why: '', les: '', mist: {}, emo: 2, file: null, url: '' });

export const afterClose = (app, t, undo) => app.say(`${t.sym} closed, ${app.money(t.net)}`, undo);

export const mistakeButtons = (app, chosen, set) => [...new Set([...app.state.set.mistakes, ...Object.keys(chosen)]), 'None'].map(t => ({
  t, on: t === 'None' ? !Object.values(chosen).some(Boolean) : !!chosen[t],
  flip: () => set(t === 'None' ? {} : { ...chosen, [t]: !chosen[t] }),
}));
export const scale = (name, val, set) => [1, 2, 3, 4, 5].map(k => ({ k, on: val === k, set: () => set(k), aria: `${name} ${k} of 5` }));
export const chosen = o => Object.keys(o).filter(k => o[k]);

export function pickPicture(app, file, use) {
  if (!file) return;
  if (!file.type.startsWith('image/')) return app.say('That file is not a picture.');
  if (file.size > 20 * 1024 * 1024) return app.say('That picture is too big. Use one under 20 MB.');
  use({ file, url: URL.createObjectURL(file) });
}
const fromInput = use => e => { use(e.target.files[0]); e.target.value = ''; };

export function popups(app, b, S) {
  const p = S.pop, d = S.pd, out = {
    ...Object.fromEntries(NAMES.map(x => ['pop_' + x, p === x])), hasPop: !!p, popOut: S.popOut, vo: S.vo,
    shut: () => { if (p !== 'code' && !S.busy) app.shut(); },
    keys: e => {
      if (e.key === 'Escape' && p !== 'code' && !S.busy) { e.stopPropagation(); app.shut(); }
      if (p === 'view' && ['ArrowLeft', 'ArrowRight'].includes(e.key)) out.turn?.(e.key === 'ArrowLeft' ? -1 : 1);
      trap(e);
    },
  };
  const t = b.all && (b.all.find(x => x.i === d.i) || (d.i && other(app, b, d.i)));
  const part = { close: closeTrade, lock, view, fix, quick, del, leave, code, tries, out: logOut, export: exportPopup, acc: accountPopup, accdel: accountDelete, pass: passwordPopup }[p];
  return part && (t || !['view', 'fix', 'quick', 'del'].includes(p)) ? Object.assign(out, part(app, S, d, t, b)) : out;
}
function other(app, b, id) { const t = app.closed().find(x => x.id === id); return t && card(app, t); }

function trap(e) {
  if (e.key !== 'Tab') return;
  const box = document.getElementById('dlg'), list = [...box.querySelectorAll('button:not(:disabled),input,textarea')].filter(x => x.offsetParent);
  const first = list[0], last = list.at(-1), now = document.activeElement;
  if (e.shiftKey ? now === first || now === box : now === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus(); }
}

const openTrade = (app, id) => app.opens().find(o => o.id === id) || { sym: '', side: 'Buy', qty: 0, entry: 0, stop: 0, target: 0, mult: 1, why: '' };

function closeTrade(app, S, d) {
  const o = openTrade(app, d.id), c = S.cx, put = x => { app.put('cx', x); app.setState({ cxMsg: '' }); }, typed = k => e => put({ [k]: e.target.value });
  const time = D.clock(c.time), part = closingPart(c, { side: o.side, qty: +o.qty, entry: +o.entry, stop: +o.stop, target: +o.target, mult: o.mult }, put, { hint: 'Choose one to see the result.', date: app.date('cd', c.date, date => put({ date })), time: c.time, onTime: typed('time'), timeOk: () => time && put({ time }) }), res = part.r.net;
  const problem = () => part.r.problem || (!time ? 'Write the exit time like 11:20.' : c.date + time < o.inDate + o.t ? 'The exit is before the entry.' : D.later(c.date, time) ? 'The exit time is later than now. Check the time.' : '');
  app.pastePicture = file => pickPicture(app, file, put);
  return {
    cSym: o.sym, cLine: `${o.side} ${o.qty} at ${app.price(o.entry)}, ${D.short(o.inDate)} at ${o.t}`, cWhy: o.why, cPart: part,
    cXwhy: c.why, onCXwhy: typed('why'), cLes: c.les, onCLes: typed('les'),
    cRes: isFinite(res) ? app.money(res) : '–', cResC: app.tone(res || 0), cHas: !!c.file, cNo: !c.file, cImg: c.url, onCFile: fromInput(f => pickPicture(app, f, put)), cxMsg: S.cxMsg,
    cMist: mistakeButtons(app, c.mist, mist => put({ mist })), cEmo: scale('Emotion', c.emo, emo => put({ emo })),
    cNext: e => { const m = problem(); if (m) return app.shake({ cxMsg: m }); app.open('lock', { kind: 'close', id: o.id }, e, { cxMsg: '' }); },
  };
}

function lock(app, S, d) {
  const adding = d.kind === 'add', o = adding ? null : openTrade(app, d.id);
  return {
    lSym: adding ? S.f.symbol.toUpperCase() : o.sym, lWhy: adding ? S.f.why : o.why, lBusy: S.busy, lBtn: adding ? 'Lock and save trade' : 'Lock and close trade', lBack: () => (adding ? app.shut() : app.open('close', { id: o.id })),
    lGo: async () => {
      if (S.busy) return;
      if (adding) return app.commit(d.more);
      app.setState({ busy: true });
      const c = S.cx, data = { result: c.result, amount: c.amount, exit: c.exit, exitDate: c.date, exitTime: D.clock(c.time), fees: c.fees, exitWhy: c.why, lesson: c.les, emotion: c.emo, mistakes: chosen(c.mist) };
      try {
        const t = await api('POST', `/trades/${o.id}/close`, tradeForm(data, { after: c.file }));
        app.setState({ busy: false });
        app.shut(() => {
          app.keep(t);
          app.setState({ sel: null, di: t.id });
          afterClose(app, t, () => app.try(async () => app.keep(await api('POST', `/trades/${t.id}/reopen`, {}))));
        });
      } catch (e) {
        app.setState({ busy: false });
        if (e.login) return app.oops(e);
        app.open('close', { id: o.id }, null, { cxMsg: e.message });
      }
    },
  };
}

function view(app, S, d, t) {
  const has = KINDS.filter(([k]) => t.charts[k]), at = Math.max(0, has.findIndex(([k]) => k === d.k)), z = d.z || 1, pd = x => app.setState({ pd: { ...d, ...x } });
  const zoom = x => () => pd({ z: Math.max(1, Math.min(3, x)) });
  return {
    v: t, vImg: has[at] ? '/api/charts/' + t.charts[has[at][0]] : '', vKinds: has.map(([k, name], i) => ({ t: name, on: i === at, set: () => pd({ k }) })),
    turn: n => { const x = has[at + n]; if (x) pd({ k: x[0] }); }, vW: z * 100 + '%', vZ: Math.round(z * 100) + '%', zin: zoom(z + .5), zout: zoom(z - .5), zMin: z <= 1, zMax: z >= 3,
  };
}

function fix(app, S, d, t) {
  const x = S.fx, needWhy = !t.why, needPic = !t.ch, use = f => pickPicture(app, f, pic => app.put('fx', { ...pic, msg: '' }));
  app.pastePicture = use;
  return {
    v: t, fxWhy: x.why, onFxWhy: e => app.put('fx', { why: e.target.value, msg: '' }), fxNeedWhy: needWhy, fxHas: !!x.url, fxImg: x.url, fxNo: needPic && !x.url, fxMsg: x.msg,
    onFxFile: fromInput(use), fxOver: e => e.preventDefault(), fxDrop: e => { e.preventDefault(); use(e.dataTransfer.files[0]); },
    fxSave: async () => {
      const why = needWhy && !x.why.trim(), pic = needPic && !x.file;
      if (why || pic) return app.shake({ fx: { ...x, msg: why && pic ? 'Add a chart and a reason.' : why ? 'Write your reason first.' : 'Add a chart first.' } });
      if (S.busy) return;
      app.setState({ busy: true });
      try {
        const n = await api('POST', `/trades/${t.id}/missing`, tradeForm({ why: x.why }, { before: x.file }));
        app.setState({ busy: false });
        app.shut(() => { app.keep(n); app.say('Added to ' + n.sym); });
      } catch (e) { app.shake({ busy: false, fx: { ...x, msg: e.message } }); }
    },
  };
}

function quick(app, S, d, t, b) {
  const list = b.all.some(x => x.i === t.i) ? b.all : b.dayT, k = list.findIndex(x => x.i === t.i), move = n => () => { const x = list[k + n]; if (x) app.setState({ pd: { ...d, i: x.i } }); };
  return { qt: t, qNew: move(-1), qOld: move(1), qFirst: k <= 0, qLast: k >= list.length - 1, qFull: () => app.go('detail', { di: t.i }), qFix: t.fix, qDel: t.del };
}

function del(app, S, d, t) {
  return {
    xT: t, xGo: () => app.shut(() => app.try(async () => {
      const was = app.state.trades.find(x => x.id === t.i);
      await app.flush();
      await api('DELETE', '/trades/' + t.i);
      app.drop(t.i);
      app.setState({ sel: null });
      if (app.state.page === 'detail') app.go('trades');
      app.say(t.sym + ' trade deleted', () => app.try(async () => app.keep(await api('POST', `/trades/${was.id}/restore`, {}))));
    })),
  };
}

const leave = (app, S, d) => ({
  lvText: S.f.id ? 'Your changes to this trade are not saved. If you leave, it stays as it was.' : 'This trade is not saved yet. Your chart and reason will stay in Add trade until you close the journal.',
  lvGo: () => { app.put('f', { dirty: false, msg: '' }); app.go(d.page, d.x); },
});

function code(app, S) {
  const inside = S.page !== 'auth', a = S.a, put = x => app.put('a', x);
  return {
    cdText: a.theCode, cdBtn: a.cdDone ? 'Copied' : 'Copy', cdOk: a.cdSaved, cdNo: !a.cdSaved, cdFlip: () => put({ cdSaved: !a.cdSaved }),
    cdCopy: () => (navigator.clipboard?.writeText(a.theCode) ?? Promise.reject()) .then(() => put({ cdDone: true }), () => app.say('Copying did not work. Write the code down.')),
    cdOld: a.am === 'in', cdGoT: inside ? 'Done' : 'Open my journal', cdGo: async () => {
      if (!a.cdSaved || S.busy) return;
      app.setState({ busy: true });
      try {
        await api('POST', '/code/saved', { code: a.theCode });
        app.setState({ busy: false });
        if (!inside) return app.shut(() => app.welcome());
        app.shut(() => { app.put('a', blankAuth()); app.open('acc'); app.say('Your new password is saved'); });
      } catch (e) {
        app.setState({ busy: false });
        app.say(e.message);
        if (e.replaced) app.try(() => app.showCode());
      }
    },
  };
}

function tries(app, S) {
  const left = Math.max(0, Math.ceil((S.a.lockEnd - Date.now()) / 1000));
  return {
    trLeft: left, trArc: ((left / 30) * 100).toFixed(1) + ' 100', trWait: left > 0, trCan: S.a.am !== 'fo',
    trText: left ? 'That was 3 wrong tries. You can try again when the timer ends.' : 'You can try again now.', trCode: () => app.shut(() => app.forgot()),
  };
}

const logOut = app => ({ outGo: () => app.logOut() });
