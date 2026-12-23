import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addPost, moderate, readBar } from '../server/bar.mjs';
import { memoryStore } from '../scripts/memory-store.mjs';

const KEY = 'a-long-moderation-key';
const brands = new Set(['patron']);
const good = { name: 'Sam', brand: 'patron', rating: 4, text: 'Solid.', over21: true };
const post = (store, body) => addPost(store, new Request('http://x/', { method: 'POST', body: JSON.stringify(body) }), brands);
const admin = (store, body, key = KEY) => moderate(store, new Request('http://x/', {
  method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body),
}), KEY);
const bar = async (store) => (await readBar(store)).json();
const waiting = async (store) => (await (await admin(store)).json()).pending;

test('a post stays private and unrated until approved', async () => {
  const store = memoryStore();
  assert.equal((await post(store, good)).status, 202);
  assert.deepEqual(await bar(store), { posts: [], ratings: {} });
  const [item] = await waiting(store);
  await admin(store, { id: item.id, action: 'approve' });
  const after = await bar(store);
  assert.equal(after.posts[0].text, 'Solid.');
  assert.deepEqual(after.ratings.patron, { total: 4, count: 1 });
  assert.equal((await waiting(store)).length, 0);
});

test('replies attach to an approved post, and removing it removes them', async () => {
  const store = memoryStore();
  await post(store, good);
  const [parent] = await waiting(store);
  const reply = { name: 'Lee', text: 'Agreed.', over21: true, replyTo: parent.id };
  assert.equal((await post(store, reply)).status, 400);
  await admin(store, { id: parent.id, action: 'approve' });
  assert.equal((await post(store, reply)).status, 202);
  const [child] = await waiting(store);
  await admin(store, { id: child.id, action: 'approve' });
  const { posts, ratings } = await bar(store);
  assert.equal(posts[1].brand, 'patron');
  assert.equal(ratings.patron.count, 1);
  await admin(store, { id: parent.id, action: 'remove' });
  assert.equal((await bar(store)).posts.length, 0);
});

test('bad posts are refused', async () => {
  const store = memoryStore();
  for (const change of [{ over21: false }, { name: ' ' }, { text: '' }, { text: 'x'.repeat(601) }, { name: 'x'.repeat(41) }, { brand: 'nope' }, { rating: 6 }, { rating: '5' }]) {
    assert.equal((await post(store, { ...good, ...change })).status, 400, JSON.stringify(change).slice(0, 40));
  }
  assert.equal((await post(store, null)).status, 400);
  assert.equal((await post(store, { ...good, text: 'x'.repeat(6000) })).status, 413);
  assert.equal((await post(store, { ...good, website: 'spam' })).status, 202);
  assert.equal((await waiting(store)).length, 0);
});

test('moderation needs the right key', async () => {
  const store = memoryStore();
  assert.equal((await admin(store, null, 'wrong')).status, 401);
  assert.equal((await moderate(store, new Request('http://x/'), undefined)).status, 503);
});
