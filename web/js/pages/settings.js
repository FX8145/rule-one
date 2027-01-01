import { initial, openAccount, photo, setupsOf } from '../accounts.js';
import { api } from '../api.js';
import { CURRENCIES, MARKETS } from '../markets.js';
import { tickKey } from './add.js';

const ROOM = 60;

export default function settings(app, b, S) {
  const set = S.set, A = set.accounts[S.ac] || set.accounts[0], mine = setupsOf(set, A.id), setup = mine.find(s => s.name === S.rs) || mine[0], text = k => S.texts[k] || '', theme = app.theme();
  const start0 = Number(String(A.balance).replace(/[, ]/g, '')), one = set.accounts.length < 2;
  const adder = (key, list, add) => {
    const go = () => {
      const x = text(key).trim(), most = key === 'rule' ? 200 : ROOM;
      if (x.length > most) return app.say(`Keep it under ${most} letters. This has ${x.length}.`);
      if (x && list.length >= ROOM) return app.say(`There is room for ${ROOM}. Remove one first.`);
      if (x && add(x) !== false) app.put('texts', { [key]: '' });
    };
    return { ['text_' + key]: text(key), ['on_' + key]: e => app.put('texts', { [key]: e.target.value }), ['add_' + key]: go, ['key_' + key]: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } if (e.key === 'Escape') addStop(); } };
  };
  const chips = key => set[key].map(t => ({ t, a: 'Remove ' + t, rm: () => app.setSettings({ [key]: set[key].filter(x => x !== t) }) })), has = (list, x) => list.some(y => y.toLowerCase() === x.toLowerCase());
  const addTo = key => x => (has(set[key], x) || (key === 'mistakes' && x.toLowerCase() === 'none') ? false : app.setSettings({ [key]: [...set[key], x] }));
  const setSetups = list => app.setSettings({ setups: [...list].sort((x, y) => (x.acc || 0) - (y.acc || 0)) });
  const setRules = rules => setSetups(set.setups.map(s => (s === setup ? { ...s, rules } : s)));

  const ed = S.ed, stop = () => app.setState({ ed: null }), start = (at, words) => { app.setState({ ed: { at, words } }); setTimeout(() => { const box = document.getElementById('st-ed'); box?.focus(); box?.select(); }, 40); };
  const addStop = () => { if (!['newsetup', 'newrule'].includes(ed?.at)) return; app.put('texts', { setup: '', rule: '' }); stop(); }, toggle = at => () => (ed?.at === at ? addStop() : start(at, ''));
  const saveRule = i => {
    const x = ed.words.trim();
    if (!x) return app.say('Write the rule, or remove it with the cross.');
    if (has(setup.rules.filter((_, k) => k !== i), x)) return app.say('This setup already has that rule.');
    if (x !== setup.rules[i]) setRules(setup.rules.map((r, k) => (k === i ? x : r)));
    stop();
  };
  const saveName = () => {
    const from = setup.name, to = ed.words.trim();
    if (to === from) return stop();
    app.try(async () => {
      await app.flush();
      const { name } = await api('POST', '/setups/rename', { account: A.id, from, to }), now = app.state, moved = x => (x === from ? name : x), only = s => (s.acc === A.id || s.acc === undefined ? { ...s, name: moved(s.name) } : s);
      const form = f => f && f.acc === A.id ? { ...f, setup: moved(f.setup), checks: Object.fromEntries(Object.entries(f.checks).map(([k, v]) => [k.startsWith(tickKey(from, '')) ? name + k.slice(from.length) : k, v])) } : f, setups = now.set.setups.map(only);
      app.base = { ...app.base, setups: app.base.setups.map(only) };
      app.setState({ ed: null, rs: name, saved: 'Saved', setup: now.fac !== A.id && setups.some(s => s.name === from) ? now.setup : moved(now.setup), f: form(now.f), draft: form(now.draft), trades: now.trades.map(t => (t.acc === A.id ? { ...t, setup: moved(t.setup) } : t)), set: { ...now.set, setups } });
    });
  };
  const save = ed && (ed.at === 'name' ? saveName : () => saveRule(ed.at));
  return {
    nameView: ed?.at !== 'name', nameEdit: ed?.at === 'name', nameStart: () => start('name', setup.name), nameSave: saveName, edStop: stop, edText: ed?.words, onEd: e => app.put('ed', { words: e.target.value }),
    edKey: e => { if (e.key === 'Enter') { e.preventDefault(); save(); } if (e.key === 'Escape') stop(); },
    who: S.user, logOut: e => app.open('out', {}, e), accN: A.name || 'No name', accBr: A.broker || 'No broker added', accB: A.balance ? 'Started with ' + (isFinite(start0) ? app.cs() + start0.toLocaleString('en-US', { maximumFractionDigits: 2 }) : A.balance) : 'No starting balance added',
    accSrc: photo(A), accIni: A.photo ? '' : initial(A.name), accPicA: `Change the picture of ${A.name || 'this account'}`, editAcc: e => openAccount(app, A, e), delAcc: e => app.open('accdel', { id: A.id }, e), oneAcc: one, delTip: one ? 'Keep at least one account' : 'Delete this account', manyAcc: !one,
    accL: set.accounts.map((a, i) => ({ n: a.name || 'No name', src: photo(a), ini: a.photo ? '' : initial(a.name), on: a === A, set: () => app.setState({ ac: i, ed: null, texts: { ...S.texts, rule: '', setup: '' } }) })), forAcc: one ? '' : 'for ' + (A.name || 'No name'),
    addAcc: e => openAccount(app, null, e),
    dCur: app.dd('cur', set.currency, Object.entries(CURRENCIES).map(([n, c]) => [n, n, c[0]]), currency => app.setSettings({ currency })),
    dMk: app.dd('mk', set.market, Object.entries(MARKETS).map(([n, m]) => [n, n, 'in ' + m.size.toLowerCase()]), market => app.setSettings({ market })), mkNote: MARKETS[set.market].note,
    light: theme === 'light', dark: theme === 'dark', setLight: () => app.setTheme('light'), setDark: () => app.setTheme('dark'),
    setupsL: mine.map(s => ({ t: s.name, on: s === setup, set: () => app.setState({ rs: s.name, ed: null }) })), rs: setup.name, canDrop: mine.length > 1,
    dropSetup: () => { stop(); const was = set.setups; setSetups(was.filter(s => s !== setup)); app.say(setup.name + ' removed from setups', () => { setSetups(was); app.setState({ rs: setup.name }); }); },
    newSetup: ed?.at === 'newsetup', newRule: ed?.at === 'newrule', openSetup: toggle('newsetup'), openRule: toggle('newrule'), addStop, ruleHint: 'New rule for ' + setup.name,
    noRules: !setup.rules.length, rulesL: setup.rules.map((t, i) => ({ t, k: i + 1, view: ed?.at !== i, open: ed?.at === i, edit: () => start(i, t), save: () => saveRule(i), ea: 'Edit rule: ' + t, a: 'Remove rule: ' + t, rm: () => { stop(); setRules(setup.rules.filter(x => x !== t)); } })),
    ...adder('rule', setup.rules, x => { if (has(setup.rules, x)) { app.say('This setup already has that rule.'); return false; } setRules([...setup.rules, x]); start('newrule', ''); }),
    ...adder('setup', mine, x => { if (has(mine.map(s => s.name), x)) return false; setSetups([...set.setups, { acc: A.id, name: x, rules: [] }]); app.setState({ rs: x }); start('newrule', ''); }),
    ...adder('reason', set.reasons, addTo('reasons')), ...adder('mistake', set.mistakes, addTo('mistakes')), reaL: chips('reasons'), tagL: chips('mistakes'),
  };
}
