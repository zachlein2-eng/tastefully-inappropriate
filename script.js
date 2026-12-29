// Hide dated items once their day has passed.
{
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  for (const item of document.querySelectorAll('[data-until]')) item.hidden = item.dataset.until < today;
}

// Join or leave the email list without leaving the page.
for (const form of document.querySelectorAll('.signup')) {
  const result = form.querySelector('[role=status]');
  const button = form.querySelector('button');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    button.disabled = true;
    result.textContent = '';
    try {
      const reply = await fetch(form.getAttribute('action'), { method: 'POST', body: new FormData(form) });
      const data = await reply.json().catch(() => ({}));
      if (!reply.ok) throw new Error(data.error || (reply.status === 429 ? 'Slow down a second, then try again.' : ''));
      result.textContent = form.dataset.done;
      form.email.value = '';
    } catch (error) {
      result.textContent = (!(error instanceof TypeError) && error.message) || "That didn't go through. Try again.";
    }
    button.disabled = false;
  });
}
