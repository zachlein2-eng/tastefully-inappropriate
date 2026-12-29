import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newsletter, render, sendWelcome } from '../server/mailer.mjs';
import { code, subscribe, unsubscribe } from '../server/subscribers.mjs';
import { memoryStore } from '../scripts/memory-store.mjs';

const KEY = 'a-long-moderation-key';
const MAIL = { apiKey: 'k', from: 'TI <news@example.com>', address: 'PO Box 1' };
const ID = 'issue-0001';
const DRAFT = { action: 'send', id: ID, subject: 'Hello', body: 'First\n\n## Big\n\n[Read](https://example.com/a)' };
const listOf = async (n) => {
  const store = memoryStore();
  for (let i = 0; i < n; i += 1) await store.setJSON(`on/${code(`p${i}@example.com`)}`, {});
  return store;
};
// A stand-in for Resend that, like the real one, ignores a repeat of the same key.
const resend = (plan = []) => {
  const inbox = [];
  const seen = new Map();
  const fetcher = async (url, { body, headers }) => {
    const step = plan.shift();
    if (step instanceof Response) return step;
    const key = headers['Idempotency-Key'];
    if (seen.has(key)) assert.equal(seen.get(key), body, 'a repeat must match the first try');
    else { seen.set(key, body); inbox.push(...JSON.parse(body)); }
    if (step === 'lost') throw new TypeError('network');
    return Response.json({ data: [] });
  };
  return { inbox, fetcher, to: () => inbox.map((m) => m.to[0]) };
};
const post = async (store, body, fetcher, { mail = MAIL, key = KEY } = {}) => {
  const reply = await newsletter(store, new Request('http://x/', { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify(body) }), KEY, mail, fetcher);
  return { status: reply.status, ...await reply.json() };
};
const status = async (store) => (await newsletter(store, new Request('http://x/', { headers: { authorization: `Bearer ${KEY}` } }), KEY, MAIL)).json();
const finish = async (store, fetcher) => { let r; do r = await post(store, { action: 'continue', id: ID }, fetcher); while (r.left); return r; };

test('everyone gets it once, with their own unsubscribe link', async () => {
  const store = await listOf(60);
  const mail = resend();
  assert.deepEqual(await post(store, DRAFT, mail.fetcher), { status: 200, sent: 25, left: 35 });
  assert.equal((await finish(store, mail.fetcher)).sent, 60);
  assert.equal(new Set(mail.to()).size, 60);
  assert.equal(mail.inbox.length, 60);
  for (const m of mail.inbox) {
    assert.ok(m.html.includes(`e=${code(m.to[0])}"`) && m.text.includes('PO Box 1'));
    assert.equal(m.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  }
  await post(store, DRAFT, mail.fetcher);
  assert.equal(mail.inbox.length, 60);
  assert.deepEqual((await status(store)).issues.map((i) => [i.done, i.sent]), [[true, 60]]);
});

test('a lost answer never emails anyone twice', async () => {
  const store = await listOf(30);
  const mail = resend(['lost']);
  assert.equal((await post(store, DRAFT, mail.fetcher)).status, 502);
  await store.setJSON(`on/${code('a-new@example.com')}`, {});
  await finish(store, (...args) => mail.fetcher(...args));
  assert.equal(mail.inbox.length, 31);
  assert.equal(new Set(mail.to()).size, 31);
});

test('an old unanswered batch is not repeated', async () => {
  const store = await listOf(30);
  const mail = resend(['lost']);
  await post(store, DRAFT, mail.fetcher);
  await store.setJSON(`try/${ID}`, { ...await store.get(`try/${ID}`, { type: 'json' }), at: Date.now() - 25 * 3600_000 });
  await finish(store, async (url, init) => { assert.ok(!init.headers['Idempotency-Key'].endsWith('/0')); return mail.fetcher(url, init); });
  assert.equal(mail.inbox.length, 30);
});

test('it stops at the limit, picks up later, and skips people who left', async () => {
  const store = await listOf(40);
  const mail = resend([null, Response.json({ name: 'daily_quota_exceeded' }, { status: 429 })]);
  await post(store, DRAFT, mail.fetcher);
  assert.match((await post(store, { action: 'continue', id: ID }, mail.fetcher)).error, /limit/);
  const last = (await store.list({ prefix: 'on/' })).blobs.map(({ key }) => Buffer.from(key.slice(3), 'base64url').toString()).find((e) => !mail.to().includes(e));
  await unsubscribe(store, new Request(`http://x/?e=${code(last)}`, { method: 'POST' }));
  await finish(store, mail.fetcher);
  assert.equal(mail.inbox.length, 39);
  assert.ok(!mail.to().includes(last));
});

test('a refused first batch leaves the draft editable', async () => {
  const store = await listOf(2);
  const mail = resend([Response.json({ name: 'validation_error', message: 'Domain not verified' }, { status: 403 })]);
  const reply = await post(store, DRAFT, mail.fetcher);
  assert.match(reply.error, /Domain not verified/);
  assert.equal(reply.started, false);
  assert.deepEqual((await status(store)).issues, []);
  await post(store, { ...DRAFT, subject: 'Fixed' }, mail.fetcher);
  assert.equal(mail.inbox[0].subject, 'Fixed');
});

test('sending needs the key, the settings and a real message', async () => {
  const store = await listOf(1);
  const mail = resend();
  assert.equal((await post(store, DRAFT, mail.fetcher, { key: 'wrong' })).status, 401);
  assert.match((await post(store, DRAFT, mail.fetcher, { mail: { apiKey: 'k' } })).error, /MAIL_FROM, MAIL_ADDRESS/);
  for (const bad of [{ subject: '' }, { body: ' ' }, { id: '../x' }, { action: 'nope' }]) assert.ok((await post(store, { ...DRAFT, ...bad }, mail.fetcher)).status >= 400);
  assert.equal(mail.inbox.length, 0);
  assert.equal((await post(store, { ...DRAFT, action: 'test', to: 'me@example.com' }, mail.fetcher)).status, 200);
  assert.deepEqual([mail.to(), mail.inbox[0].subject], [['me@example.com'], '[Test] Hello']);
});

test('the message is escaped and only https links work', () => {
  const { html } = render({ subject: '<b>', body: '<script>x</script> [bad](javascript:alert(1)) [ok](https://example.com/?a=1&b="2) see https://example.com/x.' }, 'a@example.com', MAIL);
  assert.ok(!html.includes('<script>') && !html.includes('href="javascript'));
  assert.ok(html.includes('href="https://example.com/?a=1&amp;b=&quot;2"') && html.includes('href="https://example.com/x"'));
});

test('opening the unsubscribe link only asks, and the button does it', async () => {
  const store = await listOf(1);
  const url = `http://x/?e=${code('p0@example.com')}`;
  const on = async () => (await store.list({ prefix: 'on/' })).blobs.length;
  assert.equal((await unsubscribe(store, new Request(url))).status, 200);
  assert.equal(await on(), 1);
  assert.equal((await unsubscribe(store, new Request(url, { method: 'POST' }))).status, 200);
  assert.equal(await on(), 0);
  assert.equal((await unsubscribe(store, new Request('http://x/?e=nope'))).status, 400);
});

test('new subscribers get one welcome, even if they leave and come back', async () => {
  const store = memoryStore();
  const greeted = [];
  const form = (fields) => {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.append(name, value);
    return subscribe(store, new Request('http://x/', { method: 'POST', body }), KEY, (email) => greeted.push(email));
  };
  await form({ email: 'sam@example.com' });
  await form({ email: 'SAM@example.com' });
  await form({ email: 'sam@example.com', action: 'leave' });
  await form({ email: 'sam@example.com' });
  await form({ email: 'bot@example.com', website: 'x' });
  assert.deepEqual(greeted, ['sam@example.com']);
  for (let i = 0; i < 60; i += 1) await form({ email: `n${i}@example.com` });
  assert.equal(greeted.length, 50);
  assert.equal((await store.list({ prefix: 'on/' })).blobs.length, 61);
});

test('the welcome email waits for the settings and survives a failure', async () => {
  const message = JSON.parse(readFileSync(new URL('../content/welcome.json', import.meta.url), 'utf8'));
  const mail = resend(['lost']);
  await sendWelcome(message, 'sam@example.com', { apiKey: 'k' }, mail.fetcher);
  assert.equal(mail.inbox.length, 0);
  await sendWelcome(message, 'sam@example.com', MAIL, mail.fetcher);
  assert.deepEqual(mail.to(), ['sam@example.com']);
  assert.ok(mail.inbox[0].html.includes('api/unsubscribe?e='));
});
