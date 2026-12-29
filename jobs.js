// Remembers the job search to-do list on this device only. Nothing is sent anywhere.
const boxes = [...document.querySelectorAll('.todo input')];
const count = document.querySelector('#todo-count');
const KEY = 'job-todo';
let done = [];
try { done = JSON.parse(localStorage.getItem(KEY)) || []; } catch { /* private browsing */ }
const show = () => {
  const n = boxes.filter((b) => b.checked).length;
  count.textContent = n === boxes.length ? 'All done. Now go apply for something.' : `${n} of ${boxes.length} done`;
};
for (const box of boxes) {
  if (done.includes(box.id)) box.checked = true;
  box.addEventListener('change', () => {
    try { localStorage.setItem(KEY, JSON.stringify(boxes.filter((b) => b.checked).map((b) => b.id))); } catch { /* still works, just forgets */ }
    show();
  });
}
show();

// Copy buttons need the browser's clipboard, so they stay hidden without it.
if (navigator.clipboard) for (const button of document.querySelectorAll('[data-copy]')) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.closest('.script').querySelector('p').textContent);
      button.textContent = 'Copied';
    } catch { button.textContent = 'Select the text to copy it'; }
    setTimeout(() => { button.textContent = 'Copy'; }, 2000);
  });
}
