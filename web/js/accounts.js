import { api, tradeForm } from './api.js';
import { openPassword } from './password.js';
import { plural } from './stats.js';

const SIDE = 512;

export const photo = a => (a.photo ? `/api/accounts/${a.id}/photo?v=${a.photo}` : '');
export const setupsOf = (set, acc) => set.setups.filter(s => s.acc === acc || s.acc === undefined);
export const initial = name => [...(name || '').trim()][0]?.toUpperCase() || '?';

export const openAccount = (app, a, e) => app.open('acc', {}, e, {
  acx: { id: a?.id, name: a?.name || '', broker: a?.broker || '', balance: a?.balance || '', src: a ? photo(a) : '', blob: null, gone: false, loading: false, msg: '' },
});

async function drawSvg(file) {
  const img = new Image(), url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE }), k = SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1), w = (img.naturalWidth || 1) * k, h = (img.naturalHeight || 1) * k;
    c.getContext('2d').drawImage(img, (SIDE - w) / 2, (SIDE - h) / 2, w, h);
    return await new Promise(done => c.toBlob(done, 'image/png'));
  } catch { throw new Error('The journal cannot open that picture. Save it as JPG or PNG, then try again.'); } finally { URL.revokeObjectURL(url); }
}

export function accountPopup(app, S) {
  const x = S.acx, put = change => app.put('acx', { msg: '', ...change }), typed = k => e => put({ [k]: e.target.value });
  const use = async file => {
    if (!file || x.loading || S.busy) return;
    const turn = (app.photoTurn = {}), here = () => app.photoTurn === turn && app.state.pop === 'acc';
    put({ loading: true });
    try {
      const ready = file.type === 'image/svg+xml' || /\.svg$/i.test(file.name || '') ? await drawSvg(file) : file;
      const { image } = await api('POST', '/accounts/preview', tradeForm({}, { photo: ready }));
      const blob = new Blob([Uint8Array.from(atob(image), c => c.charCodeAt(0))], { type: 'image/webp' });
      if (here()) put({ loading: false, blob, gone: false, src: 'data:image/webp;base64,' + image });
    } catch (e) {
      if (e.login) return app.oops(e);
      if (here()) { put({ loading: false, msg: e.message }); app.shake(); }
    }
  };
  app.pastePicture = use;
  const save = async () => {
    if (S.busy || x.loading) return;
    if (!x.name.trim()) return app.shake({ acx: { ...x, msg: 'Write a name for the account.' } });
    app.setState({ busy: true });
    try {
      await app.flush();
      const like = app.state.set.accounts[S.ac] || app.state.set.accounts[0];
      const { setups = [], ...a } = await api(x.id ? 'PUT' : 'POST', '/accounts' + (x.id ? '/' + x.id : ''), tradeForm({ name: x.name, broker: x.broker, balance: x.balance, noPhoto: x.gone, ...(!x.id && { like: like.id }) }, { photo: x.blob }));
      const was = app.state.set.accounts, accounts = x.id ? was.map(y => (y.id === a.id ? a : y)) : [...was, a];
      app.base = { ...app.base, setups: [...app.base.setups, ...setups] };
      app.put('set', { accounts, setups: [...app.state.set.setups, ...setups] });
      app.setState({ busy: false, ed: null, ac: accounts.findIndex(y => y.id === a.id) });
      app.shut(() => app.say(x.id ? `${a.name} saved` : `${a.name} added with the setups of ${like.name}`));
    } catch (e) {
      app.setState({ busy: false });
      if (e.login) return app.oops(e);
      app.shake({ acx: { ...app.state.acx, msg: e.message } });
    }
  };
  return {
    axTitle: x.id ? 'Edit account' : 'Add account', axBtn: x.id ? 'Save' : 'Add account', axSrc: x.src, axIni: x.src ? '' : initial(x.name), axHas: !!x.src, axPick: x.loading ? 'Opening your picture…' : x.src ? 'Change picture' : 'Choose picture',
    axName: x.name, onAxName: typed('name'), axBroker: x.broker, onAxBroker: typed('broker'), axBal: x.balance, onAxBal: typed('balance'), axMsg: x.msg, axBusy: S.busy || x.loading,
    onAxFile: e => { use(e.target.files[0]); e.target.value = ''; }, axOver: e => e.preventDefault(), axDrop: e => { e.preventDefault(); use(e.dataTransfer.files[0]); }, axClear: () => put({ src: '', blob: null, gone: true }),
    axOld: !!x.id, axForgot: e => openPassword(app, e), axSave: save, axKey: e => { if (e.key === 'Enter') { e.preventDefault(); save(); } },
  };
}

export function accountDelete(app, S, d) {
  const all = S.set.accounts, a = all.find(x => x.id === d.id), others = all.filter(x => x !== a);
  if (!a || !others.length) return {};
  const n = S.trades.filter(t => t.acc === a.id).length, to = others.find(x => x.id === d.to) || others[0];
  return {
    adName: a.name, adSrc: photo(a), adIni: a.photo ? '' : initial(a.name), adBusy: S.busy, adMany: n > 0, adNone: !n,
    adText: `${plural(n, 'trade')} in this account will be kept. Move ${n === 1 ? 'it' : 'them'} to:`,
    adTo: others.map(x => ({ n: x.name || 'No name', on: x === to, set: () => app.setState({ pd: { ...d, to: x.id } }) })),
    adGo: async () => {
      if (S.busy) return;
      app.setState({ busy: true });
      try {
        await app.flush();
        await api('DELETE', `/accounts/${a.id}?to=${to.id}`);
        const now = app.state, move = x => (x && x.acc === a.id ? { ...x, acc: to.id } : x), accounts = now.set.accounts.filter(x => x.id !== a.id), rest = list => list.filter(s => s.acc !== a.id);
        app.base = { ...app.base, setups: rest(app.base.setups) };
        app.put('set', { accounts, setups: rest(now.set.setups) });
        app.setState({ busy: false, trades: now.trades.map(move), f: move(now.f), draft: move(now.draft), fac: now.fac === a.id ? 'All' : now.fac, ac: accounts.findIndex(x => x.id === to.id) });
        app.shut(() => app.say(`${a.name} deleted` + (n ? `. ${plural(n, 'trade')} moved to ${to.name}.` : '')));
      } catch (e) {
        app.setState({ busy: false });
        if (e.login) return app.oops(e);
        app.shut(() => app.say(e.message));
      }
    },
  };
}
