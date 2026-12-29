// The free email list. Addresses are the storage keys, so the whole list can be read without opening each entry:
// "on/<address>" gets email, "off/<address>" asked to stop, "day/<date>/<address>" counts signups for the daily limit.
import { clean, json, keyProblem } from './bar.mjs';

const MAX_PER_DAY = 500;
const code = (email) => Buffer.from(email).toString('base64url');
const uncode = (key) => Buffer.from(key.split('/').at(-1), 'base64url').toString();
// Starts with a letter or number, so an address can't act as a formula when the list opens in a spreadsheet.
const isEmail = (email) => email.length <= 254 && /^[a-z0-9][a-z0-9._%+'-]{0,63}@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email) && !email.includes('..');
const addresses = async (store, prefix) => (await store.list({ prefix })).blobs.map(({ key }) => uncode(key)).sort();

// Always gives the same answer whether or not the address was on the list, so nobody can look people up.
export async function subscribe(store, req, adminKey) {
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  if (keyProblem(adminKey)) return json({ error: 'Signups are closed for now.' }, 403);
  if (Number(req.headers.get('content-length')) > 5000) return json({ error: 'That was too long.' }, 413);
  const input = await req.formData().catch(() => null);
  if (!input) return json({ error: "That didn't come through. Try again." }, 400);
  // Hidden field people never see. Bots fill it in, so pretend it worked.
  if (input.get('website')) return json({ ok: true });

  const email = clean(input.get('email'), 300).toLowerCase();
  if (!isEmail(email)) return json({ error: "That email address doesn't look right. Check it and try again." }, 400);
  const id = code(email);
  const date = new Date().toISOString();
  if (input.get('action') === 'leave') {
    if (await store.get(`on/${id}`, { type: 'json' })) {
      await store.setJSON(`off/${id}`, { date });
      await store.delete(`on/${id}`);
    }
    return json({ ok: true });
  }
  if (await store.get(`on/${id}`, { type: 'json' })) return json({ ok: true });
  const today = `day/${date.slice(0, 10)}/`;
  if ((await store.list({ prefix: today })).blobs.length >= MAX_PER_DAY) return json({ error: 'Too many signups today. Try again tomorrow.' }, 503);
  await store.setJSON(`${today}${id}`, {});
  await store.setJSON(`on/${id}`, { date });
  await store.delete(`off/${id}`);
  return json({ ok: true });
}

export async function readSubscribers(store, req, adminKey) {
  const problem = keyProblem(adminKey, req);
  if (problem) return problem;
  if (req.method !== 'GET') return json({ error: 'Not found.' }, 404);
  const list = new URL(req.url).searchParams.get('list');
  if (list === 'on' || list === 'off') {
    return new Response(['email', ...await addresses(store, `${list}/`)].join('\n') + '\n', {
      headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }
  const [on, off] = await Promise.all(['on/', 'off/'].map((prefix) => addresses(store, prefix)));
  return json({ on: on.length, off: off.length });
}
