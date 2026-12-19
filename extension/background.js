importScripts('lib.js', 'sync.js', 'author.js', 'feed.js', 'vault.js', 'cleanup.js');

// An optional defaults.local.json next to the manifest holds settings to start with (folder names,
// note extras). It only fills what is not set yet, so it never overrides a choice made in Settings.
async function seedLocalDefaults() {
  try {
    const wanted = await (await fetch(chrome.runtime.getURL('defaults.local.json'))).json();
    const have = await chrome.storage.local.get(Object.keys(wanted));
    const missing = Object.fromEntries(Object.entries(wanted).filter(([k]) => have[k] === undefined));
    if (Object.keys(missing).length) await chrome.storage.local.set(missing);
  } catch (e) { }      // no such file: nothing to seed
}
// Every read of the settings waits for this, so nothing is written to a default folder first.
const seeded = seedLocalDefaults();

const storage = {
  get: async keys => { await seeded; return chrome.storage.local.get(keys); },
  set: obj => chrome.storage.local.set(obj),
};
// separate key: sync.js rewrites "log" from its own copy, which would drop author entries
const addLog = async entry => {
  const { authorLog = [] } = await chrome.storage.local.get('authorLog');
  authorLog.push(entry);
  await chrome.storage.local.set({ authorLog: authorLog.slice(-50) });
};
const sync = self.__XBM2OBS_SYNC.createSync({ storage, fetchFn: (...a) => fetch(...a) });
const author = self.__XBM2OBS_AUTHOR.createAuthor({ storage, fetchFn: (...a) => fetch(...a), log: addLog });
const feed = self.__XBM2OBS_FEED.createFeed({ storage, fetchFn: (...a) => fetch(...a) });

// The warning before the daily feed cleanup. Clicking it opens the dashboard; its button keeps the digests.
const notifyCleanup = (title, message, { keep } = {}) => new Promise(done => chrome.notifications.create('feed-cleanup', {
  type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-128.png'), title, message, priority: 2, requireInteraction: true,
  buttons: keep ? [{ title: 'Keep the digests' }] : [],
}, done));
const cleanup = self.__XBM2OBS_CLEANUP.createCleanup({ storage, fetchFn: (...a) => fetch(...a), notify: notifyCleanup });

// tick() says when it wants to run next (the warning, then the delete); the 5-minute retry alarm is the safety net.
async function cleanupTick() {
  const r = await cleanup.tick().catch(() => null);
  await chrome.alarms.clear('cleanup');
  if (r && r.next) chrome.alarms.create('cleanup', { when: Math.max(r.next, Date.now() + 5000) });
  return r;
}

async function openDashboard(hash = '') {
  const url = chrome.runtime.getURL('ui/dashboard.html');
  const tab = (await chrome.tabs.query({})).find(t => t.url && t.url.startsWith(url));
  if (!tab) return chrome.tabs.create({ url: url + hash });
  await chrome.tabs.update(tab.id, { active: true, url: url + hash });
  await chrome.windows.update(tab.windowId, { focused: true });
}

chrome.notifications.onClicked.addListener(id => { if (id === 'feed-cleanup') { openDashboard('#feed'); chrome.notifications.clear(id); } });
chrome.notifications.onButtonClicked.addListener(async id => {
  if (id !== 'feed-cleanup') return;
  await cleanup.keep().catch(() => { });
  chrome.notifications.clear(id);
  openDashboard('#feed');
});

const FEED_KEYS = ['feedEnabled', 'feedRefresh', 'feedEvery', 'feedQuietStart', 'feedQuietEnd', 'feedCycle'];

// One-shot alarm, re-armed each time with ±20% jitter so reloads don't land on a fixed beat.
async function scheduleRefresh() {
  const s = await chrome.storage.local.get(FEED_KEYS);
  await chrome.alarms.clear('feed-refresh');
  if (s.feedEnabled && s.feedRefresh) {
    chrome.alarms.create('feed-refresh', { delayInMinutes: Math.max(10, s.feedEvery || 30) * (0.8 + Math.random() * 0.4) });
  }
}

function quiet(s, h = new Date().getHours()) {
  const a = s.feedQuietStart != null ? s.feedQuietStart : 1, b = s.feedQuietEnd != null ? s.feedQuietEnd : 7;
  return a === b ? false : a < b ? h >= a && h < b : h >= a || h < b;
}

// Reloads the x.com/home tab (opens a pinned one if none) unless you are looking at it.
async function refreshFeed() {
  await scheduleRefresh();
  const s = await chrome.storage.local.get(FEED_KEYS);
  if (!s.feedEnabled || !s.feedRefresh || quiet(s)) return;
  const tabs = await chrome.tabs.query({ url: ['https://x.com/home*', 'https://twitter.com/home*'] });
  let tab = tabs.find(t => t.pinned) || tabs[0];
  if (tab && tab.active) {
    const w = await chrome.windows.get(tab.windowId);
    if (w.focused) return;
  }
  if (tab) await chrome.tabs.reload(tab.id);
  else {
    // Chrome can run with no window open; a tab cannot be created then, so wait for the next alarm.
    if (!(await chrome.windows.getAll({ windowTypes: ['normal'] })).length) return;
    tab = await chrome.tabs.create({ url: 'https://x.com/home', pinned: true, active: false });
  }
  const cycle = (s.feedCycle || 0) + 1;
  await chrome.storage.local.set({
    feedCycle: cycle, feedLastRefresh: new Date().toISOString(),
    feedPlan: { tabId: tab.id, until: Date.now() + 120e3, tab: cycle % 2 ? 'Following' : 'For you', steps: 6 },
  });
}
chrome.storage.onChanged.addListener(ch => {
  if (ch.feedEnabled || ch.feedRefresh || ch.feedEvery) scheduleRefresh();
  if (ch.cleanupEnabled || ch.cleanupHour || ch.cleanupMinute || ch.cleanupWarnMin || ch.apiKey) cleanupTick();
  if (ch.apiKey || ch.baseUrl || ch.folder) ensureAdopted();
});

async function badge() {
  const { queue = [], apiKey } = await chrome.storage.local.get(['queue', 'apiKey']);
  const n = queue.length;
  await chrome.action.setBadgeText({ text: !apiKey ? '!' : n ? String(n) : '' });
  await chrome.action.setBadgeBackgroundColor({ color: !apiKey || n ? '#d97706' : '#16a34a' });
  await chrome.action.setTitle({ title: !apiKey ? 'X-vault: set the API key in Settings' : n ? `X-vault: ${n} waiting for Obsidian` : 'X-vault: up to date' });
}

// Before the first write to a vault folder, learn which posts it already holds (one search
// request). A new install or a new Chrome profile then never saves a post twice.
let adopting = null;
async function adoptVault() {
  const c = await storage.get(['apiKey', 'baseUrl', 'folder', 'adoptedFrom']);
  if (!c.apiKey) return false;
  const folder = c.folder || 'X Bookmarks';
  const where = `${c.baseUrl || 'http://127.0.0.1:27123'}|${folder}`;
  if (c.adoptedFrom === where) return true;
  try {
    const V = self.__XBM2OBS_VAULT;
    const rows = await V.fetchIndex(V.client({ baseUrl: c.baseUrl, apiKey: c.apiKey, fetchFn: (...a) => fetch(...a) }), folder);
    await sync.adopt(rows);
    await chrome.storage.local.set({ adoptedFrom: where });
    return true;
  } catch (e) { return false; }    // Obsidian closed: writes fail too and stay queued; the next run tries again
}
const ensureAdopted = () => (adopting = adopting || adoptVault().finally(() => { adopting = null; }));

async function run(items) { await ensureAdopted(); const r = await sync.submit(items); await badge(); return r; }

chrome.runtime.onInstalled.addListener(async () => {
  await seeded;
  const { known } = await chrome.storage.local.get('known');
  if (!known) await chrome.storage.local.set({ known: [], pending: {}, queue: [], log: [] });
  chrome.alarms.create('retry', { periodInMinutes: 5 });
  scheduleRefresh();
  cleanupTick();
  badge();
});
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create('retry', { periodInMinutes: 5 }); scheduleRefresh(); cleanupTick(); run([]); author.submit([]); });
chrome.alarms.onAlarm.addListener(a => {
  if (a.name === 'retry') { run([]); author.submit([]); feed.submit('retry', []); cleanupTick(); }
  else if (a.name === 'cleanup') cleanupTick();
  else if (a.name === 'feed-refresh') refreshFeed();
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || typeof msg.kind !== 'string') return;
  if (msg.kind === 'bookmarked' && msg.payload) run([{ id: String(msg.payload.id), tweet: msg.payload.tweet || null }]);
  else if (msg.kind === 'bookmarks-page' && Array.isArray(msg.payload)) run(msg.payload.map(t => ({ id: String(t.id), tweet: t })));
  else if (msg.kind === 'author-seen' && Array.isArray(msg.payload)) author.submit(msg.payload);
  else if (msg.kind === 'feed' && msg.payload && Array.isArray(msg.payload.list)) feed.submit(String(msg.payload.op || ''), msg.payload.list, msg.payload.diag);
  else if (msg.kind === 'feed-plan') {
    chrome.storage.local.get('feedPlan').then(async ({ feedPlan: p }) => {
      const mine = p && sender.tab && sender.tab.id === p.tabId && Date.now() < p.until;
      if (mine) await chrome.storage.local.remove('feedPlan');
      reply(mine ? { tab: p.tab, steps: p.steps } : null);
    });
    return true;
  }
  else if (msg.kind === 'feed-refresh-now') { refreshFeed().then(() => reply(true)); return true; }
  else if (msg.kind === 'retry') { Promise.all([run([]), author.submit([])]).then(([r]) => reply(r)); return true; }
  else if (msg.kind === 'open-dashboard') { openDashboard(typeof msg.hash === 'string' ? msg.hash : '').then(() => reply(true)); return true; }
  else if (msg.kind === 'cleanup-keep') {
    cleanup.keep(Array.isArray(msg.names) ? msg.names.map(String) : undefined)
      .then(r => { chrome.notifications.clear('feed-cleanup'); reply(r); }, e => reply({ error: String(e && e.message || e) }));
    return true;
  }
  else if (msg.kind === 'notice-dismiss') { cleanup.dropNotice(String(msg.id)).then(() => reply(true)); return true; }
  else if (msg.kind === 'notify-test') {
    chrome.notifications.create('feed-test', {
      type: 'basic', iconUrl: chrome.runtime.getURL('icons/icon-128.png'), title: 'Notifications work',
      message: 'The warning before the daily feed cleanup looks like this.',
    }, id => reply({ ok: !chrome.runtime.lastError && !!id, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : null }));
    return true;
  }
  else if (msg.kind === 'status') {
    Promise.all([
      storage.get(['queue', 'known', 'pending', 'log', 'authorLog', 'apiKey', 'baseUrl', 'folder', 'notices']),
      author.stats(),
      feed.status(),
      cleanup.status(),
    ]).then(([s, a, f, c]) => reply({
      feed: f, cleanup: c, notices: s.notices || [],
      queued: (s.queue || []).length, known: (s.known || []).length, pending: Object.keys(s.pending || {}).length,
      last: [...(s.log || []), ...(s.authorLog || [])].sort((x, y) => (x.at < y.at ? -1 : 1)).slice(-8).reverse(), hasKey: !!s.apiKey, baseUrl: s.baseUrl || 'http://127.0.0.1:27123', folder: s.folder || 'X Bookmarks',
      authors: a,
    }));
    return true;
  }
});
