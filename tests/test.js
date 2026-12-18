const assert = require('assert');
const L = require('../extension/lib.js');
const { createSync } = require('../extension/sync.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

// 1. note template
const fx = require('./fixtures.json');
const first = L.buildNote(fx[0]);
ok(first.filename === '2026-10-12 ada_codes - LLM agents are like interns give them a crisp spec.md', 'file name is date, handle and the start of the post');
ok(first.md === `---
type: bookmark
tags: [bookmark, topic/ai]
source: X
author: "Ada Codes"
handle: "@ada_codes"
url: https://x.com/ada_codes/status/2109378763305767194
date: 2026-10-12
---

# @ada_codes: LLM agents are like interns give them a crisp spec

- **Author:** Ada Codes (@ada_codes) · **Date:** 2026-10-12 · [View on X](https://x.com/ada_codes/status/2109378763305767194)
- **Likes:** 12,034 · **Reposts:** 1,200 · **Views:** 980,123

## Post

LLM agents are like interns: give them a crisp spec.
Then review everything — "trust but verify".

## Quoted

**@grace_ops** — https://x.com/grace_ops/status/1

> line one
> line two

## Links
- https://example.com/a

## Media
- https://pbs.twimg.com/media/x.jpg — diagram
`, 'the whole note: frontmatter, header lines, post, quoted post, links, media');
const media = L.buildNote(fx[1]);
ok(/^author: "Ana \\"UI\\" Lee"$/m.test(media.md) && / - video only\.md$/.test(media.filename) && /\*\(no text, media only\)\*/.test(media.md), 'quotes in a name are escaped; a post without text is named by its media');
const dom = L.buildNote(fx[2]);
ok(/\[!note\] Read from the page, not the API/.test(dom.md) && dom.md.indexOf('[!note]') < dom.md.indexOf('## Post'), 'a post read from the page says so above the text');
ok(/QT /.test(L.buildNote(fx[3]).filename), 'a post with only a quoted post is named after it');
const extra = L.buildNote(fx[0], { frontmatter: '\nstatus: unread\nrating:  \n\n', block: '> [!tip] Mine\n\n## My notes\n' });
ok(extra.md.includes('date: 2026-10-12\nstatus: unread\nrating:\n---'), 'extra frontmatter lines land in the header, trimmed');
ok(extra.md.includes('· **Views:** 980,123\n\n> [!tip] Mine\n\n## My notes\n\n## Post\n'), 'extra text sits between the header lines and the post');
ok(L.buildNote(fx[0], {}).md === first.md && L.buildNote(fx[0], { frontmatter: '  ', block: '\n' }).md === first.md, 'empty extras change nothing');
ok(L.classify('kafka redis sharding latency') === 'system-design' && L.classify('zzz') === 'general', 'topics come from keywords, with a general fallback');
ok(/tags: \[bookmark, area\/ai\]/.test(L.buildNote(fx[0], { tagPrefix: 'area' }).md) && /tags: \[bookmark, area\/general\]/.test(L.placeholderNote('2109297685392175488', { tagPrefix: 'area' }).md), 'the topic tag prefix is a setting');
const ph = L.placeholderNote('2109297685392175488');
ok(/capture: pending/.test(ph.md) && /^\d{4}-\d\d-\d\d i - pending 2109297685392175488\.md$/.test(ph.filename), 'placeholder note');

// 2. GraphQL parsing: bookmark-list walk skips quoted tweets; cache walk keeps them
const gql = { data: { bookmark_timeline_v2: { timeline: { instructions: [{ entries: [{ content: { itemContent: { tweet_results: { result: {
  __typename: 'Tweet', rest_id: '2109378763305767194',
  core: { user_results: { result: { core: { screen_name: 'ada_codes', name: 'Ada Codes' } } } },
  legacy: { full_text: 'see https://t.co/abc', entities: { urls: [{ url: 'https://t.co/abc', expanded_url: 'https://example.com/a', display_url: 'example.com/a' }] }, favorite_count: 5, retweet_count: 1 },
  quoted_status_result: { result: { __typename: 'Tweet', rest_id: '1', core: { user_results: { result: { legacy: { screen_name: 'grace_ops' } } } }, legacy: { full_text: 'quoted' } } },
} } } } }] }] } } } };
const top = []; L.walk(gql, t => top.push(t), true);
ok(top.length === 1 && top[0].id === '2109378763305767194', 'bookmark walk returns only the bookmarked tweet');
ok(top[0].text === 'see https://example.com/a', 't.co link expanded in text');
ok(top[0].quoted && top[0].quoted.handle === 'grace_ops', 'quoted tweet attached');
ok(top[0].date === '2026-10-11', 'date from snowflake id (UTC, same as Python)');
const all = []; L.walk(gql, t => all.push(t), false);
ok(all.map(t => t.id).sort().join() === '1,2109378763305767194', 'cache walk also keeps the quoted tweet');
ok(L.opOf('https://x.com/i/api/graphql/abc123/CreateBookmark') === 'CreateBookmark', 'opOf');

// 3. sync engine against a fake vault
function fakeVault(files = {}) {
  const calls = []; let down = false;
  const fetchFn = async (url, o = {}) => {
    if (down) throw new TypeError('Failed to fetch');
    const rel = decodeURIComponent(url.split('/vault/')[1]); calls.push([o.method, rel]);
    if (o.method === 'GET') return { ok: rel in files, status: rel in files ? 200 : 404 };
    if (o.method === 'PUT') { files[rel] = o.body; return { ok: true, status: 204 }; }
    if (o.method === 'DELETE') { delete files[rel]; return { ok: true, status: 204 }; }
  };
  return { files, calls, fetchFn, setDown: v => { down = v; } };
}
function memStore(init) { const s = { ...init }; return { get: async k => Object.fromEntries(k.map(x => [x, s[x]])), set: async o => Object.assign(s, o), s }; }

(async () => {
  const v = fakeVault({ 'X Bookmarks/2026-10-12 ada_codes - LLM agents are like interns give them a crisp spec.md': 'old' });
  const st = memStore({ apiKey: 'k', known: ['111'] });
  const sync = createSync({ storage: st, fetchFn: v.fetchFn });

  let r = await sync.submit([{ id: '111', tweet: fx[2] }]);
  ok(r.written === 0 && Object.keys(v.files).length === 1, 'already-known tweet is skipped');

  r = await sync.submit([{ id: fx[0].id, tweet: fx[0] }]);
  ok(r.written === 1, 'new tweet written');
  ok('X Bookmarks/2026-10-12 ada_codes - LLM agents are like interns give them a crisp spec (767194).md' in v.files, 'filename collision gets the id suffix');

  r = await sync.submit([{ id: fx[0].id, tweet: fx[0] }]);
  ok(r.written === 0, 'same tweet twice is written once');

  r = await sync.submit([{ id: '2109297685392175488', tweet: null }]);
  ok(r.placeholder === 1 && st.s.pending['2109297685392175488'], 'no text -> pending placeholder');
  const phName = st.s.pending['2109297685392175488'];
  ok(/capture: pending/.test(v.files['X Bookmarks/' + phName]), 'placeholder note carries capture: pending');

  const full = { ...fx[2], id: '2109297685392175488', url: 'https://x.com/dom_user/status/2109297685392175488', dom: false };
  r = await sync.submit([{ id: full.id, tweet: full }]);
  ok(r.upgraded === 1 && !('X Bookmarks/' + phName in v.files) && !st.s.pending[full.id], 'placeholder upgraded and old file removed');

  v.setDown(true);
  r = await sync.submit([{ id: fx[1].id, tweet: fx[1] }, { id: fx[3].id, tweet: fx[3] }]);
  ok(r.failed >= 1 && st.s.queue.length === 2, 'Obsidian closed -> both stay queued');
  v.setDown(false);
  r = await sync.submit([]);
  ok(r.written === 2 && st.s.queue.length === 0, 'queue drains when Obsidian is back');

  const st2 = memStore({});
  r = await createSync({ storage: st2, fetchFn: v.fetchFn }).submit([{ id: '5', tweet: fx[0] }]);
  ok(r.error === 'no API key set' && st2.s.queue.length === 1, 'no API key -> queued, nothing written');

  // 4. a fresh install adopts what the vault already holds
  const v3 = fakeVault({});
  const st3 = memStore({ apiKey: 'k' });
  const sync3 = createSync({ storage: st3, fetchFn: v3.fetchFn });
  const rows = [
    { f: 'a.md', u: `https://x.com/ada_codes/status/${fx[0].id}`, p: 0 },
    { f: '2026-10-12 i - pending 2109297685392175488.md', u: 'https://x.com/i/status/2109297685392175488', p: 1 },
    { f: 'no url.md', u: '', p: 0 },
    { f: 'other site.md', u: 'https://example.com/post/5', p: 0 },
  ];
  let a = await sync3.adopt(rows);
  ok(a.added === 2 && a.known === 2, 'posts already in the vault become known; notes without a post link are ignored');
  ok(st3.s.pending['2109297685392175488'] === '2026-10-12 i - pending 2109297685392175488.md', 'a placeholder in the vault stays pending');
  r = await sync3.submit([{ id: fx[0].id, tweet: fx[0] }]);
  ok(r.written === 0 && Object.keys(v3.files).length === 0, 'an adopted post is not written again');
  r = await sync3.submit([{ id: '2109297685392175488', tweet: { ...fx[2], id: '2109297685392175488', dom: false } }]);
  ok(r.upgraded === 1, 'an adopted placeholder still fills in');
  a = await sync3.adopt(rows);
  ok(a.added === 0, 'adopting twice adds nothing');
  const st4 = memStore({ apiKey: 'k', noteFrontmatter: 'status: unread', noteBlock: '## My notes' });
  const v4 = fakeVault({});
  await createSync({ storage: st4, fetchFn: v4.fetchFn }).submit([{ id: fx[0].id, tweet: fx[0] }]);
  ok(/\nstatus: unread\n---/.test(Object.values(v4.files)[0]) && /## My notes\n\n## Post/.test(Object.values(v4.files)[0]), 'the extras from Settings reach the written note');

  console.log(`all ${pass} checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
