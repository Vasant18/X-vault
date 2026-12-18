// Shared by the page hook (inject.js), the service worker (background.js) and the node tests:
// the topic tagger, the note template and the parser for X's GraphQL answers.
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;

  const TOPICS = [
    ['web3', 'crypto bitcoin ethereum solana nft defi wallet blockchain web3 airdrop onchain memecoin'],
    ['security', 'security vulnerab exploit cve pentest hacker hacking xss csrf ssrf oauth jwt encrypt tls waf ' +
      'bug bounty malware phishing breach ransomware firewall zero-day infosec'],
    ['ai', 'ai llm gpt chatgpt claude anthropic openai agent agentic prompt model ml neural diffusion ' +
      'midjourney cursor copilot rag embedding transformer gemini deepseek sora inference fine-tune ' +
      'machine learning deep learning mcp veo nano banana'],
    ['system-design', 'system design scalab latency throughput microservice kafka message queue caching redis ' +
      'load balanc sharding distributed architecture api design consistency replication'],
    ['cloud', 'aws azure gcp kubernetes k8s terraform serverless lambda s3 devops ci/cd cloudflare docker container'],
    ['networking', 'tcp udp http dns bgp packet proxy cdn socket ip address vpn latency routing'],
    ['embedded', 'embedded microcontroller arduino 8051 firmware rtos stm32 raspberry pi verilog fpga'],
    ['career', 'job hiring interview resume career salary offer letter internship recruiter promotion fresher ' +
      'placement faang layoff notice period appraisal switch company work experience cv referral'],
    ['programming', 'code coding python javascript typescript rust golang java c++ git algorithm leetcode dsa ' +
      'compiler function library framework react nextjs linux bash regex api sql debugging ' +
      'open source repo github programmer developer software engineer'],
    ['finance', 'stock market invest money tax rupee portfolio mutual fund sensex nifty economy bank loan ' +
      'emi insurance wealth income savings inflation revenue arr valuation funding'],
    ['design', 'design ui ux figma typography font colour color landing page animation branding logo css'],
    ['sports', 'cricket football match ipl olympic tennis chess world cup player batting bowler goal fifa nba'],
    ['india', 'india indian delhi mumbai bangalore bengaluru modi upi bharat hyderabad pune chennai'],
    ['motivation', 'motivat discipline mindset habit success hustle grind lesson advice consistency failure ' +
      'hard work focus growth journey never give up'],
    ['deals', 'deal discount coupon sale loot offer price cashback lowest price'],
  ];

  function classify(text) {
    const t = ' ' + text.toLowerCase().replace(/\s+/g, ' ') + ' ';
    let best = 'general', score = 0;
    for (const [name, kws] of TOPICS) {
      let s = 0;
      for (const kw of kws.split(' ')) if (t.includes(kw)) s++;
      if (s > score) { best = name; score = s; }
    }
    return best;
  }

  function sanitize(s, n = 50) {
    s = s.replace(/https?:\/\/\S+/g, '');
    s = s.replace(/[^A-Za-z0-9 \-]/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    return s.slice(0, n).trim();
  }

  // Python str.splitlines(): no trailing empty item, "" -> []
  function splitlines(s) {
    if (!s) return [];
    const parts = s.split(/\r\n|[\n\r\v\f\x1c\x1d\x1e\x85\u2028\u2029]/);
    if (parts.length && parts[parts.length - 1] === '') parts.pop();
    return parts;
  }

  const comma = n => Number(n).toLocaleString('en-US');
  const yamlStr = s => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

  // Lines the user wants in every note (Settings): trimmed, without blank lines at either end.
  function extraLines(text) {
    const lines = splitlines(String(text || '')).map(l => l.replace(/\s+$/, ''));
    while (lines.length && !lines[0]) lines.shift();
    while (lines.length && !lines[lines.length - 1]) lines.pop();
    return lines;
  }

  // The tag that carries the topic, e.g. "topic/ai". The prefix is a setting.
  const topicTag = (topic, extra) => `${String((extra && extra.tagPrefix) || 'topic').replace(/[^\w-]/g, '') || 'topic'}/${topic}`;

  // extra: { frontmatter, block, tagPrefix } from Settings. frontmatter lines go into the YAML
  // header, block is Markdown placed between the header lines and the post.
  function buildNote(t, extra = {}) {
    const handle = t.handle || 'i';
    const name = t.name || handle;
    const text = (t.text || '').trim();
    const topic = classify(text + ' ' + name);
    let snippet = sanitize(text);
    if (!snippet && t.quoted) snippet = sanitize('QT ' + (t.quoted.text || ''));
    if (!snippet) {
      const kinds = new Set((t.media || []).map(m => m.type));
      snippet = (kinds.has('video') || kinds.has('animated_gif')) ? 'video only' : 'image only';
    }
    const fm = [
      '---', 'type: bookmark', `tags: [bookmark, ${topicTag(topic, extra)}]`, 'source: X',
      `author: "${yamlStr(name)}"`, `handle: "@${handle}"`, `url: ${t.url}`, `date: ${t.date}`,
      ...extraLines(extra.frontmatter), '---', '', `# @${handle}: ${snippet}`, '',
    ];
    const eng = [];
    if (t.likes != null) eng.push(`**Likes:** ${comma(t.likes)}`);
    if (t.retweets != null) eng.push(`**Reposts:** ${comma(t.retweets)}`);
    if (t.views) eng.push(`**Views:** ${comma(t.views)}`);
    const body = [`- **Author:** ${name} (@${handle}) · **Date:** ${t.date} · [View on X](${t.url})`];
    if (eng.length) body.push('- ' + eng.join(' · '));
    const block = extraLines(extra.block);
    if (block.length) body.push('', ...block);
    if (t.dom) {
      body.push('', '> [!note] Read from the page, not the API',
        '> Quoted post, engagement counts and expanded links were not captured' +
        (t.truncated ? '; **text is cut at "Show more"**' : '') + '.');
    }
    body.push('', '## Post', '', text || '*(no text, media only)*');
    if (t.quoted) {
      const q = t.quoted;
      body.push('', '## Quoted', '', `**@${q.handle}** — ${q.url}`, '',
        splitlines(q.text || '').map(ln => '> ' + ln).join('\n'));
    }
    if (t.links && t.links.length) {
      body.push('', '## Links', ...t.links.filter(l => l.url).map(l => `- ${l.url}` + (l.title ? ` (${l.title})` : '')));
    }
    if (t.media && t.media.length) {
      body.push('', '## Media', ...t.media.map(m => `- ${m.url}` + (m.alt ? ` — ${m.alt}` : '')));
    }
    return { md: fm.concat(body).join('\n') + '\n', filename: `${t.date} ${handle} - ${snippet}.md` };
  }

  // ---- GraphQL parsing (same rules as scripts/capture.js record()/walk()) ----
  const SKIP_KEYS = new Set(['quoted_status_result', 'retweeted_status_result', 'card']);

  function bestVideo(mv) {
    const vs = ((mv && mv.video_info && mv.video_info.variants) || []).filter(v => v.content_type === 'video/mp4');
    vs.sort((a, b) => (b.bitrate || 0) - (a.bitrate || 0));
    return (vs[0] && vs[0].url) || null;
  }

  function idDate(id) {
    const ms = Number((BigInt(id) >> 22n) + 1288834974657n);
    const iso = new Date(ms).toISOString();
    return { iso, date: iso.slice(0, 10) };
  }

  // X has moved the follower count between releases. Try the known places, then any
  // "followers" number one or two levels into the user object.
  const FOLLOWER_KEY = /^(normal_)?followers?(_count)?$/;
  function followerCount(u) {
    const ul = u.legacy || {};
    for (const v of [ul.followers_count, u.followers_count, ul.normal_followers_count]) if (typeof v === 'number') return v;
    for (const k in u) {
      const o = u[k];
      if (!o || typeof o !== 'object' || Array.isArray(o)) continue;
      for (const kk in o) {
        if (FOLLOWER_KEY.test(kk) && typeof o[kk] === 'number') return o[kk];
        const oo = o[kk];
        if (oo && typeof oo === 'object' && !Array.isArray(oo)) for (const k3 in oo) if (FOLLOWER_KEY.test(k3) && typeof oo[k3] === 'number') return oo[k3];
      }
    }
    return null;
  }

  // Key names only (no values) of a user object, for the dashboard to show when the count is missing.
  function userKeys(u) {
    const out = [];
    for (const k in u) {
      const o = u[k];
      out.push(o && typeof o === 'object' && !Array.isArray(o) ? `${k}{${Object.keys(o).slice(0, 40).join(',')}}` : k);
    }
    return out.join(' ').slice(0, 1500);
  }

  let missing = null;     // key names of the first user object that had no follower count
  function followers(u, handle) {
    const n = followerCount(u);
    if (n == null && handle && !missing) missing = userKeys(u);
    return n;
  }
  const followerDiag = () => missing;

  function tweetFromNode(node) {
    let r = node;
    if (r && r.__typename === 'TweetWithVisibilityResults') r = r.tweet;
    if (!r || !r.rest_id || !/^\d+$/.test(String(r.rest_id))) return null;
    const id = String(r.rest_id);
    const legacy = r.legacy || {};
    const u = (r.core && r.core.user_results && r.core.user_results.result) || {};
    const handle = (u.core && u.core.screen_name) || (u.legacy && u.legacy.screen_name) || '';
    const name = (u.core && u.core.name) || (u.legacy && u.legacy.name) || handle;
    const note = r.note_tweet && r.note_tweet.note_tweet_results && r.note_tweet.note_tweet_results.result;
    if (!handle && !legacy.full_text && !note) return null;

    let text = (note && note.text) || legacy.full_text || r.text || '';
    const ents = (note && note.entity_set) || legacy.entities || {};
    const links = (ents.urls || []).map(x => ({ url: x.expanded_url, display: x.display_url, title: null }));
    for (const x of ((legacy.entities && legacy.entities.urls) || [])) {
      if (x.url && x.expanded_url) text = text.split(x.url).join(x.expanded_url);
    }
    const mediaArr = (legacy.extended_entities && legacy.extended_entities.media) ||
      (legacy.entities && legacy.entities.media) || [];
    const media = mediaArr.map(m => ({
      type: m.type,
      url: m.type === 'photo' ? m.media_url_https : (bestVideo(m) || m.media_url_https),
      alt: m.ext_alt_text || null,
    })).filter(m => m.url);
    for (const m of mediaArr) if (m.expanded_url) text = text.split(m.url).join('');

    let quoted = null;
    const q = r.quoted_status_result && r.quoted_status_result.result;
    if (q) {
      const qq = q.__typename === 'TweetWithVisibilityResults' ? q.tweet : q;
      const qu = qq && qq.core && qq.core.user_results && qq.core.user_results.result;
      const qh = (qu && qu.core && qu.core.screen_name) || (qu && qu.legacy && qu.legacy.screen_name) || '';
      const qn = qq && qq.note_tweet && qq.note_tweet.note_tweet_results && qq.note_tweet.note_tweet_results.result;
      const qtx = (qn && qn.text) || (qq && qq.legacy && qq.legacy.full_text) || '';
      if (qh) quoted = { handle: qh, text: qtx, url: `https://x.com/${qh}/status/${qq.rest_id}` };
    }
    const { iso, date } = idDate(id);
    const full = legacy.full_text || '';
    const rtr = legacy.retweeted_status_result && legacy.retweeted_status_result.result;
    const rtNode = rtr && rtr.__typename === 'TweetWithVisibilityResults' ? rtr.tweet : rtr;
    const ul = u.legacy || {};
    return {
      id, handle, name,
      url: handle ? `https://x.com/${handle}/status/${id}` : `https://x.com/i/status/${id}`,
      text: text.trim(), created_at: legacy.created_at || null, iso, date,
      likes: legacy.favorite_count != null ? legacy.favorite_count : null,
      retweets: legacy.retweet_count != null ? legacy.retweet_count : null,
      replies: legacy.reply_count != null ? legacy.reply_count : null,
      views: r.views && r.views.count ? Number(r.views.count) : null,
      lang: legacy.lang || null, links, media, quoted,
      // used by author mode (author.js) to rebuild threads and skip replies/retweets
      userId: u.rest_id || null,
      conversationId: legacy.conversation_id_str || id,
      inReplyToId: legacy.in_reply_to_status_id_str || null,
      inReplyToUserId: legacy.in_reply_to_user_id_str || null,
      inReplyToHandle: legacy.in_reply_to_screen_name || null,
      isRetweet: !!legacy.retweeted_status_result || /^RT @/.test(full),
      hasNote: !!note,
      // long posts arrive cut at ~280 chars when X leaves out note_tweet
      cut: !note && full.length >= 260,
      // used by feed mode (feed.js) to rank what is worth a reply
      retweetOfId: (rtNode && rtNode.rest_id) || null,
      followers: followers(u, handle),
      following: !!((u.relationship_perspectives && u.relationship_perspectives.following) || ul.following),
      verified: !!(u.is_blue_verified || (u.verification && u.verification.verified) || ul.verified),
    };
  }

  // Timeline entries that are ads: "promoted-tweet-…" entry ids, or a promotedMetadata block.
  function promotedIds(json) {
    const ids = new Set();
    const scan = (n, inAd, depth) => {
      if (!n || typeof n !== 'object' || depth > 30) return;
      if (Array.isArray(n)) { for (const x of n) scan(x, inAd, depth + 1); return; }
      const ad = inAd || /^promoted/i.test(String(n.entryId || '')) || !!n.promotedMetadata;
      if (ad && n.rest_id && (n.__typename === 'Tweet' || n.__typename === 'TweetWithVisibilityResults')) ids.add(String(n.rest_id));
      if (ad && n.__typename === 'TweetWithVisibilityResults' && n.tweet && n.tweet.rest_id) ids.add(String(n.tweet.rest_id));
      for (const k in n) scan(n[k], ad, depth + 1);
    };
    scan(json, false, 0);
    return ids;
  }

  // Home timeline tweets worth logging: no ads, retweets replaced by the original (lookup: id -> tweet).
  function feedTweets(json, list, lookup) {
    const ads = promotedIds(json);
    const out = [];
    for (const t of list) {
      if (ads.has(t.id)) continue;
      const orig = t.isRetweet && t.retweetOfId ? lookup(t.retweetOfId) : null;
      if (orig && ads.has(orig.id)) continue;
      out.push(orig ? Object.assign({}, orig, { retweetedBy: t.handle }) : t);
    }
    return out;
  }

  // skip=true: only top-level tweets (what a Bookmarks list actually holds).
  // skip=false: also quoted/retweeted tweets, for the lookup cache used when you click Bookmark.
  function walk(node, cb, skip = true, depth = 0) {
    if (!node || typeof node !== 'object' || depth > 30) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, cb, skip, depth + 1); return; }
    if (node.__typename === 'Tweet' || node.__typename === 'TweetWithVisibilityResults') {
      const t = tweetFromNode(node);
      if (t) cb(t);
    }
    for (const k in node) if (!(skip && SKIP_KEYS.has(k))) walk(node[k], cb, skip, depth + 1);
  }

  function placeholderNote(id, extra = {}) {
    const { date } = idDate(id);
    const url = `https://x.com/i/status/${id}`;
    const md = ['---', 'type: bookmark', `tags: [bookmark, ${topicTag('general', extra)}]`, 'source: X', 'author: ""', 'handle: ""',
      `url: ${url}`, `date: ${date}`, ...extraLines(extra.frontmatter), 'capture: pending', '---', '',
      `# Bookmark ${id} (pending)`, '',
      '> [!warning] Capture pending',
      '> You bookmarked this, but the text of the post was not on the page yet. It fills in the next time',
      '> the post shows up on your Bookmarks page on X.', '', `- [View on X](${url})`, ''].join('\n');
    return { md, filename: `${date} i - pending ${id}.md` };
  }

  const opOf = url => { const m = String(url).match(/\/graphql\/[^/]+\/([^/?]+)/); return m ? m[1] : 'unknown'; };

  root.__XBM2OBS_LIB = { classify, sanitize, splitlines, buildNote, placeholderNote, tweetFromNode, walk, opOf, idDate, promotedIds, feedTweets, followerCount, followerDiag, extraLines, topicTag, TOPICS };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_LIB;
})();
