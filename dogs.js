// Shows visitors' dogs, and shrinks a photo before sending it.
const section = document.getElementById('yours');
const form = document.getElementById('dog-form');
const feed = document.getElementById('dog-feed');
const result = document.getElementById('dog-result');
const preview = document.getElementById('dog-preview');

function card(dog) {
  const figure = document.createElement('figure');
  const image = document.createElement('img');
  const caption = document.createElement('figcaption');
  image.src = `/api/dogs/photo/${encodeURIComponent(dog.id)}`;
  image.width = dog.width;
  image.height = dog.height;
  image.loading = 'lazy';
  image.alt = dog.breed ? `${dog.dog}, ${dog.breed}` : `${dog.dog}, a visitor's dog`;
  caption.textContent = [dog.dog, dog.breed].filter(Boolean).join(', ') + (dog.owner ? `. Sent in by ${dog.owner}.` : '');
  figure.append(image, caption);
  return figure;
}

// Redrawing the photo makes it smaller and leaves its location data behind.
async function shrink(file) {
  const image = new Image();
  image.src = URL.createObjectURL(file);
  try {
    await image.decode().catch(() => { throw new Error("That photo won't open here. Try a JPEG or PNG."); });
    if (Math.min(image.naturalWidth, image.naturalHeight) < 300) throw new Error('That photo is too small. Try a bigger one.');
    const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    const pen = canvas.getContext('2d');
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.82); });
    if (!blob) throw new Error("That photo won't open here. Try a JPEG or PNG.");
    return blob;
  } finally {
    URL.revokeObjectURL(image.src);
  }
}

form.photo.addEventListener('change', () => {
  if (preview.src) URL.revokeObjectURL(preview.src);
  const [file] = form.photo.files;
  preview.hidden = !file;
  result.textContent = '';
  if (file) preview.src = URL.createObjectURL(file);
  else preview.removeAttribute('src');
});
preview.addEventListener('error', () => { preview.hidden = true; });

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('[type=submit]');
  button.disabled = true;
  result.textContent = 'Sending...';
  try {
    const body = new FormData();
    for (const name of ['dog', 'breed', 'owner', 'website']) body.append(name, form[name].value);
    body.append('agree', form.agree.checked ? 'yes' : '');
    body.append('photo', await shrink(form.photo.files[0]), 'dog.jpg');
    const reply = await fetch('/api/dogs/posts', { method: 'POST', body });
    const data = await reply.json().catch(() => ({}));
    if (!reply.ok) throw new Error(reply.status === 429 ? 'Slow down. Try again in a minute.' : data.error);
    form.reset();
    preview.hidden = true;
    result.textContent = "Good dog. The photo is up.";
    load().catch(() => { result.textContent = 'Good dog. The photo is up. Refresh the page to see it.'; });
  } catch (error) {
    result.textContent = error instanceof TypeError || !error.message ? "Couldn't send that. Try again in a minute." : error.message;
  }
  button.disabled = false;
});

async function load() {
  const reply = await fetch('/api/dogs');
  if (!reply.ok) throw new Error();
  const { open, dogs } = await reply.json();
  feed.replaceChildren(...dogs.toReversed().map(card));
  form.hidden = !open;
  section.hidden = !open && !dogs.length;
}
load().catch(() => {});
