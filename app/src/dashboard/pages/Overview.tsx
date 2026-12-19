import { useId, useMemo, useState, type CSSProperties } from "react";
import { clock, firstLine, fmt, longAgo, longDate, plural, rangeView, rediscover, RANGES, topicName, type Kpi, type RangeId, type RangeView, type ReplyPick } from "@/lib/model";
import { V } from "@/lib/vault";
import { ArrowRightIcon, TrendIcon } from "@/obsidianui/icons";
import { Digits, Sparkline } from "@/obsidianui/ui";
import { Handle } from "../AuthorCard";
import { useDash } from "../context";
import { Button, Seg } from "../glass";
import { BookmarkIcon, ExternalIcon, FeedIcon, HalftoneYear, Monogram, NoteIcon, PeopleIcon, PlusIcon, PriorityPill, RefreshIcon, ReplyIcon } from "../parts";

const KPI_ICONS = { bookmark: BookmarkIcon, plus: PlusIcon, people: PeopleIcon, feed: FeedIcon, reply: ReplyIcon } as const;
const RANGE_WORD: Record<RangeId, string> = { week: "this week", month: "in 30 days", year: "in 12 months" };

export function OverviewPage() {
  const { store, picks, topics, navigate, showBookmarks, selection, select, toast } = useDash();
  const id = useId();
  const [range, setRange] = useState<RangeId>("month");
  const [turn, setTurn] = useState(0);
  const { rows, feed, status, now } = store;
  const feedToday = Math.max(feed?.today ?? 0, status?.feed.today ?? 0);
  const view = useMemo(() => rangeView(rows, range, now, feed?.hours ?? [], feedToday), [rows, range, now, feed, feedToday]);
  const first = useMemo(() => rows.reduce((min, r) => (r.d && (!min || r.d < min) ? r.d : min), ""), [rows]);
  const authors = useMemo(() => new Set(rows.map((r) => r.h).filter(Boolean)).size, [rows]);
  const top = picks.slice(0, 3);
  // The same post all day, until "Another one" is pressed.
  const again = useMemo(() => rediscover(rows, now, Math.floor(now / 86400e3) + turn * 7919), [rows, Math.floor(now / 86400e3), turn]);
  const digest = store.digests[0];

  return (
    <div className="page-content">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Overview</h1>
          <p className="page-sub">
            <span key={range} className="swap-in">
              {view.caption}
            </span>
          </p>
        </div>
        <Seg label="Date range" options={RANGES} value={range} onChange={setRange} />
      </header>

      <section className="card hero enter" style={{ "--i": 1.6 } as CSSProperties} aria-labelledby={`${id}-hero`}>
        <div className="hero-text">
          <p id={`${id}-hero`} className="hero-label">
            Posts saved from X
          </p>
          <Digits value={rows.length} delay={380} className="hero-value" />
          <p className="hero-sub">
            {rows.length ? `${plural(authors, "author", "authors")} across ${plural(topics.length, "topic", "topics")}. The oldest post is from ${longDate(first)}.` : "Bookmark a post on X and it shows up here."}
          </p>
        </div>
        <figure className="hero-art">
          <HalftoneYear rows={rows} now={now} onPick={(day) => showBookmarks({ day })} />
          <figcaption>One dot a day for the last 12 months. A bigger dot means more of your saved posts were written that day.</figcaption>
        </figure>
      </section>

      <ul className="stats" aria-label="Key numbers">
        {view.kpis.slice(1).map((k, i) => (
          <KpiCard key={k.id} kpi={k} range={range} index={i} />
        ))}
        <KpiCard kpi={{ id: "picks", label: "Worth a reply", icon: "reply", value: picks.length, delta: null, spark: [] }} range={range} index={3} note={picks.length ? `${picks.filter((p) => p.priority === "now").length} right now` : "no digest yet"} />
      </ul>

      <div className="overview-grid">
        <section className="card enter" style={{ "--i": 3 } as CSSProperties} aria-labelledby={`${id}-activity`}>
          <header className="card-head">
            <h2 id={`${id}-activity`} className="card-title">
              Saved to the vault
            </h2>
            <ul className="legend" aria-label="Topics">
              {view.series.map((s) => (
                <li key={s.id}>
                  <i style={{ "--c": s.color } as CSSProperties} aria-hidden="true" />
                  {s.label}
                </li>
              ))}
            </ul>
          </header>
          <ActivityChart key={range} view={view} />
        </section>

        <section className="card enter" style={{ "--i": 3.5 } as CSSProperties} aria-labelledby={`${id}-authors`}>
          <header className="card-head">
            <h2 id={`${id}-authors`} className="card-title">
              Most saved authors
            </h2>
          </header>
          <Leaderboard view={view} onPick={(handle) => showBookmarks({ q: `@${handle}` })} />
        </section>
      </div>

      <div className="overview-grid">
        <section className="card redis enter" style={{ "--i": 4 } as CSSProperties} aria-labelledby={`${id}-again`}>
          <header className="card-head">
            <h2 id={`${id}-again`} className="card-title">
              From your vault
            </h2>
            {again && (
              <button type="button" className="link-more" onClick={() => setTurn((t) => t + 1)}>
                Another one
                <RefreshIcon size={13} />
              </button>
            )}
          </header>
          {again ? (
            <div key={again.f} className="redis-body swap-in">
              <p className="redis-when">You saved this {longAgo(again.c, now)}</p>
              <p className="redis-text">{again.s}</p>
              <div className="redis-foot">
                <Monogram name={again.h || "?"} size={22} />
                <Handle handle={again.h} />
                <span className="redis-topic">{topicName(again.t)}</span>
                <Button size="sm" icon={<NoteIcon size={15} />} onClick={async () => ((await store.openNote(again)) ? toast("Opened in Obsidian") : toast("Obsidian did not open the note", "error"))}>
                  Open the note
                </Button>
                {V.xUrl(again.u) && (
                  <Button size="sm" icon={<ExternalIcon size={15} />} asChild>
                    <a href={V.xUrl(again.u)!} target="_blank" rel="noopener noreferrer">
                      Open on X
                    </a>
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <p className="block-empty">Older saved posts come back here, one a day, so the vault does not turn into a drawer you never open.</p>
          )}
        </section>

        <section className="card enter" style={{ "--i": 4.3 } as CSSProperties} aria-labelledby={`${id}-themes`}>
          <header className="card-head">
            <h2 id={`${id}-themes`} className="card-title">
              What your feed is about today
            </h2>
            {digest && <span className="card-aside">at {clock(digest.at)}</span>}
          </header>
          {digest?.data.themes.length ? (
            <>
              <ul className="themes">
                {digest.data.themes.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
              <p className="themes-foot">{digest.data.summary.split(" · ")[0]}</p>
            </>
          ) : (
            <p className="block-empty">{status?.feed.enabled ? "The next digest sums up your feed in a few lines here." : "Turn on feed logging in Settings to get a short summary of your feed here."}</p>
          )}
        </section>
      </div>

      <section className="block enter" style={{ "--i": 4.5 } as CSSProperties} aria-labelledby={`${id}-picks`}>
        <div className="block-head">
          <h2 id={`${id}-picks`} className="block-title">
            Worth a reply
          </h2>
          <button type="button" className="link-more" onClick={() => navigate("replies")}>
            View all
            <ArrowRightIcon size={14} />
          </button>
        </div>
        {top.length ? (
          <ul className="pr-list">
            {top.map((p) => (
              <PickRow key={p.id} pick={p} selected={selection?.kind === "post" && selection.id === p.postId} onOpen={() => select({ kind: "post", id: p.postId })} />
            ))}
          </ul>
        ) : (
          <p className="block-empty">{status?.feed.enabled ? "No digest yet. About every 3 hours your feed turns into a short list of posts worth a reply, each with a draft." : "Feed logging is off. Turn it on in Settings to get posts worth a reply, each with a draft."}</p>
        )}
      </section>
    </div>
  );
}

function KpiCard({ kpi, range, index, note }: { kpi: Kpi; range: RangeId; index: number; note?: string }) {
  const Icon = KPI_ICONS[kpi.icon];
  const good = (kpi.delta ?? 0) >= 0;
  const shown = Math.min(999, Math.abs(kpi.delta ?? 0));
  return (
    <li className="stat enter" style={{ "--i": 2 + index * 0.4 } as CSSProperties}>
      <span className="stat-label">
        <Icon size={16} strokeWidth={1.7} className="stat-icon" />
        {kpi.label}
        {kpi.id !== "feed" && kpi.id !== "picks" && <span className="stat-range">{RANGE_WORD[range]}</span>}
      </span>
      <div className="stat-row">
        <Digits value={kpi.value} delay={420 + index * 70} className="stat-value" />
        {kpi.delta !== null ? (
          <span className="delta has-tip tip-top" data-good={good} data-tip="Against the period before">
            <TrendIcon size={13} strokeWidth={2} down={kpi.delta < 0} />
            <Digits value={`${kpi.delta < 0 ? "−" : "+"}${shown}%`} delay={500 + index * 70} />
          </span>
        ) : note ? (
          <span className="stat-note">{note}</span>
        ) : null}
      </div>
      {kpi.spark.length > 1 ? <Sparkline key={range} data={kpi.spark} tone={good ? "good" : "bad"} /> : <span className="spark spark-none" aria-hidden="true" />}
    </li>
  );
}

function niceCeil(n: number) {
  const step = n <= 10 ? 2 : n <= 40 ? 10 : n <= 120 ? 20 : n <= 400 ? 50 : 200;
  return Math.max(step, Math.ceil(n / step) * step);
}

function ActivityChart({ view }: { view: RangeView }) {
  const ceil = niceCeil(Math.max(0, ...view.totals));
  const summary = view.labels.map((label, i) => `${label} ${view.totals[i]}`).join(", ");
  return (
    <figure className="chart" role="img" aria-label={`Notes saved per period: ${summary}`}>
      <div className="chart-grid" aria-hidden="true">
        {[1, 0.5, 0].map((f) => (
          <span key={f} data-value={Math.round(ceil * f)} />
        ))}
      </div>
      <ol className="chart-cols" aria-hidden="true" style={{ "--cols": Math.max(1, view.labels.length) } as CSSProperties}>
        {view.labels.map((label, i) => (
          <li key={`${label}-${i}`} className="chart-col" style={{ "--col": i } as CSSProperties}>
            <div className="bar-wrap has-tip tip-top" data-tip={`${label} · ${fmt(view.totals[i])} saved`} style={{ height: `${(view.totals[i] / ceil) * 100}%` }}>
              <div className="bar">
                {view.series.map((s) => (s.values[i] ? <span key={s.id} className="bar-seg" style={{ flexGrow: s.values[i], "--c": s.color } as CSSProperties} /> : null))}
              </div>
            </div>
            <span className="chart-label">{label}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

function Leaderboard({ view, onPick }: { view: RangeView; onPick: (handle: string) => void }) {
  const top = view.leaders[0]?.count || 1;
  if (!view.leaders.length) return <p className="block-empty">Nothing was saved in this period.</p>;
  return (
    <ol className="leaders">
      {view.leaders.map((r, i) => (
        <li key={r.handle} className="leader" style={{ "--row": i, "--c": r.color } as CSSProperties}>
          <Monogram name={r.handle} size={32} />
          <div className="leader-main">
            <div className="leader-line">
              <Handle handle={r.handle}>
                <button type="button" className="leader-name leader-link" onClick={() => onPick(r.handle)}>
                  @{r.handle}
                </button>
              </Handle>
              <span className="leader-count">
                <Digits value={r.count} delay={560 + i * 80} /> saved
              </span>
            </div>
            <div className="share" aria-hidden="true">
              <span className="share-fill" style={{ "--share": r.count / top } as CSSProperties} />
            </div>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function PickRow({ pick, selected, onOpen }: { pick: ReplyPick; selected: boolean; onOpen: () => void }) {
  return (
    <li className="pr-row">
      <Monogram name={pick.handle} size={40} />
      <div className="pr-text">
        <p className="pr-title">{firstLine(pick.text || pick.quoted?.text || "Media only")}</p>
        <p className="pr-sub">
          <Handle handle={pick.handle} />, {pick.age} old when picked
        </p>
      </div>
      <PriorityPill priority={pick.priority} action={pick.action} />
      <button type="button" className="btn-details press" aria-pressed={selected} aria-label={`Draft for @${pick.handle}`} onClick={onOpen}>
        Draft
      </button>
    </li>
  );
}
