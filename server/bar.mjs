// The Bar: visitors rate a bottle and talk about it. Nothing is public until it's approved.
// Storage: one blob per waiting post ("pending/<id>") and one blob with everything approved.
import { randomUUID, createHash, timingSafeEqual } from 'node:crypto';

const MAX_PENDING = 500;
export const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
export const clean = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').trim().slice(0, max + 1) : '');
const digest = (value) => createHash('sha256').update(value).digest();
export const approvedPosts = async (store) => (await store.get('approved', { type: 'json' })) ?? [];

export function brandIds(bar) {
  return new Set([...bar.bourbon, ...bar.tequila, ...bar.cabernet].map((brand) => brand.id));
}

export async function readBar(store) {
  const posts = await approvedPosts(store);
  const ratings = {};
  for (const { brand, rating } of posts) {
    if (!rating) continue;
    ratings[brand] ??= { total: 0, count: 0 };
    ratings[brand].total += rating;
    ratings[brand].count += 1;
  }
  return json({ posts, ratings });
}

export async function addPost(store, req, brands) {
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);
  const raw = await req.text();
  if (raw.length > 5000) return json({ error: 'That post is too long.' }, 413);
  let input;
  try { input = JSON.parse(raw); } catch { input = null; }
  if (!input || typeof input !== 'object') return json({ error: "That didn't come through. Try again." }, 400);
  // Hidden field people never see. Bots fill it in, so pretend it worked.
  if (input.website) return json({ ok: true }, 202);

  const name = clean(input.name, 40);
  const text = clean(input.text, 600);
  if (input.over21 !== true) return json({ error: 'You need to be 21 or older to post.' }, 400);
  if (!name || name.length > 40) return json({ error: 'Add a name of 40 characters or fewer.' }, 400);
  if (!text || text.length > 600) return json({ error: 'Say something, in 600 characters or fewer.' }, 400);

  const post = { id: `${Date.now()}-${randomUUID().slice(0, 8)}`, name, text, date: new Date().toISOString() };
  if (input.replyTo) {
    const parent = (await approvedPosts(store)).find((item) => item.id === input.replyTo && !item.replyTo);
    if (!parent) return json({ error: 'That post is gone.' }, 400);
    Object.assign(post, { replyTo: parent.id, brand: parent.brand });
  } else {
    if (!brands.has(input.brand)) return json({ error: 'Pick a bottle.' }, 400);
    if (![1, 2, 3, 4, 5].includes(input.rating)) return json({ error: 'Pick a rating from 1 to 5.' }, 400);
    Object.assign(post, { brand: input.brand, rating: input.rating });
  }
  if ((await store.list({ prefix: 'pending/' })).blobs.length >= MAX_PENDING) {
    return json({ error: 'The bar is packed. Try again later.' }, 503);
  }
  await store.setJSON(`pending/${post.id}`, post);
  return json({ ok: true }, 202);
}

// The reply to send if the key isn't set up, or the request doesn't have it. Null when all is well.
export function keyProblem(adminKey, req) {
  if (!adminKey || adminKey.length < 16) return json({ error: 'Set BAR_ADMIN_KEY (16+ characters) in Netlify first.' }, 503);
  if (!req) return null;
  const given = (req.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  return timingSafeEqual(digest(given), digest(adminKey)) ? null : json({ error: 'Wrong key.' }, 401);
}

export async function moderate(store, req, adminKey) {
  const problem = keyProblem(adminKey, req);
  if (problem) return problem;

  if (req.method === 'GET') {
    const { blobs } = await store.list({ prefix: 'pending/' });
    const pending = await Promise.all(blobs.slice(0, 50).map(({ key }) => store.get(key, { type: 'json' })));
    return json({ waiting: blobs.length, pending: pending.filter(Boolean), posts: await approvedPosts(store) });
  }
  if (req.method !== 'POST') return json({ error: 'Not found.' }, 404);

  const { id, action } = await req.json().catch(() => ({}));
  if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) return json({ error: 'Unknown post.' }, 400);
  const posts = await approvedPosts(store);
  if (action === 'approve') {
    const post = await store.get(`pending/${id}`, { type: 'json' });
    if (!post) return json({ error: 'Unknown post.' }, 404);
    if (!posts.some((item) => item.id === id)) await store.setJSON('approved', [...posts, post]);
    await store.delete(`pending/${id}`);
  } else if (action === 'reject') {
    await store.delete(`pending/${id}`);
  } else if (action === 'remove') {
    await store.setJSON('approved', posts.filter((item) => item.id !== id && item.replyTo !== id));
  } else {
    return json({ error: 'Unknown action.' }, 400);
  }
  return json({ ok: true });
}
