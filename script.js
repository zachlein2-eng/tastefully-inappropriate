// Hide dated items once their day has passed.
{
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  for (const item of document.querySelectorAll('[data-until]')) item.hidden = item.dataset.until < today;
}
