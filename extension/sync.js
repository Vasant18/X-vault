// Vault writer. Pure enough to run under node with a fake storage + fetch (see test/).
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;
  const L = root.__XBM2OBS_LIB;

  function createSync({ storage, fetchFn, log = () => { } }) {
    let busy = Promise.resolve();

    async function cfg() {
      const c = await storage.get(['baseUrl', 'apiKey', 'folder', 'noteFrontmatter', 'noteBlock', 'tagPrefix']);
      return {
        baseUrl: (c.baseUrl || 'http://127.0.0.1:27123').replace(/\/+$/, ''), apiKey: c.apiKey || '', folder: c.folder || 'X Bookmarks',
        extra: { frontmatter: c.noteFrontmatter || '', block: c.noteBlock || '', tagPrefix: c.tagPrefix || 'topic' },
      };
    }
    async function state() {
      const s = await storage.get(['known', 'pending', 'queue', 'log']);
      return { known: new Set(s.known || []), pending: s.pending || {}, queue: s.queue || [], log: s.log || [] };
    }
    async function save(st) {
      await storage.set({ known: [...st.known], pending: st.pending, queue: st.queue.slice(-500), log: st.log.slice(-50) });
    }

    async function api(c, method, relpath, body) {
      const r = await fetchFn(`${c.baseUrl}/vault/${relpath.split('/').map(encodeURIComponent).join('/')}`, {
        method,
        headers: Object.assign({ Authorization: `Bearer ${c.apiKey}` }, body != null ? { 'Content-Type': 'text/markdown' } : {}),
        body: body != null ? body : undefined,
      });
      return r;
    }

    async function freeName(c, filename, id) {
      const r = await api(c, 'GET', `${c.folder}/${filename}`);
      if (r.status === 404) return filename;
      if (!r.ok) throw new Error(`vault check ${r.status}`);
      return filename.replace(/\.md$/, ` (${id.slice(-6)}).md`);
    }

    // One item: {id, tweet|null}. Returns 'written' | 'placeholder' | 'upgraded' | 'skip'.
    async function writeOne(c, st, item) {
      const { id, tweet } = item;
      const isPending = Object.prototype.hasOwnProperty.call(st.pending, id);
      if (st.known.has(id) && !isPending) return 'skip';
      if (!tweet || !(tweet.text || (tweet.media && tweet.media.length) || tweet.quoted)) {
        if (isPending) return 'skip';
        const ph = L.placeholderNote(id, c.extra);
        const name = await freeName(c, ph.filename, id);
        const r = await api(c, 'PUT', `${c.folder}/${name}`, ph.md);
        if (!r.ok) throw new Error(`write ${r.status}`);
        st.pending[id] = name; st.known.add(id);
        return 'placeholder';
      }
      const note = L.buildNote(tweet, c.extra);
      const name = await freeName(c, note.filename, id);
      const r = await api(c, 'PUT', `${c.folder}/${name}`, note.md);
      if (!r.ok) throw new Error(`write ${r.status}`);
      st.known.add(id);
      if (isPending) {
        const old = st.pending[id];
        delete st.pending[id];
        if (old && old !== name) { try { await api(c, 'DELETE', `${c.folder}/${old}`); } catch (e) { } }
        return 'upgraded';
      }
      return 'written';
    }

    // Adds items to the queue and drains it. Failed items stay queued (Obsidian closed, bad key).
    function submit(items) {
      busy = busy.then(async () => {
        const c = await cfg();
        const st = await state();
        for (const it of items || []) {
          if (!it || !/^\d+$/.test(String(it.id))) continue;
          const known = st.known.has(it.id) && !Object.prototype.hasOwnProperty.call(st.pending, it.id);
          if (known) continue;
          const i = st.queue.findIndex(q => q.id === it.id);
          if (i >= 0) { if (it.tweet && !st.queue[i].tweet) st.queue[i] = it; } else st.queue.push(it);
        }
        const out = { written: 0, placeholder: 0, upgraded: 0, skip: 0, failed: 0, error: null };
        if (!c.apiKey) { out.error = 'no API key set'; out.failed = st.queue.length; await save(st); return out; }
        const rest = [];
        for (const it of st.queue) {
          try { out[await writeOne(c, st, it)]++; }
          catch (e) { out.failed++; out.error = String(e && e.message || e); rest.push(it); }
          if (out.failed && /fetch|network|ECONNREFUSED|Failed/i.test(out.error || '')) {
            rest.push(...st.queue.slice(st.queue.indexOf(it) + 1)); break;   // vault unreachable: keep the rest
          }
        }
        st.queue = rest;
        if (out.written || out.upgraded || out.placeholder || out.error) {
          st.log.push({ at: new Date().toISOString(), ...out });
          log(out);
        }
        await save(st);
        return out;
      });
      return busy;
    }

    // Learns what the vault already holds, so a fresh install (or a new Chrome profile) never writes a
    // post twice. rows: the bookmark index from vault.js. A placeholder note is remembered as pending,
    // so it still fills in later.
    function adopt(rows) {
      busy = busy.then(async () => {
        const st = await state();
        let added = 0;
        for (const r of rows || []) {
          const m = /\/status\/(\d+)/.exec(String((r && r.u) || ''));
          if (!m) continue;
          if (!st.known.has(m[1])) { st.known.add(m[1]); added++; }
          if (r.p && !Object.prototype.hasOwnProperty.call(st.pending, m[1])) st.pending[m[1]] = r.f;
        }
        await save(st);
        return { added, known: st.known.size };
      });
      return busy;
    }

    return { submit, adopt, cfg, state };
  }

  root.__XBM2OBS_SYNC = { createSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_SYNC;
})();
