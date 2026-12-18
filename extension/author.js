// Author mode: saves every post of the tracked handles to "<authorFolder>/<handle>/", one note per post,
// with the author's own reply chain (thread) joined into the root post's note. Replies to other people
// and retweets are skipped. Runs under node with a fake storage + fetch (see test/).
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;
  const L = root.__XBM2OBS_LIB;
  const norm = h => String(h || '').replace(/^@/, '').trim().toLowerCase();
  const cmpId = (a, b) => (BigInt(a) < BigInt(b) ? -1 : BigInt(a) > BigInt(b) ? 1 : 0);
  const comma = n => Number(n).toLocaleString('en-US');
  const yamlStr = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  function hash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }

  function compact(t) {
    return {
      id: t.id, conv: t.conversationId || t.id, rid: t.inReplyToId || null, name: t.name, text: t.text || '',
      cut: !!t.cut, likes: t.likes, retweets: t.retweets, views: t.views,
      links: (t.links || []).filter(l => l.url).map(l => ({ url: l.url })),
      media: (t.media || []).map(m => ({ type: m.type, url: m.url, alt: m.alt || null })),
      quoted: t.quoted || null,
    };
  }

  // Keep the best copy we have seen: full text beats cut text, longer beats shorter.
  function merge(old, nu) {
    if (!old) return nu;
    const better = (old.cut && !nu.cut) || (old.cut === nu.cut && nu.text.length > old.text.length);
    const m = better ? { ...old, ...nu } : { ...nu, ...old, likes: nu.likes ?? old.likes, retweets: nu.retweets ?? old.retweets, views: nu.views ?? old.views };
    if (!m.quoted) m.quoted = old.quoted || nu.quoted;
    return m;
  }

  // The thread for a root post: the root plus every self-reply in its conversation, oldest first.
  function threadOf(st, conv) {
    const rootPost = st.posts[conv];
    if (!rootPost || rootPost.rid) return null;           // root unseen yet, or the root is itself a reply
    return Object.values(st.posts).filter(p => p.conv === conv).sort((a, b) => cmpId(a.id, b.id));
  }

  function render(handle, parts, extra = {}) {
    const r = parts[0];
    const all = parts.map(p => p.text).join('\n\n');
    const topic = L.classify(all + ' ' + (r.name || ''));
    let snippet = L.sanitize(r.text) || (r.quoted ? L.sanitize('QT ' + (r.quoted.text || '')) : '') || 'media only';
    const { date } = L.idDate(r.id);
    const url = `https://x.com/${handle}/status/${r.id}`;
    const cut = parts.some(p => p.cut);
    const fm = ['---', 'type: author-post', `tags: [author-post, author/${handle.toLowerCase()}, ${L.topicTag(topic, extra)}]`, 'source: X',
      `author: "${yamlStr(r.name || handle)}"`, `handle: "@${handle}"`, `url: ${url}`, `date: ${date}`];
    if (parts.length > 1) fm.push(`thread: ${parts.length}`);
    if (cut) fm.push('text: possibly-cut');
    fm.push(...L.extraLines(extra.frontmatter), '---', '', `# @${handle}: ${snippet}`, '');
    const eng = [];
    if (r.likes != null) eng.push(`**Likes:** ${comma(r.likes)}`);
    if (r.retweets != null) eng.push(`**Reposts:** ${comma(r.retweets)}`);
    if (r.views) eng.push(`**Views:** ${comma(r.views)}`);
    const b = [`- **Author:** ${r.name || handle} (@${handle}) · **Date:** ${date} · [View on X](${url})`];
    if (eng.length) b.push('- ' + eng.join(' · '));
    if (parts.length > 1) b.push(`- **Thread:** ${parts.length} posts`);
    const block = L.extraLines(extra.block);
    if (block.length) b.push('', ...block);
    if (cut) b.push('', '> [!note] Text may be cut at "Show more"',
      '> Open this post on X once and the full text fills in here automatically.');
    b.push('', '## Post', '', r.text || '*(no text, media only)*');
    parts.slice(1).forEach((p, i) => b.push('', `### ${i + 2}/${parts.length}`, '', p.text || '*(media only)*'));
    const quoted = parts.filter(p => p.quoted);
    if (quoted.length) {
      b.push('', '## Quoted');
      for (const p of quoted) {
        const q = p.quoted;
        b.push('', `**@${q.handle}** — ${q.url}`, '', L.splitlines(q.text || '').map(ln => '> ' + ln).join('\n'));
      }
    }
    const links = [...new Set(parts.flatMap(p => p.links.map(l => l.url)))];
    if (links.length) b.push('', '## Links', ...links.map(u => `- ${u}`));
    const media = parts.flatMap(p => p.media);
    if (media.length) b.push('', '## Media', ...media.map(m => `- ${m.url}` + (m.alt ? ` — ${m.alt}` : '')));
    // engagement counts are left out of the hash so re-scrolling does not rewrite every note
    const sig = hash(parts.map(p => p.id + (p.cut ? '~' : '') + p.text + (p.quoted ? p.quoted.url : '')).join('|'));
    return { md: fm.concat(b).join('\n') + '\n', filename: `${date} ${handle} - ${snippet}.md`, sig, cut };
  }

  function createAuthor({ storage, fetchFn, log = () => { } }) {
    let busy = Promise.resolve();

    async function cfg() {
      const c = await storage.get(['baseUrl', 'apiKey', 'authors', 'authorFolder', 'noteFrontmatter', 'noteBlock', 'tagPrefix']);
      return {
        baseUrl: (c.baseUrl || 'http://127.0.0.1:27123').replace(/\/+$/, ''), apiKey: c.apiKey || '',
        authors: (c.authors || []).map(norm).filter(Boolean), folder: c.authorFolder || 'X Authors',
        extra: { frontmatter: c.noteFrontmatter || '', block: c.noteBlock || '', tagPrefix: c.tagPrefix || 'topic' },
      };
    }
    const skey = h => 'au:' + h;
    async function load(h) {
      const s = (await storage.get([skey(h)]))[skey(h)] || {};
      return { handle: s.handle || h, userId: s.userId || null, posts: s.posts || {}, files: s.files || {}, dirty: s.dirty || [] };
    }
    const save = (h, st) => storage.set({ [skey(h)]: st });

    async function api(c, method, relpath, body) {
      return fetchFn(`${c.baseUrl}/vault/${relpath.split('/').map(encodeURIComponent).join('/')}`, {
        method,
        headers: Object.assign({ Authorization: `Bearer ${c.apiKey}` }, body != null ? { 'Content-Type': 'text/markdown' } : {}),
        body: body != null ? body : undefined,
      });
    }

    // Returns true if the post belongs in the author's folder (own post or own thread part).
    function accept(st, t) {
      if (t.isRetweet) return false;
      if (!st.userId && t.userId) st.userId = t.userId;
      if (!t.inReplyToId) return true;
      const self = (st.userId && t.inReplyToUserId === st.userId) || norm(t.inReplyToHandle) === norm(st.handle);
      return !!self;
    }

    async function flush(c, h, st, out) {
      const rest = [];
      for (const conv of st.dirty) {
        const parts = threadOf(st, conv);
        if (!parts) continue;                                  // waits until the root post is seen
        const note = render(st.handle, parts, c.extra);
        const prev = st.files[conv];
        if (prev && prev.sig === note.sig) continue;
        const dir = `${c.folder}/${h}`;
        try {
          let name = prev && prev.name;
          if (!name) {
            name = note.filename;
            const r = await api(c, 'GET', `${dir}/${name}`);
            if (r.status !== 404) {
              if (!r.ok) throw new Error(`vault check ${r.status}`);
              name = name.replace(/\.md$/, ` (${conv.slice(-6)}).md`);
            }
          }
          const r = await api(c, 'PUT', `${dir}/${name}`, note.md);
          if (!r.ok) throw new Error(`write ${r.status}`);
          st.files[conv] = { name, sig: note.sig, parts: parts.length, cut: note.cut };
          out[prev ? 'updated' : 'written']++;
        } catch (e) {
          out.failed++; out.error = String(e && e.message || e); rest.push(conv);
          if (/fetch|network|ECONNREFUSED|Failed/i.test(out.error)) { rest.push(...st.dirty.slice(st.dirty.indexOf(conv) + 1)); break; }
        }
      }
      st.dirty = [...new Set(rest)];
    }

    function submit(tweets) {
      busy = busy.then(async () => {
        const c = await cfg();
        const out = { written: 0, updated: 0, skipped: 0, failed: 0, error: null };
        const byHandle = {};
        for (const t of tweets || []) {
          const h = norm(t && t.handle);
          if (!h || !c.authors.includes(h) || !/^\d+$/.test(String(t.id))) continue;
          (byHandle[h] = byHandle[h] || []).push(t);
        }
        const targets = tweets && tweets.length ? Object.keys(byHandle) : c.authors;   // empty submit = retry all
        for (const h of targets) {
          const st = await load(h);
          for (const t of byHandle[h] || []) {
            if (t.handle) st.handle = t.handle;
            if (!accept(st, t)) { out.skipped++; continue; }
            const old = st.posts[t.id];
            const nu = merge(old, compact(t));
            st.posts[t.id] = nu;
            if (!old || old.text !== nu.text || old.cut !== nu.cut || (!old.quoted && nu.quoted)) st.dirty.push(nu.conv);
          }
          st.dirty = [...new Set(st.dirty)];
          if (!c.apiKey) { out.error = 'no API key set'; await save(h, st); continue; }
          await flush(c, h, st, out);
          await save(h, st);
        }
        if (out.written || out.updated || out.error) log({ at: new Date().toISOString(), author: true, ...out });
        return out;
      });
      return busy;
    }

    async function stats() {
      const c = await cfg();
      const res = [];
      for (const h of c.authors) {
        const st = await load(h);
        const files = Object.values(st.files);
        res.push({
          handle: st.handle, posts: Object.keys(st.posts).length, notes: files.length,
          threads: files.filter(f => f.parts > 1).length, cut: files.filter(f => f.cut).length, waiting: st.dirty.length,
        });
      }
      return { folder: c.folder, authors: res };
    }

    return { submit, stats, cfg };
  }

  root.__XBM2OBS_AUTHOR = { createAuthor, render, threadOf, merge, compact, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_AUTHOR;
})();
