import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDog, cleanJpeg, MAX_BYTES, moderateDogs, readDogs, readPhoto } from '../server/dogs.mjs';
import { memoryStore } from '../scripts/memory-store.mjs';

const KEY = 'a-long-moderation-key';
const segment = (marker, data) => Buffer.concat([Buffer.from([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data]);
const jpeg = ({ width = 600, height = 800, extra = [], tail = '' } = {}) => Buffer.concat([
  Buffer.from([0xff, 0xd8]), ...extra,
  segment(0xc0, Buffer.from([8, height >> 8, height & 255, width >> 8, width & 255, 1, 1, 0x11, 0])),
  segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4]),
  Buffer.from([0xff, 0xd9]), Buffer.from(tail),
]);
const send = (store, change = {}, key = KEY) => {
  const body = new FormData();
  for (const [name, value] of Object.entries({ dog: 'Duke', breed: 'Golden', owner: 'Sam', agree: 'yes', photo: jpeg(), ...change })) {
    if (value !== null) body.append(name, Buffer.isBuffer(value) ? new Blob([value]) : value);
  }
  return addDog(store, new Request('http://x/', { method: 'POST', body }), key);
};
const admin = (store, body, { key = KEY, query = '' } = {}) => moderateDogs(store, new Request(`http://x/${query}`, {
  method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${key}` }, body: body && JSON.stringify(body),
}), KEY);
const waiting = async (store) => (await (await admin(store)).json()).pending;
const live = async (store) => (await (await readDogs(store, KEY)).json()).dogs;

test('a photo is live right away, and gone once removed', async () => {
  const store = memoryStore();
  assert.equal((await send(store)).status, 201);
  const [{ id, dog }] = await live(store);
  assert.equal(dog, 'Duke');
  const photo = await readPhoto(store, id);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await photo.arrayBuffer()), jpeg());
  assert.equal((await admin(store, { id, action: 'remove' }, { key: 'wrong' })).status, 401);
  assert.equal((await live(store)).length, 1);
  await admin(store, { id, action: 'remove' });
  assert.deepEqual(await live(store), []);
  assert.equal((await readPhoto(store, id)).status, 404);
  assert.equal(await store.get(`photo/${id}`, { type: 'arrayBuffer' }), null);
});

test('photos sent at the same moment all show up', async () => {
  const store = memoryStore();
  await Promise.all(['Duke', 'Belle', 'Moose'].map((dog) => send(store, { dog })));
  assert.deepEqual((await live(store)).map(({ dog }) => dog).sort(), ['Belle', 'Duke', 'Moose']);
});

test('there is a daily limit', async () => {
  const store = memoryStore();
  const old = Date.now() - 25 * 60 * 60 * 1000;
  for (let i = 0; i < 40; i += 1) await store.setJSON(`live/${old}-${i}`, { id: `${old}-${i}` });
  for (let i = 0; i < 40; i += 1) assert.equal((await send(store)).status, 201);
  assert.equal((await send(store)).status, 503);
});

test('photos from the approval days stay private until approved, and can be removed', async () => {
  const store = memoryStore();
  for (const id of ['1-a', '1-b', '1-c']) await store.set(`photo/${id}`, new Uint8Array(jpeg()).buffer);
  await store.setJSON('approved', [{ id: '1-a', dog: 'Old' }]);
  await store.setJSON('pending/1-b', { id: '1-b', dog: 'Wait' });
  await store.setJSON('pending/1-c', { id: '1-c', dog: 'No' });
  assert.deepEqual((await live(store)).map(({ dog }) => dog), ['Old']);
  assert.equal((await readPhoto(store, '1-b')).status, 404);
  assert.equal((await admin(store, null, { query: '?photo=1-b' })).status, 200);
  await admin(store, { id: '1-b', action: 'approve' });
  await admin(store, { id: '1-c', action: 'reject' });
  await admin(store, { id: '1-a', action: 'remove' });
  assert.deepEqual((await live(store)).map(({ dog }) => dog), ['Wait']);
  assert.equal((await waiting(store)).length, 0);
  assert.equal(await store.get('photo/1-c', { type: 'arrayBuffer' }), null);
});

test('metadata and trailing data are stripped', () => {
  const dirty = jpeg({ extra: [segment(0xe1, Buffer.from('Exif GPS secret')), segment(0xfe, Buffer.from('comment'))], tail: '<script>' });
  assert.deepEqual(cleanJpeg(dirty).bytes, jpeg());
});

test('bad uploads are refused', async () => {
  const store = memoryStore();
  const bad = [{ dog: ' ' }, { dog: 'x'.repeat(41) }, { owner: 'x'.repeat(41) }, { agree: '' }, { photo: null }, { photo: 'text' },
    { photo: Buffer.from('<svg onload=alert(1)>') }, { photo: jpeg().subarray(0, 20) }, { photo: jpeg({ width: 9000 }) }, { photo: jpeg({ width: 20 }) }];
  for (const change of bad) assert.equal((await send(store, change)).status, 400, Object.keys(change)[0]);
  assert.equal((await send(store, { photo: Buffer.alloc(MAX_BYTES + 1) })).status, 413);
  assert.equal((await send(store, { website: 'spam' })).status, 202);
  assert.equal((await live(store)).length, 0);
});

test('uploads are closed without a key, and moderation needs the right one', async () => {
  const store = memoryStore();
  assert.equal((await send(store, {}, '')).status, 403);
  assert.equal((await send(store, {}, 'short')).status, 403);
  assert.equal((await (await readDogs(store, undefined)).json()).open, false);
  assert.equal((await admin(store, null, { key: 'wrong' })).status, 401);
  assert.equal((await moderateDogs(store, new Request('http://x/'), undefined)).status, 503);
  assert.equal((await readPhoto(store, '../approved')).status, 404);
});
