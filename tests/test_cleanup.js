// Daily cleanup: warning before every delete, the delete itself, late catch-up, keep, retry while Obsidian is down.
const assert = require('assert');
global.__XBM2OBS_VAULT = require('../extension/vault.js');
const C = require('../extension/cleanup.js');
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; };

const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).getTime();    // December 2026, local time
const MIN = 60e3;

function fakeVault(files) {
  const v = { files: { ...files }, down: false, deleted: [] };
  v.fetchFn = async (url, o = {}) => {
    if (v.down) throw new TypeError('Failed to fetch');
    const rel = decodeURIComponent(url.split('/vault/')[1]);
    const method = o.method || 'GET';
    if (rel.endsWith('/')) {
      const dir = rel, names = new Set();
      for (const f of Object.keys(v.files)) if (f.startsWith(dir)) { const rest = f.slice(dir.length); names.add(rest.includes('/') ? rest.split('/')[0] + '/' : rest); }
      return names.size ? { ok: true, status: 200, json: async () => ({ files: [...names] }) } : { ok: false, status: 404 };
    }
    if (method === 'GET') return rel in v.files ? { ok: true, status: 200, text: async () => v.files[rel] } : { ok: false, status: 404 };
    if (method === 'PUT') { v.files[rel] = o.body; return { ok: true, status: 204 }; }
    if (method === 'DELETE') { if (!(rel in v.files)) return { ok: false, status: 404 }; delete v.files[rel]; v.deleted.push(rel); return { ok: true, status: 204 }; }
    return { ok: false, status: 405 };
  };
  return v;
}
function memStore(init) { const s = { apiKey: 'k', ...init }; return { get: async k => Object.fromEntries(k.map(x => [x, s[x]])), set: async o => { Object.assign(s, o); }, s }; }

function setup(files, t0, init) {
  const v = fakeVault(files), store = memStore(init), sent = [], clock = { t: t0 };
  const c = C.createCleanup({ storage: store, fetchFn: v.fetchFn, now: () => clock.t, notify: async (title, message, o) => { sent.push({ title, message, o }); } });
  return { v, store, sent, clock, c };
}
const notice = (store, id) => (store.s.notices || []).find(n => n.id === id);

const DAY18 = {
  'X Feed/Digest 2026-12-18 1451.md': 'd1 · deleted in the nightly cleanup unless you keep it. x',
  'X Feed/Digest 2026-12-18 2051.md': 'd2',
  'X Feed/raw/2026-12-18-14.jsonl': 'a\n', 'X Feed/raw/2026-12-18-20.jsonl': 'b\n', 'X Feed/raw/2026-12-18-22.jsonl': 'c\n',
  'X Bookmarks/2026-12-18 someone - a note.md': 'bookmark',
};

(async () => {
  ok(C.boundaryBefore(at(18, 22), 23, 30) === at(17, 23, 30) && C.boundaryAfter(at(18, 22), 23, 30) === at(18, 23, 30), 'boundaries before the cleanup time');
  ok(C.boundaryBefore(at(18, 23, 30), 23, 30) === at(18, 23, 30) && C.boundaryAfter(at(18, 23, 45), 23, 30) === at(19, 23, 30), 'boundaries at and after the cleanup time');

  // ---- a normal day ----
  let s = setup(DAY18, at(18, 21));
  let r = await s.c.tick();
  ok(r.next === at(18, 23) && !s.sent.length && !s.v.deleted.length, 'before the warning time: nothing happens, wakes at 23:00');
  ok(s.store.s.cleanup.cleanedThrough === at(17, 23, 30), 'first run starts from the last boundary');

  s.clock.t = at(18, 23);
  r = await s.c.tick();
  ok(s.sent.length === 1 && /23:30/.test(s.sent[0].title) && /2 digests and 2 hours of logged posts/.test(s.sent[0].message), 'the warning is a system notification that says what goes and when');
  ok(s.sent[0].o.keep === true, 'the notification offers to keep the digests');
  ok(notice(s.store, 'cleanup-warning') && notice(s.store, 'cleanup-warning').deleteAt === at(18, 23, 30), 'and a notice for the dashboard');
  ok(r.next === at(18, 23, 30) && !s.v.deleted.length, 'nothing is deleted at warning time');

  s.clock.t = at(18, 23, 10);
  await s.c.tick();
  ok(s.sent.length === 1, 'no second warning for the same cleanup');

  let st = await s.c.status();
  ok(st.warned && st.deleteAt === at(18, 23, 30) && st.kept.length === 0, 'status shows the pending delete');

  s.clock.t = at(18, 23, 30);
  r = await s.c.tick();
  ok(s.v.deleted.length === 4 && r.cleaned.digests === 2 && r.cleaned.raw === 2, 'at 23:30 both digests and the old raw hours go');
  ok('X Feed/raw/2026-12-18-22.jsonl' in s.v.files, 'raw posts from the last 3 hours stay for the next digest');
  ok('X Bookmarks/2026-12-18 someone - a note.md' in s.v.files, 'nothing outside the feed folder is touched');
  ok(!notice(s.store, 'cleanup-warning') && /deleted 2 digests and 2 hours/.test(notice(s.store, 'cleanup-done').text), 'the warning becomes a done notice');
  ok(r.next === at(19, 23), 'next wake is the warning time of the next day');

  s.clock.t = at(19, 23);
  await s.c.tick();
  s.clock.t = at(19, 23, 30);
  await s.c.tick();
  ok(!('X Feed/raw/2026-12-18-22.jsonl' in s.v.files), 'the kept raw hour goes with the next cleanup');

  // ---- keep ----
  s = setup(DAY18, at(18, 23));
  await s.c.tick();
  const k = await s.c.keep();
  ok(k.kept.length === 2 && k.folder === 'X Feed Archive', 'keep copies every digest to the archive');
  ok(/kept on 2026-12-18/.test(s.v.files['X Feed Archive/Digest 2026-12-18 1451.md']), 'the copy says it was kept instead of promising deletion');
  ok((await s.c.status()).kept.length === 2, 'status lists what was kept');
  s.clock.t = at(18, 23, 30);
  await s.c.tick();
  ok(!('X Feed/Digest 2026-12-18 1451.md' in s.v.files) && 'X Feed Archive/Digest 2026-12-18 2051.md' in s.v.files, 'originals are deleted, copies stay');
  ok(/2 digests are kept in X Feed Archive/.test(notice(s.store, 'cleanup-done').text), 'the done notice mentions the kept digests');
  ok((await s.c.status()).kept.length === 0, 'kept list resets after the cleanup');

  s = setup(DAY18, at(18, 15));
  const one = await s.c.keep(['Digest 2026-12-18 1451.md', 'not a digest.md']);
  ok(one.kept.length === 1 && !('X Feed Archive/Digest 2026-12-18 2051.md' in s.v.files), 'keep can take a single digest and ignores other names');

  // ---- Chrome was closed at cleanup time ----
  s = setup(DAY18, at(18, 21));
  await s.c.tick();
  s.clock.t = at(19, 9);
  s.v.files['X Feed/Digest 2026-12-19 0850.md'] = 'today';
  r = await s.c.tick();
  ok(s.sent.length === 1 && /09:30/.test(s.sent[0].title) && !s.v.deleted.length, 'a missed cleanup warns first, 30 minutes ahead');
  s.clock.t = at(19, 9, 30);
  await s.c.tick();
  ok(s.v.deleted.length === 4 && 'X Feed/Digest 2026-12-19 0850.md' in s.v.files, 'then deletes only what is older than the missed cleanup time');

  // ---- Obsidian closed ----
  s = setup(DAY18, at(18, 23));
  await s.c.tick();
  s.v.down = true;
  s.clock.t = at(18, 23, 30);
  r = await s.c.tick();
  ok(r.error && r.next === at(18, 23, 35) && notice(s.store, 'cleanup-error'), 'vault unreachable: error notice, retry in 5 minutes');
  s.v.down = false;
  s.clock.t = at(18, 23, 35);
  await s.c.tick();
  ok(s.v.deleted.length === 4 && s.sent.length === 1 && !notice(s.store, 'cleanup-error'), 'the retry deletes without a second warning and clears the error');

  s = setup(DAY18, at(18, 23));
  s.v.down = true;
  r = await s.c.tick();
  ok(!s.sent.length && r.next === at(18, 23, 5), 'vault unreachable at warning time: no warning yet, retry');
  s.v.down = false;
  s.clock.t = at(18, 23, 5);
  await s.c.tick();
  ok(s.sent.length === 1 && notice(s.store, 'cleanup-warning').deleteAt === at(18, 23, 30), 'the late warning still names 23:30');

  // ---- a digest that arrives after the warning ----
  s = setup(DAY18, at(18, 23));
  await s.c.tick();
  s.v.files['X Feed/Digest 2026-12-18 2329.md'] = 'written one minute before the cleanup';
  s.clock.t = at(18, 23, 30);
  r = await s.c.tick();
  ok(r.cleaned.digests === 2 && 'X Feed/Digest 2026-12-18 2329.md' in s.v.files, 'a digest written after the warning is not deleted by that cleanup');
  s.clock.t = at(19, 23);
  await s.c.tick();
  ok(/1 digest/.test(s.sent[1].message), 'the next warning names it');
  s.clock.t = at(19, 23, 30);
  await s.c.tick();
  ok(!('X Feed/Digest 2026-12-18 2329.md' in s.v.files), 'and the next cleanup deletes it');

  s = setup({ 'X Bookmarks/x.md': 'b' }, at(18, 23));
  await s.c.tick();
  ok(!s.sent.length && !notice(s.store, 'cleanup-warning'), 'an empty feed gets no warning');
  s.v.files['X Feed/Digest 2026-12-18 2310.md'] = 'late';
  s.clock.t = at(18, 23, 30);
  r = await s.c.tick();
  ok(!s.sent.length && !s.v.deleted.length && r.next === at(19, 23), 'a digest that arrives after a silent warning stays, with no surprise delete');

  // ---- reply options written on request ----
  s = setup({ ...DAY18, 'X Feed/replies/900 2026-12-18 220000.json': '{}', 'X Feed/replies/readme.txt': 'x', 'X Feed/requests/902.json': '{}', 'X Feed/requests/903.ask.json': '{}', 'X Feed/replies/900 2026-12-18 221000 ask.json': '{}' }, at(18, 23));
  await s.c.tick();
  ok(/2 digests, 2 hours of logged posts and drafts and answers for 1 post/.test(s.sent[0].message), 'the warning also names the drafts and answers, counted by post');
  s.v.files['X Feed/replies/901 2026-12-18 231500.json'] = '{}';
  s.clock.t = at(18, 23, 30);
  r = await s.c.tick();
  ok(r.cleaned.replies === 2 && !('X Feed/replies/900 2026-12-18 220000.json' in s.v.files) && !('X Feed/replies/900 2026-12-18 221000 ask.json' in s.v.files) && 'X Feed/replies/901 2026-12-18 231500.json' in s.v.files, 'drafts and answers written before the warning go; later ones stay');
  ok(!('X Feed/requests/902.json' in s.v.files) && !('X Feed/requests/903.ask.json' in s.v.files) && 'X Feed/replies/readme.txt' in s.v.files, 'unanswered requests are removed; other files are left alone');

  // ---- settings ----
  s = setup(DAY18, at(18, 23, 40), { cleanupEnabled: false });
  r = await s.c.tick();
  ok(r.next === null && !s.sent.length, 'cleanup off: nothing scheduled');
  s = setup(DAY18, at(18, 6, 45), { cleanupHour: 7, cleanupMinute: 0, cleanupWarnMin: 10, feedFolder: 'X Feed' });
  r = await s.c.tick();
  ok(r.next === at(18, 6, 50), 'custom time and warning window');
  s = setup(DAY18, at(18, 23), { apiKey: '' });
  ok((await s.c.tick()).next === null, 'no API key: nothing scheduled');

  console.log(`all ${pass} cleanup checks passed`);
})().catch(e => { console.error(e); process.exit(1); });
