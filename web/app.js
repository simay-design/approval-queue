import { openStore } from './store.js';
import { reply } from './reply.js';

const UNDO_MS = 6000;
const REFRESH_MS = 15000;
const DAY = 864e5;
const KIND = { mail: 'Mail', post: 'Post', design: 'Design', release: 'Release' };
const YES = { mail: 'Approve and send', post: 'Approve and publish', design: 'Approve', release: 'Approve and release' };

const $ = (selector) => document.querySelector(selector);
// All text goes in as text, never as HTML: drafts are written by agents.
function el(tag, props = {}, ...children) {
  const { dataset, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  Object.assign(node.dataset, dataset);
  node.append(...children.filter((child) => child != null));
  return node;
}

let store;
let items = [];
let current = null;
let mode = 'read'; // read | edit | decline
let typed = '';
let pending = null; // a decision that can still be undone
let shortcutsOn = localStorage.getItem('shortcuts') !== 'off';

const isWaiting = (item) => !item.decision && pending?.id !== item.id;
const soonest = (a, b) =>
  (a.blocked_from ? Date.parse(a.blocked_from) : Infinity) - (b.blocked_from ? Date.parse(b.blocked_from) : Infinity) ||
  Date.parse(a.created_at) - Date.parse(b.created_at);
const waiting = () => items.filter(isWaiting).sort((a, b) => soonest(a, b) || 0);
const decided = () => items.filter((item) => item.decision)
  .sort((a, b) => Date.parse(b.decision.decided_at) - Date.parse(a.decision.decided_at));
const holdsUp = (item) => item.blocked_from && Date.parse(item.blocked_from) < Date.now() + DAY;
const selected = () => items.find((item) => item.id === current);

function duration(ms) {
  const minutes = Math.max(1, Math.round(ms / 6e4));
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 48 * 60) return `${Math.round(minutes / 60)} h`;
  return `${Math.round(minutes / 1440)} days`;
}
function when(iso) {
  const date = new Date(iso);
  if (date < Date.now()) return `${duration(Date.now() - date)} late`;
  const time = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const midnight = new Date().setHours(24, 0, 0, 0);
  if (date < midnight) return `Today ${time}`;
  if (date < midnight + DAY) return `Tomorrow ${time}`;
  return date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
}

function row(item) {
  const outcome = item.decision?.outcome;
  const button = el('button', { type: 'button', dataset: { id: item.id }, onclick: () => open(item.id) },
    el('span', { className: 'title', textContent: item.title }),
    outcome
      ? el('span', { className: `when ${outcome}`, textContent: outcome === 'approved' ? 'Approved' : 'Declined' })
      : item.blocked_from && el('span', { className: holdsUp(item) ? 'when stops' : 'when', textContent: when(item.blocked_from) }),
    el('span', { className: 'sub', textContent: outcome ? item.agent : item.blocks ?? `${item.agent}, nothing is waiting on it` }));
  if (item.id === current) button.setAttribute('aria-current', 'true');
  return el('li', {}, button);
}

function renderList() {
  const queue = waiting();
  const groups = [
    ['Holds up work within a day', queue.filter(holdsUp)],
    ['Can wait', queue.filter((item) => !holdsUp(item))],
    ['Decided', decided()],
  ].filter(([, rows]) => rows.length);
  $('#list').replaceChildren(...groups.map(([name, rows]) =>
    el('section', {}, el('h3', { textContent: name }), el('ul', {}, ...rows.map(row)))));

  const urgent = queue.filter(holdsUp).length;
  $('#summary').textContent = !queue.length ? 'Nothing is waiting for you.'
    : `${queue.length} waiting. ${urgent ? `${urgent} will hold up work within a day.` : 'Nothing is urgent.'}`;
}

function facts(item) {
  const rows = [];
  if (item.blocks) {
    rows.push(el('dt', { textContent: 'If you do not answer' }),
      el('dd', { className: holdsUp(item) && !item.decision ? 'stops' : '' },
        item.decision ? item.blocks : `${when(item.blocked_from)}: ${item.blocks}`));
  }
  rows.push(el('dt', { textContent: 'Why it needs you' }), el('dd', { textContent: item.reason }));
  return el('dl', { className: 'facts' }, ...rows);
}

const action = (label, key, onclick, className = '') =>
  el('button', { type: 'button', className, onclick }, label, shortcutsOn && key ? el('kbd', { textContent: key, ariaHidden: 'true' }) : null);

function actions(item) {
  if (mode === 'edit') {
    return [action('Approve my version', '', approve, 'primary'), action('Cancel', 'Esc', () => setMode('read'))];
  }
  if (mode === 'decline') {
    return [
      el('label', {}, 'What should change? ', el('span', { textContent: `${item.agent} reads this before trying again.` }),
        el('textarea', { id: 'note', value: typed, oninput: (event) => { typed = event.target.value; event.target.setCustomValidity(''); } })),
      action('Decline', '', decline, 'primary'), action('Cancel', 'Esc', () => setMode('read')),
    ];
  }
  return [action(YES[item.kind], 'A', approve, 'primary'), action('Edit', 'E', () => setMode('edit')), action('Decline', 'R', () => setMode('decline'), 'push')];
}

function renderDetail() {
  const item = selected();
  document.body.classList.toggle('reading', Boolean(item));
  if (!item) {
    $('#detail').replaceChildren(el('div', { className: 'empty' },
      el('h2', { textContent: 'Nothing is waiting for you' }),
      el('p', { textContent: 'When an agent needs a decision, it shows up here with the full draft and the reason it needs you.' })));
    return;
  }
  const { decision } = item;
  const shown = decision?.final_draft ?? item.draft;
  $('#detail').replaceChildren(
    el('div', { className: 'scroll' },
      el('button', { type: 'button', className: 'quiet back', textContent: 'Back to the queue', onclick: () => open(null) }),
      el('h2', { textContent: item.title, tabIndex: -1 }),
      el('p', { className: 'meta', textContent: `${KIND[item.kind]}, prepared by ${item.agent} ${duration(Date.now() - Date.parse(item.created_at))} ago` }),
      facts(item),
      mode === 'edit' && !decision
        ? el('textarea', { id: 'edited', ariaLabel: 'Draft', value: typed, oninput: (event) => { typed = event.target.value; } })
        : el('p', { className: 'draft', textContent: shown }),
      decision && el('section', { className: 'agent-view' },
        el('h3', { textContent: `What ${item.agent} is told` }),
        el('pre', { textContent: reply(item, decision) }))),
    ...(decision ? [] : [el('div', { className: 'actions' }, ...actions(item))]));
}

function render() { renderList(); renderDetail(); }

function open(id) {
  current = id; mode = 'read'; typed = '';
  render();
  if (id) $('#detail h2')?.focus({ preventScroll: true });
  if (innerWidth <= 860) scrollTo(0, 0);
}
function setMode(next) {
  mode = next;
  typed = next === 'edit' ? selected().draft : '';
  renderDetail();
  ($('#edited') ?? $('#note') ?? $('.actions .primary'))?.focus();
}

function approve() {
  const { draft } = selected();
  if (mode === 'edit' && !typed.trim()) return $('#edited').focus();
  const changed = mode === 'edit' && typed !== draft;
  hold({ outcome: 'approved', note: null, final_draft: changed ? typed : null });
}
function decline() {
  const note = $('#note');
  if (!typed.trim()) {
    note.setCustomValidity('Say what should change, so the next draft is better.');
    return note.reportValidity();
  }
  hold({ outcome: 'declined', note: typed.trim(), final_draft: null });
}

// Nothing is saved until the undo time is over. If the page closes before that,
// the item is still waiting, which is the safe way to fail.
async function hold(decision) {
  const { id, title } = selected();
  await commit();
  const queue = waiting().map((item) => item.id);
  const next = queue[queue.indexOf(id) + 1] ?? queue.find((other) => other !== id) ?? null;
  pending = { id, decision, timer: setTimeout(commit, UNDO_MS) };
  toast(`${decision.outcome === 'approved' ? 'Approved' : 'Declined'}: ${title}`, true);
  // On a phone, go back to the list. On a wide screen, move to the next item.
  open(innerWidth <= 860 ? null : next);
}
async function commit() {
  if (!pending) return;
  const { id, decision, timer } = pending;
  clearTimeout(timer);
  pending = null;
  toast('');
  const item = items.find((other) => other.id === id);
  item.decision = { ...decision, decided_at: new Date().toISOString() };
  try {
    await store.decide(id, decision);
  } catch (error) {
    item.decision = null;
    toast(`"${item.title}" was not saved and is still waiting. ${error.message}`);
  }
  render();
}
function undo() {
  const { id, timer } = pending;
  clearTimeout(timer);
  pending = null;
  toast('');
  open(id);
}
function toast(message, canUndo = false) {
  $('#toast').hidden = !message;
  $('#toast span').textContent = message;
  $('#toast button').hidden = !canUndo;
}

function renderShortcuts() {
  $('#shortcuts').textContent = shortcutsOn ? 'Shortcuts on: J K A E R' : 'Shortcuts off';
  $('#shortcuts').setAttribute('aria-pressed', shortcutsOn);
}
$('#shortcuts').onclick = () => {
  shortcutsOn = !shortcutsOn;
  localStorage.setItem('shortcuts', shortcutsOn ? 'on' : 'off');
  renderShortcuts();
  renderDetail();
};
$('#toast button').onclick = undo;

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && mode !== 'read') return setMode('read');
  if (!shortcutsOn || event.metaKey || event.ctrlKey || event.altKey || event.target.matches('input, textarea')) return;
  const key = event.key.toLowerCase();
  if (key === 'z' && pending) return undo();
  if (key === 'j' || key === 'k') {
    const order = [...document.querySelectorAll('#list [data-id]')].map((button) => button.dataset.id);
    const next = order[order.indexOf(current) + (key === 'j' ? 1 : -1)];
    if (next) { open(next); $('#list [aria-current]').scrollIntoView({ block: 'nearest' }); }
    return;
  }
  const item = selected();
  if (!item || item.decision || mode !== 'read') return;
  const run = { a: approve, e: () => setMode('edit'), r: () => setMode('decline') }[key];
  if (run) { event.preventDefault(); run(); }
});

async function refresh() {
  try {
    items = await store.load();
  } catch (error) {
    return toast(`The queue could not be refreshed. ${error.message}`);
  }
  renderList();
  // Never redraw the item under someone who is reading or typing.
  if (!current || !selected()) renderDetail();
}
async function start() {
  $('#signin').hidden = true;
  $('#app').hidden = false;
  items = await store.load();
  current = innerWidth > 860 ? waiting()[0]?.id ?? null : null;
  render();
  setInterval(() => { if (!document.hidden) refresh(); }, REFRESH_MS);
}

renderShortcuts();
store = await openStore();
if (await store.signedIn()) await start();
else {
  $('#signin').hidden = false;
  $('#signin').onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.target);
    try {
      await store.signIn(form.get('email'), form.get('password'));
      await start();
    } catch (error) { $('#signin-error').textContent = error.message; }
  };
}
