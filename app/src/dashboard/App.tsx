// The dashboard window: a glass sidebar on the left, the page, and the side panel, all over one
// slow gradient of colour. The panel behaviour and the entrance timing follow ObsidianUI's
// Analytics Dashboard block; the sidebar, the pages and the panel are this extension's own.
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { findTarget, fmt, replyPicks, topicCards } from "@/lib/model";
import { ACCENTS, CONN_TEXT, useStore } from "@/lib/store";
import { toast as notify } from "sonner";
import { HomeIcon, LayersIcon, MessageIcon, PanelIcon, SearchIcon, SettingsIcon } from "@/obsidianui/icons";
import { Kbd } from "@/obsidianui/kbd";
import { Toaster } from "@/obsidianui/sonner";
import { DashContext, type BookmarkView, type Page, type Selection } from "./context";
import { Details, type Phase } from "./Details";
import { useIsDark } from "./dots";
import { Palette } from "./Palette";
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

/** Below this width the sidebar shows icons only. */
const NARROW_WIDTH = 1020;
const SIDEBAR_KEY = "xv-sidebar";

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
  const [booted, setBooted] = useState(false);
  const [folded, setFolded] = useState(() => localStorage.getItem(SIDEBAR_KEY) === "icons");
  const [bookmarks, setBookmarkView] = useState<BookmarkView>({ q: "", topic: "", sort: "saved", day: "" });
  const [paletteOpen, setPaletteOpen] = useState(false);
  const dark = useIsDark();
  const timer = useRef<number | undefined>(undefined);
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
  const icons = folded || (width !== null && width <= NARROW_WIDTH);

  function fold() {
    setFolded((f) => {
      localStorage.setItem(SIDEBAR_KEY, f ? "full" : "icons");
      return !f;
    });
  }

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
  }, []);

  // The palette, the author card and the toasts are drawn outside this root, so the accent goes on <html> too.
  useEffect(() => {
    document.documentElement.style.setProperty("--accent", ACCENTS[store.accent].ui);
  }, [store.accent]);

  const toast = useCallback((text: string, kind: "ok" | "error" = "ok") => void (kind === "error" ? notify.error(text) : notify(text)), []);
  const openPalette = useCallback(() => setPaletteOpen(true), []);

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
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
    if (!overlay || !panelOpen) return;
    hideDetails();
    event.preventDefault();
  }

  const ctx = useMemo(
    () => ({ store, picks, topics, uid, page, navigate, selection, select, bookmarks, showBookmarks, setBookmarks, toast, openPalette }),
    [store, picks, topics, uid, page, navigate, selection, select, bookmarks, showBookmarks, setBookmarks, toast, openPalette],
  );

  const posts = store.feed?.posts;
  const shownTarget = useMemo(() => (shown?.kind === "post" ? (findTarget(shown.id, picks, posts ?? []) ?? undefined) : undefined), [shown, picks, posts]);
  const shownRow = shown?.kind === "bookmark" ? store.rows.find((r) => r.f === shown.file) : undefined;
  const hasPanel = Boolean(shownTarget || shownRow);

  const activeIndex = NAV.findIndex((item) => item.page === page);
  const urgent = picks.filter((p) => p.priority === "now").length;
  const PageView = PAGES[page] ?? OverviewPage;
  const navId = `${uid}-nav`;
  const detailsId = `${uid}-details`;
  const st = store.status;

  async function keepAll() {
    const r = await store.keep();
    if (!r || r.error) toast(`The digests could not be kept: ${r?.error ?? "no answer"}`, "error");
    else toast(r.kept?.length ? `${r.kept.length} kept in ${r.folder}` : "There are no digests to keep");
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
        <div className="window" data-panel-open={panelOpen} data-collapsed={collapsed || !hasPanel} data-icons={icons} data-page={page} data-scrim={overlay && panelOpen} data-booted={booted}>
          <div className="stage" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </div>

          <aside className="sidebar">
            <div className="side-top">
              <button type="button" className="brand press" aria-label="X-vault overview" onClick={() => navigate("overview")}>
                <img src="../icons/icon-48.png" alt="" width={26} height={26} />
                <span className="side-word">X-vault</span>
              </button>
              <button type="button" className="icon-btn press side-fold has-tip tip-right" data-tip={icons ? "Show the names" : "Icons only"} aria-label="Sidebar" aria-expanded={!icons} aria-controls={navId} onClick={fold}>
                <PanelIcon side="left" open={!icons} size={15} />
              </button>
            </div>

            <button type="button" className="side-search press" onClick={openPalette} aria-label="Search everything" aria-keyshortcuts="Meta+K Control+K">
              <SearchIcon size={15} />
              <span className="side-word">Search</span>
              <Kbd className="side-word">{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘K" : "Ctrl K"}</Kbd>
            </button>

            <nav id={navId} className="sidenav" aria-label="Primary" style={{ "--idx": Math.max(0, activeIndex) } as CSSProperties}>
              <span className="sidenav-thumb" aria-hidden="true" data-hidden={activeIndex < 0} />
              {NAV.map(({ page: target, label, Icon }, i) => {
                const count = target === "replies" ? urgent : 0;
                return (
                  <button key={target} type="button" className="sidenav-btn has-tip tip-right" data-tip={label} aria-label={count ? `${label}, ${count} to reply now` : label} aria-current={i === activeIndex ? "page" : undefined} onClick={() => navigate(target)}>
                    <Icon size={17} strokeWidth={1.8} />
                    <span className="side-word">{label}</span>
                    {count > 0 && <i className="nav-count">{count}</i>}
                  </button>
                );
              })}
            </nav>

            <div className="side-today" aria-label="Today">
              <p>
                <b>{fmt(Math.max(store.feed?.today ?? 0, st?.feed.today ?? 0))}</b>
                <span className="side-word">feed posts today</span>
              </p>
              <p>
                <b>{picks.length}</b>
                <span className="side-word">worth a reply</span>
              </p>
            </div>

            <div className="side-foot">
              <button type="button" className="side-conn press has-tip tip-right" data-conn={store.conn} data-tip={store.cfg?.baseUrl.replace(/^https?:\/\//, "") ?? "Open Settings"} aria-label={`${CONN_TEXT[store.conn]}, open settings`} onClick={() => navigate("settings")}>
                <i className="conn-dot" data-conn={store.conn} />
                <span className="side-word">{CONN_TEXT[store.conn]}</span>
              </button>
              <button type="button" className="icon-btn press has-tip tip-right" data-tip="Read the vault again" aria-label="Refresh" data-spin={store.loading} onClick={() => store.refresh().then(() => toast("Up to date"))}>
                <RefreshIcon size={15} />
              </button>
            </div>
          </aside>

          <main className="main">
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
            }}
          />
        </div>
      </div>
      <Palette open={paletteOpen} onOpenChange={setPaletteOpen} dark={dark} />
      <Toaster theme={dark ? "dark" : "light"} position="bottom-center" duration={2600} />
    </DashContext>
  );
}
