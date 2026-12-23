// Approve or reject posts for The Bar. The key stays in this tab only.
const form = document.getElementById('key-form');
const list = document.getElementById('queue');
const note = document.getElementById('note');
let key = '';

async function call(body) {
  const reply = await fetch('/api/bar/admin', {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  const data = await reply.json().catch(() => ({}));
  if (!reply.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

function row(post, actions) {
  const item = document.createElement('article');
  const said = document.createElement('p');
  const by = document.createElement('p');
  said.textContent = post.text;
  by.textContent = `${post.name} on ${post.brand}${post.rating ? `, ${post.rating} out of 5` : ', reply'}`;
  item.append(said, by);
  for (const [action, label] of actions) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.addEventListener('click', async () => {
      for (const other of item.querySelectorAll('button')) other.disabled = true;
      try { await call({ id: post.id, action }); await load(); } catch (error) {
        note.textContent = error.message;
        for (const other of item.querySelectorAll('button')) other.disabled = false;
      }
    });
    item.append(button);
  }
  return item;
}

async function load() {
  const { waiting, pending, posts } = await call();
  note.textContent = `${waiting} waiting, ${posts.length} live`;
  const heading = document.createElement('h2');
  heading.textContent = 'Live now';
  list.replaceChildren(
    ...pending.map((post) => row(post, [['approve', 'Approve'], ['reject', 'Reject']])),
    heading,
    ...posts.toReversed().map((post) => row(post, [['remove', 'Remove']])),
  );
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  key = form.key.value;
  try { await load(); form.hidden = true; } catch (error) { note.textContent = error.message; }
});
