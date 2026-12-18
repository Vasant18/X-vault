// Feed mode: parser fields, ad/retweet filtering, hourly JSONL appends, dedupe, queue while Obsidian is down.
const assert = require('assert');
const L = require('../extension/lib.js');
global.__XBM2OBS_LIB = L;
const F = require('../extension/feed.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

function node(id, text, { handle = 'linus_dev', followers = 2500000, following = false, perspective = null, blue = false, rt = null } = {}) {
  return {
    __typename: 'Tweet', rest_id: id,
    core: { user_results: { result: {
      rest_id: '9' + id.slice(-5), core: { screen_name: handle, name: handle }, is_blue_verified: blue,
      ...(perspective != null ? { relationship_perspectives: { following: perspective } } : {}),
      legacy: { followers_count: followers, following },
    } } },
    legacy: {
      full_text: rt ? `RT @${rt.core.user_results.result.core.screen_name}: ${rt.legacy.full_text}` : text,
      favorite_count: 5, retweet_count: 1, reply_count: 2, entities: { urls: [] },
      ...(rt ? { retweeted_status_result: { result: rt } } : {}),
    },
  };
}
const top = json => { const out = []; L.walk(json, t => out.push(t), true); return out; };
const all = json => { const m = new Map(); L.walk(json, t => m.set(t.id, t), false); return m; };

function fakeVault({ down = false } = {}) {
  const files = {}, v = { files, down };
  v.fetchFn = async (url, o = {}) => {
    if (v.down) throw new TypeError('Failed to fetch');
    const rel = decodeURIComponent(url.split('/vault/')[1]);
    if (o.method === 'POST') { files[rel] = (files[rel] || '') + o.body; return { ok: true, status: 204 }; }
    return { ok: false, status: 405 };
  };
  return v;
}
function memStore(init) { const s = { ...init }; return { get: async k => Object.fromEntries(k.map(x => [x, s[x]])), set: async o => Object.assign(s, o), s }; }
const lines = txt => (txt || '').trim().split('\n').filter(Boolean).map(JSON.parse);

(async () => {
  // parser fields
  const [a] = top({ data: node('2100000000000000001', 'hello', { following: true, blue: true }) });
  ok(a.followers === 2500000 && a.following === true && a.verified === true, 'followers/following/verified from legacy');
  ok(L.followerCount({ legacy: {}, relationship_counts: { followers: 4200, following: 12 } }) === 4200, 'follower count found in another object of the user');
  ok(L.followerCount({ legacy: { stats: { followers_count: 77 } } }) === 77, 'follower count found two levels down');
  ok(L.followerCount({ legacy: { fast_followers_count: 3, friends_count: 9 }, core: { name: 'x' } }) === null, 'other counts are not mistaken for followers');
  ok(L.followerDiag() === null, 'no diagnostic while every user had a count');
  const bare = node('2100000000000000009', 'no count', {}); delete bare.core.user_results.result.legacy.followers_count;
  const [nf] = top({ data: bare });
  ok(nf.followers === null && /legacy\{following\}/.test(L.followerDiag()) && !/linus_dev/.test(L.followerDiag()), 'a user without a count is reported by key names only');
  const [b] = top({ data: node('2100000000000000002', 'hi', { following: false, perspective: true }) });
  ok(b.following === true, 'relationship_perspectives.following wins');
  const [c] = top({ data: node('2100000000000000003', 'hi', { followers: 10 }) });
  ok(c.following === false && c.verified === false && c.retweetOfId === null, 'defaults when absent');

  // a timeline with an ad, a retweet and a plain tweet
  const orig = node('2100000000000000010', 'the original take', { handle: 'ada_codes' });
  const timeline = { data: { home: { instructions: [{ entries: [
    { entryId: 'tweet-2100000000000000020', content: { itemContent: { tweet_results: { result: node('2100000000000000020', 'plain tweet') } } } },
    { entryId: 'promoted-tweet-2100000000000000030-abc', content: { itemContent: { tweet_results: { result: node('2100000000000000030', 'buy this', { handle: 'brand' }) } } } },
    { entryId: 'tweet-2100000000000000040', content: { itemContent: { tweet_results: { result: node('2100000000000000040', '', { handle: 'friend', rt: orig }) } } } },
    { entryId: 'tweet-2100000000000000050', content: { itemContent: { tweet_results: { result: node('2100000000000000050', 'ad by metadata', { handle: 'brand2' }) }, promotedMetadata: { advertiser: 'x' } } } },
  ] }] } } };
  const ads = L.promotedIds(timeline);
  ok(ads.has('2100000000000000030') && ads.has('2100000000000000050') && !ads.has('2100000000000000020'), 'promoted entries detected both ways');
  const cache = all(timeline);
  const feed = L.feedTweets(timeline, top(timeline), id => cache.get(id));
  ok(feed.length === 2, `ads dropped (${feed.map(t => t.id)})`);
  const rt = feed.find(t => t.retweetedBy);
  ok(rt && rt.id === '2100000000000000010' && rt.handle === 'ada_codes' && rt.retweetedBy === 'friend', 'retweet replaced by original');
  ok(rt.text === 'the original take', 'original text, not the RT wrapper');

  // writing: hourly files, dedupe, record shape
  let now = new Date(2026, 10, 22, 9, 15).getTime();
  const v = fakeVault();
  const st = memStore({ apiKey: 'k' });
  const fd = F.createFeed({ storage: st, fetchFn: v.fetchFn, now: () => now });
  let r = await fd.submit('HomeTimeline', feed);
  ok(r.added === 2 && r.written === 2 && r.queued === 0, 'first batch written');
  const f9 = 'X Feed/raw/2026-11-22-09.jsonl';
  ok(Object.keys(v.files).length === 1 && v.files[f9], 'one hourly file, local time');
  const recs = lines(v.files[f9]);
  ok(recs[0].id === '2100000000000000020' && recs[0].op === 'HomeTimeline' && recs[0].followers === 2500000 && recs[0].seenAt, 'record fields');
  ok(recs[1].retweetedBy === 'friend', 'retweetedBy kept');
  r = await fd.submit('HomeLatestTimeline', feed);
  ok(r.added === 0 && lines(v.files[f9]).length === 2, 'seen tweets not logged again');

  // new hour -> new file
  now += 3600e3;
  await fd.submit('HomeLatestTimeline', top({ data: node('2100000000000000060', 'next hour') }));
  ok(lines(v.files['X Feed/raw/2026-11-22-10.jsonl']).length === 1, 'next hour goes to a new file');

  // Obsidian down: queued, then flushed into the hour it was seen
  v.down = true;
  r = await fd.submit('HomeTimeline', top({ data: node('2100000000000000070', 'while closed') }));
  ok(r.added === 1 && r.written === 0 && r.queued === 1 && r.error, 'queued while vault is down');
  now += 3600e3;
  v.down = false;
  r = await fd.submit('retry', []);
  ok(r.written === 1 && r.queued === 0, 'retry flushes the queue');
  ok(lines(v.files['X Feed/raw/2026-11-22-10.jsonl']).some(x => x.id === '2100000000000000070'), 'flushed into the hour it was seen');

  // custom folder, no key
  const st2 = memStore({ feedFolder: 'Feed X' });
  const v2 = fakeVault();
  const fd2 = F.createFeed({ storage: st2, fetchFn: v2.fetchFn, now: () => now });
  r = await fd2.submit('HomeTimeline', feed);
  ok(r.queued === 2 && r.error === 'no API key set' && !Object.keys(v2.files).length, 'no key: nothing sent, kept in queue');
  await st2.set({ apiKey: 'k' });
  await fd2.submit('retry', []);
  ok(Object.keys(v2.files)[0].startsWith('Feed X/raw/'), 'custom feed folder');

  // seen ids expire after 48h
  now += 49 * 3600e3;
  r = await fd.submit('HomeTimeline', top({ data: node('2100000000000000020', 'plain tweet') }));
  ok(r.added === 1, 'a tweet seen 2+ days ago is logged again');
  const stats = await fd.status();
  ok(stats.queued === 0 && stats.today >= 1, 'status reports counts');

  console.log(`all ${pass} feed checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
