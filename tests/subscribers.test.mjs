import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readSubscribers, subscribe } from '../server/subscribers.mjs';
import { memoryStore } from '../scripts/memory-store.mjs';

const KEY = 'a-long-moderation-key';
const send = (store, fields, key = KEY) => {
  const body = new FormData();
  for (const [name, value] of Object.entries(fields)) body.append(name, value);
  return subscribe(store, new Request('http://x/', { method: 'POST', body }), key);
};
const read = (store, query = '', key = KEY) => readSubscribers(store, new Request(`http://x/${query}`, { headers: { authorization: `Bearer ${key}` } }), KEY);
const list = async (store, which) => (await (await read(store, `?list=${which}`)).text()).trim().split('\n').slice(1);

test('people can join once, leave, and come back', async () => {
  const store = memoryStore();
  assert.equal((await send(store, { email: ' Sam@Example.com ' })).status, 200);
  await send(store, { email: 'sam@example.com' });
  assert.deepEqual(await list(store, 'on'), ['sam@example.com']);
  await send(store, { email: 'SAM@example.com', action: 'leave' });
  assert.deepEqual([await list(store, 'on'), await list(store, 'off')], [[], ['sam@example.com']]);
  await send(store, { email: 'sam@example.com' });
  assert.deepEqual([await list(store, 'on'), await list(store, 'off')], [['sam@example.com'], []]);
});

test('nobody can tell whether an address is on the list', async () => {
  const store = memoryStore();
  await send(store, { email: 'sam@example.com' });
  for (const action of ['join', 'leave']) {
    const [known, unknown] = await Promise.all(['sam@example.com', `new-${action}@example.com`].map((email) => send(store, { email, action })));
    assert.deepEqual([known.status, await known.text()], [unknown.status, await unknown.text()]);
  }
  assert.ok(!(await list(store, 'off')).includes('new-leave@example.com'));
});

test('the list needs the key', async () => {
  const store = memoryStore();
  await send(store, { email: 'sam@example.com' });
  for (const query of ['', '?list=on', '?list=off']) {
    const reply = await read(store, query, 'wrong');
    assert.equal(reply.status, 401);
    assert.ok(!(await reply.text()).includes('sam@'));
  }
  assert.deepEqual(await (await read(store)).json(), { on: 1, off: 0 });
});

test('bad addresses, bots and closed signups are turned away', async () => {
  const store = memoryStore();
  for (const email of ['', 'sam', 'sam@home', 'a b@example.com', '=1+1@example.com', '+a@example.com', 'a@example.com\nb@example.com', 'a..b@example.com', `${'a'.repeat(260)}@example.com`]) {
    assert.equal((await send(store, { email })).status, 400, email);
  }
  assert.equal((await send(store, { email: 'bot@example.com', website: 'x' })).status, 200);
  assert.equal((await send(store, { email: 'sam@example.com' }, '')).status, 403);
  assert.deepEqual(await list(store, 'on'), []);
});

test('there is a daily limit, but leaving always works', async () => {
  const store = memoryStore();
  for (let n = 0; n < 500; n += 1) await send(store, { email: `n${n}@example.com` });
  assert.equal((await send(store, { email: 'late@example.com' })).status, 503);
  assert.equal((await send(store, { email: 'n1@example.com', action: 'leave' })).status, 200);
  assert.equal((await list(store, 'on')).length, 499);
});
