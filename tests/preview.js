// Builds a copy of the extension pages that runs from file:// with a stubbed chrome.* and a
// stubbed Obsidian API, so the dashboard, popup and settings can be looked at (or screenshotted
// with headless Chrome) without loading the extension or touching the vault.
//   node tests/preview.js [--data snapshot.json] [--out /tmp/xbm-preview] [--dark | --light] [--no-notice]
// snapshot.json: { search: <POST /search/ result>, digests: { "Digest … .md": "<markdown>" }, raw: { "YYYY-MM-DD-HH.jsonl": <lines> } }
const fs = require('fs');
const path = require('path');

const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const src = path.resolve(__dirname, '../extension');
const out = arg('--out') || '/tmp/xbm-preview';
const pad = n => String(n).padStart(2, '0');
const now = new Date();
const day = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function sample() {
  // Invented accounts and posts, so the preview and the README screenshots show nobody's real bookmarks.
  const people = ['ada_codes', 'grace_ops', 'linus_dev', 'mira_j', 'kay_dev', 'sam_builds', 'northwind', 'ines_ux', 'omar_sec', 'tara_ml', 'jun_infra', 'leo_writes'];
  const posts = {
    ai: ['Agents need evals before they need more tools', 'What a context window actually costs you', 'Small models are enough for most routing', 'Prompt caching cut our bill by a third'],
    'system-design': ['Design a rate limiter for three regions', 'Idempotency keys explained with one diagram', 'Why your queue needs a dead letter path', 'Read replicas are not a caching strategy'],
    programming: ['Ten Git commands I use every day', 'Stop mocking the database in every test', 'A tour of Go generics after two years'],
    career: ['How I prepare for a senior interview loop', 'What a staff engineer does all week', 'Negotiating an offer without a competing one'],
    security: ['The bug bounty report that paid the most', 'Rotate your keys before you need to', 'Threat model your side project in an hour'],
    design: ['Type scales that work on small screens', 'Empty states are part of the product', 'A colour palette from one brand colour'],
    startups: ['Charge earlier than feels comfortable', 'Our first ten customers came from replies'],
    finance: ['Index funds and nothing else for a decade'],
    general: ['A reading list for long flights', 'Notes from a year of writing daily'],
  };
  const topics = Object.keys(posts);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const search = [];
  for (let i = 0; i < 1280; i++) {
    const back = Math.floor(Math.pow(rnd(), 1.7) * 360);
    const d = new Date(now.getTime() - back * 86400e3 - Math.floor(rnd() * 20) * 3600e3);
    const who = people[Math.floor(rnd() * rnd() * people.length)];
    const topic = topics[Math.floor(rnd() * rnd() * topics.length)];
    const text = posts[topic][Math.floor(rnd() * posts[topic].length)];
    search.push({ filename: `X Bookmarks/${day(d)} ${who} - ${text}${i % 9 ? '' : ' part ' + (i % 7 + 2)}.md`,
      result: [d.getTime() + Math.floor(rnd() * 30) * 3600e3, { tags: ['bookmark', 'topic/' + topic], author: who, handle: '@' + who, url: `https://x.com/${who}/status/${2e18 + i}`, date: day(d) }] });
  }
  const at = new Date(now.getTime() - 50 * 60e3);
  const name = `Digest ${day(at)} ${pad(at.getHours())}${pad(at.getMinutes())}.md`;
  const pick = (n, action, who, age, meta, text, stats, why, draft) => [
    `### ${n}. ${action === 'reply' ? '↩️ Reply' : '🔁 Quote'} · @${who} · ${age} ago`, `*${meta}*`, '', ...text.split('\n').map(l => (l ? '> ' + l : '>')), '',
    stats, '', `**Why:** ${why}`, '', `**Draft ${action === 'reply' ? 'reply' : 'quote post'}:**`, '```text', draft, '```',
    `[${action === 'reply' ? 'Reply' : 'Quote'} on X (opens pre-filled)](https://x.com/intent/tweet?${action === 'reply' ? 'in_reply_to=' + (100 + n) + '&' : 'url=https%3A%2F%2Fx.com%2F' + who + '%2Fstatus%2F' + (100 + n) + '&'}text=draft) · [Open post](https://x.com/${who}/status/${100 + n})`, ''];
  const md = ['---', 'type: feed-digest', `created: ${day(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`, 'picks: 5', '---', '', '# Feed digest', '',
    '*96 posts seen since 09:05 · 96 shortlisted · 5 picks · deleted in the nightly cleanup unless you keep it. Drafts are never posted for you.*', '',
    '## What your feed was about', '- Agents in production and how to test them', '- Rate limiting and queues at scale', '- Hiring loops for senior engineers', '',
    '## 🔥 Reply in the next hour', '',
    ...pick(1, 'reply', 'ada_codes', '12m', '84.0K followers · you follow', 'How would you design a rate limiter that works across three regions?\n\nAsking because every answer I see assumes one Redis.', '❤ 212 · 🔁 18 · 💬 31 · 👁 9.4K', 'A fresh design question from someone you follow, in your area.', 'token bucket per region, plus a global budget that syncs every few hundred ms. you accept a small over-admit at the edges. what is your tolerance for that?'),
    '## 👍 Worth it today', '',
    ...pick(2, 'reply', 'tara_ml', '3h', '12.0K followers', 'Agents need evals before they need more tools.', '❤ 540 · 🔁 61 · 💬 44 · 👁 31.0K', 'A popular take where you can add a concrete method.', 'agreed. the cheapest eval is a list of 30 real tasks and a diff of the tool calls between runs. most regressions show up there first.'),
    ...pick(3, 'quote', 'jun_infra', '5h', '3.1K followers · you follow', 'Read replicas are not a caching strategy.', '❤ 88 · 🔁 9 · 💬 12 · 👁 4.0K', 'Short post, clear point, and you have a story that fits.', 'the tell is replica lag showing up as a product bug. if stale reads hurt, you wanted a cache with a stated freshness, not a second database.'),
    ...pick(4, 'reply', 'kay_dev', '6h', '45.0K followers', 'What does a staff engineer actually do all week?', '❤ 301 · 🔁 22 · 💬 97 · 👁 22.0K', 'Many replies, but few with specifics.', 'mostly writing: the doc that stops two teams building the same thing, and the review that asks the question nobody wanted to ask.'),
    '## 🤷 Optional', '',
    ...pick(5, 'reply', 'omar_sec', '9h', '7.5K followers', 'Rotate your keys before you need to.', '❤ 64 · 🔁 5 · 💬 8 · 👁 2.9K', 'On topic, lower reach.', 'and practise the rotation. the first time should not be during an incident.'),
  ].join('\n');
  const raw = {};
  for (let hh = 7; hh <= now.getHours(); hh++) raw[`${day(now)}-${pad(hh)}.jsonl`] = 4 + Math.floor(rnd() * 26);
  return { search, digests: { [name]: md }, raw };
}

const data = arg('--data') ? JSON.parse(fs.readFileSync(arg('--data'), 'utf8')) : sample();
const deleteAt = new Date(now); deleteAt.setHours(23, 30, 0, 0);
const status = {
  queued: 0, known: data.search.length, pending: 0, hasKey: true, baseUrl: 'http://127.0.0.1:27123', folder: 'X Bookmarks',
  last: [{ at: new Date(now - 40 * 60e3).toISOString(), written: 3 }, { at: new Date(now - 5 * 3600e3).toISOString(), written: 1, upgraded: 1 },
    { at: new Date(now - 26 * 3600e3).toISOString(), failed: 2, error: 'Failed to fetch' }],
  authors: { folder: 'X Authors', authors: [{ handle: 'sam_builds', notes: 38, threads: 4, cut: 0, waiting: 0 }] },
  feed: { enabled: true, refresh: true, queued: 0, today: Object.values(data.raw).reduce((a, b) => a + b, 0), lastWrite: now.toISOString(), lastRefresh: new Date(now - 14 * 60e3).toISOString(), lastError: null, followerKeys: null },
  cleanup: { enabled: true, hour: 23, minute: 30, warnMin: 30, archive: 'X Feed Archive', folder: 'X Feed', deleteAt: deleteAt.getTime(), warnAt: deleteAt.getTime() - 30 * 60e3, warned: true, kept: [], last: { at: now - 21 * 3600e3, boundary: 0, digests: 4, raw: 15, kept: 1, error: null } },
  notices: process.argv.includes('--no-notice') ? [] : [{ id: 'cleanup-warning', kind: 'warning', at: now.getTime(), deleteAt: deleteAt.getTime(), digests: Object.keys(data.digests).length, raw: 6,
    text: `Your feed is deleted at 23:30: ${Object.keys(data.digests).length} digest and 6 hours of logged posts.` }],
};

const stub = `
const DATA = ${JSON.stringify({ search: data.search, digests: data.digests, raw: data.raw, status })};
const store = { baseUrl: 'http://127.0.0.1:27123', apiKey: 'preview', folder: 'X Bookmarks', feedFolder: 'X Feed', authors: ['sam_builds'], feedEnabled: true, feedRefresh: true, uiTheme: ${JSON.stringify(process.argv.includes('--dark') ? 'dark' : process.argv.includes('--light') ? 'light' : 'system')} };
window.chrome = {
  storage: { local: { get: async k => Object.fromEntries([].concat(k).map(x => [x, store[x]])), set: async o => { Object.assign(store, o); } }, onChanged: { addListener() { }, removeListener() { } } },
  runtime: { getURL: p => p, openOptionsPage() { location.href = 'options.html'; },
    sendMessage: async m => m.kind === 'status' ? DATA.status : m.kind === 'cleanup-keep' ? { kept: Object.keys(DATA.digests), folder: 'X Feed Archive' } : m.kind === 'notify-test' ? { ok: true } : true },
};
const answer = (body, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'Content-Type': type } });
window.fetch = async (url, o = {}) => {
  const p = decodeURIComponent(new URL(url).pathname);
  if (p === '/') return answer({ status: 'OK', authenticated: true });
  if (p === '/search/') return answer(DATA.search);
  if (p === '/vault/X Feed/') return answer({ files: [...Object.keys(DATA.digests), 'raw/'] });
  if (p === '/vault/X Feed/raw/') return answer({ files: Object.keys(DATA.raw) });
  if (p.startsWith('/vault/X Feed/raw/')) return answer('x\\n'.repeat(DATA.raw[p.split('/').pop()] || 0), 'text/plain');
  if (p.startsWith('/vault/X Feed/')) return answer(DATA.digests[p.split('/').pop()] || '', 'text/markdown');
  if (p.startsWith('/vault/')) return answer({ files: new Array(DATA.search.length).fill('x') });
  return answer({});
};
`;

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
fs.writeFileSync(path.join(out, 'stub.js'), stub);
// The stub is a classic script placed before the page's own scripts, so it runs first.
for (const page of ['options.html', 'ui/dashboard.html', 'ui/popup.html']) {
  const f = path.join(out, page);
  const stubPath = page.startsWith('ui/') ? '../stub.js' : 'stub.js';
  if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/<script (type="module"[^>]*)?src=/, m => `<script src="${stubPath}"></script>\n${m}`));
}

console.log(`preview written to ${out} (open ${out}/ui/dashboard.html)`);
