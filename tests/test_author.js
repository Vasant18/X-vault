// Author mode: own posts saved, threads joined, replies to others and retweets skipped,
// cut text upgraded in place, re-scrolls do not rewrite unchanged notes.
const assert = require('assert');
const L = require('../extension/lib.js');
global.__XBM2OBS_LIB = L;
const A = require('../extension/author.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

const UID = '1600000000000000001';
// GraphQL-shaped node, as X sends it on a profile timeline
function node(id, text, { reply = null, replyUser = null, replyHandle = null, conv = null, note = null, rt = false, handle = 'sam_builds', uid = UID } = {}) {
  return {
    __typename: 'Tweet', rest_id: id,
    core: { user_results: { result: { rest_id: uid, core: { screen_name: handle, name: 'Puneet' } } } },
    legacy: {
      full_text: rt ? 'RT @other: ' + text : text, conversation_id_str: conv || id,
      in_reply_to_status_id_str: reply, in_reply_to_user_id_str: replyUser, in_reply_to_screen_name: replyHandle,
      favorite_count: 10, retweet_count: 2, entities: { urls: [] },
    },
    ...(note ? { note_tweet: { note_tweet_results: { result: { text: note } } } } : {}),
  };
}
const parse = n => { const out = []; L.walk({ data: n }, t => out.push(t), true); return out; };

function fakeVault() {
  const files = {}, calls = [];
  const fetchFn = async (url, o = {}) => {
    const rel = decodeURIComponent(url.split('/vault/')[1]); calls.push([o.method, rel]);
    if (o.method === 'GET') return { ok: rel in files, status: rel in files ? 200 : 404 };
    if (o.method === 'PUT') { files[rel] = o.body; return { ok: true, status: 204 }; }
    return { ok: true, status: 204 };
  };
  return { files, calls, fetchFn };
}
function memStore(init) { const s = { ...init }; return { get: async k => Object.fromEntries(k.map(x => [x, s[x]])), set: async o => Object.assign(s, o), s }; }

const long = 'One of the biggest questions junior engineers ask me is how to approach an unknown system. ' +
  'Here is the 4-phase approach I use: start with what must never go wrong, map it to building blocks you already know, ' +
  'walk one critical user journey end to end and break it on purpose, and only then talk about scale.';
assert.ok(long.length > 300);
const cutText = long.slice(0, 275);

(async () => {
  // parsing exposes the reply/thread fields
  const [p] = parse(node('2092245865662669124', 'hi', { reply: '1', replyUser: UID, replyHandle: 'sam_builds', conv: '1' }));
  ok(p.inReplyToId === '1' && p.inReplyToUserId === UID && p.conversationId === '1' && p.userId === UID, 'lib exposes reply fields');
  ok(parse(node('2092245865662669125', 'x'.repeat(270)))[0].cut === true, 'long legacy text without note_tweet is flagged cut');
  ok(parse(node('2092245865662669126', 'x'.repeat(270), { note: long }))[0].cut === false, 'note_tweet text is not cut');

  const v = fakeVault();
  const st = memStore({ apiKey: 'k', authors: ['Sam_Builds'] });
  const au = A.createAuthor({ storage: st, fetchFn: v.fetchFn });
  const dir = 'X Authors/sam_builds/';
  const names = () => Object.keys(v.files).filter(f => f.startsWith(dir));

  // 1. a standalone post, a 3-part thread arriving out of order, a reply to someone else, a retweet, another author
  const tl = [
    ...parse(node('2100000000000000300', 'part three: then scale it', { reply: '2100000000000000200', replyUser: UID, replyHandle: 'sam_builds', conv: '2100000000000000100' })),
    ...parse(node('2100000000000000100', '1/ How I approach any system design question')),
    ...parse(node('2100000000000000200', '2/ First, list what must never go wrong', { reply: '2100000000000000100', replyUser: UID, replyHandle: 'sam_builds', conv: '2100000000000000100' })),
    ...parse(node('2100000000000000400', 'Distributed systems are genuinely strange.')),
    ...parse(node('2100000000000000500', '@bob agreed, good point', { reply: '9', replyUser: '42', replyHandle: 'bob', conv: '9' })),
    ...parse(node('2100000000000000600', 'someone else post', { rt: true })),
    ...parse(node('2100000000000000700', 'not tracked', { handle: 'ada_codes', uid: '7' })),
  ];
  let r = await au.submit(tl);
  ok(r.written === 2, `two notes written (standalone + thread), got ${r.written}`);
  ok(r.skipped === 2, `reply-to-other and retweet skipped, got ${r.skipped}`);
  ok(names().length === 2 && !Object.keys(v.files).some(f => f.includes('ada_codes')), 'only the tracked author is saved');
  const thread = v.files[names().find(f => f.includes('1 How I approach'))];
  ok(/^thread: 3$/m.test(thread), 'thread note marks 3 parts');
  ok(thread.indexOf('1/ How I approach') < thread.indexOf('### 2/3') && thread.indexOf('### 2/3') < thread.indexOf('### 3/3'), 'thread parts in order');
  ok(/tags: \[author-post, author\/sam_builds, topic\/[\w-]+\]/.test(thread), 'author tags present');
  ok(/^type: author-post$/m.test(thread) && !/^type: bookmark$/m.test(thread), 'type is author-post, not bookmark');

  // 2. re-scroll with identical posts: nothing rewritten
  const puts = v.calls.filter(c => c[0] === 'PUT').length;
  r = await au.submit(tl);
  ok(r.written === 0 && r.updated === 0 && v.calls.filter(c => c[0] === 'PUT').length === puts, 're-scroll rewrites nothing');

  // 3. a cut copy first, the full text later: same file, upgraded in place
  r = await au.submit(parse(node('2100000000000000800', cutText)));
  const cutName = names().find(f => f.includes('One of the biggest'));
  ok(r.written === 1 && /^text: possibly-cut$/m.test(v.files[cutName]), 'cut post saved and marked');
  r = await au.submit(parse(node('2100000000000000800', cutText, { note: long })));
  ok(r.updated === 1 && v.files[cutName].includes('talk about scale.') && !/possibly-cut/.test(v.files[cutName]), 'full text upgrades the same file');
  r = await au.submit(parse(node('2100000000000000800', cutText)));
  ok(r.updated === 0 && v.files[cutName].includes('talk about scale.'), 'a later cut copy does not downgrade the full text');

  // 4. a self-reply whose root was never seen waits, then lands when the root shows up
  r = await au.submit(parse(node('2100000000000001200', 'later part', { reply: '2100000000000001100', replyUser: UID, replyHandle: 'sam_builds', conv: '2100000000000001100' })));
  ok(r.written === 0, 'orphan thread part waits for its root');
  r = await au.submit(parse(node('2100000000000001100', 'root that loaded late')));
  ok(r.written === 1 && /^thread: 2$/m.test(v.files[names().find(f => f.includes('root that loaded late'))]), 'root arrives -> thread of 2 written');

  // 5. filename clash with an unrelated file gets the id suffix
  v.files[dir + '2026-09-28 sam_builds - Clash.md'] = 'someone else';
  r = await au.submit(parse(node('2104516135395749933', 'Clash')));
  ok(names().some(f => f.endsWith('Clash (749933).md')) && v.files[dir + '2026-09-28 sam_builds - Clash.md'] === 'someone else', 'clash -> suffix, other file untouched');

  // 6. Obsidian down: work waits and drains later; no key: nothing written
  const v2 = fakeVault(); let down = true;
  const f2 = async (u, o) => { if (down) throw new TypeError('Failed to fetch'); return v2.fetchFn(u, o); };
  const st2 = memStore({ apiKey: 'k', authors: ['sam_builds'] });
  const au2 = A.createAuthor({ storage: st2, fetchFn: f2 });
  r = await au2.submit(parse(node('2100000000000000900', 'queued while closed')));
  ok(r.failed === 1 && st2.s['au:sam_builds'].dirty.length === 1, 'vault unreachable -> stays dirty');
  down = false; r = await au2.submit([]);
  ok(r.written === 1 && st2.s['au:sam_builds'].dirty.length === 0, 'empty submit retries and drains');
  const st3 = memStore({ authors: ['sam_builds'] });
  r = await A.createAuthor({ storage: st3, fetchFn: v2.fetchFn }).submit(parse(node('2100000000000001000', 'no key')));
  ok(r.error === 'no API key set' && Object.keys(v2.files).length === 1, 'no API key -> nothing written');

  // 7. stats for the popup
  const s = await au.stats();
  ok(s.folder === 'X Authors' && s.authors[0].notes === 5 && s.authors[0].threads === 2, `stats: ${JSON.stringify(s.authors[0])}`);

  console.log(`all ${pass} author checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
