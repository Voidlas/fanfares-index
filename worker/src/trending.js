import { WINDOWS } from '../../public/js/trending.js';
import { person } from './queries.js';

const createGroup = (item) => ({ ...item, payments: [], discussion: [] });
const emptyWindow = () => ({ msats: 0, previousMsats: 0, supporters: new Set(), purchases: 0, conversation: new Set() });

function summarize(group, now) {
  const { payments, discussion, ...item } = group;
  const latest = { payments: 0, conversation: 0 };
  const entries = Object.entries(WINDOWS).map(([key, seconds]) => [key, seconds, emptyWindow()]);
  for (const purchase of payments) {
    if (!purchase.at || purchase.at > now) continue;
    latest.payments = Math.max(latest.payments, purchase.at);
    for (const [, seconds, bucket] of entries) {
      const age = now - purchase.at;
      if (age < seconds) {
        bucket.msats += purchase.msats;
        bucket.purchases++;
        bucket.supporters.add(purchase.buyer);
      } else if (age < seconds * 2) {
        bucket.previousMsats += purchase.msats;
      }
    }
  }
  for (const signal of discussion) {
    if (!signal.at || signal.at > now) continue;
    latest.conversation = Math.max(latest.conversation, signal.at);
    for (const [, seconds, bucket] of entries) {
      if (now - signal.at < seconds) bucket.conversation.add(signal.author);
    }
  }
  const windows = Object.fromEntries(entries.map(([key, , bucket]) => {
    const sats = Math.floor(bucket.msats / 1000);
    const previousSats = Math.floor(bucket.previousMsats / 1000);
    const supporters = bucket.supporters.size;
    return [key, {
      sats, previousSats, supporters, purchases: bucket.purchases, conversation: bucket.conversation.size,
      momentum: supporters >= 2 ? Math.max(0, sats - previousSats) : 0
    }];
  }));
  return { ...item, latest, windows };
}

export function buildTrending(model, asOf, includeTest = false) {
  const events = new Map();
  const creators = new Map();
  for (const content of model.contents.values()) {
    if (content.deleted || (!includeTest && content.meta.isTest)) continue;
    const author = person(model, content.pubkey);
    events.set(content.address, createGroup({ id: content.address, title: content.meta.title, author }));
    if (!creators.has(content.pubkey)) creators.set(content.pubkey, createGroup({ id: content.pubkey, author }));
  }
  for (const purchase of model.purchases) {
    const event = events.get(purchase.address);
    if (!event) continue;
    event.payments.push(purchase);
    creators.get(event.author.pubkey).payments.push(purchase);
  }
  for (const signal of model.discussion) {
    for (const address of signal.addresses) {
      const event = events.get(address);
      if (!event || signal.author === event.author.pubkey) continue;
      event.discussion.push(signal);
      creators.get(event.author.pubkey).discussion.push(signal);
    }
  }
  return {
    asOf,
    events: [...events.values()].map((group) => summarize(group, asOf)),
    creators: [...creators.values()].map((group) => summarize(group, asOf))
  };
}

export function trendingNetwork(followGraph, viewer, creatorKeys) {
  const followed = followGraph.get(viewer);
  if (!followed) return null;
  const eligible = new Set(creatorKeys);
  const direct = [...followed].filter((key) => eligible.has(key));
  const via = {};
  for (const contact of followed) {
    for (const target of followGraph.get(contact) || []) {
      if (target === viewer || !eligible.has(target) || followed.has(target)) continue;
      via[target] = Math.min(3, (via[target] || 0) + 1);
    }
  }
  return { direct, via };
}
