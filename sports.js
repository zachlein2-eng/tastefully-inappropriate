// Latest scores from ESPN's public scoreboard feed, refreshed every minute while the page is open.
const box = document.getElementById('scores');
const updated = document.getElementById('updated');
const tabs = [...document.querySelectorAll('[data-league]')];
let league = 'football/nfl';
let request = 0;

const el = (tag, text, className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};

function game(event) {
  const match = event.competitions[0];
  const { state, shortDetail } = (match.status ?? event.status).type;
  const item = el('article', undefined, state === 'in' ? 'live' : '');
  const start = new Date(event.date);
  const day = start.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  const time = start.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  item.append(el('p', state === 'pre' ? `${day}, ${time}` : state === 'in' ? `Live: ${shortDetail}` : `${shortDetail}, ${day}`, 'when'));
  for (const side of [...match.competitors].sort((a) => (a.homeAway === 'away' ? -1 : 1))) {
    const line = el('p', undefined, side.winner ? 'team won' : 'team');
    line.append(el('span', side.team.shortDisplayName ?? side.team.displayName));
    if (state !== 'pre') line.append(el('b', side.score));
    item.append(line);
  }
  return item;
}

async function load() {
  const mine = ++request;
  try {
    const reply = await fetch(`https://site.api.espn.com/apis/site/v2/sports/${league}/scoreboard`, { signal: AbortSignal.timeout(15000) });
    if (!reply.ok) throw new Error();
    const { events = [] } = await reply.json();
    if (mine !== request) return;
    const order = { in: 0, post: 1, pre: 2 };
    const state = (event) => (event.competitions[0].status ?? event.status).type.state;
    const games = events.filter((event) => event.competitions?.[0]?.competitors?.length === 2);
    games.sort((a, b) => order[state(a)] - order[state(b)] || (state(a) === 'post' ? -1 : 1) * (new Date(a.date) - new Date(b.date)));
    box.replaceChildren(...(games.length ? games.map(game) : [el('p', 'No games on the board. Go outside.')]));
    updated.textContent = `Updated ${new Date().toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}. Scores from ESPN.`;
  } catch {
    if (mine !== request) return;
    updated.textContent = "Couldn't refresh the scores. Trying again in a minute.";
    if (!box.querySelector('article')) box.replaceChildren();
  }
}

for (const tab of tabs) {
  tab.addEventListener('click', () => {
    league = tab.dataset.league;
    for (const other of tabs) other.setAttribute('aria-pressed', other === tab);
    box.replaceChildren(el('p', 'Loading scores...'));
    load();
  });
}
load();
setInterval(() => { if (!document.hidden) load(); }, 60000);
