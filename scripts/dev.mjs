// Local site with a working bar: npm run dev, then http://localhost:8123. The moderation key is "local-moderation-key".
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { addPost, brandIds, moderate, readBar } from '../server/bar.mjs';
import { addDog, moderateDogs, readDogs, readPhoto } from '../server/dogs.mjs';
import { newsletter, sendWelcome } from '../server/mailer.mjs';
import { readSubscribers, subscribe, unsubscribe } from '../server/subscribers.mjs';
import { memoryStore } from './memory-store.mjs';

const root = resolve(import.meta.dirname, '..');
const port = Number(process.env.PORT) || 8123;
const store = memoryStore();
const dogs = memoryStore();
const subscribers = memoryStore();
// Pretends to be Resend, so nothing is really sent from here.
const fakeResend = async (url, { body }) => { console.log(`Pretend email to ${JSON.parse(body).map((m) => m.to).join(', ')}`); return Response.json({ data: [] }); };
const mail = { apiKey: 'local', from: 'Tastefully Inappropriate <news@example.com>', address: 'PO Box 1, Anytown' };
const welcome = JSON.parse(await readFile(join(root, 'content/welcome.json'), 'utf8'));
const KEY = process.env.BAR_ADMIN_KEY ?? 'local-moderation-key';
const brands = brandIds(JSON.parse(await readFile(join(root, 'content/bar.json'), 'utf8')));
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png' };

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const request = new Request(url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
      const reply = url.pathname === '/api/bar' ? await readBar(store)
        : url.pathname === '/api/bar/posts' ? await addPost(store, request, brands)
        : url.pathname === '/api/bar/admin' ? await moderate(store, request, KEY)
        : url.pathname === '/api/subscribe' ? await subscribe(subscribers, request, KEY, (email) => sendWelcome(welcome, email, mail, fakeResend))
        : url.pathname === '/api/subscribers' ? await readSubscribers(subscribers, request, KEY)
        : url.pathname === '/api/newsletter' ? await newsletter(subscribers, request, KEY, mail, fakeResend)
        : url.pathname === '/api/unsubscribe' ? await unsubscribe(subscribers, request)
        : url.pathname === '/api/dogs' ? await readDogs(dogs, KEY)
        : url.pathname === '/api/dogs/posts' ? await addDog(dogs, request, KEY)
        : url.pathname === '/api/dogs/admin' ? await moderateDogs(dogs, request, KEY)
        : await readPhoto(dogs, url.pathname.replace('/api/dogs/photo/', ''));
      res.writeHead(reply.status, Object.fromEntries(reply.headers));
      return res.end(Buffer.from(await reply.arrayBuffer()));
    }
    const file = resolve(root, `.${decodeURIComponent(url.pathname)}`, url.pathname.endsWith('/') ? 'index.html' : '');
    if (!file.startsWith(root + sep)) throw new Error('outside');
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': types[extname(file)] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
