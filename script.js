// Topic filters and copy buttons. The page reads fine without either.
const items = [...document.querySelectorAll('#line-list li')];
const filters = document.querySelector('.filters');
const status = document.getElementById('status');

filters.hidden = false;
filters.addEventListener('click', (event) => {
  const chosen = event.target.closest('button');
  if (!chosen) return;
  for (const button of filters.children) button.setAttribute('aria-pressed', button === chosen);
  const topic = chosen.dataset.topic;
  for (const item of items) item.hidden = topic !== 'all' && item.dataset.topic !== topic;
  status.textContent = `${items.filter((item) => !item.hidden).length} lines shown`;
});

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
