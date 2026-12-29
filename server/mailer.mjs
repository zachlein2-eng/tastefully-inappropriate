// Writes and sends the newsletter through Resend. Each call sends one small batch, so the staff page can show progress
// and a send that stops halfway can carry on without emailing anyone twice.
// Storage, next to the email list: "issue/<id>" is a newsletter, "sent/<id>/<n>" lists who got batch n,
// and "try/<id>" is a batch we handed over without hearing back.
import { clean, json, keyProblem } from './bar.mjs';
import { addresses, code, isEmail } from './subscribers.mjs';

const SITE = 'https://tastefullyinappropriate.com';
const API = 'https://api.resend.com/emails/batch';
const BATCH = 25;
// Resend remembers a batch's key for 24 hours. After that a repeat could reach people twice, so we don't repeat it.
const KEY_LASTS = 23 * 60 * 60 * 1000;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Settings come from Netlify, never from this public repository.
export const mailSettings = (env) => ({ apiKey: env.RESEND_API_KEY?.trim(), from: env.MAIL_FROM?.trim(), address: env.MAIL_ADDRESS?.trim(), replyTo: env.MAIL_REPLY_TO?.trim() });
const missing = (mail) => [['RESEND_API_KEY', mail.apiKey], ['MAIL_FROM', mail.from], ['MAIL_ADDRESS', mail.address]].filter(([, value]) => !value).map(([name]) => name);

const LINK = /\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)|(https:\/\/[^\s<>]*[^\s<>.,!?;:)])/g;
const inline = (text) => {
  let out = '';
  let at = 0;
  for (const m of text.matchAll(LINK)) {
    out += `${esc(text.slice(at, m.index))}<a href="${esc(m[2] ?? m[3])}" style="color:#b8120a">${esc(m[1] ?? m[3])}</a>`;
    at = m.index + m[0].length;
  }
  return (out + esc(text.slice(at))).replace(/\n/g, '<br>');
};

// Blank lines split paragraphs, "## " makes a heading, and [words](https://...) makes a link.
export function render({ subject, body }, email, mail) {
  const leave = `${SITE}/api/unsubscribe?e=${code(email)}`;
  const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean).map((b) => (b.startsWith('## ')
    ? `<h2 style="margin:32px 0 8px;font:bold 24px/1.2 Arial,sans-serif;color:#0b0909">${inline(b.slice(3))}</h2>`
    : `<p style="margin:0 0 16px">${inline(b)}</p>`)).join('\n');
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#ead6b0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ead6b0"><tr><td align="center" style="padding:20px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#fffaf0">
<tr><td style="padding:22px 28px;background:#0b0909;border-bottom:6px solid #d9150c;font:bold 24px/1.2 Arial,sans-serif"><a href="${SITE}/" style="color:#ead6b0;text-decoration:none">TASTEFULLY <span style="color:#ff3b2e;font-style:italic">Inappropriate</span></a></td></tr>
<tr><td style="padding:28px;font:17px/1.6 Arial,sans-serif;color:#1d120c">
${blocks}
</td></tr>
<tr><td style="padding:20px 28px;background:#1d120c;font:13px/1.6 Arial,sans-serif;color:#ead6b0">You signed up for this at tastefullyinappropriate.com. <a href="${leave}" style="color:#ead6b0">Unsubscribe</a><br>Tastefully Inappropriate, ${esc(mail.address)}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${body.replace(/^## /gm, '').replace(/\[([^\]\n]+)\]\((https:\/\/[^\s)]+)\)/g, '$1: $2')}\n\n--\nYou signed up for this at tastefullyinappropriate.com.\nUnsubscribe: ${leave}\nTastefully Inappropriate, ${mail.address}`;
  return {
    from: mail.from, to: [email], subject, html, text,
    ...(mail.replyTo && { reply_to: mail.replyTo }),
    headers: { 'List-Unsubscribe': `<${leave}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// sure: false means Resend may have sent it anyway, so only the very same batch may be repeated.
async function deliver(messages, key, mail, fetcher) {
  let reply;
  try {
    reply = await fetcher(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${mail.apiKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': key, 'User-Agent': 'tastefully-inappropriate' },
      body: JSON.stringify(messages),
      signal: AbortSignal.timeout(20_000),
    });
  } catch { return { sure: false, error: "We didn't hear back from Resend. Choose Continue and nobody gets it twice." }; }
  if (reply.ok) return { ok: true };
  const problem = await reply.json().catch(() => ({}));
  if (reply.status >= 500 || reply.status === 409) return { sure: false, error: 'Resend had a problem. Wait a minute, then choose Continue.' };
  if (/quota/.test(problem.name)) return { sure: true, error: "You've hit your Resend sending limit. Continue after it resets, or upgrade the plan there." };
  if (reply.status === 429) return { sure: true, error: 'Resend asked us to slow down. Wait a minute, then choose Continue.' };
  return { sure: true, error: `Resend said no: ${clean(problem.message, 300) || `error ${reply.status}`}` };
}

// Says hello to a new subscriber. A failure is only logged, because the signup itself worked.
export async function sendWelcome(message, email, mail, fetcher = fetch) {
  if (missing(mail).length) return;
  const result = await deliver([render(message, email, mail)], `welcome/${code(email)}`, mail, fetcher);
  if (!result.ok) console.error('The welcome email failed.', result.error);
}

const batches = async (store, id) => {
  const keys = (await store.list({ prefix: `sent/${id}/` })).blobs.map(({ key }) => key);
  return Promise.all(keys.map((key) => store.get(key, { type: 'json' })));
};
const issues = async (store) => {
  const keys = (await store.list({ prefix: 'issue/' })).blobs.map(({ key }) => key);
  const all = (await Promise.all(keys.map(async (key) => ({ id: key.slice(6), ...await store.get(key, { type: 'json' }) })))).filter((i) => i.date);
  all.sort((a, b) => b.date.localeCompare(a.date));
  return Promise.all(all.slice(0, 10).map(async ({ id, subject, date, done }) => ({ id, subject, date, done: Boolean(done), sent: (await batches(store, id)).flat().length })));
};

async function sendNext(store, id, draft, mail, fetcher) {
  let issue = await store.get(`issue/${id}`, { type: 'json' });
  if (!issue) {
    if (!draft) return json({ error: "That newsletter isn't there any more." }, 404);
    issue = { ...draft, date: new Date().toISOString() };
  }
  const sent = await batches(store, id);
  const got = new Set(sent.flat());
  const waiting = (await addresses(store, 'on/')).filter((email) => !got.has(email));
  let attempt = await store.get(`try/${id}`, { type: 'json' });
  // Never heard back and too late to ask again: count it as sent rather than risk emailing people twice.
  if (attempt && Date.now() - attempt.at > KEY_LASTS) {
    await store.setJSON(`sent/${id}/${attempt.n}`, attempt.emails);
    await store.delete(`try/${id}`);
    return json({ sent: got.size + attempt.emails.length, left: waiting.filter((email) => !attempt.emails.includes(email)).length });
  }
  if (!attempt) {
    if (!waiting.length) {
      if (!got.size) return json({ error: 'Nobody has subscribed yet.' }, 400);
      await store.setJSON(`issue/${id}`, { ...issue, done: true });
      return json({ sent: got.size, left: 0 });
    }
    attempt = { n: sent.length, emails: waiting.slice(0, BATCH), at: Date.now(), mail: { from: mail.from, address: mail.address, replyTo: mail.replyTo } };
    await store.setJSON(`issue/${id}`, issue);
    await store.setJSON(`try/${id}`, attempt);
  }
  // A repeat has to match the first try exactly, so it uses the settings saved with it.
  const result = await deliver(attempt.emails.map((email) => render(issue, email, attempt.mail)), `${id}/${attempt.n}`, { ...attempt.mail, apiKey: mail.apiKey }, fetcher);
  if (!result.ok) {
    if (result.sure) {
      await store.delete(`try/${id}`);
      // Nobody has it yet, so forget it and let the draft be fixed.
      if (!got.size) await store.delete(`issue/${id}`);
    }
    return json({ error: result.error, started: got.size > 0 || !result.sure }, 502);
  }
  await store.setJSON(`sent/${id}/${attempt.n}`, attempt.emails);
  await store.delete(`try/${id}`);
  const left = waiting.filter((email) => !attempt.emails.includes(email)).length;
  if (!left) await store.setJSON(`issue/${id}`, { ...issue, done: true });
  return json({ sent: got.size + attempt.emails.length, left });
}

export async function newsletter(store, req, adminKey, mail, fetcher = fetch) {
  const problem = keyProblem(adminKey, req);
  if (problem) return problem;
  if (req.method === 'GET') return json({ missing: missing(mail), issues: await issues(store) });
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  const input = await req.json().catch(() => null);
  if (!input || typeof input !== 'object') return json({ error: "That didn't come through. Try again." }, 400);
  const { action } = input;
  if (!['preview', 'test', 'send', 'continue'].includes(action)) return json({ error: 'Not found.' }, 404);
  if (action !== 'preview' && missing(mail).length) return json({ error: `Add ${missing(mail).join(', ')} in Netlify, then redeploy.` }, 503);
  const id = String(input.id ?? '');
  if (['send', 'continue'].includes(action) && !/^[a-z0-9-]{8,64}$/.test(id)) return json({ error: "That didn't come through. Reload the page and try again." }, 400);
  if (action === 'continue') return sendNext(store, id, null, mail, fetcher);

  const subject = clean(input.subject, 150).replace(/\s+/g, ' ');
  const body = clean(input.body, 20_000);
  if (!subject || subject.length > 150) return json({ error: 'Add a subject of 150 characters or fewer.' }, 400);
  if (!body || body.length > 20_000) return json({ error: 'Write something, in 20,000 characters or fewer.' }, 400);
  if (action === 'preview') return json({ html: render({ subject, body }, 'you@example.com', { ...mail, address: mail.address || 'your mailing address goes here' }).html });
  if (action === 'test') {
    const to = clean(input.to, 300).toLowerCase();
    if (!isEmail(to)) return json({ error: "That test address doesn't look right." }, 400);
    const result = await deliver([render({ subject: `[Test] ${subject}`, body }, to, mail)], `test/${crypto.randomUUID()}`, mail, fetcher);
    return result.ok ? json({ ok: true }) : json({ error: result.sure ? result.error : "Resend didn't answer. Check your inbox before you try again." }, 502);
  }
  return sendNext(store, id, { subject, body }, mail, fetcher);
}
