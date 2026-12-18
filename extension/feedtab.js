// Runs in the x.com/home tab that feed mode reloads. After a reload made by the extension (never
// on your own page loads) it picks the For you / Following tab and scrolls a few screens so
// more of the timeline loads, then goes back to the top.
(function () {
  if (location.pathname !== '/home') return;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const jitter = ms => ms * (0.8 + Math.random() * 0.4);

  async function waitFor(fn, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(500)) { const v = fn(); if (v) return v; }
    return null;
  }

  async function run(plan) {
    await waitFor(() => document.querySelector('article[data-testid="tweet"]'), 20000);
    if (plan.tab) {
      const tab = [...document.querySelectorAll('[role="tab"]')].find(el => el.textContent.trim().toLowerCase() === plan.tab.toLowerCase());
      if (tab && tab.getAttribute('aria-selected') !== 'true') { tab.click(); await sleep(jitter(4000)); }
    }
    for (let i = 0; i < (plan.steps || 0); i++) {
      window.scrollBy(0, Math.round(window.innerHeight * 0.85));
      await sleep(jitter(2500));
    }
    window.scrollTo(0, 0);
  }

  chrome.runtime.sendMessage({ kind: 'feed-plan' }).then(plan => { if (plan) run(plan); }).catch(() => { });
})();
