import { useId, useMemo, useState, type CSSProperties } from "react";
import { ago, clock, compact, filterFeed, firstLine, fmt, pickStats, plural, postTime, PRIORITY_LABEL, until, type FeedSort, type Priority, type ReplyPick } from "@/lib/model";
import type { FeedPost } from "@/lib/vault";
import { ArrowRightIcon, MessageIcon, SearchIcon } from "@/obsidianui/icons";
import { Digits } from "@/obsidianui/ui";
import { Handle } from "../AuthorCard";
import { useDash } from "../context";
import { Ring } from "../dots";
import { Button, Seg } from "../glass";
import { Monogram, PriorityDot, PriorityPill } from "../parts";

type FilterId = "all" | Priority;
const ORDER: FilterId[] = ["all", "now", "today", "optional"];
const LABEL: Record<FilterId, string> = { all: "All", ...PRIORITY_LABEL };

type View = "picked" | "all";
const SORTS: { id: FeedSort; label: string }[] = [
  { id: "new", label: "Newest" },
  { id: "liked", label: "Most liked" },
  { id: "replies", label: "Most replies" },
];
const PAGE = 50;

export function RepliesPage() {
  const { store, picks, selection, select, toast, navigate } = useDash();
  const id = useId();
  const [filter, setFilter] = useState<FilterId>("all");
  const [view, setView] = useState<View>("picked");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<FeedSort>("new");
  const [following, setFollowing] = useState(false);
  const [drafted, setDrafted] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const { status, feed, now } = store;
  const posts = feed?.posts ?? [];
  const pickedIds = useMemo(() => new Map(picks.map((p) => [p.postId, p])), [picks]);
  const hasDrafts = useMemo(() => {
    const written = feed?.replies ?? {};
    return (id: string) => pickedIds.has(id) || Boolean(written[id]?.some((n) => !/ ask\.json$/.test(n))) || Boolean(store.options[id]?.items.length);
  }, [pickedIds, feed, store.options]);
  const feedList = useMemo(() => filterFeed(posts, { q, sort, following, drafted }, hasDrafts), [posts, q, sort, following, drafted, hasDrafts]);
  const views = [
    { id: "picked" as const, label: <>Picked for you<span className="seg-count">{picks.length}</span></> },
    { id: "all" as const, label: <>All posts<span className="seg-count">{fmt(posts.length)}</span></> },
  ];
  const narrowed = Boolean(q || following || drafted);
  const change = (fn: () => void) => {
    setLimit(PAGE);
    fn();
  };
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
    if (!r || r.error) toast(`The digests could not be kept: ${r?.error ?? "no answer"}`, "error");
    else toast(r.kept?.length ? `${r.kept.length} kept in ${r.folder}` : "There are no digests to keep");
  }

  return (
    <div className="page-content">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Replies</h1>
          <p className="page-sub">
            {picks.length ? (urgent ? `${plural(urgent, "post is", "posts are")} worth a reply right now` : `${plural(picks.length, "post", "posts")} worth a reply, none of them urgent`) : "Posts from your feed that are worth a reply, each with drafts"}
            {posts.length > 0 && `. Every one of the ${plural(posts.length, "logged post", "logged posts")} can get drafts too.`}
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
          {posts.length > 0 && (
            <button type="button" className="link-more feed-all" onClick={() => setView("all")}>
              See all {fmt(posts.length)} posts
              <ArrowRightIcon size={14} />
            </button>
          )}
        </section>

        <section className="card enter" style={{ "--i": 2.5 } as CSSProperties} aria-labelledby={`${id}-clean`}>
          <header className="card-head">
            <h2 id={`${id}-clean`} className="card-title">
              Daily cleanup
            </h2>
          </header>
          {cleanup?.enabled ? (
            <>
              <div className="clean-top">
                <Ring part={(cleanup.deleteAt - now) / 86400e3} />
                <p className="clean-time">
                  <b>
                    {clock(cleanup.deleteAt).slice(0, 2)}
                    <i>:</i>
                    {clock(cleanup.deleteAt).slice(3)}
                  </b>
                  <span>{until(cleanup.deleteAt, now)}</span>
                </p>
              </div>
              <p className="clean-note">
                {digests.length ? `${plural(digests.length, "digest", "digests")} and the logged posts are deleted then. You get a warning ${cleanup.warnMin} minutes before.` : "Nothing to delete yet. Digests and logged posts are deleted at this time every day, after a warning."}
              </p>
              <div className="clean-actions">
                <Button disabled={!digests.length} onClick={keep}>
                  Keep today's digests
                </Button>
                {cleanup.kept.length > 0 && <span className="clean-kept">{cleanup.kept.length} kept in {cleanup.archive}</span>}
              </div>
            </>
          ) : (
            <>
              <p className="clean-note">The daily cleanup is off, so digests and logged posts stay in the vault.</p>
              <div className="clean-actions">
                <Button onClick={() => navigate("settings")}>
                  Open Settings
                </Button>
              </div>
            </>
          )}
        </section>
      </div>

      <div className="toolbar enter" style={{ "--i": 3 } as CSSProperties}>
        <Seg label="Which posts" size="lg" options={views} value={view} onChange={setView} />
      </div>

      {view === "picked" ? (
        <>
          {picks.length > 0 && (
            <div className="toolbar">
              <Seg label="Filter by priority" options={options} value={filter} onChange={setFilter} />
            </div>
          )}
          {picks.length === 0 ? (
            <div className="empty">
              <p className="empty-title">No digest yet</p>
              <p className="empty-sub">
                {status?.feed.enabled
                  ? "About every 3 hours the posts logged from your feed turn into a short list here. You do not have to wait: open All posts and ask for drafts on any post."
                  : "Feed logging is off. Turn it on to get posts worth a reply."}
              </p>
              {status?.feed.enabled ? (
                posts.length > 0 && (
                  <Button onClick={() => setView("all")}>
                    Show all posts
                  </Button>
                )
              ) : (
                <Button onClick={() => navigate("settings")}>
                  Open Settings
                </Button>
              )}
            </div>
          ) : list.length === 0 ? (
            <div className="empty">
              <p className="empty-title">Nothing under "{LABEL[filter]}"</p>
              <Button onClick={() => setFilter("all")}>
                Show all
              </Button>
            </div>
          ) : (
            <ul key={filter} className="review-list" aria-label={`${LABEL[filter]} picks`}>
              {list.map((p, i) => (
                <ReplyRow key={p.id} pick={p} index={i} selected={selection?.kind === "post" && selection.id === p.postId} onOpen={() => select({ kind: "post", id: p.postId })} />
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <div className="toolbar feed-tools">
            <label className="search">
              <SearchIcon size={15} className="search-icon" />
              <span className="sr-only">Search the logged posts</span>
              <input type="search" value={q} placeholder="Search by words or @handle" onChange={(e) => change(() => setQ(e.target.value))} spellCheck={false} autoComplete="off" />
            </label>
            <Seg label="Order" options={SORTS} value={sort} onChange={(next) => change(() => setSort(next))} />
          </div>
          <div className="chips" role="group" aria-label="Narrow the list">
            <button type="button" className="chip press" aria-pressed={following} onClick={() => change(() => setFollowing((v) => !v))}>
              People I follow
            </button>
            <button type="button" className="chip press" aria-pressed={drafted} onClick={() => change(() => setDrafted((v) => !v))}>
              With drafts
            </button>
            <span className="chips-note">{narrowed ? `${fmt(feedList.length)} of ${fmt(posts.length)}` : `${plural(posts.length, "post", "posts")}, kept until the daily cleanup`}</span>
          </div>
          {posts.length === 0 ? (
            <div className="empty">
              <p className="empty-title">No posts logged yet</p>
              <p className="empty-sub">{status?.feed.enabled ? "Open x.com/home and scroll. Every post that loads is listed here." : "Feed logging is off. Turn it on to list the posts of your Home timeline here."}</p>
              {!status?.feed.enabled && (
                <Button onClick={() => navigate("settings")}>
                  Open Settings
                </Button>
              )}
            </div>
          ) : feedList.length === 0 ? (
            <div className="empty">
              <p className="empty-title">No post matches</p>
              <Button
                onClick={() => {
                  setQ("");
                  setFollowing(false);
                  setDrafted(false);
                }}
              >
                Clear the filters
              </Button>
            </div>
          ) : (
            <>
              <ul className="review-list" aria-label="Posts logged from your feed">
                {feedList.slice(0, limit).map((p) => (
                  <FeedRow key={p.id} post={p} now={now} pick={pickedIds.get(p.id)} drafts={hasDrafts(p.id)} selected={selection?.kind === "post" && selection.id === p.id} onOpen={() => select({ kind: "post", id: p.id })} />
                ))}
              </ul>
              {feedList.length > limit && (
                <Button className="more" onClick={() => setLimit((n) => n + PAGE)}>
                  Show {Math.min(PAGE, feedList.length - limit)} more
                </Button>
              )}
            </>
          )}
        </>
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
            <Monogram name={pick.handle} size={22} />
            <Handle handle={pick.handle} />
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
      <button type="button" className="btn-details press" aria-pressed={selected} aria-label={`${pick.drafts.length} drafts for @${pick.handle}`} onClick={onOpen}>
        {pick.drafts.length > 1 ? `${pick.drafts.length} drafts` : "Draft"}
      </button>
    </li>
  );
}

function FeedRow({ post, now, pick, drafts, selected, onOpen }: { post: FeedPost; now: number; pick?: ReplyPick; drafts: boolean; selected: boolean; onOpen: () => void }) {
  const likes = compact(post.likes);
  const replies = compact(post.replies);
  return (
    <li className="review-row feed-row" data-selected={selected}>
      <Monogram name={post.handle} size={32} />
      <div className="review-main">
        <p className="pr-title">{firstLine(post.text || post.quoted?.text || "Media only")}</p>
        <p className="review-meta">
          <Handle handle={post.handle} className="review-author" />
          {post.following && <span className="follow-tag">you follow</span>}
          <span aria-hidden="true">·</span>
          <span>{ago(postTime(post), now)}</span>
          {replies && (
            <>
              <span aria-hidden="true">·</span>
              <span className="review-comments">
                <MessageIcon size={13} strokeWidth={1.9} />
                {replies}
                <span className="sr-only"> replies</span>
              </span>
            </>
          )}
        </p>
      </div>
      {likes && (
        <div className="diffstat">
          <span className="row-stat">{likes} likes</span>
        </div>
      )}
      {pick ? <PriorityPill priority={pick.priority} action={pick.action} /> : drafts ? <span className="pill pill-plain" data-kind="open">Drafts ready</span> : null}
      <button type="button" className="btn-details press" aria-pressed={selected} aria-label={`Reply to @${post.handle}`} onClick={onOpen}>
        {drafts ? "Drafts" : "Reply"}
      </button>
    </li>
  );
}
