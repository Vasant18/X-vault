// Runs in the page's own JS world at document_start, so it is in place before X's first
// GraphQL request (the old console script missed the first ~20 bookmarks for that reason).
(function () {
  if (window.__xbm2obs) return;
  window.__xbm2obs = true;
  const L = window.__XBM2OBS_LIB;
  const cache = new Map();             // every tweet seen in any response, incl. quoted ones
  const MAX_CACHE = 4000;
  const post = (kind, payload) => window.postMessage({ __xbm2obs: true, kind, payload }, location.origin);

  function remember(t) {
    if (cache.has(t.id)) cache.delete(t.id);
    cache.set(t.id, t);
    if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value);
  }

  function onResponse(url, json) {
    const op = L.opOf(url);
    L.walk(json, remember, false);
    if (/^(Create|Delete)Bookmark$/i.test(op)) return;
    const list = [];
    L.walk(json, t => list.push(t), true);
    if (!list.length) return;
    if (/Bookmark/i.test(op)) post('bookmarks-page', list);
    post('seen', list);      // relay.js forwards only posts by tracked authors
    if (/^Home(Latest)?Timeline$/.test(op)) {
      const feed = L.feedTweets(json, list, id => cache.get(id));
      if (feed.length) post('feed', { op, list: feed, diag: feed.some(t => t.followers == null) ? L.followerDiag() : null });   // relay.js drops it unless feed mode is on
    }
  }

  function bodyText(b) {
    if (typeof b === 'string') return b;
    if (b instanceof URLSearchParams) return b.toString();
    return '';
  }

  function tweetIdFromRequest(url, body) {
    const s = bodyText(body);
    try { const j = JSON.parse(s); if (j && j.variables && j.variables.tweet_id) return String(j.variables.tweet_id); } catch (e) { }
    const m = (s + ' ' + decodeURIComponent(String(url))).match(/"tweet_id"\s*:\s*"(\d+)"/);
    return m ? m[1] : null;
  }

  function domTweet(id) {
    for (const art of document.querySelectorAll('article[data-testid="tweet"]')) {
      const a = [...art.querySelectorAll('a[href*="/status/"]')].find(x => x.getAttribute('href').includes('/status/' + id));
      if (!a || !a.querySelector('time') && !art.querySelector('time')) continue;
      const m = a.getAttribute('href').match(/\/([^/]+)\/status\/(\d+)/);
      if (!m || m[2] !== id) continue;
      const textEl = art.querySelector('[data-testid="tweetText"]');
      const txt = el => {
        let s = '';
        const go = n => { if (n.nodeType === 3) s += n.data; else if (n.nodeName === 'IMG') s += n.getAttribute('alt') || ''; else if (n.nodeName === 'BR') s += '\n'; else n.childNodes.forEach(go); };
        if (el) go(el);
        return s.trim();
      };
      const media = [];
      art.querySelectorAll('[data-testid="tweetPhoto"] img').forEach(i => {
        const u = i.getAttribute('src');
        if (u && /pbs\.twimg\.com\//.test(u)) media.push({ type: 'photo', url: u, alt: i.getAttribute('alt') || null });
      });
      const { iso, date } = L.idDate(id);
      return {
        id, handle: m[1], name: txt(art.querySelector('[data-testid="User-Name"] span')) || m[1],
        url: `https://x.com/${m[1]}/status/${id}`, text: txt(textEl), created_at: null, iso, date,
        likes: null, retweets: null, replies: null, views: null, lang: null,
        links: textEl ? [...textEl.querySelectorAll('a[href^="http"]')].map(x => ({ url: x.href, display: txt(x), title: null })) : [],
        media, quoted: null, dom: true, truncated: !!art.querySelector('[data-testid="tweet-text-show-more-link"]'),
      };
    }
    return null;
  }

  function onRequest(url, body) {
    if (!/\/graphql\//.test(String(url))) return;
    const op = L.opOf(url);
    if (!/^CreateBookmark$/i.test(op)) return;
    const id = tweetIdFromRequest(url, body);
    if (!id) return;
    // Response bodies are parsed asynchronously, so give a just-loaded timeline a moment to land in the cache.
    setTimeout(() => post('bookmarked', { id, tweet: cache.get(id) || domTweet(id) || null }), 400);
  }

  const origFetch = window.fetch;
  window.fetch = async function (...args) {
    const a = args[0];
    const url = typeof a === 'string' ? a : (a && a.url) || '';
    try { onRequest(url, args[1] && args[1].body); } catch (e) { }
    const res = await origFetch.apply(this, args);
    try { if (/\/graphql\//.test(url)) res.clone().json().then(j => onResponse(url, j)).catch(() => { }); } catch (e) { }
    return res;
  };

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, url, ...rest) {
    this.__xbm2obsUrl = url;
    return origOpen.call(this, m, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const url = this.__xbm2obsUrl;
    try {
      onRequest(url, body);
      if (/\/graphql\//.test(String(url))) {
        this.addEventListener('load', () => { try { onResponse(url, JSON.parse(this.responseText)); } catch (e) { } });
      }
    } catch (e) { }
    return origSend.call(this, body);
  };
})();
