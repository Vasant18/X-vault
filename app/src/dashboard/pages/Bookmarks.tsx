import { useMemo, useState, type CSSProperties } from "react";
import { ago, filterBookmarks, fmt, longDate, plural, topicName } from "@/lib/model";
import { V, type Row } from "@/lib/vault";
import { SearchIcon } from "@/obsidianui/icons";
import { Skeleton } from "@/obsidianui/skeleton";
import { Handle } from "../AuthorCard";
import { useDash } from "../context";
import { Button, Seg } from "../glass";
import { ExternalIcon, Monogram, NoteIcon } from "../parts";

const SORTS = [
  { id: "saved", label: "Newest saved" },
  { id: "posted", label: "Newest post" },
  { id: "author", label: "Author" },
] as const;

const PAGE = 60;
const TOPIC_CHIPS = 10;

export function BookmarksPage() {
  const { store, topics, bookmarks, setBookmarks, selection, select } = useDash();
  const [limit, setLimit] = useState(PAGE);
  const [allTopics, setAllTopics] = useState(false);
  const chips = allTopics ? topics : topics.filter((t, i) => i < TOPIC_CHIPS || t.id === bookmarks.topic);
  const list = useMemo(() => {
    const all = filterBookmarks(store.rows, bookmarks);
    return bookmarks.day ? all.filter((r) => r.d === bookmarks.day) : all;
  }, [store.rows, bookmarks]);
  const shown = list.slice(0, limit);
  const change = (next: Parameters<typeof setBookmarks>[0]) => {
    setLimit(PAGE);
    setBookmarks(next);
  };
  const filtered = Boolean(bookmarks.q || bookmarks.topic || bookmarks.day);

  return (
    <div className="page-content">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Bookmarks</h1>
          <p className="page-sub">
            {filtered ? `${plural(list.length, "post", "posts")}${bookmarks.day ? ` written on ${longDate(bookmarks.day)}` : ""} of ${fmt(store.rows.length)}` : `${plural(store.rows.length, "saved post", "saved posts")}`}
            {store.conn !== "ok" && store.indexAt ? `, read ${ago(store.indexAt, store.now)}` : ""}
          </p>
        </div>
      </header>

      <div className="toolbar enter" style={{ "--i": 2 } as CSSProperties}>
        <label className="search">
          <SearchIcon size={15} className="search-icon" />
          <span className="sr-only">Search bookmarks</span>
          <input type="search" value={bookmarks.q} placeholder="Search by words or @handle" onChange={(e) => change({ q: e.target.value })} spellCheck={false} autoComplete="off" />
        </label>
        <Seg label="Order" options={SORTS} value={bookmarks.sort} onChange={(sort) => change({ sort })} />
      </div>

      <div className="chips enter" style={{ "--i": 2.4 } as CSSProperties} role="group" aria-label="Topic">
        <button type="button" className="chip press" aria-pressed={!bookmarks.topic} onClick={() => change({ topic: "" })}>
          All topics
        </button>
        {chips.map((t) => (
          <button key={t.id} type="button" className="chip press" aria-pressed={bookmarks.topic === t.id} onClick={() => change({ topic: bookmarks.topic === t.id ? "" : t.id })}>
            <i className="chip-dot" style={{ "--c": t.color } as CSSProperties} aria-hidden="true" />
            {t.name}
            <span className="chip-count">{fmt(t.count)}</span>
          </button>
        ))}
        {topics.length > TOPIC_CHIPS && (
          <button type="button" className="chip press" onClick={() => setAllTopics((v) => !v)}>
            {allTopics ? "Fewer topics" : `${topics.length - TOPIC_CHIPS} more topics`}
          </button>
        )}
        {bookmarks.day && (
          <button type="button" className="chip press" aria-pressed="true" onClick={() => change({ day: "" })}>
            {longDate(bookmarks.day)} ×
          </button>
        )}
      </div>

      {store.rows.length === 0 && store.loading ? (
        <ul className="review-list" aria-label="Reading the vault">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="review-row">
              <Skeleton className="size-8 rounded-[10px]" />
              <div className="review-main">
                <Skeleton className="h-4 w-[46%]" />
                <Skeleton className="mt-2 h-3 w-[28%]" />
              </div>
            </li>
          ))}
        </ul>
      ) : list.length === 0 ? (
        <div className="empty enter" style={{ "--i": 3 } as CSSProperties}>
          <p className="empty-title">{store.rows.length ? "No bookmark matches" : "No bookmarks yet"}</p>
          <p className="empty-sub">{store.rows.length ? "Try fewer words or another topic." : "Bookmark a post on X and it is saved to the vault within seconds."}</p>
          {filtered && (
            <Button onClick={() => change({ q: "", topic: "", day: "" })}>
              Clear the filters
            </Button>
          )}
        </div>
      ) : (
        <>
          <ul className="review-list" aria-label="Bookmarks">
            {shown.map((r, i) => (
              <BookmarkRow key={r.f} row={r} index={i} now={store.now} color={topics.find((t) => t.id === r.t)?.color} selected={selection?.kind === "bookmark" && selection.file === r.f} onOpen={() => select({ kind: "bookmark", file: r.f })} />
            ))}
          </ul>
          {list.length > limit && (
            <Button className="more" onClick={() => setLimit((n) => n + PAGE)}>
              Show {Math.min(PAGE, list.length - limit)} more
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function BookmarkRow({ row, index, now, color, selected, onOpen }: { row: Row; index: number; now: number; color?: string; selected: boolean; onOpen: () => void }) {
  const url = V.xUrl(row.u);
  return (
    <li className="review-row enter" data-selected={selected} style={{ "--i": 2.6 + Math.min(index, 14) * 0.18 } as CSSProperties}>
      <span className="status-dot topic-badge" style={{ "--c": color ?? "#8b8b93" } as CSSProperties}>
        <NoteIcon size={15} strokeWidth={1.9} />
      </span>
      <div className="review-main">
        <p className="pr-title">{row.s || "No text"}</p>
        <p className="review-meta">
          <span className="review-author">
            <Monogram name={row.h || "?"} size={22} />
            <Handle handle={row.h} />
          </span>
          <span aria-hidden="true">·</span>
          <span>{topicName(row.t)}</span>
          <span aria-hidden="true">·</span>
          <span>posted {row.d || "on an unknown day"}</span>
          {row.c > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <span>saved {ago(row.c, now)}</span>
            </>
          )}
          {row.p ? <span className="flag">text not captured yet</span> : null}
        </p>
      </div>
      {url && (
        <a className="icon-btn press has-tip tip-top" data-tip="Open on X" aria-label="Open on X" href={url} target="_blank" rel="noopener noreferrer">
          <ExternalIcon size={15} />
        </a>
      )}
      <button type="button" className="btn-details press" aria-pressed={selected} aria-label={`Details of the post by ${row.h}`} onClick={onOpen}>
        Details
      </button>
    </li>
  );
}
