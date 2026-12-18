// Isolated-world bridge: the page hook cannot call chrome.runtime, so it posts here.
// "seen" lists are filtered to tracked authors here, so other timeline posts never leave the page.
// "feed" lists leave the page only when feed mode is on in Options.
let authors = null;
let feedOn = false;
const pending = [];
const norm = h => String(h || '').replace(/^@/, '').trim().toLowerCase();
const setAuthors = list => { authors = new Set((list || []).map(norm).filter(Boolean)); };

function forwardSeen(list) {
  const mine = (list || []).filter(t => t && authors.has(norm(t.handle)));
  if (mine.length) try { chrome.runtime.sendMessage({ kind: 'author-seen', payload: mine }); } catch (err) { }
}

const pendingFeed = [];
chrome.storage.local.get(['authors', 'feedEnabled']).then(s => {
  setAuthors(s.authors);
  feedOn = !!s.feedEnabled;
  pending.splice(0).forEach(forwardSeen);    // the first profile page often loads before storage answers
  const early = pendingFeed.splice(0);
  if (feedOn) early.forEach(p => { try { chrome.runtime.sendMessage({ kind: 'feed', payload: p }); } catch (err) { } });
});
chrome.storage.onChanged.addListener(ch => {
  if (ch.authors) setAuthors(ch.authors.newValue);
  if (ch.feedEnabled) feedOn = !!ch.feedEnabled.newValue;
});

window.addEventListener('message', e => {
  if (e.source !== window || e.origin !== location.origin) return;
  const d = e.data;
  if (!d || d.__xbm2obs !== true || typeof d.kind !== 'string') return;
  if (d.kind === 'seen') { if (authors) forwardSeen(d.payload); else pending.push(d.payload); return; }
  if (d.kind === 'feed') {
    if (authors === null) pendingFeed.push(d.payload);     // storage not read yet
    else if (feedOn) try { chrome.runtime.sendMessage({ kind: 'feed', payload: d.payload }); } catch (err) { }
    return;
  }
  try { chrome.runtime.sendMessage({ kind: d.kind, payload: d.payload }); } catch (err) { }
});
