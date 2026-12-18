// Daily feed cleanup. Once a day the digests and raw feed files are deleted, and never without
// a warning first: a system notification plus a notice in the dashboard and popup, a set time
// before the delete. "Keep" copies the digests to an archive folder. Runs under node with a
// fake storage + fetch (see test/test_cleanup.js).
(function () {
  const root = typeof globalThis !== 'undefined' ? globalThis : self;
  const V = root.__XBM2OBS_VAULT;
  const MIN = 60e3;
  const RAW_GRACE = 3 * 3600e3;   // the 3-hourly digest job has not read the newest raw files yet
  const RETRY = 5 * MIN;

  // Latest cleanup time on the local clock at or before t, and the one after it.
  function boundaryBefore(t, hour, minute) {
    const d = new Date(t);
    d.setHours(hour, minute, 0, 0);
    if (d.getTime() > t) d.setDate(d.getDate() - 1);
    return d.getTime();
  }
  function boundaryAfter(t, hour, minute) {
    const d = new Date(boundaryBefore(t, hour, minute));
    d.setDate(d.getDate() + 1);
    return d.getTime();
  }

  const clock = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  // Reply files start with the id of their post.
  const postCount = names => new Set(names.map(n => n.split(' ')[0])).size;
  function describe(digests, raw, replies = 0) {
    const parts = [];
    if (digests) parts.push(plural(digests, 'digest', 'digests'));
    if (raw) parts.push(plural(raw, 'hour of logged posts', 'hours of logged posts'));
    if (replies) parts.push(`drafts and answers for ${plural(replies, 'post', 'posts')}`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts.join('');
  }

  function createCleanup({ storage, fetchFn, notify = async () => { }, now = () => Date.now() }) {
    let busy = Promise.resolve();

    async function cfg() {
      const c = await storage.get(['baseUrl', 'apiKey', 'feedFolder', 'cleanupEnabled', 'cleanupHour', 'cleanupMinute', 'cleanupWarnMin', 'archiveFolder']);
      const int = (v, d, lo, hi) => (Number.isInteger(v) && v >= lo && v <= hi ? v : d);
      return {
        enabled: c.cleanupEnabled !== false, apiKey: c.apiKey || '', folder: c.feedFolder || 'X Feed', archive: c.archiveFolder || 'X Feed Archive',
        hour: int(c.cleanupHour, 23, 0, 23), minute: int(c.cleanupMinute, 30, 0, 59), warnMin: int(c.cleanupWarnMin, 30, 5, 180),
        api: V.client({ baseUrl: c.baseUrl, apiKey: c.apiKey || '', fetchFn }),
      };
    }

    const load = async () => (await storage.get(['cleanup'])).cleanup || {};
    const save = st => storage.set({ cleanup: st });

    async function setNotice(n) {
      const { notices = [] } = await storage.get(['notices']);
      await storage.set({ notices: notices.filter(x => x.id !== n.id).concat(n).slice(-10) });
    }
    async function dropNotice(...ids) {
      const { notices = [] } = await storage.get(['notices']);
      if (notices.some(x => ids.includes(x.id))) await storage.set({ notices: notices.filter(x => !ids.includes(x.id)) });
    }

    // What a cleanup at `boundary` deletes: the digests up to `cutoff`, and raw hours old enough for
    // the digest job to be done with. cutoff is the moment of the warning, so a digest that arrives
    // after the warning was shown is never deleted by that cleanup; it goes with the next one.
    async function targets(c, boundary, cutoff = boundary) {
      const [names, raw, replies, requests] = await Promise.all([c.api.list(c.folder), c.api.list(`${c.folder}/raw`), c.api.list(`${c.folder}/replies`), c.api.list(`${c.folder}/requests`)]);
      const upTo = Math.min(boundary, cutoff);
      return {
        digests: names.filter(n => V.DIGEST_RE.test(n) && V.fileTime(n) <= upTo),
        raw: raw.filter(n => V.RAW_RE.test(n) && V.fileTime(n) <= boundary - RAW_GRACE),
        replies: replies.filter(n => V.REPLY_RE.test(n) && V.fileTime(n) <= upTo),
        requests: requests.filter(n => V.REQUEST_RE.test(n)),      // a request still here at cleanup time was never answered
      };
    }

    async function warn(c, st, boundary, deleteAt, found) {
      const t = now();
      const some = found.digests.length + found.raw.length + found.replies.length > 0;
      st.warn = { boundary, at: t, deleteAt, digests: found.digests.length, raw: found.raw.length, replies: found.replies.length };
      await save(st);
      if (!some) return;
      const what = describe(found.digests.length, found.raw.length, postCount(found.replies));
      await dropNotice('cleanup-done', 'cleanup-error');
      await setNotice({ id: 'cleanup-warning', kind: 'warning', at: t, deleteAt, digests: found.digests.length, raw: found.raw.length, text: `Your feed is deleted at ${clock(deleteAt)}: ${what}.` });
      try {
        await notify('Feed cleanup at ' + clock(deleteAt), `${what[0].toUpperCase()}${what.slice(1)} will be deleted. Open the dashboard to keep the digests.`,
          { keep: found.digests.length > 0 });
      } catch (e) { }
    }

    async function clean(c, st, boundary) {
      const t = now();
      let found;
      try { found = await targets(c, boundary, st.warn.at); }
      catch (e) { return fail(st, boundary, `Obsidian is not reachable (${String(e && e.message || e)})`); }
      let failed = 0;
      const done = { digests: 0, raw: 0, replies: 0, requests: 0 };
      const gone = [];
      for (const [kind, dir] of [['digests', c.folder], ['raw', `${c.folder}/raw`], ['replies', `${c.folder}/replies`], ['requests', `${c.folder}/requests`]]) {
        for (const name of found[kind]) {
          try {
            const r = await c.api.remove(`${dir}/${name}`);
            if (r.ok || r.status === 404) { done[kind]++; if (kind === 'replies') gone.push(name); } else failed++;
          } catch (e) { failed++; }
        }
      }
      const { digests, raw, replies } = done;
      if (failed) return fail(st, boundary, `${plural(failed, 'feed file', 'feed files')} could not be deleted`);
      const kept = st.kept && st.kept.boundary === boundary ? st.kept.files.length : 0;
      st.cleanedThrough = boundary;
      st.last = { at: t, boundary, digests, raw, replies, kept, error: null };
      await save(st);
      await dropNotice('cleanup-warning', 'cleanup-error');
      if (digests + raw + replies) {
        await setNotice({ id: 'cleanup-done', kind: 'done', at: t, text: `Feed cleaned at ${clock(t)}: deleted ${describe(digests, raw, postCount(gone))}.` + (kept ? ` ${plural(kept, 'digest is', 'digests are')} kept in ${c.archive}.` : '') });
      }
      return { next: boundaryAfter(t, c.hour, c.minute) - c.warnMin * MIN, cleaned: { digests, raw, replies } };
    }

    async function fail(st, boundary, why) {
      const t = now();
      st.last = Object.assign({}, st.last, { at: t, boundary, error: why });
      await save(st);
      await setNotice({ id: 'cleanup-error', kind: 'error', at: t, text: `Feed cleanup is waiting: ${why}. It tries again every 5 minutes.` });
      return { next: t + RETRY, error: why };
    }

    // One step of the schedule. Returns { next }: when to call tick() again.
    function tick() {
      busy = busy.catch(() => { }).then(async () => {
        const c = await cfg();
        if (!c.enabled || !c.apiKey) return { next: null };
        const t = now();
        const st = await load();
        const due = boundaryBefore(t, c.hour, c.minute);
        // First run: start from the last boundary, so nothing is deleted before a full warning cycle.
        if (st.cleanedThrough == null) { st.cleanedThrough = due; await save(st); }
        const late = st.cleanedThrough < due;                       // a cleanup time has passed without a cleanup
        const boundary = late ? due : boundaryAfter(t, c.hour, c.minute);
        if (!st.warn || st.warn.boundary !== boundary) {
          if (!late && t < boundary - c.warnMin * MIN) return { next: boundary - c.warnMin * MIN };
          let found;
          try { found = await targets(c, boundary); } catch (e) { return { next: t + RETRY, error: String(e && e.message || e) }; }
          await warn(c, st, boundary, late ? t + c.warnMin * MIN : boundary, found);
        }
        if (t >= st.warn.deleteAt) return clean(c, st, boundary);
        return { next: st.warn.deleteAt };
      });
      return busy;
    }

    // Copy digests to the archive folder so the cleanup can delete the originals. names: only these.
    function keep(names) {
      busy = busy.catch(() => { }).then(async () => {
        const c = await cfg();
        const t = now();
        const st = await load();
        const all = (await c.api.list(c.folder)).filter(n => V.DIGEST_RE.test(n));
        const pick = names ? all.filter(n => names.includes(n)) : all;
        const done = [];
        for (const name of pick) {
          const md = (await c.api.read(`${c.folder}/${name}`))
            .replace(/ · deleted in the nightly cleanup unless you keep it/, ` · kept on ${V.dayKey(t)}`);
          await c.api.write(`${c.archive}/${name}`, md);
          done.push(name);
        }
        const boundary = (st.warn && st.warn.boundary > (st.cleanedThrough || 0)) ? st.warn.boundary : boundaryAfter(t, c.hour, c.minute);
        const before = st.kept && st.kept.boundary === boundary ? st.kept.files : [];
        st.kept = { at: t, boundary, files: [...new Set(before.concat(done))] };
        await save(st);
        return { kept: done, folder: c.archive };
      });
      return busy;
    }

    async function status() {
      const c = await cfg();
      const st = await load();
      const t = now();
      const next = boundaryAfter(t, c.hour, c.minute);
      const pendingWarn = st.warn && st.warn.boundary > (st.cleanedThrough || 0) ? st.warn : null;
      return {
        enabled: c.enabled, hour: c.hour, minute: c.minute, warnMin: c.warnMin, archive: c.archive, folder: c.folder,
        deleteAt: pendingWarn ? pendingWarn.deleteAt : next, warnAt: pendingWarn ? pendingWarn.at : next - c.warnMin * MIN,
        warned: !!pendingWarn, kept: st.kept && st.kept.boundary > (st.cleanedThrough || 0) ? st.kept.files : [], last: st.last || null,
      };
    }

    return { tick, keep, status, cfg, dropNotice };
  }

  root.__XBM2OBS_CLEANUP = { createCleanup, boundaryBefore, boundaryAfter, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.__XBM2OBS_CLEANUP;
})();
