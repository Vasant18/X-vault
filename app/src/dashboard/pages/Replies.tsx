import { useId, useState, type CSSProperties } from "react";
import { clock, firstLine, pickStats, plural, PRIORITY_LABEL, until, type Priority, type ReplyPick } from "@/lib/model";
import { MessageIcon } from "@/obsidianui/icons";
import { Digits, Segmented } from "@/obsidianui/ui";
import { useDash } from "../context";
import { Monogram, PriorityDot, PriorityPill } from "../parts";

type FilterId = "all" | Priority;
const ORDER: FilterId[] = ["all", "now", "today", "optional"];
const LABEL: Record<FilterId, string> = { all: "All", ...PRIORITY_LABEL };

export function RepliesPage() {
  const { store, picks, selection, select, toast, navigate } = useDash();
  const id = useId();
  const [filter, setFilter] = useState<FilterId>("all");
  const { status, feed, now } = store;
  const count = (f: FilterId) => (f === "all" ? picks.length : picks.filter((p) => p.priority === f).length);
  const options = ORDER.map((f) => ({
    id: f,
    label: (
      <>
        {LABEL[f]}
        <span className="seg-count">{count(f)}</span>
      </>
    ),
  }));
  const list = filter === "all" ? picks : picks.filter((p) => p.priority === filter);
  const urgent = count("now");
  const today = Math.max(feed?.today ?? 0, status?.feed.today ?? 0);
  const hours = feed?.hours ?? new Array(24).fill(0);
  const peak = Math.max(1, ...hours);
  const cleanup = status?.cleanup;
  const digests = feed?.digests ?? [];

  async function keep() {
    const r = await store.keep();
    toast(!r || r.error ? `The digests could not be kept: ${r?.error ?? "no answer"}` : r.kept?.length ? `${r.kept.length} kept in ${r.folder}` : "There are no digests to keep");
  }

  return (
    <div className="page-content">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Replies</h1>
          <p className="page-sub">
            {picks.length ? (urgent ? `${plural(urgent, "post is", "posts are")} worth a reply right now` : `${plural(picks.length, "post", "posts")} worth a reply, none of them urgent`) : "Posts from your feed that are worth a reply, each with a draft"}
          </p>
        </div>
      </header>

      <div className="overview-grid feed-grid">
        <section className="card enter" style={{ "--i": 2 } as CSSProperties} aria-labelledby={`${id}-feed`}>
          <header className="card-head">
            <h2 id={`${id}-feed`} className="card-title">
              Logged from your feed today
            </h2>
            <span className="card-aside">{status?.feed.enabled ? (status.feed.lastRefresh ? `Last refresh ${clock(Date.parse(status.feed.lastRefresh))}` : "Logging is on") : "Logging is off"}</span>
          </header>
          <div className="feed-today">
            <Digits value={today} delay={420} className="feed-count" />
            <span className="feed-unit">{today === 1 ? "post" : "posts"}</span>
          </div>
          <div className="mini-bars hour-bars" role="img" aria-label={`Posts logged in each hour of today, at most ${peak} in an hour`}>
            {hours.map((v, i) => (
              <span key={i} className="has-tip tip-top" data-tip={`${String(i).padStart(2, "0")}:00 · ${v}`} style={{ "--h": v / peak, "--bar": i } as CSSProperties} />
            ))}
          </div>
          <div className="hour-axis" aria-hidden="true">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>24</span>
          </div>
        </section>

        <section className="card enter" style={{ "--i": 2.5 } as CSSProperties} aria-labelledby={`${id}-clean`}>
          <header className="card-head">
            <h2 id={`${id}-clean`} className="card-title">
              Daily cleanup
            </h2>
          </header>
          {cleanup?.enabled ? (
            <>
              <p className="clean-time">
                {clock(cleanup.deleteAt)}
                <span>{until(cleanup.deleteAt, now)}</span>
              </p>
              <p className="clean-note">
                {digests.length ? `${plural(digests.length, "digest", "digests")} and the logged posts are deleted then. You get a warning ${cleanup.warnMin} minutes before.` : "Nothing to delete yet. Digests and logged posts are deleted at this time every day, after a warning."}
              </p>
              <div className="clean-actions">
                <button type="button" className="btn press" disabled={!digests.length} onClick={keep}>
                  Keep today's digests
                </button>
                {cleanup.kept.length > 0 && <span className="clean-kept">{cleanup.kept.length} kept in {cleanup.archive}</span>}
              </div>
            </>
          ) : (
            <>
              <p className="clean-note">The daily cleanup is off, so digests and logged posts stay in the vault.</p>
              <div className="clean-actions">
                <button type="button" className="btn press" onClick={() => navigate("settings")}>
                  Open Settings
                </button>
              </div>
            </>
          )}
        </section>
      </div>

      {picks.length > 0 && (
        <div className="toolbar enter" style={{ "--i": 3 } as CSSProperties}>
          <Segmented label="Filter by priority" options={options} value={filter} onChange={setFilter} className="seg-wide" />
        </div>
      )}

      {picks.length === 0 ? (
        <div className="empty enter" style={{ "--i": 3 } as CSSProperties}>
          <p className="empty-title">No digest yet</p>
          <p className="empty-sub">{status?.feed.enabled ? "About every 3 hours the posts logged from your feed turn into a short list here. Keep an x.com/home tab open so there is something to read." : "Feed logging is off. Turn it on to get posts worth a reply."}</p>
          {!status?.feed.enabled && (
            <button type="button" className="btn press" onClick={() => navigate("settings")}>
              Open Settings
            </button>
          )}
        </div>
      ) : list.length === 0 ? (
        <div className="empty enter" style={{ "--i": 3 } as CSSProperties}>
          <p className="empty-title">Nothing under "{LABEL[filter]}"</p>
          <button type="button" className="btn press" onClick={() => setFilter("all")}>
            Show all
          </button>
        </div>
      ) : (
        <ul key={filter} className="review-list" aria-label={`${LABEL[filter]} picks`}>
          {list.map((p, i) => (
            <ReplyRow key={p.id} pick={p} index={i} selected={selection?.kind === "pick" && selection.id === p.id} onOpen={() => select({ kind: "pick", id: p.id })} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ReplyRow({ pick, index, selected, onOpen }: { pick: ReplyPick; index: number; selected: boolean; onOpen: () => void }) {
  const stats = pickStats(pick.stats);
  return (
    <li className="review-row enter" data-selected={selected} style={{ "--i": 3.4 + index * 0.25 } as CSSProperties}>
      <PriorityDot priority={pick.priority} action={pick.action} />
      <div className="review-main">
        <p className="pr-title">{firstLine(pick.text || pick.quoted?.text || "Media only")}</p>
        <p className="review-meta">
          <span className="review-author">
            <Monogram name={pick.handle} size={22} />@{pick.handle}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {pick.age} old at {clock(pick.digestAt)}
          </span>
          {stats.replies && (
            <>
              <span aria-hidden="true">·</span>
              <span className="review-comments">
                <MessageIcon size={13} strokeWidth={1.9} />
                {stats.replies}
                <span className="sr-only"> replies</span>
              </span>
            </>
          )}
        </p>
      </div>
      {stats.likes && (
        <div className="diffstat">
          <span className="row-stat">{stats.likes} likes</span>
        </div>
      )}
      <PriorityPill priority={pick.priority} action={pick.action} />
      <button type="button" className="btn-details press" aria-pressed={selected} aria-label={`Draft for @${pick.handle}`} onClick={onOpen}>
        Draft
      </button>
    </li>
  );
}
