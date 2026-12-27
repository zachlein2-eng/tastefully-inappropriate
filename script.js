// Hide dated items once their day has passed.
{
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  for (const item of document.querySelectorAll('[data-until]')) item.hidden = item.dataset.until < today;
}

// On the group chat page, series cards filter the lines. Every line gets a copy button.
// Without JavaScript the cards simply jump to the full list.
const items = [...document.querySelectorAll('#line-list li')];
const cards = [...document.querySelectorAll('.cards a')];
const title = document.getElementById('lines-title');
const showAll = document.getElementById('show-all');
const status = document.getElementById('status');

if (cards.length) {
  const defaultTitle = title.textContent;

  function show(card) {
    for (const other of cards) other.toggleAttribute('aria-current', other === card);
    if (card) card.setAttribute('aria-current', 'true');
    for (const item of items) item.hidden = Boolean(card) && item.dataset.series !== card.dataset.series;
    title.textContent = card ? card.querySelector('img').alt : defaultTitle;
    showAll.hidden = !card;
    status.textContent = `${items.filter((item) => !item.hidden).length} lines shown`;
  }

  for (const card of cards) card.addEventListener('click', () => show(card));
  showAll.addEventListener('click', () => {
    show(null);
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
  });
}

if (navigator.clipboard) {
  for (const item of items) {
    const text = item.querySelector('p').textContent;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Copy';
    button.setAttribute('aria-label', `Copy: ${text}`);
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(text);
        button.textContent = 'Copied';
        status.textContent = 'Line copied';
      } catch {
        button.textContent = 'Failed';
        status.textContent = 'Could not copy that line';
      }
      setTimeout(() => { button.textContent = 'Copy'; }, 1600);
    });
    item.append(button);
  }
}
