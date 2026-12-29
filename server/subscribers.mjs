// The free email list. Addresses are the storage keys, so the whole list can be read without opening each entry:
// "on/<address>" gets email, "off/<address>" asked to stop, "day/<date>/<address>" counts signups for the daily limit,
// "hello/<address>" already had the welcome email.
import { clean, json, keyProblem } from './bar.mjs';

const MAX_PER_DAY = 500;
const MAX_WELCOMES_PER_DAY = 50;
export const code = (email) => Buffer.from(email).toString('base64url');
const uncode = (key) => Buffer.from(key.split('/').at(-1), 'base64url').toString();
// Starts with a letter or number, so an address can't act as a formula when the list opens in a spreadsheet.
export const isEmail = (email) => email.length <= 254 && /^[a-z0-9][a-z0-9._%+'-]{0,63}@([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(email) && !email.includes('..');
export const addresses = async (store, prefix) => (await store.list({ prefix })).blobs.map(({ key }) => uncode(key)).sort();

async function leave(store, email) {
  const id = code(email);
  if (!await store.get(`on/${id}`, { type: 'json' })) return;
  await store.setJSON(`off/${id}`, { date: new Date().toISOString() });
  await store.delete(`on/${id}`);
}

// The unsubscribe link in each newsletter. Opening it only asks, because mail scanners open every link.
// The button here, and the one Gmail and others show, send a POST.
export async function unsubscribe(store, req) {
  const email = uncode(new URL(req.url).searchParams.get('e') ?? '');
  const show = (title, text, status = 200) => new Response(`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><link rel="stylesheet" href="/styles.css"></head>
<body><main class="band"><h1 class="page-title">${title}</h1>${text}<p><a href="/">Back to Tastefully Inappropriate</a></p></main></body></html>`, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });
  if (!isEmail(email)) return show('That link is broken', '<p><a href="/subscribe.html#leave">Take yourself off the list here instead.</a></p>', 400);
  if (req.method === 'GET') return show('Leaving already?', '<p>No hard feelings. One click and the emails stop.</p><form method="post"><button type="submit">Unsubscribe</button></form>');
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  await leave(store, email);
  return show("You're off the list", "<p>No more emails from us. We'll miss you, quietly.</p>");
}

// Always gives the same answer whether or not the address was on the list, so nobody can look people up.
// welcome, if given, is called with the address of someone new.
export async function subscribe(store, req, adminKey, welcome) {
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
    await leave(store, email);
    return json({ ok: true });
  }
  if (await store.get(`on/${id}`, { type: 'json' })) return json({ ok: true });
  const today = `day/${date.slice(0, 10)}/`;
  const already = (await store.list({ prefix: today })).blobs.length;
  if (already >= MAX_PER_DAY) return json({ error: 'Too many signups today. Try again tomorrow.' }, 503);
  await store.setJSON(`${today}${id}`, {});
  await store.setJSON(`on/${id}`, { date });
  await store.delete(`off/${id}`);
  // Once per address, ever, so nobody can use the form to pester someone. The cap leaves room for the newsletter on Resend's free plan.
  if (welcome && already < MAX_WELCOMES_PER_DAY && !await store.get(`hello/${id}`, { type: 'json' })) {
    await store.setJSON(`hello/${id}`, { date });
    welcome(email);
  }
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
