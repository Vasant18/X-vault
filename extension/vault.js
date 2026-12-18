// Read side of the vault for the dashboard and the cleanup: a small Obsidian REST client, the
// bookmark index and its statistics, and the feed digest parser. No DOM, no chrome.*; runs
// under node (see test/test_vault.js).
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;

  const DIGEST_RE = /^Digest (\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)\.md$/;
  const RAW_RE = /^(\d{4})-(\d\d)-(\d\d)-(\d\d)\.jsonl$/;
  // Reply options written on request: "<post id> YYYY-MM-DD HHMMSS.json"
  // "<post id> YYYY-MM-DD HHMMSS.json" holds reply options; with " ask" before ".json", an answer to a question.
  const REPLY_RE = /^(\d+) (\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)(\d\d)( ask)?\.json$/;
  const REQUEST_RE = /^\d+(\.ask)?\.json$/;
  const NAME_RE = /^(\d{4}-\d\d-\d\d) (\S+) - (.*)\.md$/;
  const DAY = 86400e3;

  const pad = n => String(n).padStart(2, '0');
  const dayKey = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  // Local start time of a digest note or an hourly raw file, from its name. null for anything else.
  function fileTime(name) {
    let m = DIGEST_RE.exec(name);
    if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]).getTime();
    m = RAW_RE.exec(name);
    if (m) return new Date(+m[1], m[2] - 1, +m[3], +m[4]).getTime();
    m = REPLY_RE.exec(name);
    return m ? new Date(+m[2], m[3] - 1, +m[4], +m[5], +m[6], +m[7]).getTime() : null;
  }

  function client({ baseUrl, apiKey, fetchFn }) {
    const base = String(baseUrl || 'http://127.0.0.1:27123').replace(/\/+$/, '');
    const enc = rel => rel.split('/').map(encodeURIComponent).join('/');
    const head = extra => Object.assign({ Authorization: `Bearer ${apiKey}` }, extra);
    return {
      base,
      async ping() {
        const r = await fetchFn(base + '/', { headers: head() });
        if (!r.ok) return { ok: false, authenticated: false };
        const j = await r.json();
        return { ok: true, authenticated: !!j.authenticated };
      },
      async list(folder) {
        const r = await fetchFn(`${base}/vault/${enc(folder)}/`, { headers: head() });
        if (r.status === 404) return [];
        if (!r.ok) throw new Error(`list ${folder}: ${r.status}`);
        return (await r.json()).files || [];
      },
      async read(rel) {
        const r = await fetchFn(`${base}/vault/${enc(rel)}`, { headers: head() });
        if (!r.ok) throw new Error(`read ${rel}: ${r.status}`);
        return r.text();
      },
      async write(rel, body) {
        const r = await fetchFn(`${base}/vault/${enc(rel)}`, { method: 'PUT', headers: head({ 'Content-Type': 'text/markdown' }), body });
        if (!r.ok) throw new Error(`write ${rel}: ${r.status}`);
      },
      remove(rel) { return fetchFn(`${base}/vault/${enc(rel)}`, { method: 'DELETE', headers: head() }); },
      open(rel) { return fetchFn(`${base}/open/${enc(rel)}`, { method: 'POST', headers: head() }); },
      async search(query) {
        const r = await fetchFn(`${base}/search/`, {
          method: 'POST', headers: head({ 'Content-Type': 'application/vnd.olrapi.jsonlogic+json' }), body: JSON.stringify(query),
        });
        if (!r.ok) throw new Error(`search: ${r.status}`);
        return r.json();
      },
    };
  }

  // ---- bookmark index ----

  // One request returns [created time, frontmatter] for every note in the folder.
  const indexQuery = folder => ({ and: [{ glob: [`${folder}/*.md`, { var: 'path' }] }, [{ var: 'stat.ctime' }, { var: 'frontmatter' }]] });

  function parseName(f) {
    const m = NAME_RE.exec(f);
    return m ? { date: m[1], handle: m[2], snippet: m[3] } : { date: '', handle: '', snippet: f.replace(/\.md$/, '') };
  }

  // Compact rows, small enough to cache in chrome.storage:
  // f file, c created (ms), d post date, h handle, a author, u url, t topic, s snippet, p pending, k curated
  function toRows(result, folder, prefix = 'topic') {
    // The topic tag: the prefix from Settings, or one of the two that earlier versions wrote.
    const prefixes = [...new Set([prefix, 'topic', 'domain'])].map(x => x + '/');
    const pre = folder + '/';
    const rows = [];
    for (const x of result || []) {
      if (!x || typeof x.filename !== 'string' || !x.filename.startsWith(pre)) continue;
      const f = x.filename.slice(pre.length);
      if (f.includes('/')) continue;
      const [ctime, fm] = Array.isArray(x.result) ? x.result : [];
      const m = fm && typeof fm === 'object' ? fm : {};
      const n = parseName(f);
      const tags = Array.isArray(m.tags) ? m.tags.map(String) : [];
      const tag = tags.find(t => prefixes.some(x => t.startsWith(x))) || 'topic/general';
      const topic = tag.slice(tag.indexOf('/') + 1);
      const date = /^\d{4}-\d\d-\d\d/.test(String(m.date || '')) ? String(m.date).slice(0, 10) : n.date;
      rows.push({
        f, c: Number(ctime) || 0, d: date, h: String(m.handle || n.handle || '').replace(/^@/, ''), a: String(m.author || ''),
        u: String(m.url || ''), t: topic, s: n.snippet, p: m.capture === 'pending' ? 1 : 0, k: m.curated === true ? 1 : 0,
      });
    }
    return rows;
  }

  async function fetchIndex(api, folder, prefix) { return toRows(await api.search(indexQuery(folder)), folder, prefix); }

  const top = (counts, n) => Object.entries(counts).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);

  function summarize(rows, now) {
    const posted = {}, saved = {}, topics = {}, authors = {}, years = {};
    let first = '', pending = 0, curated = 0, week = 0, month = 0;
    for (const r of rows) {
      if (r.d) {
        posted[r.d] = (posted[r.d] || 0) + 1;
        years[r.d.slice(0, 4)] = (years[r.d.slice(0, 4)] || 0) + 1;
        if (!first || r.d < first) first = r.d;
      }
      if (r.c) {
        const k = dayKey(r.c);
        saved[k] = (saved[k] || 0) + 1;
        if (now - r.c < 7 * DAY) week++;
        if (now - r.c < 30 * DAY) month++;
      }
      topics[r.t] = (topics[r.t] || 0) + 1;
      if (r.h) authors[r.h] = (authors[r.h] || 0) + 1;
      pending += r.p; curated += r.k;
    }
    return {
      total: rows.length, first, pending, curated, week, month, posted, saved,
      topics: top(topics, 12), authors: top(authors, 10), authorCount: Object.keys(authors).length,
      years: Object.entries(years).sort((a, b) => (a[0] < b[0] ? -1 : 1)),
      recent: [...rows].sort((a, b) => b.c - a.c).slice(0, 12),
    };
  }

  // Week columns (Monday first) for a dot calendar. year = null: the 53 weeks that end this week.
  function calendar(counts, now, year) {
    const mon = ms => { const d = new Date(ms); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; };
    let start, end;
    if (year) { start = mon(new Date(year, 0, 1, 12).getTime()); end = new Date(year, 11, 31, 12); }
    else { end = new Date(now); end.setHours(12, 0, 0, 0); start = mon(end.getTime()); start.setDate(start.getDate() - 52 * 7); }
    const weeks = [];
    let max = 0, total = 0;
    for (const d = new Date(start); d <= end;) {
      const col = [];
      for (let i = 0; i < 7; i++, d.setDate(d.getDate() + 1)) {
        const inRange = d <= end && (!year || d.getFullYear() === year);
        const key = dayKey(d.getTime());
        const n = inRange ? counts[key] || 0 : 0;
        col.push(inRange ? { key, n } : null);
        if (n > max) max = n;
        total += n;
      }
      weeks.push(col);
    }
    return { weeks, max, total };
  }

  // ---- feed ----

  // One line of a raw feed file, back into a post. null for anything that is not a logged post.
  function parsePost(line) {
    let r;
    try { r = JSON.parse(line); } catch (e) { return null; }
    if (!r || !/^\d+$/.test(String(r.id)) || !r.handle) return null;
    const q = r.quoted && r.quoted.handle ? { handle: String(r.quoted.handle), text: String(r.quoted.text || ''), url: String(r.quoted.url || '') } : null;
    const num = v => (typeof v === 'number' ? v : null);
    return {
      id: String(r.id), handle: String(r.handle), name: String(r.name || r.handle), url: String(r.url || `https://x.com/${r.handle}/status/${r.id}`),
      text: String(r.text || ''), iso: String(r.iso || ''), seenAt: Date.parse(r.seenAt) || 0,
      likes: num(r.likes), reposts: num(r.retweets), replies: num(r.replies), views: num(r.views), followers: num(r.followers),
      following: !!r.following, replyTo: r.inReplyToHandle ? String(r.inReplyToHandle) : null, repostedBy: r.retweetedBy ? String(r.retweetedBy) : null, quoted: q,
    };
  }

  // The feed folder: digests, raw hour files, every logged post (newest first, once each), posts per
  // hour of today, and which posts have reply options written for them.
  async function fetchFeed(api, folder, now) {
    const [names, rawNames, replyNames] = await Promise.all([api.list(folder), api.list(`${folder}/raw`), api.list(`${folder}/replies`)]);
    const digests = names.filter(n => DIGEST_RE.test(n)).map(n => ({ name: n, at: fileTime(n) })).sort((a, b) => b.at - a.at);
    const raw = rawNames.filter(n => RAW_RE.test(n)).map(n => ({ name: n, at: fileTime(n) })).sort((a, b) => a.at - b.at);
    const today = dayKey(now);
    const hours = new Array(24).fill(0);
    const byId = new Map();
    await Promise.all(raw.map(async r => {
      const lines = (await api.read(`${folder}/raw/${r.name}`)).split('\n').filter(Boolean);
      if (dayKey(r.at) === today) hours[new Date(r.at).getHours()] = lines.length;
      for (const line of lines) {
        const p = parsePost(line);
        if (p && (!byId.has(p.id) || byId.get(p.id).seenAt < p.seenAt)) byId.set(p.id, p);
      }
    }));
    const replies = {};
    for (const n of replyNames) {
      const m = REPLY_RE.exec(n);
      if (m) (replies[m[1]] = replies[m[1]] || []).push(n);
    }
    for (const id in replies) replies[id].sort();
    return { digests, raw, hours, today: hours.reduce((a, b) => a + b, 0), posts: [...byId.values()].sort((a, b) => b.seenAt - a.seenAt), replies };
  }

  // What was written for one post, oldest first: reply options ({label, text}), answers to
  // questions ({question, answer}) and failures ({error}). files: names from fetchFeed().replies[id].
  async function readReplies(api, folder, files) {
    const out = [];
    for (const name of files || []) {
      try {
        const j = JSON.parse(await api.read(`${folder}/replies/${name}`));
        const ask = / ask\.json$/.test(name);
        for (const o of j.options || []) if (o && o.text) out.push({ label: String(o.angle || ''), text: String(o.text), at: fileTime(name), action: j.action === 'quote' ? 'quote' : 'reply' });
        if (j.answer) out.push({ question: String(j.question || ''), answer: String(j.answer), at: fileTime(name) });
        if (j.error) out.push({ error: String(j.error), ask, at: fileTime(name) });
      } catch (e) { }
    }
    return out;
  }

  const pad2 = n => String(n).padStart(2, '0');
  const stamp = ms => { const d = new Date(ms); return `${dayKey(ms)} ${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`; };
  const replyFile = (id, ms) => `${id} ${stamp(ms)}.json`;

  const xUrl = u => { try { const p = new URL(u); return p.protocol === 'https:' && /^(x|twitter)\.com$/.test(p.hostname) ? p.href : null; } catch (e) { return null; } };

  // The digest note written by ~/x-feed-digest/digest.py, back into data.
  function parseDigest(md) {
    const out = { created: (/^created: (.+)$/m.exec(md) || [])[1] || null, summary: '', themes: [], groups: [], picks: 0 };
    const sum = /^\*(\d+ posts seen[^\n]*)\*$/m.exec(md);
    if (sum) out.summary = sum[1];
    for (const sec of md.split(/^## /m).slice(1)) {
      const nl = sec.indexOf('\n');
      const title = sec.slice(0, nl < 0 ? sec.length : nl).trim();
      const body = nl < 0 ? '' : sec.slice(nl + 1);
      if (/^What your feed was about/.test(title)) {
        out.themes = body.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim());
        continue;
      }
      const group = { title, picks: [] };
      for (const blk of body.split(/^### /m).slice(1)) {
        const lines = blk.split('\n');
        const h = /^(\d+)\. (.+?) · @(\w+) · (.+) ago$/.exec(lines[0].trim());
        if (!h) continue;
        const p = { n: +h[1], action: /Quote/.test(h[2]) ? 'quote' : 'reply', handle: h[3], age: h[4], meta: [], text: '', quoted: null, stats: '', why: '', draft: '', drafts: [], actUrl: null, postUrl: null };
        const text = [], quoted = [];
        let inDraft = false, q = null, label = '';
        let draft = [];
        for (const ln of lines.slice(1)) {
          if (inDraft) {
            if (ln.startsWith('```')) { inDraft = false; if (draft.join('').trim()) p.drafts.push({ label, text: draft.join('\n').trim() }); draft = []; label = ''; } else draft.push(ln);
            continue;
          }
          if (ln.startsWith('```')) { inDraft = true; continue; }
          let m;
          // "**Draft reply:**", "**Draft reply · sharp question:**", "**Option 2 · counterpoint:**"
          if ((m = /^\*\*(?:Draft (?:reply|quote post)|Option \d+)(?: · (.+?))?:\*\*$/.exec(ln))) { label = m[1] || ''; continue; }
          if ((m = /^\*([^*].*)\*$/.exec(ln)) && !p.meta.length && !text.length) p.meta = m[1].split(' · ').filter(x => !/^\? followers$/.test(x));
          else if ((m = /^> \*\*@(\w+):\*\*$/.exec(ln))) q = m[1];
          else if (ln.startsWith('> > ') || ln === '> >') quoted.push(ln.slice(4));
          else if (ln.startsWith('>')) (q ? quoted : text).push(ln.replace(/^> ?/, ''));
          else if (ln.startsWith('❤')) p.stats = ln;
          else if ((m = /^\*\*Why:\*\* (.*)$/.exec(ln))) p.why = m[1];
          else if ((m = /^\[(?:Reply|Quote) on X[^\]]*\]\(([^)]+)\) · \[Open post\]\(([^)]+)\)/.exec(ln))) { p.actUrl = xUrl(m[1]); p.postUrl = xUrl(m[2]); }
        }
        p.text = text.join('\n').trim();
        if (q) p.quoted = { handle: q, text: quoted.join('\n').trim() };
        p.draft = p.drafts.length ? p.drafts[0].text : '';
        group.picks.push(p);
        out.picks++;
      }
      if (group.picks.length) out.groups.push(group);
    }
    return out;
  }

  root.__XBM2OBS_VAULT = { DIGEST_RE, RAW_RE, REPLY_RE, REQUEST_RE, fileTime, dayKey, parsePost, readReplies, replyFile, client, indexQuery, parseName, toRows, fetchIndex, summarize, calendar, fetchFeed, parseDigest, xUrl };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_VAULT;
})();
