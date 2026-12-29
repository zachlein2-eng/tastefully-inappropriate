// Today's, tomorrow's and yesterday's games from ESPN's public scoreboard feed, refreshed every minute while the page is open.
const box = document.getElementById('scores');
const updated = document.getElementById('updated');
const tabs = [...document.querySelectorAll('[data-league]')];
let league = 'football/nfl';
let request = 0;
let games = [];
let loaded = false;
let picked = false;

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

const DAY = 24 * 60 * 60 * 1000;
const status = (event) => (event.competitions[0].status ?? event.status).type;
const key = (date) => date.toLocaleDateString('en-CA');
const easternKey = (date) => date.toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
// Noon avoids slipping a day when the clocks change.
const noon = (offset) => { const date = new Date(); date.setHours(12, 0, 0, 0); date.setDate(date.getDate() + offset); return date; };
const DAYS = [['Today', 0], ['Tomorrow', 1], ['Yesterday', -1]];

// Days go by the visitor's clock. A game still being played counts as today, even after midnight.
function dayOf(event) {
  if (status(event).state === 'in') return key(new Date());
  return event.competitions[0].timeValid === false ? easternKey(new Date(event.date)) : key(new Date(event.date));
}

function game(event) {
  const match = event.competitions[0];
  const { state, shortDetail, completed } = status(event);
  const item = el('article', undefined, state === 'in' ? 'live' : '');
  const time = match.timeValid === false ? 'Time to be announced' : new Date(event.date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  item.append(el('p', state === 'pre' ? time : state === 'in' ? `Live: ${shortDetail}` : shortDetail, 'when'));
  for (const side of [...match.competitors].sort((a) => (a.homeAway === 'away' ? -1 : 1))) {
    const line = el('p', undefined, side.winner ? 'team won' : 'team');
    line.append(el('span', side.team.shortDisplayName ?? side.team.displayName));
    if (state === 'in' || completed) line.append(el('b', side.score));
    item.append(line);
  }
  return item;
}

function show() {
  const order = { in: 0, pre: 1, post: 2 };
  box.replaceChildren(...DAYS.map(([name, offset]) => {
    const date = noon(offset);
    const list = games.filter((event) => dayOf(event) === key(date))
      .sort((a, b) => order[status(a).state] - order[status(b).state] || new Date(a.date) - new Date(b.date));
    const section = el('section');
    const title = el('h2', name);
    const grid = el('div', undefined, 'games');
    grid.append(...list.map(game));
    section.append(title, el('p', date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }), 'date'),
      list.length ? grid : el('p', `No games ${name.toLowerCase()}.`));
    return section;
  }));
}

// ESPN lists games by US Eastern date and takes one day at a time, so ask for each one that touches the visitor's three days.
async function fetchGames(id) {
  const from = noon(-1).getTime() - DAY / 2;
  const dates = new Set([0, 1, 2, 3, 4, 5, 6].map((n) => easternKey(new Date(Math.min(from + n * DAY / 2, from + 3 * DAY - 1))).replaceAll('-', '')));
  // Group 80 is the top division. Without it, a fall Saturday brings 100 or more games.
  const extra = id === 'football/college-football' ? '&groups=80&limit=300' : '';
  const replies = await Promise.all([...dates].map(async (date) => {
    const reply = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${id}/scoreboard?dates=${date}${extra}`, { signal: AbortSignal.timeout(15000) });
    if (!reply.ok) throw new Error();
    return (await reply.json()).events ?? [];
  }));
  const all = new Map(replies.flat().map((event) => [event.id, event]));
  return [...all.values()].filter((event) => event.competitions?.[0]?.competitors?.length === 2);
}

async function load() {
  const mine = ++request;
  try {
    const found = await fetchGames(league);
    if (mine !== request) return;
    games = found;
    loaded = true;
    // Until someone picks a league, open on the first one that plays today.
    const next = tabs[tabs.findIndex((tab) => tab.dataset.league === league) + 1];
    if (!picked && !games.some((event) => dayOf(event) === key(new Date()))) {
      if (next) return pick(next);
      picked = true;
      return pick(tabs[0]);
    }
    picked = true;
    show();
    updated.textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Times are yours. Scores from ESPN.`;
  } catch {
    if (mine !== request) return;
    updated.textContent = "Couldn't refresh the scores. Trying again in a minute.";
    // Redraw what we have, so yesterday's scores still drop off at midnight.
    if (loaded) show(); else box.replaceChildren();
  }
}

function pick(tab) {
  league = tab.dataset.league;
  games = [];
  loaded = false;
  for (const other of tabs) other.setAttribute('aria-pressed', other === tab);
  box.replaceChildren(el('p', 'Loading scores...'));
  return load();
}

for (const tab of tabs) tab.addEventListener('click', () => { picked = true; pick(tab); });
load();
setInterval(() => { if (!document.hidden) load(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
