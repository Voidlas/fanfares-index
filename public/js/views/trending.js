import { get } from '../api.js';
import { decodeNpub } from '../nostr.js';
import { trendingOptions } from '../trending.js';
import { avatar, date, displayName, esc, num, personHref, plural, releaseHref, satsShort, segmented } from '../ui.js';

const periods = [['24h', '24h'], ['7d', '7 days'], ['30d', '30 days'], ['1y', '1 year']];
const metrics = [
  ['sats', 'Sats earned'], ['supporters', 'Paying supporters'], ['purchases', 'Purchases'],
  ['conversation', 'Conversation'], ['momentum', 'Momentum']
];
const previousText = {
  sats: 'Last paid', supporters: 'Last paid', purchases: 'Last purchase',
  conversation: 'Last discussion', momentum: 'Last paid'
};

function figure(row, metric) {
  if (metric === 'sats') return `${satsShort(row.sats)} sats`;
  if (metric === 'supporters') return plural(row.supporters, 'supporter');
  if (metric === 'purchases') return plural(row.purchases, 'purchase');
  if (metric === 'conversation') return plural(row.conversation, 'participant');
  return row.momentum ? `+${satsShort(row.momentum)} sats` : '—';
}

function rowHTML(row, rank, metric, kind) {
  const event = kind === 'events';
  const href = event ? releaseHref(row.id) : personHref(row.id);
  const name = event ? row.title : displayName(row.author);
  const reason = row.direct ? 'You follow this creator'
    : row.via ? `Followed by ${row.via >= 3 ? '3+' : row.via} you follow` : '';
  const detail = row.earlier ? `${previousText[metric]} ${date(row.latestAt)}`
    : metric === 'momentum' ? `${num(row.sats)} sats this window · ${num(row.previousSats)} previous`
      : metric === 'sats' ? plural(row.supporters, 'paying supporter')
        : metric === 'conversation' ? 'Distinct accounts in replies and reposts' : `${num(row.sats)} sats earned`;
  return `<li><a class="trending-row" href="${href}">
    <span class="trending-rank">${rank}</span>${avatar(row.author, 38)}
    <span class="trending-person"><strong>${esc(name)}</strong><small>${event ? `${esc(displayName(row.author))} · ` : ''}${esc(detail)}${reason ? ` · ${reason}` : ''}</small></span>
    <strong class="trending-value">${row.earlier && metric === 'momentum' ? '—' : figure(row, metric)}</strong>
  </a></li>`;
}

export async function renderTrending(main, query) {
  document.title = 'Trending · Fanfares Index';
  const state = trendingOptions(Object.fromEntries(query));
  let pubkey = '';
  let sequence = 0;
  main.innerHTML = `<section class="trending-view">
    <header class="trending-header"><h1>Trending</h1><p>See who’s getting support and what people are talking about.</p></header>
    <div class="trending-controls">
      <div id="trend-kind"></div>
      <div id="trend-period"></div>
      <label class="trending-metric">Rank by <select id="trend-metric">${metrics.map(([key, label]) =>
        `<option value="${key}"${state.metric === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    </div>
    <details class="trending-personalize">
      <summary>Personalize with a Nostr key</summary>
      <form id="trend-form">
        <label for="trend-pubkey">Public key or npub</label>
        <div><input id="trend-pubkey" placeholder="npub1…" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="64" required>
        <button class="btn" type="submit">Personalize</button><button class="btn" id="trend-reset" type="button" hidden>Clear</button></div>
      </form>
    </details>
    <div id="trend-status" class="trending-status" aria-live="polite"></div>
    <div id="trend-results" class="trending-results" aria-busy="true"></div>
  </section>`;
  const results = main.querySelector('#trend-results');
  const status = main.querySelector('#trend-status');
  const key = main.querySelector('#trend-pubkey');
  const reset = main.querySelector('#trend-reset');

  function update() {
    const filters = new URLSearchParams({ kind: state.kind, period: state.period, metric: state.metric });
    history.replaceState(null, '', `#/trending?${filters}`);
    return load();
  }

  async function load() {
    const mine = ++sequence;
    results.setAttribute('aria-busy', 'true');
    status.textContent = 'Loading trending…';
    try {
      const data = await get('/api/trending', { ...state, pubkey });
      if (mine !== sequence || !results.isConnected) return;
      const active = data.items.filter((row) => !row.earlier);
      const older = data.items.filter((row) => row.earlier);
      const subject = state.kind === 'events' ? 'event' : 'creator';
      const context = pubkey ? data.personalized ? 'For you' : 'Global · no public follow list in this snapshot' : 'Global';
      status.textContent = `${context} · ${plural(data.activeCount, subject)} with activity in ${periods.find(([id]) => id === state.period)[1]} · Snapshot ${date(data.asOf)}`;
      results.innerHTML = `${active.length ? `<ol>${active.map((row, i) => rowHTML(row, i + 1, state.metric, state.kind)).join('')}</ol>` : '<p class="trending-empty">No activity for this metric in this window.</p>'}
        ${older.length ? `<h2>Earlier activity</h2><ol start="${active.length + 1}">${older.map((row, i) => rowHTML(row, active.length + i + 1, state.metric, state.kind)).join('')}</ol>` : ''}`;
    } catch (error) {
      if (mine !== sequence || !results.isConnected) return;
      status.textContent = 'Trending is unavailable.';
      results.innerHTML = `<p class="trending-empty">${esc(error.message)}</p>`;
    } finally {
      if (mine === sequence) results.setAttribute('aria-busy', 'false');
    }
  }

  segmented(main.querySelector('#trend-kind'), [['creators', 'Creators'], ['events', 'Events']], state.kind, (value) => { state.kind = value; update(); }, 'Rankings');
  segmented(main.querySelector('#trend-period'), periods, state.period, (value) => { state.period = value; update(); }, 'Time window');
  main.querySelector('#trend-metric').addEventListener('change', (event) => { state.metric = event.target.value; update(); });
  main.querySelector('#trend-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const value = key.value.trim().toLowerCase();
    const decoded = decodeNpub(value) || (/^[a-f0-9]{64}$/.test(value) ? value : '');
    if (!decoded) {
      key.setCustomValidity('Enter an npub or a 64-character hexadecimal public key.');
      key.reportValidity();
      return;
    }
    pubkey = decoded;
    reset.hidden = false;
    load();
  });
  key.addEventListener('input', () => key.setCustomValidity(''));
  reset.addEventListener('click', () => {
    pubkey = '';
    key.value = '';
    key.setCustomValidity('');
    reset.hidden = true;
    load();
  });
  await load();
}
