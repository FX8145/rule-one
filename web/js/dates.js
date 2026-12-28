export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const two = n => String(n).padStart(2, '0');
const parse = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const iso = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

export const today = () => iso(new Date());
export const now = () => { const d = new Date(); return two(d.getHours()) + ':' + two(d.getMinutes()); };
export const real = day => /^\d{4}-\d\d-\d\d$/.test(day) && iso(parse(day)) === day;
export const later = (day, time) => day + time > today() + now();
export const add = (day, n) => { const d = parse(day); d.setDate(d.getDate() + n); return iso(d); };
export const weekday = day => parse(day).getDay();
export const weekend = day => [0, 6].includes(weekday(day));
export const monday = day => add(day, -((weekday(day) + 6) % 7));
export const num = day => +day.slice(8);
export const month = day => day.slice(0, 7);
export const addMonth = (m, n) => { const [y, k] = m.split('-').map(Number); return iso(new Date(y, k - 1 + n, 1, 12)).slice(0, 7); };
export const monthName = m => MONTHS[+m.slice(5, 7) - 1];
export const monthYear = m => monthName(m) + ' ' + m.slice(0, 4);

const year = day => (day.slice(0, 4) === today().slice(0, 4) ? '' : ' ' + day.slice(0, 4));
export const short = day => monthName(day).slice(0, 3) + ' ' + num(day) + (year(day) && ',' + year(day));
export const tick = day => num(day) + ' ' + monthName(day).slice(0, 3) + year(day);
export const long = day => DAYS[weekday(day)] + ' ' + num(day) + ' ' + monthName(day) + year(day);
export const full = day => num(day) + ' ' + monthYear(day);
export const range = (a, b) => (month(a) === month(b) ? num(a) + ' to ' + num(b) + ' ' + monthName(b) : num(a) + ' ' + monthName(a) + ' to ' + num(b) + ' ' + monthName(b)) + year(b);

export const clock = text => { const m = /^([01]?\d|2[0-3])[:.]?([0-5]\d)$/.exec(String(text).trim()); return m ? two(m[1]) + ':' + m[2] : ''; };

export function held(fromDay, from, toDay, to) {
  const at = (d, t) => { const x = parse(d), [h, m] = t.split(':'); x.setHours(+h, +m, 0, 0); return x; };
  const min = Math.round((at(toDay, to) - at(fromDay, from)) / 60000);
  return min < 60 ? min + ' min' : min < 1440 ? Math.floor(min / 60) + ' h ' + two(min % 60) + ' min' : Math.round(min / 1440) + (Math.round(min / 1440) === 1 ? ' day' : ' days');
}
