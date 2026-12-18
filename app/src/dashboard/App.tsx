// The dashboard window: rail, page area and the side panel. The shell (layout, panel and rail
// behaviour, entrance timing) follows ObsidianUI's Analytics Dashboard block; the pages and
// the panel are this extension's own.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { findTarget, replyPicks, topicCards } from "@/lib/model";
import { ACCENTS, CONN_TEXT, useStore } from "@/lib/store";
import { HomeIcon, LayersIcon, MessageIcon, PanelIcon, SettingsIcon } from "@/obsidianui/icons";
import { DashContext, type BookmarkView, type Page, type Selection } from "./context";
import { Details, type Phase } from "./Details";
import { BookmarksPage } from "./pages/Bookmarks";
import { OverviewPage } from "./pages/Overview";
import { RepliesPage } from "./pages/Replies";
import { SettingsPage } from "./pages/Settings";
import { TopicsPage } from "./pages/Topics";
import { BookmarkIcon, Notices, RefreshIcon } from "./parts";

/** Keep in sync with the `analytics-dashboard` container queries in analytics-dashboard.css. */
const OVERLAY_WIDTH = 1180;
const COMPACT_WIDTH = 760;
const EXIT_MS = 150;

const NAV: { page: Page; label: string; Icon: typeof HomeIcon }[] = [
  { page: "overview", label: "Overview", Icon: HomeIcon },
  { page: "bookmarks", label: "Bookmarks", Icon: BookmarkIcon },
  { page: "topics", label: "Topics", Icon: LayersIcon },
  { page: "replies", label: "Replies", Icon: MessageIcon },
  { page: "settings", label: "Settings", Icon: SettingsIcon },
];

const PAGES: Record<Page, () => ReactNode> = { overview: OverviewPage, bookmarks: BookmarksPage, topics: TopicsPage, replies: RepliesPage, settings: SettingsPage };

// "#feed" is what the cleanup notification opens.
const pageFromHash = (): Page => {
  const h = location.hash.replace(/^#/, "");
  return h === "feed" ? "replies" : NAV.some((n) => n.page === h) ? (h as Page) : "overview";
};

function useContainerWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const sameSelection = (a: Selection, b: Selection) => JSON.stringify(a) === JSON.stringify(b);

export function App() {
  const store = useStore();
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [rootRef, width] = useContainerWidth();
  const [page, setPage] = useState<Page>(pageFromHash);
  const [selection, setSelection] = useState<Selection>(null);
  const [shown, setShown] = useState<Selection>(null);
  const [phase, setPhase] = useState<Phase>("in");
  const [panelOpen, setPanelOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(true);
  const [navOpen, setNavOpen] = useState(false);
  const [booted, setBooted] = useState(false);
  const [bookmarks, setBookmarkView] = useState<BookmarkView>({ q: "", topic: "", sort: "saved", day: "" });
  const [toastText, setToastText] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const toastTimer = useRef<number | undefined>(undefined);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const reopenRef = useRef<HTMLButtonElement>(null);
  const hideRef = useRef<HTMLButtonElement>(null);

  const picks = useMemo(() => replyPicks(store.digests), [store.digests]);
  const topics = useMemo(() => topicCards(store.rows, store.now), [store.rows, store.now]);

  // Layout follows the dashboard's own width.
  const overlay = width !== null && width <= OVERLAY_WIDTH;
  const compact = width !== null && width <= COMPACT_WIDTH;
  const layout = useRef({ overlay, compact });
  useEffect(() => {
    layout.current = { overlay, compact };
  }, [overlay, compact]);

  const detailsVisible = overlay ? panelOpen : !collapsed;
  const navFloating = compact && navOpen;

  useEffect(() => {
    const t = window.setTimeout(() => setBooted(true), 900);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [page]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    const onHash = () => setPage(pageFromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const navigate = useCallback((next: Page) => {
    setPage(next);
    history.replaceState(null, "", `#${next}`);
    if (layout.current.compact) setNavOpen(false);
  }, []);

  const toast = useCallback((text: string) => {
    setToastText(text);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastText(""), 2600);
  }, []);

  const hideDetails = useCallback(() => {
    const hadFocus = panelRef.current?.contains(document.activeElement) ?? false;
    if (layout.current.overlay) setPanelOpen(false);
    else setCollapsed(true);
    if (hadFocus) requestAnimationFrame(() => reopenRef.current?.focus({ preventScroll: true }));
  }, []);

  function showDetails() {
    if (layout.current.overlay) setPanelOpen(true);
    else setCollapsed(false);
    requestAnimationFrame(() => hideRef.current?.focus({ preventScroll: true }));
  }

  const select = useCallback(
    (next: Selection) => {
      setSelection(next);
      if (!next) return;
      if (layout.current.overlay) setPanelOpen(true);
      else setCollapsed(false);
      window.clearTimeout(timer.current);
      if (sameSelection(next, shown) || !shown) {
        setShown(next);
        setPhase("in");
        return;
      }
      setPhase("out");
      timer.current = window.setTimeout(() => {
        setShown(next);
        setPhase("pre");
        // Two frames so the "pre" offset paints before the move to "in".
        requestAnimationFrame(() => requestAnimationFrame(() => setPhase("in")));
      }, EXIT_MS);
    },
    [shown],
  );

  // On a wide window the Replies page opens with the first draft already in the panel.
  useEffect(() => {
    if (page === "replies" && !selection && picks.length && width !== null && width > OVERLAY_WIDTH) select({ kind: "post", id: picks[0].postId });
  }, [page, selection, picks, width, select]);

  const setBookmarks = useCallback((change: Partial<BookmarkView>) => setBookmarkView((b) => ({ ...b, ...change })), []);
  const showBookmarks = useCallback(
    (change: Partial<BookmarkView>) => {
      setBookmarkView({ q: "", topic: "", sort: "saved", day: "", ...change });
      navigate("bookmarks");
    },
    [navigate],
  );

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (overlay && panelOpen) hideDetails();
    else if (navFloating) setNavOpen(false);
    else return;
    event.preventDefault();
  }

  const ctx = useMemo(
    () => ({ store, picks, topics, uid, page, navigate, selection, select, bookmarks, showBookmarks, setBookmarks, toast }),
    [store, picks, topics, uid, page, navigate, selection, select, bookmarks, showBookmarks, setBookmarks, toast],
  );

  const posts = store.feed?.posts;
  const shownTarget = useMemo(() => (shown?.kind === "post" ? (findTarget(shown.id, picks, posts ?? []) ?? undefined) : undefined), [shown, picks, posts]);
  const shownRow = shown?.kind === "bookmark" ? store.rows.find((r) => r.f === shown.file) : undefined;
  const hasPanel = Boolean(shownTarget || shownRow);

  const activeIndex = NAV.findIndex((item) => item.page === page);
  const title = NAV[activeIndex]?.label ?? "";
  const PageView = PAGES[page] ?? OverviewPage;
  const navId = `${uid}-nav`;
  const detailsId = `${uid}-details`;
  const st = store.status;

  async function keepAll() {
    const r = await store.keep();
    toast(!r || r.error ? `The digests could not be kept: ${r?.error ?? "no answer"}` : r.kept?.length ? `${r.kept.length} kept in ${r.folder}` : "There are no digests to keep");
  }

  return (
    <DashContext value={ctx}>
      <div
        ref={rootRef}
        className="obsidian-analytics-dashboard"
        data-compact={compact}
        data-variant="fill"
        style={{ "--accent": ACCENTS[store.accent].ui } as CSSProperties}
        onKeyDown={onKeyDown}
      >
        <div className="window" data-panel-open={panelOpen} data-collapsed={collapsed || !hasPanel} data-nav-open={navOpen} data-scrim={(overlay && panelOpen) || navFloating} data-booted={booted}>
          <nav id={navId} className="rail" aria-label="Primary" data-expanded={navOpen}>
            <button type="button" className="rail-brand press" aria-label="X-vault overview" onClick={() => navigate("overview")}>
              <span className="rail-logo-custom">
                <img src="../icons/icon-48.png" alt="" />
              </span>
              <span className="rail-label rail-brand-name" aria-hidden="true">
                X-vault
              </span>
            </button>

            <div className="rail-nav" style={{ "--active": Math.max(0, activeIndex) } as CSSProperties}>
              <span className="rail-indicator" aria-hidden="true" data-hidden={activeIndex < 0} />
              <ul className="rail-list">
                {NAV.map(({ page: target, label, Icon }, i) => {
                  const active = i === activeIndex;
                  const count = target === "replies" ? picks.filter((p) => p.priority === "now").length : 0;
                  return (
                    <li key={target}>
                      <button
                        type="button"
                        className="rail-btn press has-tip tip-right"
                        data-tip={label}
                        aria-label={count ? `${label}, ${count} to reply now` : label}
                        aria-current={active ? "page" : undefined}
                        data-active={active}
                        onClick={() => navigate(target)}
                      >
                        <span className="rail-icon rail-icon-wrap">
                          <Icon size={19} strokeWidth={1.7} />
                          {count > 0 && <i className="rail-count">{count}</i>}
                        </span>
                        <span className="rail-label" aria-hidden="true">
                          {label}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <button type="button" className="rail-account press has-tip tip-right" data-tip={CONN_TEXT[store.conn]} aria-label={`${CONN_TEXT[store.conn]}, open settings`} onClick={() => navigate("settings")}>
              <span className="rail-icon conn-dot" data-conn={store.conn} />
              <span className="rail-label rail-account-text" aria-hidden="true">
                <span className="rail-account-name">{CONN_TEXT[store.conn]}</span>
                <span className="rail-account-mail">{store.cfg?.baseUrl.replace(/^https?:\/\//, "") ?? ""}</span>
              </span>
            </button>
          </nav>

          <main className="main">
            <header className="main-bar enter" style={{ "--i": 0 } as CSSProperties}>
              <button
                type="button"
                className="icon-btn press has-tip tip-below"
                data-tip={navOpen ? "Collapse sidebar" : "Expand sidebar"}
                aria-label="Sidebar"
                aria-expanded={navOpen}
                aria-controls={navId}
                onClick={() => setNavOpen((o) => !o)}
              >
                <PanelIcon side="left" open={navOpen} size={15} />
              </button>
              <span className="main-bar-title">
                <span key={title} className="swap-in">
                  {title}
                </span>
              </span>
              <span className="bar-conn" data-conn={store.conn}>
                {CONN_TEXT[store.conn]}
              </span>
              <button
                type="button"
                className="icon-btn press has-tip tip-below tip-end"
                data-tip="Read the vault again"
                aria-label="Refresh"
                data-spin={store.loading}
                onClick={() => store.refresh().then(() => toast("Up to date"))}
              >
                <RefreshIcon size={15} />
              </button>
              {hasPanel && (
                <button
                  ref={reopenRef}
                  type="button"
                  className="icon-btn press has-tip tip-below tip-end details-reopen"
                  data-tip="Show the panel"
                  data-visible={!detailsVisible}
                  inert={detailsVisible}
                  aria-label="Show the panel"
                  aria-expanded={detailsVisible}
                  aria-controls={detailsId}
                  onClick={showDetails}
                >
                  <PanelIcon side="right" size={15} />
                </button>
              )}
            </header>
            <div className="main-scroll" ref={scrollRef}>
              <div key={page} className="page">
                {st && <Notices notices={st.notices} kept={st.cleanup.kept.length} archive={st.cleanup.archive} now={store.now} onKeep={keepAll} onDismiss={store.dismiss} />}
                <PageView />
              </div>
            </div>
          </main>

          {hasPanel && <Details target={shownTarget} row={shownRow} phase={phase} open={panelOpen} visible={detailsVisible} panelRef={panelRef} hideRef={hideRef} onHide={hideDetails} />}
          <button
            type="button"
            className="scrim"
            aria-label="Close panel"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              if (panelOpen) hideDetails();
              if (layout.current.compact) setNavOpen(false);
            }}
          />
          <div className="toast" role="status" data-show={Boolean(toastText)}>
            {toastText}
          </div>
        </div>
      </div>
    </DashContext>
  );
}
