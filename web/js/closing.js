import { amount, commaTip, number } from './markets.js';

export const WAYS = [['target', 'Take profit', 'up'], ['stop', 'Stop loss', 'down'], ['amount', 'Amount', ''], ['breakeven', 'Break even', '']];
export const wayName = result => WAYS.find(w => w[0] === result)?.[1] || 'Exit price';
const HINTS = {
  target: 'The exit price is your take profit.', stop: 'The exit price is your stop loss.',
  amount: 'Type what the trade paid you, with all costs in it. Or leave it empty and type the closing price, and it is worked out for you.',
  breakeven: 'Closed at about your entry. Left empty, the result is 0.',
};
const NEAR = .25, COSTS = .5;
const full = v => String(v ?? '').trim() !== '';

export function closing(c, t) {
  const typed = c.result === 'amount' || c.result === 'breakeven', byPrice = c.result === 'amount' && !full(c.amount) && full(c.exit), way = t.side === 'Buy' ? 1 : -1;
  const at = typed ? (full(c.exit) ? number(c.exit) : null) : t[c.result], fees = full(c.fees) ? number(c.fees) : 0, worked = (at - t.entry) * way * t.qty * t.mult - fees;
  const net = !c.result ? NaN : full(c.amount) && typed ? amount(c.amount) : c.result === 'breakeven' ? 0 : typed && !byPrice ? NaN : worked;
  const move = typed && at > 0 ? (at - t.entry) * way * t.qty * t.mult : 0, risk = Math.abs(t.entry - t.stop) * t.qty * t.mult, most = risk * NEAR + 1e-9;
  const clash = c.result === 'breakeven' ? (Math.abs(net) > most || Math.abs(move) > most ? 'That is too much for break even. Choose Amount instead.' : '')
    : c.result === 'amount' && !byPrice && net > 0 && move < 0 ? 'The closing price means a loss, but the amount is a profit. Type a minus sign for a loss.'
    : c.result === 'amount' && !byPrice && net < 0 && move > 0 && move - net > risk * COSTS + 1e-9 ? 'The closing price means a profit, but the amount is a loss. Remove the minus sign, or check the closing price.' : '';
  const problem = !c.result ? 'Choose how the trade closed.'
    : typed && full(c.exit) && !(at > 0) ? commaTip(c.exit) || 'Check the closing price.'
    : typed && full(c.amount) && !isFinite(net) ? 'Write the profit or loss as a number, such as -25.50.'
    : typed && !full(c.amount) && !byPrice && c.result === 'amount' ? 'Type the profit or loss, or the closing price.'
    : (!typed || byPrice) && !(fees >= 0) ? commaTip(c.fees) || 'Check the fees.' : clash;
  return { typed, byPrice, net, problem, clash };
}

export function closingPart(c, t, put, more) {
  const r = closing(c, t), type = k => e => put({ [k]: e.target.value });
  return {
    r, ways: WAYS.map(([k, name, tone]) => ({ t: name, tone, on: c.result === k, set: () => put({ result: k, ...(k === 'breakeven' && c.result !== k && { amount: '', exit: '' }) }) })),
    hint: HINTS[c.result] || more.hint, clash: r.clash, chosen: !!c.result, typed: r.typed, showFees: !!c.result && (!r.typed || r.byPrice),
    amount: c.amount, onAmount: type('amount'), exit: c.exit, onExit: type('exit'), fees: c.fees, onFees: type('fees'), amountTip: c.result === 'breakeven' ? '0' : '-25.50 for a loss',
    date: more.date, time: more.time, onTime: more.onTime, timeOk: more.timeOk,
  };
}
