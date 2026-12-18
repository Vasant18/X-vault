// Builds a copy of the extension pages that runs from file:// with a stubbed chrome.* and a
// stubbed Obsidian API, so the dashboard, popup and settings can be looked at (or screenshotted
// with headless Chrome) without loading the extension or touching the vault.
//   node tests/preview.js [--data snapshot.json] [--out /tmp/xbm-preview] [--dark | --light] [--no-notice] [--at 21:40]
// --at sets the time of day the pages believe it is, so a screenshot shows a full day of feed.
// snapshot.json: { search: <POST /search/ result>, digests: { "Digest … .md": "<markdown>" }, raw: { "YYYY-MM-DD-HH.jsonl": "<the file>" or <line count> },
//                  replies: { "<post id> YYYY-MM-DD HHMMSS.json": "<the file>" } }
// "Write 3 options" and "Ask about this post" are answered by a stand-in for digest.py --watch, with invented text.
const fs = require('fs');
const path = require('path');

const arg = name => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const src = path.resolve(__dirname, '../extension');
const out = arg('--out') || '/tmp/xbm-preview';
const pad = n => String(n).padStart(2, '0');
const now = new Date();
if (arg('--at')) now.setHours(...arg('--at').split(':').map(Number), 0, 0);
const shift = now.getTime() - Date.now();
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
  const pid = n => '22000000000000000' + pad(n);
  const picked = [];
  // drafts: [angle, text] pairs; the first is the one the pre-filled link carries.
  const pick = (n, action, who, age, meta, text, stats, why, ...drafts) => {
    picked.push({ n, who, text, age });
    return [
      `### ${n}. ${action === 'reply' ? '↩️ Reply' : '🔁 Quote'} · @${who} · ${age} ago`, `*${meta}*`, '', ...text.split('\n').map(l => (l ? '> ' + l : '>')), '',
      stats, '', `**Why:** ${why}`, '',
      ...drafts.flatMap(([angle, draft], k) => [`**${k ? 'Option ' + (k + 1) : 'Draft ' + (action === 'reply' ? 'reply' : 'quote post')} · ${angle}:**`, '```text', draft, '```']),
      `[${action === 'reply' ? 'Reply' : 'Quote'} on X (opens pre-filled)](https://x.com/intent/tweet?${action === 'reply' ? 'in_reply_to=' + pid(n) + '&' : 'url=https%3A%2F%2Fx.com%2F' + who + '%2Fstatus%2F' + pid(n) + '&'}text=draft) · [Open post](https://x.com/${who}/status/${pid(n)})`, ''];
  };
  const md = ['---', 'type: feed-digest', `created: ${day(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`, 'picks: 5', '---', '', '# Feed digest', '',
    '*96 posts seen since 09:05 · 96 shortlisted · 5 picks · deleted in the nightly cleanup unless you keep it. Drafts are never posted for you.*', '',
    '## What your feed was about', '- Agents in production and how to test them', '- Rate limiting and queues at scale', '- Hiring loops for senior engineers', '',
    '## 🔥 Reply in the next hour', '',
    ...pick(1, 'reply', 'ada_codes', '12m', '84.0K followers · you follow', 'How would you design a rate limiter that works across three regions?\n\nAsking because every answer I see assumes one Redis.', '❤ 212 · 🔁 18 · 💬 31 · 👁 9.4K', 'A fresh design question from someone you follow, in your area.',
      ['trade-off question', 'token bucket per region, plus a global budget that syncs every few hundred ms. you accept a small over-admit at the edges. what is your tolerance for that?'],
      ['concrete design', 'local counters per region, gossip the usage every 200 ms, and keep 10% of the budget as headroom. no cross-region call on the request path.'],
      ['counterpoint', 'do you need one global limit at all? per-region limits sized by traffic share are simpler, and the failure mode is easier to explain.']),
    '## 👍 Worth it today', '',
    ...pick(2, 'reply', 'tara_ml', '3h', '12.0K followers', 'Agents need evals before they need more tools.', '❤ 540 · 🔁 61 · 💬 44 · 👁 31.0K', 'A popular take where you can add a concrete method.',
      ['practical tip', 'agreed. the cheapest eval is a list of 30 real tasks and a diff of the tool calls between runs. most regressions show up there first.'],
      ['question', 'what do you grade on: the final answer, or the path it took? we found the path catches problems the answer hides.'],
      ['experience', 'we added tools for a month and quality went down. one week of evals told us which two tools were the problem.']),
    ...pick(3, 'quote', 'jun_infra', '5h', '3.1K followers · you follow', 'Read replicas are not a caching strategy.', '❤ 88 · 🔁 9 · 💬 12 · 👁 4.0K', 'Short post, clear point, and you have a story that fits.',
      ['your take', 'the tell is replica lag showing up as a product bug. if stale reads hurt, you wanted a cache with a stated freshness, not a second database.'],
      ['rule of thumb', 'replicas scale reads you can afford to be slightly wrong about. a cache is for reads you have decided how wrong they may be.'],
      ['light humour', 'a read replica is a cache you cannot invalidate and still pay database prices for.']),
    ...pick(4, 'reply', 'kay_dev', '6h', '45.0K followers', 'What does a staff engineer actually do all week?', '❤ 301 · 🔁 22 · 💬 97 · 👁 22.0K', 'Many replies, but few with specifics.',
      ['specifics', 'mostly writing: the doc that stops two teams building the same thing, and the review that asks the question nobody wanted to ask.'],
      ['question', 'does it change with company size? at 50 people it looked like building, at 500 it looked like deciding what not to build.'],
      ['short', 'fewer commits, more decisions that other people can build on.']),
    '## 🤷 Optional', '',
    ...pick(5, 'reply', 'omar_sec', '9h', '7.5K followers', 'Rotate your keys before you need to.', '❤ 64 · 🔁 5 · 💬 8 · 👁 2.9K', 'On topic, lower reach.',
      ['add a step', 'and practise the rotation. the first time should not be during an incident.'],
      ['question', 'how often is often enough? we settled on 90 days, mostly so the runbook never goes stale.'],
      ['practical tip', 'put the rotation in CI on a schedule. a key that rotates itself has no expiry day to forget.']),
  ].join('\n');
  // The feed log: one JSON line per post, in hour files, as the extension writes them.
  const lines = {};
  const add = (when, r) => { const f = `${day(when)}-${pad(when.getHours())}.jsonl`; (lines[f] = lines[f] || []).push(JSON.stringify(r)); };
  const post = (id, who, text, when, extra = {}) => ({ id, seenAt: when.toISOString(), op: 'HomeTimeline', handle: who, name: who, url: `https://x.com/${who}/status/${id}`, text,
    iso: new Date(when.getTime() - Math.floor(rnd() * 9 * 3600e3)).toISOString(), likes: Math.floor(Math.pow(rnd(), 3) * 4000), retweets: Math.floor(rnd() * 90), replies: Math.floor(Math.pow(rnd(), 2) * 160),
    views: Math.floor(rnd() * 90000), followers: Math.floor(Math.pow(rnd(), 2) * 250000), following: rnd() < 0.3, verified: false, inReplyToHandle: null, retweetedBy: null, quoted: null, media: [], links: [], ...extra });
  const hours = [];
  for (let t = new Date(now); day(t) === day(now) && hours.length < 16; t = new Date(t.getTime() - 3600e3)) hours.push(new Date(t));
  const all = Object.values(posts).flat();
  let k = 100;
  for (const h of hours) for (let i = 4 + Math.floor(rnd() * 22); i > 0; i--) add(h, post('22000000000000' + String(k++).padStart(5, '0'), people[Math.floor(rnd() * people.length)], all[Math.floor(rnd() * all.length)] + '.', h));
  for (const p of picked) add(now, post(pid(p.n), p.who, p.text, new Date(now.getTime() - 10 * 60e3), { following: p.n % 2 === 1 }));
  const raw = Object.fromEntries(Object.entries(lines).map(([f, l]) => [f, l.join('\n') + '\n']));
  const stamp = `${day(now)} ${pad(now.getHours())}${pad(now.getMinutes())}00`;
  const replies = { [`2200000000000000100 ${stamp}.json`]: JSON.stringify({ id: '2200000000000000100', action: 'reply', options: [
    { angle: 'question', text: 'which part surprised you most when you ran it for real?' },
    { angle: 'experience', text: 'we tried this last year. the hard part was not the idea, it was keeping it boring enough to run every day.' },
    { angle: 'practical tip', text: 'start with the smallest version that someone else can run without you. everything after that is easier.' }] }) };
  return { search, digests: { [name]: md }, raw, replies };
}

const data = arg('--data') ? JSON.parse(fs.readFileSync(arg('--data'), 'utf8')) : sample();
const deleteAt = new Date(now); deleteAt.setHours(23, 30, 0, 0);
const status = {
  queued: 0, known: data.search.length, pending: 0, hasKey: true, baseUrl: 'http://127.0.0.1:27123', folder: 'X Bookmarks',
  last: [{ at: new Date(now - 40 * 60e3).toISOString(), written: 3 }, { at: new Date(now - 5 * 3600e3).toISOString(), written: 1, upgraded: 1 },
    { at: new Date(now - 26 * 3600e3).toISOString(), failed: 2, error: 'Failed to fetch' }],
  authors: { folder: 'X Authors', authors: [{ handle: 'sam_builds', notes: 38, threads: 4, cut: 0, waiting: 0 }] },
  feed: { enabled: true, refresh: true, queued: 0, today: Object.values(data.raw).reduce((a, b) => a + (typeof b === 'number' ? b : b.split('\n').filter(Boolean).length), 0), lastWrite: now.toISOString(), lastRefresh: new Date(now - 14 * 60e3).toISOString(), lastError: null, followerKeys: null },
  cleanup: { enabled: true, hour: 23, minute: 30, warnMin: 30, archive: 'X Feed Archive', folder: 'X Feed', deleteAt: deleteAt.getTime(), warnAt: deleteAt.getTime() - 30 * 60e3, warned: true, kept: [], last: { at: now - 21 * 3600e3, boundary: 0, digests: 4, raw: 15, kept: 1, error: null } },
  notices: process.argv.includes('--no-notice') ? [] : [{ id: 'cleanup-warning', kind: 'warning', at: now.getTime(), deleteAt: deleteAt.getTime(), digests: Object.keys(data.digests).length, raw: 6,
    text: `Your feed is deleted at 23:30: ${Object.keys(data.digests).length} digest and 6 hours of logged posts.` }],
};

const stub = `
if (${shift}) {
  const Real = Date;
  window.Date = class extends Real {
    constructor(...a) { if (a.length) super(...a); else super(Real.now() + ${shift}); }
    static now() { return Real.now() + ${shift}; }
  };
}
const DATA = ${JSON.stringify({ search: data.search, digests: data.digests, raw: data.raw, replies: data.replies || {}, status })};
const store = { baseUrl: 'http://127.0.0.1:27123', apiKey: 'preview', folder: 'X Bookmarks', feedFolder: 'X Feed', authors: ['sam_builds'], feedEnabled: true, feedRefresh: true, uiTheme: ${JSON.stringify(process.argv.includes('--dark') ? 'dark' : process.argv.includes('--light') ? 'light' : 'system')} };
window.chrome = {
  storage: { local: { get: async k => Object.fromEntries([].concat(k).map(x => [x, store[x]])), set: async o => { Object.assign(store, o); } }, onChanged: { addListener() { }, removeListener() { } } },
  runtime: { getURL: p => p, openOptionsPage() { location.href = 'options.html'; },
    sendMessage: async m => m.kind === 'status' ? DATA.status : m.kind === 'cleanup-keep' ? { kept: Object.keys(DATA.digests), folder: 'X Feed Archive' } : m.kind === 'notify-test' ? { ok: true } : true },
};
const answer = (body, type = 'application/json') => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status: 200, headers: { 'Content-Type': type } });
// Stands in for digest.py --watch: a request file is answered a moment later with three drafts.
const two = n => String(n).padStart(2, '0');
function writeOptions(file, req) {
  const d = new Date();
  const ask = file.endsWith('.ask');
  const id = file.replace('.ask', '');
  const name = id + ' ' + d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()) + ' ' + two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds()) + (ask ? ' ask' : '') + '.json';
  if (ask) {
    DATA.replies[name] = JSON.stringify({ id, kind: 'ask', question: req.question,
      answer: 'An idempotency key is an id the client sends with a request, so a retry is recognised and not run twice. The post is about payments, where a timeout and a retry would otherwise charge the card two times. The diagram it mentions is an image, which I cannot see.' });
    return;
  }
  const funny = /funny/.test(req.note || '');
  DATA.replies[name] = JSON.stringify({ id, action: req.action, options: funny ? [
    { angle: 'dry', text: 'we retried a payment once. the customer was very loyal that month' },
    { angle: 'understated', text: 'one diagram. our version of this is a 40 page doc nobody opens' },
    { angle: 'self-own', text: 'learned this the day our retry logic worked perfectly' }] : [
    { angle: 'question', text: 'where do you keep the keys, and for how long' },
    { angle: 'counterpoint', text: "works until two services disagree on what counts as the same request. that's where it got us" },
    { angle: 'practical tip', text: "store the response with the key, not just the key. then a retry gets the same answer back" }] });
}
window.fetch = async (url, o = {}) => {
  const p = decodeURIComponent(new URL(url).pathname);
  if (p === '/') return answer({ status: 'OK', authenticated: true });
  if (p === '/search/') return answer(DATA.search);
  if (p === '/vault/X Feed/') return answer({ files: [...Object.keys(DATA.digests), 'raw/', 'replies/'] });
  if (p === '/vault/X Feed/raw/') return answer({ files: Object.keys(DATA.raw) });
  if (p === '/vault/X Feed/replies/') return answer({ files: Object.keys(DATA.replies) });
  if (p.startsWith('/vault/X Feed/replies/')) return answer(DATA.replies[p.split('/').pop()] || '{}');
  if (p.startsWith('/vault/X Feed/requests/')) {
    if (o.method === 'PUT') setTimeout(writeOptions, 2500, p.split('/').pop().replace(/\.json$/, ''), JSON.parse(o.body));
    return new Response(null, { status: 204 });
  }
  if (p.startsWith('/vault/X Feed/raw/')) { const f = DATA.raw[p.split('/').pop()]; return answer(typeof f === 'number' ? 'x\\n'.repeat(f) : f || '', 'text/plain'); }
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
