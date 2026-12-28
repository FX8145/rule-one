export const CLOSED = 'Rule One is offline. Try again in a moment.';
export const link = { lost: null };

export class ApiError extends Error {
  constructor(message, status, info = {}) { super(message); this.status = status; Object.assign(this, info); }
}

export async function api(method, path, body, more = {}) {
  const form = body instanceof FormData, headers = { 'X-Journal': '1' };
  if (body && !form) headers['Content-Type'] = 'application/json';
  let res, data;
  try {
    res = await fetch('/api' + path, { method, headers, body: form ? body : body && JSON.stringify(body), ...more });
  } catch {
    link.lost?.();
    throw new ApiError(CLOSED, 0);
  }
  try { data = await res.json(); } catch { data = {}; }
  if (!res.ok) throw new ApiError(data.error || 'Something went wrong. Try again.', res.status, data);
  return data;
}

export function tradeForm(data, files = {}) {
  const f = new FormData();
  f.append('data', JSON.stringify(data));
  for (const [kind, file] of Object.entries(files)) if (file) f.append(kind, file, file.name || kind + '.png');
  return f;
}
