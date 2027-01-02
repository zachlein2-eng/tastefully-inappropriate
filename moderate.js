// Send the newsletter, download the email list, remove dog photos, and approve or reject anything waiting. The key stays in this tab only.
const form = document.getElementById('key-form');
const queues = document.getElementById('queue');
const note = document.getElementById('note');
let key = '';

const el = (tag, text) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  return node;
};

async function call(url, body) {
  const reply = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  if (reply.ok && /^(image\/jpeg|text\/csv)/.test(reply.headers.get('content-type'))) return reply.blob();
  const data = await reply.json().catch(() => ({}));
  if (!reply.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

const QUEUES = [
  ['Dog photos', '/api/dogs/admin', (dog, isLive) => {
    const image = el('img');
    image.alt = `Photo of ${dog.dog}`;
    image.width = dog.width;
    image.height = dog.height;
    if (isLive) {
      image.loading = 'lazy';
      image.src = `/api/dogs/photo/${encodeURIComponent(dog.id)}`;
    } else call(`/api/dogs/admin?photo=${encodeURIComponent(dog.id)}`)
      .then((blob) => {
        image.addEventListener('load', () => URL.revokeObjectURL(image.src), { once: true });
        image.src = URL.createObjectURL(blob);
      })
      .catch(() => { image.alt = "This photo didn't load. Don't approve it unseen."; });
    return [image, el('p', [dog.dog, dog.breed].filter(Boolean).join(', ')), el('p', dog.owner && `Sent in by ${dog.owner}`)];
  }],
  ['The bar', '/api/bar/admin', (post) => [
    el('p', post.text),
    el('p', `${post.name} on ${post.brand}${post.rating ? `, ${post.rating} out of 5` : ', reply'}`),
  ]],
];

function row(url, content, id, actions) {
  const item = el('article');
  item.append(...content);
  for (const [action, label] of actions) {
    const button = el('button', label);
    button.type = 'button';
    button.addEventListener('click', async () => {
      for (const other of item.querySelectorAll('button')) other.disabled = true;
      try { await call(url, { id, action }); await load(); } catch (error) {
        note.textContent = error.message;
        for (const other of item.querySelectorAll('button')) other.disabled = false;
      }
    });
    item.append(button);
  }
  return item;
}

function download(list, label) {
  const button = el('button', label);
  button.type = 'button';
  button.addEventListener('click', async () => {
    button.disabled = true;
    try {
      const link = el('a');
      link.href = URL.createObjectURL(await call(`/api/subscribers?list=${list}`));
      link.download = list === 'on' ? 'subscribers.csv' : 'unsubscribed.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
      note.textContent = '';
    } catch (error) { note.textContent = error.message; }
    button.disabled = false;
  });
  return button;
}

// The newsletter. Each request sends one batch, so this keeps asking until nobody is left.
const mail = document.getElementById('mail');
const at = (id) => document.getElementById(id);
const DRAFT = 'newsletter-draft';
let issue = crypto.randomUUID();
let people = 0;
const count = (n) => `${n} ${n === 1 ? 'person' : 'people'}`;
const busy = (on) => { for (const item of mail.querySelectorAll('button')) item.disabled = on; };
const draft = () => ({ subject: mail.subject.value, body: mail.body.value });
const say = (text) => { at('mail-note').textContent = text; };
try { Object.entries(JSON.parse(localStorage.getItem(DRAFT)) ?? {}).forEach(([name, value]) => { mail[name].value = value; }); } catch { /* no saved draft */ }
mail.addEventListener('input', () => { try { localStorage.setItem(DRAFT, JSON.stringify(draft())); } catch { /* not saved */ } });

async function mailJob(work) {
  busy(true);
  say('');
  try { await work(); } catch (error) { say(error.message); }
  busy(false);
}

async function sendAll(body) {
  let result;
  do {
    result = await call('/api/newsletter', body);
    say(`Sent to ${count(result.sent)}, ${result.left} to go. Keep this page open.`);
  } while (result.left);
  say(`Done. Sent to ${count(result.sent)}.`);
}

async function loadMail() {
  const { missing, issues } = await call('/api/newsletter');
  at('mail-setup').textContent = missing.length ? `Sending isn't set up yet. Add ${missing.join(', ')} in Netlify, then redeploy. You can write and preview now.` : `This goes to ${count(people)}.`;
  at('send').hidden = missing.length > 0;
  at('unfinished').replaceChildren(...issues.filter((i) => !i.done).map((i) => {
    const box = el('p', `"${i.subject}" stopped after ${count(i.sent)}. `);
    const button = el('button', 'Continue');
    button.type = 'button';
    button.addEventListener('click', () => mailJob(async () => { try { await sendAll({ action: 'continue', id: i.id }); } finally { await loadMail(); } }));
    box.append(button);
    return box;
  }));
  const done = issues.filter((i) => i.done);
  at('past').replaceChildren(...(done.length ? [el('h3', 'Already sent')] : []), ...done.map((i) => el('p', `${i.subject}, ${new Date(i.date).toLocaleDateString()}, ${count(i.sent)}`)));
  mail.hidden = false;
}

at('add-story').addEventListener('change', ({ target }) => {
  const story = target.selectedOptions[0];
  if (!story.value) return;
  const text = `## ${story.textContent}\n\n${story.dataset.text}\n\n[Read it](https://tastefullyinappropriate.com/stories/${story.value})`;
  mail.body.value = [mail.body.value.trim(), text].filter(Boolean).join('\n\n');
  target.value = '';
});
const preview = (message) => mailJob(async () => {
  const { html } = await call('/api/newsletter', { action: 'preview', ...message });
  at('mail-preview').srcdoc = html;
  at('mail-preview').hidden = false;
});
at('preview').addEventListener('click', () => preview(draft()));
at('welcome').addEventListener('click', ({ currentTarget: { dataset } }) => preview({ subject: dataset.subject, body: dataset.body }));
at('test').addEventListener('click', () => mailJob(async () => {
  await call('/api/newsletter', { action: 'test', to: at('test-to').value, ...draft() });
  say('Test sent. Check your inbox, and your spam folder.');
}));
mail.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!confirm(`Send "${mail.subject.value}" to ${count(people)}? You can't take it back.`)) return;
  mailJob(async () => {
    try {
      await sendAll({ action: 'send', id: issue, ...draft() });
      mail.reset();
      try { localStorage.removeItem(DRAFT); } catch { /* nothing saved */ }
      issue = crypto.randomUUID();
    } finally { await loadMail(); }
  });
});

async function load() {
  const [list, ...all] = await Promise.all(['/api/subscribers', ...QUEUES.map(([, url]) => url)].map((url) => call(url)));
  note.textContent = '';
  people = list.on;
  await loadMail();
  queues.replaceChildren(
    el('h2', 'Email list'),
    el('p', `${list.on} subscribed, ${list.off} unsubscribed`),
    download('on', 'Download subscribers'),
    download('off', 'Download unsubscribed'),
    ...QUEUES.flatMap(([title, url, content], i) => {
    const { waiting, pending, posts } = all[i];
    return [
      el('h2', title),
      el('p', `${waiting} waiting, ${posts.length} live`),
      ...pending.map((post) => row(url, content(post), post.id, [['approve', 'Approve'], ['reject', 'Reject']])),
      ...(posts.length ? [el('h3', 'Live now')] : []),
      ...posts.toReversed().map((post) => row(url, content(post, true), post.id, [['remove', 'Remove']])),
    ];
  }));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  key = form.key.value;
  try { await load(); form.hidden = true; } catch (error) { note.textContent = error.message; }
});
