import { api } from './api.js';
import { formatCode, newPassword, strength } from './pages/auth.js';

export async function openPassword(app, e) {
  const { user } = app.state, start = { code: '', pass: '', pass2: '', see: false, hint: '', msg: '' };
  app.open('pass', {}, e, { pw: start });
  app.try(async () => { const { hint } = await api('POST', '/forgot/hint', { username: user }); app.put('pw', { hint }); });
}

export function passwordPopup(app, S) {
  const x = S.pw, put = change => app.put('pw', { msg: '', ...change }), typed = k => e => put({ [k]: e.target.value }), no = msg => app.shake({ busy: false, pw: { ...app.state.pw, msg } });
  const sc = strength(x.pass), color = ['var(--down)', 'var(--down)', '#c98a2b', 'var(--up)', 'var(--up)'][sc];
  const save = async () => {
    if (S.busy) return;
    const wrong = !x.code ? 'Type your recovery code.' : newPassword(x.pass, x.pass2);
    if (wrong) return no(wrong);
    app.setState({ busy: true });
    let changed = false;
    try {
      await app.flush();
      await api('POST', '/forgot/reset', { username: S.user, code: x.code, password: x.pass });
      changed = true;
      await api('POST', '/login', { username: S.user, password: x.pass, keep: true });
      app.setState({ busy: false, pw: {} });
      await app.showCode();
    } catch (e) {
      if (changed) { app.setState({ busy: false, pw: {} }); return app.oops({ login: true }); }
      no(e.status === 429 ? `Too many wrong tries. Try again in ${e.wait} seconds.` : e.message);
    }
  };
  return {
    pwBack: e => app.open('acc', {}, e),
    pwHint: x.hint, pwHasHint: !!x.hint, pwCode: x.code, onPwCode: e => { put({ code: formatCode(e.target.value) }); }, pwPass: x.pass, onPwPass: typed('pass'), pwPass2: x.pass2, onPwPass2: typed('pass2'), pwSame: !!x.pass && x.pass === x.pass2,
    pwType: x.see ? 'text' : 'password', pwSee: x.see, pwEye: x.see ? 'Hide password' : 'Show password', pwFlip: () => put({ see: !x.see }), pwBars: [1, 2, 3, 4].map(i => ({ on: sc >= i ? 1 : 0, c: color })), pwStr: ['', 'Weak', 'Okay', 'Good', 'Strong'][sc],
    pwMsg: x.msg, pwBusy: S.busy, pwSave: save, pwKey: e => { if (e.key === 'Enter') { e.preventDefault(); save(); } },
  };
}
