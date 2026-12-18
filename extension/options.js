const $ = id => document.getElementById(id);
const out = (text, cls = '') => { $('out').textContent = text; $('out').className = cls; };

const handles = s => [...new Set(s.split(/[\s,]+/).map(h => h.replace(/^@/, '').replace(/^https?:\/\/(x|twitter)\.com\//, '').split(/[/?]/)[0].trim()).filter(h => /^\w{1,15}$/.test(h)))];
const hour = (v, d) => { const n = parseInt(v, 10); return n >= 0 && n <= 23 ? n : d; };
const pad = n => String(n).padStart(2, '0');

// Same theme and accent as the dashboard (Settings → Appearance there).
const ACCENTS = { blue: '#4c9bff', violet: '#9d8df5', teal: '#2fd0b5', amber: '#f2b54a' };
chrome.storage.local.get(['uiTheme', 'uiAccent']).then(u => {
  const dark = u.uiTheme === 'dark' || (u.uiTheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.documentElement.style.setProperty('--accent', ACCENTS[u.uiAccent] || ACCENTS.blue);
});

chrome.storage.local.get(['baseUrl', 'apiKey', 'folder', 'noteFrontmatter', 'noteBlock', 'tagPrefix', 'authors', 'authorFolder',
  'feedEnabled', 'feedRefresh', 'feedEvery', 'feedQuietStart', 'feedQuietEnd', 'feedFolder',
  'cleanupEnabled', 'cleanupHour', 'cleanupMinute', 'cleanupWarnMin', 'archiveFolder']).then(c => {
  $('baseUrl').value = c.baseUrl || 'http://127.0.0.1:27123';
  $('apiKey').value = c.apiKey || '';
  $('folder').value = c.folder || 'X Bookmarks';
  $('noteFrontmatter').value = c.noteFrontmatter || '';
  $('noteBlock').value = c.noteBlock || '';
  $('tagPrefix').value = c.tagPrefix || 'topic';
  $('authors').value = (c.authors || []).join('\n');
  $('authorFolder').value = c.authorFolder || 'X Authors';
  $('feedEnabled').checked = !!c.feedEnabled;
  $('feedRefresh').checked = !!c.feedRefresh;
  $('feedEvery').value = c.feedEvery || 30;
  $('feedQuietStart').value = c.feedQuietStart != null ? c.feedQuietStart : 1;
  $('feedQuietEnd').value = c.feedQuietEnd != null ? c.feedQuietEnd : 7;
  $('feedFolder').value = c.feedFolder || 'X Feed';
  $('cleanupEnabled').checked = c.cleanupEnabled !== false;
  $('cleanupTime').value = `${pad(c.cleanupHour != null ? c.cleanupHour : 23)}:${pad(c.cleanupMinute != null ? c.cleanupMinute : 30)}`;
  $('cleanupWarnMin').value = c.cleanupWarnMin || 30;
  $('archiveFolder').value = c.archiveFolder || 'X Feed Archive';
});

$('save').onclick = async () => {
  const authors = handles($('authors').value);
  $('authors').value = authors.join('\n');
  const [ch, cm] = ($('cleanupTime').value || '23:30').split(':').map(n => parseInt(n, 10));
  await chrome.storage.local.set({
    baseUrl: $('baseUrl').value.trim() || 'http://127.0.0.1:27123',
    apiKey: $('apiKey').value.trim(),
    folder: $('folder').value.trim() || 'X Bookmarks',
    noteFrontmatter: $('noteFrontmatter').value,
    noteBlock: $('noteBlock').value,
    tagPrefix: $('tagPrefix').value.trim().replace(/[^\w-]/g, '') || 'topic',
    authors,
    authorFolder: $('authorFolder').value.trim() || 'X Authors',
    feedEnabled: $('feedEnabled').checked,
    feedRefresh: $('feedEnabled').checked && $('feedRefresh').checked,
    feedEvery: Math.max(10, parseInt($('feedEvery').value, 10) || 30),
    feedQuietStart: hour($('feedQuietStart').value, 1),
    feedQuietEnd: hour($('feedQuietEnd').value, 7),
    feedFolder: $('feedFolder').value.trim() || 'X Feed',
    cleanupEnabled: $('cleanupEnabled').checked,
    cleanupHour: hour(ch, 23),
    cleanupMinute: cm >= 0 && cm <= 59 ? cm : 30,
    cleanupWarnMin: Math.min(180, Math.max(5, parseInt($('cleanupWarnMin').value, 10) || 30)),
    archiveFolder: $('archiveFolder').value.trim() || 'X Feed Archive',
  });
  out('Saved. Sending anything that was waiting.');
  const r = await chrome.runtime.sendMessage({ kind: 'retry' });
  if (r && r.error) out(`Saved, but notes are still waiting: ${r.error}.`, 'bad');
  else out(r && r.written ? `Saved. ${r.written} waiting notes were written.` : 'Saved.', 'good');
};

$('test').onclick = async () => {
  const base = ($('baseUrl').value.trim() || 'http://127.0.0.1:27123').replace(/\/+$/, '');
  const folder = $('folder').value.trim() || 'X Bookmarks';
  try {
    const r = await fetch(`${base}/vault/${encodeURIComponent(folder)}/`, { headers: { Authorization: `Bearer ${$('apiKey').value.trim()}` } });
    if (r.status === 401 || r.status === 403) return out(`Obsidian answered, but it rejected the API key (${r.status}).`, 'bad');
    if (!r.ok) return out(`Obsidian answered ${r.status}. Check the folder name.`, 'bad');
    const j = await r.json();
    out(`Connected. "${folder}" has ${(j.files || []).length.toLocaleString('en-US')} files.`, 'good');
  } catch (e) {
    out(`Could not reach ${base}. Open Obsidian and turn on the HTTP server.`, 'bad');
  }
};

$('notifyTest').onclick = async () => {
  const r = await chrome.runtime.sendMessage({ kind: 'notify-test' });
  $('notifyOut').textContent = r && r.ok ? 'Sent. If nothing appeared, allow notifications for Google Chrome in your system settings.' : `Chrome could not send it${r && r.error ? `: ${r.error}` : ''}.`;
};
