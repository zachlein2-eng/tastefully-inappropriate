// Visitors send photos of their dogs. They go up right away, and the owner can remove any of them.
// Storage: "live/<id>" and "photo/<id>" for each upload. "pending/<id>" and the "approved" list are
// from when photos were approved first. Those still work, so nothing sent back then goes public by itself.
import { randomUUID } from 'node:crypto';
import { approvedPosts, clean, json, keyProblem } from './bar.mjs';

export const MAX_BYTES = 3_000_000;
const MAX_LIVE = 200;
const MAX_PER_DAY = 40;
const DAY = 24 * 60 * 60 * 1000;
const MAX_SIDE = 2000;
const MIN_SIDE = 200;
const isId = (id) => typeof id === 'string' && /^[\w-]+$/.test(id);

const readAll = async (store, blobs) => (await Promise.all(blobs.map(({ key }) => store.get(key, { type: 'json' })))).filter(Boolean);
async function liveDogs(store) {
  const [older, { blobs }] = await Promise.all([approvedPosts(store), store.list({ prefix: 'live/' })]);
  const dogs = new Map([...older, ...await readAll(store, blobs)].map((dog) => [dog.id, dog]));
  return [...dogs.values()].sort((a, b) => a.id.localeCompare(b.id));
}
const isLive = async (store, id) => Boolean(await store.get(`live/${id}`, { type: 'json' }))
  || (await approvedPosts(store)).some((dog) => dog.id === id);

// Returns the JPEG without its metadata (location, camera, comments) or anything after the image. Null if it isn't a usable JPEG.
export function cleanJpeg(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const keep = [bytes.subarray(0, 2)];
  let at = 2;
  let size = null;
  let scanned = false;
  while (at + 1 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    if (marker === 0xff) { at += 1; continue; }
    if (marker === 0xd9) {
      if (!size || !scanned) return null;
      keep.push(bytes.subarray(at, at + 2));
      return { bytes: Buffer.concat(keep), ...size };
    }
    if (at + 4 > bytes.length) return null;
    const length = bytes[at + 2] * 256 + bytes[at + 3];
    let end = at + 2 + length;
    if (length < 2 || end > bytes.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) return null;
      size = { height: bytes[at + 5] * 256 + bytes[at + 6], width: bytes[at + 7] * 256 + bytes[at + 8] };
      if (Math.max(size.width, size.height) > MAX_SIDE || Math.min(size.width, size.height) < MIN_SIDE) return null;
    }
    if (marker === 0xda) {
      scanned = true;
      while (end + 1 < bytes.length && !(bytes[end] === 0xff && bytes[end + 1] !== 0 && !(bytes[end + 1] >= 0xd0 && bytes[end + 1] <= 0xd7))) end += 1;
    }
    const metadata = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
    if (!metadata) keep.push(bytes.subarray(at, end));
    at = end;
  }
  return null;
}

export async function readDogs(store, adminKey) {
  return json({ open: !keyProblem(adminKey), dogs: await liveDogs(store) });
}

const image = (bytes, cache) => new Response(bytes, {
  headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': cache },
});

export async function readPhoto(store, id) {
  const live = isId(id) && await isLive(store, id);
  const bytes = live && await store.get(`photo/${id}`, { type: 'arrayBuffer' });
  return bytes ? image(bytes, 'private, max-age=300') : json({ error: 'Not found.' }, 404);
}

export async function addDog(store, req, adminKey) {
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  if (keyProblem(adminKey)) return json({ error: 'Uploads are closed for now.' }, 403);
  if (Number(req.headers.get('content-length')) > MAX_BYTES + 10_000) return json({ error: 'That photo is too big.' }, 413);
  const input = await req.formData().catch(() => null);
  if (!input) return json({ error: "That didn't come through. Try again." }, 400);
  // Hidden field people never see. Bots fill it in, so pretend it worked.
  if (input.get('website')) return json({ ok: true }, 202);

  const dog = clean(input.get('dog'), 40);
  const breed = clean(input.get('breed'), 40);
  const owner = clean(input.get('owner'), 40);
  if (!dog || dog.length > 40) return json({ error: "Add your dog's name, in 40 characters or fewer." }, 400);
  if (breed.length > 40 || owner.length > 40) return json({ error: 'Keep each answer to 40 characters or fewer.' }, 400);
  if (input.get('agree') !== 'yes') return json({ error: 'Check the box to say the photo is yours to share.' }, 400);
  const file = input.get('photo');
  if (!file || typeof file === 'string') return json({ error: 'Pick a photo.' }, 400);
  if (file.size > MAX_BYTES) return json({ error: 'That photo is too big.' }, 413);
  const photo = cleanJpeg(Buffer.from(await file.arrayBuffer()));
  if (!photo) return json({ error: "That photo won't open. Try a different one." }, 400);

  const { blobs } = await store.list({ prefix: 'live/' });
  const today = blobs.filter(({ key }) => Number.parseInt(key.slice('live/'.length), 10) > Date.now() - DAY);
  if (blobs.length >= MAX_LIVE || today.length >= MAX_PER_DAY) return json({ error: 'The yard is full. Try again tomorrow.' }, 503);
  const id = `${Date.now()}-${randomUUID().slice(0, 8)}`;
  await store.set(`photo/${id}`, new Uint8Array(photo.bytes).buffer);
  await store.setJSON(`live/${id}`, { id, dog, breed, owner, width: photo.width, height: photo.height, date: new Date().toISOString() });
  return json({ ok: true }, 201);
}

export async function moderateDogs(store, req, adminKey) {
  const problem = keyProblem(adminKey, req);
  if (problem) return problem;

  if (req.method === 'GET') {
    const id = new URL(req.url).searchParams.get('photo');
    if (id !== null) {
      const bytes = isId(id) && await store.get(`photo/${id}`, { type: 'arrayBuffer' });
      return bytes ? image(bytes, 'no-store') : json({ error: 'Not found.' }, 404);
    }
    const { blobs } = await store.list({ prefix: 'pending/' });
    return json({ waiting: blobs.length, pending: await readAll(store, blobs.slice(0, 20)), posts: await liveDogs(store) });
  }
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);

  const { id, action } = (await req.json().catch(() => null)) ?? {};
  if (!isId(id)) return json({ error: 'Unknown photo.' }, 400);
  if (action === 'approve') {
    const dog = await store.get(`pending/${id}`, { type: 'json' });
    if (!dog) return json({ error: 'Unknown photo.' }, 404);
    await store.setJSON(`live/${id}`, dog);
    await store.delete(`pending/${id}`);
  } else if (action === 'reject') {
    await store.delete(`pending/${id}`);
    if (!await isLive(store, id)) await store.delete(`photo/${id}`);
  } else if (action === 'remove') {
    await store.delete(`live/${id}`);
    const older = await approvedPosts(store);
    if (older.some((dog) => dog.id === id)) await store.setJSON('approved', older.filter((dog) => dog.id !== id));
    await store.delete(`photo/${id}`);
  } else {
    return json({ error: 'Unknown action.' }, 400);
  }
  return json({ ok: true });
}
