// Feed mode: every Home / Following timeline tweet that loads is appended, once, to an hourly
// JSONL file in "<feedFolder>/raw/". digest/digest.py reads these, writes the 3-hourly digest
// and deletes files older than a day. Pure enough to run under node (see test/test_feed.js).
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;
  const SEEN_TTL = 48 * 3600e3;     // a tweet that reappears within 2 days is not logged again
  const MAX_QUEUE = 3000;

  const pad = n => String(n).padStart(2, '0');
  const hourFile = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}.jsonl`; };

  function record(t, op, now) {
    return {
      id: t.id, seenAt: new Date(now).toISOString(), op, handle: t.handle, name: t.name, url: t.url,
      text: t.text || '', iso: t.iso, likes: t.likes, retweets: t.retweets, replies: t.replies, views: t.views,
      followers: t.followers != null ? t.followers : null, following: !!t.following, verified: !!t.verified,
      inReplyToHandle: t.inReplyToHandle || null, retweetedBy: t.retweetedBy || null,
      quoted: t.quoted ? { handle: t.quoted.handle, text: t.quoted.text, url: t.quoted.url } : null,
      media: (t.media || []).map(m => m.type), links: (t.links || []).map(l => l.url).filter(Boolean),
    };
  }

  function createFeed({ storage, fetchFn, now = () => Date.now() }) {
    let busy = Promise.resolve();

    async function cfg() {
      const c = await storage.get(['baseUrl', 'apiKey', 'feedFolder']);
      return { baseUrl: (c.baseUrl || 'http://127.0.0.1:27123').replace(/\/+$/, ''), apiKey: c.apiKey || '', folder: c.feedFolder || 'X Feed' };
    }

    async function append(c, rel, body) {
      return fetchFn(`${c.baseUrl}/vault/${rel.split('/').map(encodeURIComponent).join('/')}`, {
        method: 'POST', headers: { Authorization: `Bearer ${c.apiKey}`, 'Content-Type': 'text/markdown' }, body,
      });
    }

    // list: parsed tweets from one timeline response. diag: user key names when X sent no follower count.
    // Returns {added, written, queued, error}.
    function submit(op, list, diag) {
      busy = busy.then(async () => {
        const t0 = now();
        const s = await storage.get(['feedSeen', 'feedQueue', 'feedStats']);
        const seen = s.feedSeen || {};
        const queue = s.feedQueue || [];
        const stats = s.feedStats || {};
        for (const id in seen) if (t0 - seen[id] > SEEN_TTL) delete seen[id];
        let added = 0;
        if (diag) stats.followerKeys = String(diag).slice(0, 1500);
        else if ((list || []).some(t => t && t.followers != null)) delete stats.followerKeys;
        for (const t of list || []) {
          if (!t || !/^\d+$/.test(String(t.id)) || seen[t.id]) continue;
          seen[t.id] = t0;
          queue.push(record(t, op, t0));
          added++;
        }
        const out = { added, written: 0, queued: 0, error: null };
        const c = await cfg();
        if (queue.length && c.apiKey) {
          const groups = new Map();
          for (const r of queue) {
            const f = `${c.folder}/raw/${hourFile(Date.parse(r.seenAt))}`;
            if (!groups.has(f)) groups.set(f, []);
            groups.get(f).push(r);
          }
          const rest = [];
          for (const [f, rs] of groups) {
            if (out.error) { rest.push(...rs); continue; }
            try {
              const r = await append(c, f, rs.map(x => JSON.stringify(x)).join('\n') + '\n');
              if (!r.ok) throw new Error(`append ${r.status}`);
              out.written += rs.length;
            } catch (e) { out.error = String(e && e.message || e); rest.push(...rs); }
          }
          queue.splice(0, queue.length, ...rest);
        } else if (queue.length) out.error = 'no API key set';
        out.queued = queue.length;
        if (out.written) { stats.lastWrite = new Date(t0).toISOString(); }
        const day = new Date(t0).toDateString();
        if (stats.day !== day) { stats.day = day; stats.today = 0; }
        stats.today = (stats.today || 0) + added;
        if (out.error) stats.lastError = out.error; else if (out.written) delete stats.lastError;
        await storage.set({ feedSeen: seen, feedQueue: queue.slice(-MAX_QUEUE), feedStats: stats });
        return out;
      });
      return busy;
    }

    async function status() {
      const s = await storage.get(['feedQueue', 'feedStats', 'feedEnabled', 'feedRefresh', 'feedLastRefresh']);
      return {
        enabled: !!s.feedEnabled, refresh: !!s.feedRefresh, queued: (s.feedQueue || []).length,
        today: (s.feedStats && s.feedStats.today) || 0, lastWrite: (s.feedStats && s.feedStats.lastWrite) || null,
        lastRefresh: s.feedLastRefresh || null,
        lastError: (s.feedStats && s.feedStats.lastError) || null, followerKeys: (s.feedStats && s.feedStats.followerKeys) || null,
      };
    }

    return { submit, status, cfg };
  }

  root.__XBM2OBS_FEED = { createFeed, hourFile, record };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_FEED;
})();
