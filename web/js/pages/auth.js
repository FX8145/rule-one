import { api } from '../api.js';

export const blankAuth = () => ({ am: 'in', fs: 1, user: '', pass: '', pass2: '', hint: '', see: false, keep: true, msg: '', st: '', hello: '', out: false, code: '', hintText: '', theCode: '', cdSaved: false, cdDone: false, lockEnd: 0 });

const wait = ms => new Promise(r => setTimeout(r, ms));
export const strength = p => (p ? Math.max(1, (p.length >= 8) + (p.length >= 12) + (/[a-z]/.test(p) && /[A-Z]/.test(p)) + (/\d/.test(p) || /[^\w\s]/.test(p))) : 0);

export const formatCode = text => (text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12).match(/.{1,4}/g) || []).join('-');
export const newPassword = (pass, again) => (!pass ? 'Type your password.' : pass.length < 8 ? 'Use at least 8 characters.' : pass !== again ? 'The two passwords are not the same.' : '');

export default function auth(app, b, S) {
  const a = S.a, up = a.am === 'up', fo = a.am === 'fo', two = fo && a.fs === 2, put = x => app.put('a', x), typed = k => e => put({ [k]: e.target.value, msg: '' });
  const no = (msg, x = {}) => { app.shake(); put({ msg, st: '', ...x }); }, view = (am, x = {}) => put({ am, msg: '', pass: '', pass2: '', code: '', fs: 1, ...x });

  const send = async (path, data) => { put({ st: 'busy', msg: '' }); const [got] = await Promise.all([api('POST', path, data), wait(app.calm() ? 0 : 600)]); return got; };
  const failed = e => {
    if (e.status !== 429) return no(e.message);
    put({ st: '', msg: '', pass: '', lockEnd: Date.now() + e.wait * 1000 });
    app.open('tries');
  };

  app.welcome = async () => {
    const { user, am } = app.state.a, name = am === 'up' ? 'Welcome, ' : 'Welcome back, ';
    put({ st: 'ok', hello: name + user.trim() });
    await wait(app.calm() ? 0 : 1000);
    put({ out: true });
    await wait(app.calm() ? 0 : 480);
    try { await app.enter(); } catch (e) { put({ out: false }); no(e.message); }
  };
  app.forgot = async () => {
    try {
      const got = await api('POST', '/forgot/hint', { username: app.state.a.user.trim() });
      view('fo', { user: got.username, hintText: got.hint });
    } catch (e) { no(e.message); }
  };

  const go = async () => {
    if (a.st) return;
    const username = a.user.trim(), code = a.code, password = a.pass;
    try {
      if (fo && !two) {
        if (!code) return no('Type your recovery code.');
        await send('/forgot/check', { username, code });
        return put({ st: '', fs: 2, pass: '', pass2: '' });
      }
      if (!fo && !username) return no('Type your username.');
      if (two || up) { const m = newPassword(a.pass, a.pass2); if (m) return no(m); }
      if (two) {
        await send('/forgot/reset', { username, code, password });
        put({ st: 'ok', hello: 'Password changed' });
        await wait(app.calm() ? 0 : 1500);
        return view('in', { st: '' });
      }
      if (up) {
        const got = await send('/signup', { username, password, hint: a.hint });
        put({ theCode: got.code });
        return app.open('code');
      }
      if (!password) return no('Type your password.');
      const got = await send('/login', { username, password, keep: a.keep });
      if (got.needCode) return await app.showCode();
      await app.welcome();
    } catch (e) { failed(e); }
  };

  const sc = strength(a.pass), color = ['var(--ierr)', 'var(--ierr)', '#c98a2b', 'var(--iok)', 'var(--iok)'][sc], width = up ? '700px' : '440px', dark = app.theme() === 'dark';
  return {
    aDark: dark, aThT: dark ? 'Switch to light' : 'Switch to dark', aRv: app.reveal || 'none', aFlipTh: () => { app.reveal = dark ? 'light' : 'dark'; app.setTheme(app.reveal); },
    aIn: a.am === 'in', aUp: up, aFo: fo, aMain: !fo, foOne: fo && !two, foTwo: two, foTitle: two ? 'Choose a new password' : 'Forgot your password?', foStep: `Step ${a.fs} of 2`, aPill: up ? '50%' : '4px',
    toIn: () => view('in'), toUp: () => view('up'), toFo: () => app.forgot(),
    aCode: a.code, onACode: e => put({ code: formatCode(e.target.value), msg: '' }),
    aUser: a.user, onAUser: typed('user'), aPass: a.pass, onAPass: typed('pass'), aPass2: a.pass2, onAPass2: typed('pass2'), aHint: a.hint, onAHint: typed('hint'), aHintText: a.hintText || 'You did not save a hint.',
    aType: a.see ? 'text' : 'password', aSee: a.see, aEye: a.see ? 'Hide password' : 'Show password', flipSee: () => put({ see: !a.see }), aKeep: a.keep, flipKeep: () => put({ keep: !a.keep }),
    aBars: [1, 2, 3, 4].map(i => ({ on: sc >= i ? 1 : 0, c: color })), aStr: ['', 'Weak', 'Okay', 'Good', 'Strong'][sc], aSame: !!a.pass && a.pass === a.pass2, aMsg: a.msg,
    aSt: a.st || 'idle', aInW: width, aW: a.st === 'busy' ? '64px' : a.st === 'ok' ? Math.min(520, 116 + a.hello.length * 9.8) + 'px' : width, aHello: a.hello, aLoad: a.st === 'busy', aOk: a.st === 'ok', aOut: a.out,
    aBtn: two ? 'Save new password' : fo ? 'Check code' : up ? 'Create account' : 'Log in', aGo: go, aKey: e => { if (e.key === 'Enter') { e.preventDefault(); go(); } },
  };
}
