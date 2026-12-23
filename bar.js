// The Bar: shows approved posts and average ratings, and sends new posts for approval.
const form = document.getElementById('bar-form');
const feed = document.getElementById('bar-feed');
const result = document.getElementById('bar-result');
const replying = document.getElementById('replying');
const names = Object.fromEntries([...form.brand.options].filter((o) => o.value).map((o) => [o.value, o.textContent]));
let replyTo = null;

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
};
const when = (iso) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

function setReply(post) {
  replyTo = post?.id ?? null;
  replying.hidden = !post;
  document.getElementById('pick').hidden = Boolean(post);
  for (const field of document.querySelectorAll('#pick select, #pick input')) field.disabled = Boolean(post);
  if (post) {
    replying.querySelector('span').textContent = `Replying to ${post.name} about ${names[post.brand] ?? post.brand}`;
    form.scrollIntoView({ block: 'center' });
    form.name.focus({ preventScroll: true });
  }
}

function show({ posts, ratings }) {
  for (const spot of document.querySelectorAll('[data-rating]')) {
    const rating = ratings[spot.dataset.rating];
    if (rating) spot.textContent = `${(rating.total / rating.count).toFixed(1)} out of 5 (${rating.count})`;
  }
  const threads = posts.filter((post) => !post.replyTo).reverse();
  feed.replaceChildren();
  if (!threads.length) feed.append(el('p', "Nobody's said anything yet. First round is yours."));
  for (const post of threads) {
    const item = el('article');
    item.append(el('h3', names[post.brand] ?? post.brand), el('p', `${post.rating} out of 5`, 'score'), el('p', post.text, 'said'), el('p', `${post.name}, ${when(post.date)}`, 'by'));
    for (const reply of posts.filter((other) => other.replyTo === post.id)) {
      const box = el('div', '', 'reply');
      box.append(el('p', reply.text, 'said'), el('p', `${reply.name}, ${when(reply.date)}`, 'by'));
      item.append(box);
    }
    const button = el('button', 'Reply');
    button.type = 'button';
    button.setAttribute('aria-label', `Reply to ${post.name}`);
    button.addEventListener('click', () => setReply(post));
    item.append(button);
    feed.append(item);
  }
}

for (const button of document.querySelectorAll('[data-rate]')) {
  button.hidden = false;
  button.addEventListener('click', () => {
    setReply(null);
    form.brand.value = button.dataset.rate;
    form.scrollIntoView({ block: 'center' });
    form.querySelector('[name=rating]').focus({ preventScroll: true });
  });
}
document.getElementById('cancel-reply').addEventListener('click', () => setReply(null));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  result.textContent = 'Sending...';
  try {
    const reply = await fetch('/api/bar/posts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: form.name.value, text: form.text.value, over21: form.over21.checked, website: form.website.value,
        ...(replyTo ? { replyTo } : { brand: form.brand.value, rating: Number(form.rating.value) }),
      }),
    });
    const body = await reply.json().catch(() => ({}));
    if (!reply.ok) throw new Error(reply.status === 429 ? 'Slow down. Try again in a minute.' : body.error);
    form.reset();
    setReply(null);
    result.textContent = "Got it. It'll show up once we've checked it.";
  } catch (error) {
    result.textContent = error instanceof TypeError || !error.message ? "Couldn't send that. Try again in a minute." : error.message;
  }
  button.disabled = false;
});

fetch('/api/bar')
  .then((reply) => { if (!reply.ok) throw new Error(); return reply.json(); })
  .then(show)
  .catch(() => { feed.replaceChildren(el('p', "The conversation isn't loading right now. Try again in a minute.")); });
