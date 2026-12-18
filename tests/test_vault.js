// Dashboard data: index rows from the search answer, statistics, the dot calendar, digest parsing.
const assert = require('assert');
const V = require('../extension/vault.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

const now = new Date(2026, 11, 18, 21, 0).getTime();
const DAY = 86400e3;
const hit = (file, ctime, fm) => ({ filename: `X Bookmarks/${file}`, result: [ctime, fm] });

const rows = V.toRows([
  hit('2026-12-17 northwind - A founder on beauty and craft.md', now - 3600e3, { tags: ['bookmark', 'topic/design'], author: 'northwind', handle: '@northwind', url: 'https://x.com/northwind/status/1', date: '2026-12-17', curated: false }),
  hit('2026-12-01 kay_dev - Local AI.md', now - 10 * DAY, { tags: ['bookmark', 'domain/ai'], author: 'Kay Dev', handle: '@kay_dev', url: 'https://x.com/kay_dev/status/2', date: '2026-12-01', curated: true }),
  hit('2026-12-01 kay_dev - Another one.md', now - 40 * DAY, { tags: ['bookmark', 'topic/ai'], handle: '@kay_dev', url: 'https://x.com/kay_dev/status/3', date: '2026-12-01' }),
  hit('2019-01-31 i - pending 1090801884913295361.md', now - 2 * DAY, { tags: ['bookmark', 'topic/general'], handle: '', date: '2019-01-31', capture: 'pending' }),
  hit('no frontmatter at all.md', 0, null),
  hit('sub/2026-01-01 x - nested.md', now, { tags: [] }),
  { filename: 'X Authors/2026-01-01 y - other folder.md', result: [now, {}] },
], 'X Bookmarks');

ok(rows.length === 5, 'only notes directly in the folder are indexed');
ok(rows[1].t === 'ai' && rows[2].t === 'ai', 'the older "domain/" tag prefix is read like "topic/"');
ok(V.toRows([hit('a.md', 1, { tags: ['bookmark', 'area/ai'] })], 'X Bookmarks', 'area')[0].t === 'ai' && V.toRows([hit('a.md', 1, { tags: ['bookmark', 'area/ai'] })], 'X Bookmarks')[0].t === 'general', 'a custom tag prefix is read when it is the one in Settings');
ok(rows[0].h === 'northwind' && rows[0].t === 'design' && rows[0].d === '2026-12-17' && rows[0].s === 'A founder on beauty and craft', 'handle, topic, date and snippet');
ok(rows[3].p === 1 && rows[3].h === 'i', 'a pending placeholder is flagged; the handle falls back to the file name');
ok(rows[4].t === 'general' && rows[4].d === '' && rows[4].s === 'no frontmatter at all', 'a note without frontmatter still gets a row');

const sum = V.summarize(rows, now);
ok(sum.total === 5 && sum.first === '2019-01-31' && sum.pending === 1 && sum.curated === 1, 'totals');
ok(sum.week === 2 && sum.month === 3, 'notes added in the last 7 and 30 days use the created time');
ok(sum.topics[0][0] === 'ai' && sum.topics[0][1] === 2 && sum.authors[0][0] === 'kay_dev' && sum.authorCount === 3, 'topics and authors are ranked');
ok(sum.posted['2026-12-01'] === 2 && sum.years.map(y => y[0]).join() === '2019,2026', 'posts per day and per year');
ok(sum.recent[0].h === 'northwind' && sum.recent.length === 5, 'recent is ordered by created time');

const cal = V.calendar(sum.posted, now, null);
ok(cal.weeks.length === 53 && cal.weeks.every(w => w.length === 7), '53 weeks of 7 days');
ok(cal.total === 3 && cal.max === 2, 'counts inside the last 12 months');
const last = cal.weeks[52];
ok(last[4].key === '2026-12-18' && last[5] === null, 'the last column ends today (Friday); later days are empty');
const y19 = V.calendar(sum.posted, now, 2019);
ok(y19.total === 1 && y19.weeks[0].some(d => d && d.key === '2019-01-01') && y19.weeks.flat().every(d => !d || d.key.startsWith('2019')), 'a year view holds that year only');

ok(V.fileTime('Digest 2026-12-18 2051.md') === new Date(2026, 11, 18, 20, 51).getTime() && V.fileTime('2026-12-18-20.jsonl') === new Date(2026, 11, 18, 20).getTime(), 'file times from names');
ok(V.fileTime('Digest notes.md') === null && V.fileTime('raw/') === null, 'other names have no time');
ok(V.xUrl('https://x.com/a/status/1') && !V.xUrl('javascript:alert(1)') && !V.xUrl('https://evil.example/x.com') && !V.xUrl('http://x.com/a'), 'only https x.com links are accepted');

const md = `---
type: feed-digest
created: 2026-12-18T20:51
picks: 2
---

# Feed digest · Fri 18 Dec, 20:51

*29 posts seen since Fri 14:51 · 29 shortlisted · 2 picks · deleted in the nightly cleanup unless you keep it. Drafts are never posted for you.*

## What your feed was about
- Local vs frontier AI models
- Security news

## 🔥 Reply in the next hour

### 1. ↩️ Reply · @kay_dev · 10m ago
*? followers · you follow*

> I love how capable local AI has become.
>
> Second paragraph.

❤ 151 · 🔁 8 · 💬 22 · 👁 5.1K

**Why:** Fresh and on topic.

**Draft reply:**
\`\`\`text
local is great for the boring 80%.
second line
\`\`\`
**Option 2 · counterpoint:**
\`\`\`text
it depends on the task
\`\`\`
**Option 3:**
\`\`\`text
third one
\`\`\`
[Reply on X (opens pre-filled)](https://x.com/intent/tweet?in_reply_to=2133943039253196952&text=local%20is%20great) · [Open post](https://x.com/kay_dev/status/2133943039253196952)

## 👍 Worth it today

### 2. 🔁 Quote · @mira_j · 2h ago
*12.0K followers · reposted by @someone*

> we spend all day building
>
> **@northwind_vc:**
> > Why not the world?
> >
> > Congrats.

❤ 10 · 🔁 0 · 💬 5 · 👁 690

**Why:** Low reply count.

**Draft quote post:**
\`\`\`text
a quote
\`\`\`
[Quote on X (opens pre-filled)](https://evil.example/intent/tweet?text=a) · [Open post](https://x.com/mira_j/status/2133919431210500347)
`;
const d = V.parseDigest(md);
ok(d.created === '2026-12-18T20:51' && d.picks === 2 && d.themes.length === 2 && /^29 posts seen/.test(d.summary), 'digest header, themes and summary');
ok(d.groups.length === 2 && /Reply in the next hour/.test(d.groups[0].title), 'picks are grouped by priority');
const p1 = d.groups[0].picks[0], p2 = d.groups[1].picks[0];
ok(p1.action === 'reply' && p1.handle === 'kay_dev' && p1.age === '10m' && p1.meta.join() === 'you follow', 'pick head; an unknown follower count is dropped');
ok(p1.text === 'I love how capable local AI has become.\n\nSecond paragraph.' && p1.draft === 'local is great for the boring 80%.\nsecond line', 'post text and draft keep their lines');
ok(p1.why === 'Fresh and on topic.' && /^❤ 151/.test(p1.stats), 'why and stats');
ok(p1.drafts.length === 3 && p1.drafts[0].label === '' && p1.drafts[1].label === 'counterpoint' && p1.drafts[1].text === 'it depends on the task' && p1.drafts[2].label === '', 'a pick can carry several drafts, each with its angle');
ok(p1.actUrl.startsWith('https://x.com/intent/tweet?in_reply_to=') && p1.postUrl === 'https://x.com/kay_dev/status/2133943039253196952', 'reply and post links');
ok(p2.action === 'quote' && p2.quoted.handle === 'northwind_vc' && p2.quoted.text === 'Why not the world?\n\nCongrats.' && p2.text === 'we spend all day building', 'a quoted post is split from the post text');
ok(p2.actUrl === null && p2.postUrl, 'a link that is not https x.com is dropped');
ok(V.parseDigest('# Feed digest\n\nNothing worth a reply this time.\n').picks === 0, 'an empty digest parses');

(async () => {
  const calls = [];
  const api = V.client({ baseUrl: 'http://127.0.0.1:27123/', apiKey: 'k', fetchFn: async (url, o = {}) => {
    calls.push([o.method || 'GET', url, o.headers]);
    if (url.endsWith('/X%20Feed/')) return { ok: true, status: 200, json: async () => ({ files: ['Digest 2026-12-18 2051.md', 'Digest 2026-12-18 1451.md', 'raw/', 'notes.md'] }) };
    if (url.endsWith('/raw/')) return { ok: true, status: 200, json: async () => ({ files: ['2026-12-18-20.jsonl', '2026-12-17-09.jsonl', 'junk.txt'] }) };
    if (url.endsWith('2026-12-18-20.jsonl')) return { ok: true, status: 200, text: async () => [
      { id: '900', handle: 'ada_codes', name: 'Ada', text: 'first sighting', seenAt: '2026-12-18T14:40:00Z', iso: '2026-12-18T14:00:00Z', likes: 5, retweets: 1, replies: 2, views: 90, followers: 1200, following: true },
      { id: '901', handle: 'kay_dev', text: 'quoting', seenAt: '2026-12-18T14:41:00Z', quoted: { handle: 'mira_j', text: 'the quoted post', url: 'https://x.com/mira_j/status/7' }, retweetedBy: 'linus_dev' },
      { id: '900', handle: 'ada_codes', name: 'Ada', text: 'seen again, newer counts', seenAt: '2026-12-18T14:55:00Z', likes: 9 },
    ].map(x => JSON.stringify(x)).join('\n') + '\nnot json\n' };
    if (url.endsWith('2026-12-17-09.jsonl')) return { ok: true, status: 200, text: async () => JSON.stringify({ id: '800', handle: 'old_one', text: 'yesterday', seenAt: '2026-12-17T03:40:00Z' }) + '\n' };
    if (url.endsWith('/replies/')) return { ok: true, status: 200, json: async () => ({ files: ['900 2026-12-18 210500.json', '900 2026-12-18 204000.json', '900 2026-12-18 205000 ask.json', 'notes.txt'] }) };
    if (url.endsWith('900%202026-12-18%20204000.json')) return { ok: true, status: 200, text: async () => JSON.stringify({ action: 'reply', options: [{ angle: 'question', text: 'why though?' }, { angle: 'tip', text: 'try this' }] }) };
    if (url.endsWith('900%202026-12-18%20210500.json')) return { ok: true, status: 200, text: async () => JSON.stringify({ action: 'quote', options: [{ angle: 'counterpoint', text: 'not always' }], error: null }) };
    if (url.endsWith('900%202026-12-18%20205000%20ask.json')) return { ok: true, status: 200, text: async () => JSON.stringify({ kind: 'ask', question: 'what is this about?', answer: 'A new release.', error: null }) };
    if (url.endsWith('/missing/')) return { ok: false, status: 404 };
    return { ok: false, status: 500 };
  } });
  const feed = await V.fetchFeed(api, 'X Feed', now);
  ok(feed.digests.length === 2 && feed.digests[0].name === 'Digest 2026-12-18 2051.md', 'digests are listed newest first');
  ok(feed.hours[20] === 4 && feed.today === 4 && feed.raw.length === 2, 'posts per hour of today come from the raw files');
  ok(feed.posts.length === 3 && feed.posts.map(p => p.id).join() === '900,901,800', 'every logged post is listed once, newest sighting first');
  ok(feed.posts[0].text === 'seen again, newer counts' && feed.posts[0].likes === 9 && feed.posts[0].url === 'https://x.com/ada_codes/status/900', 'the newest sighting of a post wins');
  ok(feed.posts[1].quoted.handle === 'mira_j' && feed.posts[1].repostedBy === 'linus_dev' && feed.posts[1].likes === null, 'quoted post, reposter and missing counts are kept as they are');
  ok(feed.replies['900'].join('|') === '900 2026-12-18 204000.json|900 2026-12-18 205000 ask.json|900 2026-12-18 210500.json' && !feed.replies['901'], 'reply option files are indexed by post, oldest first');
  const opts = await V.readReplies(api, 'X Feed', feed.replies['900']);
  const drafts = opts.filter(o => o.text);
  ok(drafts.length === 3 && drafts[0].label === 'question' && drafts[2].action === 'quote' && drafts[2].text === 'not always', 'reply options are read in the order they were written');
  ok(opts.length === 4 && opts[2].question === 'what is this about?' && opts[2].answer === 'A new release.' && V.fileTime('900 2026-12-18 205000 ask.json') === new Date(2026, 11, 18, 20, 50).getTime(), 'answers to questions about a post are read with them');
  ok(V.fileTime(V.replyFile('900', new Date(2026, 11, 18, 21, 5, 9).getTime())) === new Date(2026, 11, 18, 21, 5, 9).getTime() && V.REPLY_RE.test(V.replyFile('900', now)), 'a reply file name carries the post id and its time');
  ok(calls.every(c => c[2].Authorization === 'Bearer k') && calls[0][1].startsWith('http://127.0.0.1:27123/vault/'), 'every call carries the key; the base URL is normalised');
  ok((await api.list('missing')).length === 0, 'a missing folder lists as empty');
  let threw = false; try { await api.list('broken'); } catch (e) { threw = true; }
  ok(threw, 'a server error is an error, not an empty folder');
  const q = V.indexQuery('X Bookmarks');
  ok(q.and[0].glob[0] === 'X Bookmarks/*.md' && q.and[1].length === 2, 'the index query asks for created time and frontmatter');

  console.log(`all ${pass} vault checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
