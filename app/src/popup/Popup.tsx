// The toolbar popup: the same cards and rolling numbers as the dashboard, in 360 pixels.
import { useMemo, useState, type CSSProperties } from "react";
import { buckets, clock, firstLine, replyPicks } from "@/lib/model";
import { ACCENTS, CONN_TEXT, useStore } from "@/lib/store";
import { ArrowRightIcon } from "@/obsidianui/icons";
import { Digits, Sparkline } from "@/obsidianui/ui";
import { FeedIcon, Monogram, Notices, PriorityPill, ReplyIcon } from "@/dashboard/parts";

export function Popup() {
  const store = useStore({ index: "stale" });
  const { status, rows, feed, now } = store;
  const [busy, setBusy] = useState("");
  const picks = useMemo(() => replyPicks(store.digests), [store.digests]);
  const spark = useMemo(() => buckets("month", now).map((b) => rows.filter((r) => r.c >= b.from && r.c < b.to).length), [rows, now]);
  const week = useMemo(() => rows.filter((r) => now - r.c < 7 * 86400e3).length, [rows, now]);
  const total = rows.length || status?.known || 0;
  const feedToday = Math.max(feed?.today ?? 0, status?.feed.today ?? 0);
  const urgent = picks.filter((p) => p.priority === "now").length;
  const top = picks[0];
  const open = (hash: string) => store.openDashboard(hash).then(() => window.close());

  async function run(name: string, job: () => Promise<unknown>) {
    setBusy(name);
    await job().catch(() => null);
    setBusy("");
  }

  return (
    <div className="obsidian-analytics-dashboard popup" data-variant="fill" style={{ "--accent": ACCENTS[store.accent].ui } as CSSProperties}>
      <header className="pop-head">
        <img src="../icons/icon-48.png" alt="" width={22} height={22} />
        <span className="pop-name">X-vault</span>
        <span className="pop-conn" data-conn={store.conn}>
          <i className="conn-dot" data-conn={store.conn} />
          {CONN_TEXT[store.conn]}
        </span>
      </header>

      {status && <Notices notices={status.notices} kept={status.cleanup.kept.length} archive={status.cleanup.archive} now={now} onKeep={() => store.keep()} onDismiss={store.dismiss} />}

      <button type="button" className="stat pop-hero press" onClick={() => open("#overview")} aria-label="Open the dashboard overview">
        <span className="stat-label">Posts saved from X</span>
        <span className="pop-hero-row">
          <Digits value={total} delay={120} className="pop-total" />
          {rows.length > 0 && <span className="stat-note">{week} this week</span>}
        </span>
        {spark.some(Boolean) ? <Sparkline data={spark} tone="good" width={312} height={38} /> : <span className="spark spark-none" aria-hidden="true" />}
      </button>

      <div className="pop-pair">
        <button type="button" className="stat press" onClick={() => open("#replies")}>
          <span className="stat-label">
            <FeedIcon size={15} strokeWidth={1.7} className="stat-icon" />
            Feed today
          </span>
          <Digits value={feedToday} delay={200} className="stat-value" />
          <span className="pop-sub">{status?.feed.enabled ? (status.feed.lastRefresh ? `refreshed ${clock(Date.parse(status.feed.lastRefresh))}` : "logging is on") : "logging is off"}</span>
        </button>
        <button type="button" className="stat press" onClick={() => open("#replies")}>
          <span className="stat-label">
            <ReplyIcon size={15} strokeWidth={1.7} className="stat-icon" />
            Worth a reply
          </span>
          <Digits value={picks.length} delay={260} className="stat-value" />
          <span className="pop-sub">{picks.length ? (urgent ? `${urgent} right now` : "none urgent") : "no digest yet"}</span>
        </button>
      </div>

      {top && (
        <button type="button" className="pop-pick press" onClick={() => open("#replies")}>
          <Monogram name={top.handle} size={32} />
          <span className="pop-pick-text">
            <span className="pop-pick-title">{firstLine(top.text || top.quoted?.text || "Media only", 70)}</span>
            <span className="pop-sub">@{top.handle}</span>
          </span>
          <PriorityPill priority={top.priority} action={top.action} />
        </button>
      )}

      {status && (status.queued > 0 || status.pending > 0) && (
        <p className="pop-waiting">
          {status.queued > 0 ? `${status.queued} ${status.queued === 1 ? "note is" : "notes are"} waiting for Obsidian.` : ""} {status.pending > 0 ? `${status.pending} without text yet.` : ""}
        </p>
      )}

      <button type="button" className="btn btn-primary pop-open press" onClick={() => open("")}>
        Open the dashboard
        <ArrowRightIcon size={15} />
      </button>

      <footer className="pop-foot">
        <button type="button" className="link-more" disabled={busy === "retry"} onClick={() => run("retry", store.retry)}>
          {busy === "retry" ? "Sending" : "Send waiting notes"}
        </button>
        {status?.feed.refresh && (
          <button type="button" className="link-more" disabled={busy === "feed"} onClick={() => run("feed", store.refreshFeed)}>
            {busy === "feed" ? "Refreshing" : "Refresh feed"}
          </button>
        )}
        <button type="button" className="link-more" onClick={() => open("#settings")}>
          Settings
        </button>
      </footer>
    </div>
  );
}
