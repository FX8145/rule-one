import * as D from '../web/js/dates.js';

const DAYS_BACK = 62;
const PRICES = { AAPL: 210, NVDA: 165, AMD: 150, MSFT: 430, TSLA: 280 };
const ACCOUNT = 1;

const SETUPS = [
  { acc: ACCOUNT, name: 'Breakout', rules: ['Tight range for at least 20 minutes', 'Volume above average on the break', 'Enter on the close above the level', 'Stop under the base'] },
  { acc: ACCOUNT, name: 'Pullback', rules: ['Clear trend on the 15 minute chart', 'Back to the average or a broken level', 'Sellers slowed before entry', 'Stop under the pullback low'] },
  { acc: ACCOUNT, name: 'Resistance', rules: ['Level touched at least twice', 'Rejection candle closed', 'Index not breaking out', 'Stop above the wick'] },
  { acc: ACCOUNT, name: 'Opening range', rules: ['Wait for the first 15 minutes', 'Range smaller than usual', 'Enter on the break, not before', 'No second try after a loss'] },
];

const STORY = {
  Breakout: {
    odds: .46, tags: ['Breakout', 'Volume'], wrong: 'A close back inside the range.',
    why: ['Tight range under the morning high, then a close above it with volume.', 'Third push at the same level, and the pullbacks kept getting smaller.', 'Quiet for half an hour, then the biggest volume of the morning on the break.'],
  },
  Pullback: {
    odds: .45, tags: ['Pullback', 'Trend'], wrong: 'A lower low on the 15 minute chart.',
    why: ['Clear uptrend, back to a broken level, and sellers slowed down.', 'First pullback after a strong open, held above the average.', 'Old high became support, and two candles in a row closed off the low.'],
  },
  Resistance: {
    odds: .28, tags: ['Resistance'], wrong: 'A close above the wick.',
    why: ['Third touch of the same level and a clear rejection candle.', 'Long wick into the high of the day while the index was falling.'],
  },
  'Opening range': {
    odds: .4, tags: ['Breakout', 'Trend'], wrong: 'Price returning to the middle of the range.',
    why: ['Small first range, entered on the break and not before.', 'Gap held for 15 minutes, then the high of the first range broke.'],
  },
};

const LESSONS = {
  kept: ['Good patience. Do the same again.', 'The plan was clear, so holding was easy.', 'The loss was planned. Nothing to change.', ''],
  broke: ['Wait for the close before entering.', 'I was afraid to miss it. There is always another one.', 'Leave the stop where the plan put it.'],
};

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const two = n => String(n).padStart(2, '0');
const cents = n => Math.round(n * 100) / 100;

function tradingDays() {
  const out = [];
  for (let d = D.add(D.today(), -1); out.length < DAYS_BACK; d = D.add(d, -1)) if (!D.weekend(d) && !/-(12-25|01-01|07-04)$/.test(d)) out.push(d);
  return out;
}

function sampleTrade(day, second, rnd) {
  const pick = list => list[Math.floor(rnd() * list.length)], between = (a, b) => a + rnd() * (b - a);
  const p = rnd(), setup = SETUPS[p < .36 ? 0 : p < .64 ? 1 : p < .78 ? 2 : 3], story = STORY[setup.name], buy = setup.name !== 'Resistance', way = buy ? 1 : -1;
  const sym = pick(Object.keys(PRICES)), entry = cents(PRICES[sym] * between(.97, 1.03)), gap = cents(entry * between(.004, .007)), qty = Math.max(5, Math.round(120 / gap / 5) * 5);
  const won = rnd() < story.odds, broke = rnd() < (won ? .12 : .42), sure = rnd(), result = won ? (sure < .6 ? 'target' : '') : sure < .7 ? 'stop' : '';
  const stop = cents(entry - gap * way), target = cents(entry + 2 * gap * way), exit = result === 'target' ? target : result === 'stop' ? stop : cents(entry + (won ? between(.7, 1.6) : -between(.3, .85)) * gap * way);
  const from = second ? 660 + Math.floor(rnd() * 150) : 577 + Math.floor(rnd() * 70), to = from + 18 + Math.floor(rnd() * 95), at = m => `${two(Math.floor(m / 60))}:${two(m % 60)}`;
  const missed = broke ? Math.floor(rnd() * setup.rules.length) : -1, net = cents((exit - entry) * way * qty - 2), risk = cents(gap * qty);
  return {
    acc: ACCOUNT, status: 'closed', market: 'Shares', unit: '1', mult: 1, sym, side: buy ? 'Buy' : 'Sell', qty: String(qty), entry: entry.toFixed(2), stop: stop.toFixed(2), target: target.toFixed(2),
    date: day, inDate: day, t: at(from), setup: setup.name, why: pick(story.why), wrong: story.wrong, conf: pick([2, 3, 3, 4, 4, 5]), tf: '5 minutes', lesson: pick(broke ? LESSONS.broke : LESSONS.kept), emo: pick(broke ? [3, 4, 4, 5] : [1, 2, 2, 3]),
    tags: [...story.tags], mis: broke ? [pick(won ? ['Early exit', 'Chased entry'] : ['Chased entry', 'Moved stop', 'Revenge trade', 'Too large'])] : [], rules: setup.rules.map((t, i) => ({ t, ok: i !== missed })),
    risk, result, exit: exit.toFixed(2), exitT: at(to), fees: '2', net, r: net / risk, xwhy: result === 'target' ? 'Reached the target.' : result === 'stop' ? 'Stopped out.' : 'Momentum faded.', closedAt: 0,
  };
}

export function sample() {
  const trades = [], days = tradingDays();
  days.forEach((day, i) => {
    const rnd = random(4100 + i * 97);
    if (i && rnd() < .2) return;
    trades.push(sampleTrade(day, false, rnd));
    if (rnd() < .3) trades.push(sampleTrade(day, true, rnd));
  });
  trades.reverse().forEach((t, i) => { t.id = i + 1; t.charts = { before: `${t.id}-before`, after: `${t.id}-after` }; });
  const last = days[0], week = D.monday(last);
  return {
    trades,
    days: {
      [last]: { bias: 'Bullish', levels: 'NVDA 166.40, AAPL 211.00', news: 'None that matters today', max: '', well: 'Waited for the close above the level.', wrong: 'Looked at the profit more than at the chart.', next: 'Write the reason before pressing buy.' },
      [days[1]]: { bias: 'Neutral', levels: 'TSLA 282.00', news: 'Inflation numbers in the morning', max: '', well: 'Stayed out during the news.', wrong: 'Moved too fast after it.', next: 'Wait 15 minutes after news.' },
    },
    weeks: {
      [week]: { rule: 'No entry before the candle closes', a: true, b: true, c: false },
      [D.add(week, -7)]: { rule: 'One setup at a time', a: true, b: true, c: true },
    },
    settings: {
      currency: 'US dollar', market: 'Shares', accounts: [{ id: ACCOUNT, name: 'Demo account', broker: 'Example broker', balance: '25000', photo: '' }], setups: SETUPS.map(s => ({ ...s, rules: [...s.rules] })),
      reasons: ['Breakout', 'Pullback', 'Support', 'Resistance', 'Trend', 'Volume', 'News'], mistakes: ['Moved stop', 'Revenge trade', 'Chased entry', 'Early exit', 'Too large'],
    },
  };
}

const BEFORE = 46, DURING = 20, LATER = 6, WIDTH = 1280, HEIGHT = 720;

export function drawChart(t, kind) {
  const rnd = random(t.id * 7919 + 13), noise = () => rnd() + rnd() + rnd() - 1.5, entry = +t.entry, stop = +t.stop, target = +t.target, exit = +(t.exit || t.entry), gap = Math.abs(entry - stop), way = t.side === 'Buy' ? 1 : -1, come = t.setup === 'Resistance' ? -way : way;
  const closes = [entry - come * gap * (2.2 + rnd())], top = entry - come * gap * .1;
  for (let i = 1; i < BEFORE; i++) {
    const p = i / (BEFORE - 1), goal = i < 28 ? closes[0] + (top - closes[0]) * (i / 28) : top - come * gap * .35 * Math.sin((p - .6) * 8);
    closes.push(i === BEFORE - 1 ? entry : goal + noise() * gap * .28);
  }
  if (kind !== 'before') {
    const low = Math.min(stop, target) + gap * .08, high = Math.max(stop, target) - gap * .08;
    for (let i = 1; i <= DURING; i++) closes.push(i === DURING ? exit : Math.max(low, Math.min(high, entry + (exit - entry) * (i / DURING) ** 1.3 + noise() * gap * .3)));
    for (let i = 1; i <= LATER; i++) closes.push(exit + noise() * gap * .25 + (exit - entry) * .04 * i);
  }
  const candles = closes.map((close, i) => { const open = i ? closes[i - 1] : close - way * gap * .1; return [open, Math.max(open, close) + rnd() * gap * .16, Math.min(open, close) - rnd() * gap * .16, close]; });
  const lines = [[target, 'Target', '#08694a'], [entry, 'Entry', '#181817'], [stop, 'Stop', '#b02a20']], all = [...candles.flat(), stop, target], lo = Math.min(...all) - gap * .3, hi = Math.max(...all) + gap * .3;
  const y = v => (30 + ((hi - v) / (hi - lo)) * (HEIGHT - 60)).toFixed(1), step = 14.6, x = i => 24 + i * step, mark = (i, v, name, up) => `<g font-size="22" font-weight="600" fill="#181817"><path d="M${x(i) + 5} ${+y(v) + (up ? 12 : -12)}l-9 ${up ? 15 : -15}h18z"/><text x="${x(i) + 5}" y="${+y(v) + (up ? 50 : -34)}" text-anchor="middle">${name}</text></g>`;
  const grid = [1, 2, 3, 4, 5].map(i => `<path d="M0 ${i * 120}H${WIDTH}" stroke="#ececea"/>`).join('');
  const bodies = candles.map(([open, high, low, close], i) => { const a = +y(Math.max(open, close)), b = +y(Math.min(open, close)), color = close >= open ? '#0f7f5b' : '#c23a2e'; return `<path d="M${x(i) + 5} ${y(high)}V${y(low)}" stroke="${color}" stroke-width="2"/><rect x="${x(i)}" y="${a}" width="10" height="${Math.max(2, b - a).toFixed(1)}" fill="${color}"/>`; }).join('');
  const levels = lines.map(([v, name, color]) => `<path d="M${x(BEFORE - 1)} ${y(v)}H1110" stroke="${color}" stroke-width="2" stroke-dasharray="9 7"/><text x="1120" y="${+y(v) + 7}" font-size="21" fill="${color}">${name} ${v.toFixed(2)}</text>`).join('');
  const marks = mark(BEFORE - 1, candles[BEFORE - 1][way > 0 ? 2 : 1], t.side, way > 0) + (kind === 'before' ? '' : mark(BEFORE + DURING - 1, candles[BEFORE + DURING - 1][way > 0 ? 1 : 2], 'Exit', way < 0));
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Segoe UI, Arial, sans-serif"><rect width="100%" height="100%" fill="#fdfdfc"/>${grid}${bodies}${levels}${kind === 'before' ? '' : marks}<text x="24" y="44" font-size="26" font-weight="600" fill="#52524f">${t.sym}, 5 minutes</text></svg>`)}`;
}
