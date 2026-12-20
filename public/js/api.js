export async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  let payload;
  try { payload = await response.json(); } catch { payload = {}; }
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `Request failed (${response.status}).`);
    error.code = payload?.error?.code;
    error.fields = payload?.error?.fields;
    error.status = response.status;
    throw error;
  }
  return payload;
}

export const get = (path) => request(path);
export const post = (path, body = {}) => request(path, { method: 'POST', body: JSON.stringify(body) });
export const remove = (path, body = {}) => request(path, { method: 'DELETE', body: JSON.stringify(body) });
