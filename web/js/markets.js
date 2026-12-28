export const MARKETS = {
  Shares: { size: 'Shares', name: 'Symbol', note: 'Add trade asks how many shares you bought.' },
  Futures: { size: 'Contracts', name: 'Contract', note: 'Add trade also asks what one point is worth, so your profit is right.' },
  Forex: { size: 'Lots', name: 'Pair', note: 'Add trade asks for lots. One lot is 100,000.' },
  Options: { size: 'Contracts', name: 'Contract', note: 'Add trade asks for contracts, and how many shares are in one.' },
  Crypto: { size: 'Coins', name: 'Coin', note: 'Add trade asks for coins. Parts are fine, such as 0.25.' },
};
export const CURRENCIES = { 'US dollar': ['$', 'USD'], Euro: ['€', 'EUR'], 'Indian rupee': ['₹', 'INR'], 'British pound': ['£', 'GBP'] };
const LOTS = { XAU: 100, XAG: 5000 };

const GROUPS = /^[+-]?\d{1,3}(,\d{2,3})*,\d{3}(\.\d*)?$/, tight = text => String(text ?? '').replace(/\s/g, ''), commas = t => t.split(',').length - 1;
const value = t => (t === '' ? NaN : Number(t.replaceAll(',', '')));
export function commaTip(text) {
  const t = tight(text), dot = t.includes('.'), one = commas(t) === 1;
  if (!commas(t)) return '';
  if (!GROUPS.test(t)) return one && !dot ? `Write ${t.replace(',', '.')} with a dot, not a comma.` : `Write ${t} with only one dot and no commas.`;
  return one && !dot ? `${t} can mean two numbers. Write ${t.replace(',', '')} or ${t.replace(',', '.')}.` : '';
}
export const number = text => (commaTip(text) ? NaN : value(tight(text)));
export const amount = text => { const t = tight(text); return commas(t) && !GROUPS.test(t) ? NaN : value(t); };

export const COMMON = {
  Shares: [], Options: [], Crypto: [['BTC', 'Bitcoin'], ['ETH', 'Ether'], ['SOL', 'Solana']],
  Futures: [['USTEC', 'US TEC 100', '1'], ['US500', 'US 500', '1'], ['US30', 'US 30', '1'], ['XAUUSD', 'Gold', '100'],
    ['NQ', 'Nasdaq 100', '20'], ['MNQ', 'Micro Nasdaq 100', '2'], ['ES', 'S&P 500', '50'], ['MES', 'Micro S&P 500', '5'], ['YM', 'Dow', '5'], ['MYM', 'Micro Dow', '0.5'], ['RTY', 'Russell 2000', '50'], ['M2K', 'Micro Russell', '5'],
    ['GC', 'Gold future', '100'], ['MGC', 'Micro gold', '10'], ['CL', 'Crude oil', '1000'], ['MCL', 'Micro crude oil', '100']],
  Forex: [['EURUSD', 'Euro'], ['GBPUSD', 'Pound'], ['USDJPY', 'Yen'], ['AUDUSD', 'Australian dollar'], ['USDCAD', 'Canadian dollar'], ['USDCHF', 'Swiss franc'], ['NZDUSD', 'New Zealand dollar'], ['XAUUSD', 'Gold'], ['XAGUSD', 'Silver']],
};

export function unitQuestion(market, symbol, currency, entry, trades) {
  const sym = symbol.trim().toUpperCase(), [sign, code] = CURRENCIES[currency], letters = sym.replace(/[^A-Z]/g, '');
  const last = () => trades.findLast(t => t.sym === sym && t.market === market)?.unit || '';
  const usual = () => (code === 'USD' && COMMON[market].find(c => c[0] === sym)?.[2]) || '';
  if (market === 'Futures') return { label: 'One point is worth, in ' + sign, known: last() || usual() };
  if (market === 'Options') return { label: 'Shares in one contract', known: last() || '100' };
  if (market === 'Forex' && letters.length >= 6 && letters.slice(3, 6) !== code) {
    const e = number(entry);
    return { label: `One ${letters.slice(3, 6)} is worth, in ${sign}`, known: letters.slice(0, 3) === code && e > 0 ? String(+(1 / e).toPrecision(6)) : '' };
  }
  return null;
}

export const multiplier = (market, symbol, unit) =>
  market === 'Futures' || market === 'Options' ? number(unit) : market === 'Forex' ? (LOTS[symbol.trim().toUpperCase().slice(0, 3)] || 100000) * (unit === '' ? 1 : number(unit)) : 1;
