// State shared by the dashboard and the popup: settings, the bookmark index, the feed and its
// digests, and what the service worker reports. The last index is cached in chrome.storage so
// a page opens with data at once and still shows it while Obsidian is closed.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { send, V, type Api, type Digest, type Draft, type Feed, type Row, type Status } from "./vault";

export type Accent = "blue" | "violet" | "teal" | "amber";
export const ACCENTS: Record<Accent, { label: string; ui: string }> = {
  blue: { label: "Blue", ui: "#4c9bff" },
  violet: { label: "Violet", ui: "#9d8df5" },
  teal: { label: "Teal", ui: "#2fd0b5" },
  amber: { label: "Amber", ui: "#f2b54a" },
};
export type Theme = "system" | "light" | "dark";
export type Conn = "checking" | "ok" | "nokey" | "offline" | "rejected";
export type LoadedDigest = { name: string; at: number; data: Digest };

export type Answer = { question: string; answer: string };
/** What was written on request for one post: reply options, and answers to questions about it. */
export type Options = { items: Draft[]; busy: boolean; error: string | null; answers: Answer[]; asking: boolean; askError: string | null };
export type PostPayload = { handle: string; text: string; likes?: number | null; replies?: number | null; views?: number | null; followers?: number | null; quoted?: { handle: string; text: string } | null };
export type OptionRequest = { id: string; action: "reply" | "quote"; note: string; post: PostPayload };
export type AskRequest = { id: string; question: string; post: PostPayload };
export const NO_OPTIONS: Options = { items: [], busy: false, error: null, answers: [], asking: false, askError: null };
const ANSWER_WAIT = 90e3;
const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));
const isAnswerFile = (name: string) => / ask\.json$/.test(name);

type Cfg = { baseUrl: string; apiKey: string; folder: string; feedFolder: string };

const SETTING_KEYS = ["baseUrl", "apiKey", "folder", "feedFolder", "uiAccent", "uiTheme"] as const;

function useDarkClass(theme: Theme) {
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && media.matches));
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);
}

const STALE_INDEX = 6 * 3600e3;

/** index: true reads the bookmark index on every refresh; "stale" only when the cached one is old or missing. */
export function useStore({ index = true }: { index?: boolean | "stale" } = {}) {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [conn, setConn] = useState<Conn>("checking");
  const [rows, setRows] = useState<Row[]>([]);
  const [indexAt, setIndexAt] = useState(0);
  const [status, setStatus] = useState<Status | null>(null);
  const [feed, setFeed] = useState<Feed | null>(null);
  const [digests, setDigests] = useState<LoadedDigest[]>([]);
  const [accent, setAccentState] = useState<Accent>("blue");
  const [theme, setThemeState] = useState<Theme>("system");
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<Record<string, Options>>({});
  const api = useRef<Api | null>(null);
  const feedFolder = useRef("X Feed");
  useDarkClass(theme);

  const patchOptions = useCallback((id: string, change: Partial<Options>) => setOptions((all) => ({ ...all, [id]: { ...(all[id] ?? NO_OPTIONS), ...change } })), []);

  const optionsNow = useRef(options);
  useEffect(() => {
    optionsNow.current = options;
  }, [options]);

  /** Reads everything written for a post: reply options and answers. */
  const loadOptions = useCallback(
    async (id: string) => {
      const client = api.current;
      if (!client) return;
      const names = (await client.list(`${feedFolder.current}/replies`).catch(() => [] as string[])).filter((n) => n.startsWith(`${id} `)).sort();
      const entries = await V.readReplies(client, feedFolder.current, names);
      patchOptions(id, {
        items: entries.flatMap((e) => (e.text ? [{ label: e.label ?? "", text: e.text }] : [])),
        answers: entries.flatMap((e) => (e.answer ? [{ question: e.question ?? "", answer: e.answer }] : [])),
      });
    },
    [patchOptions],
  );

  /** Leaves a request in the vault for the local writer (digest.py --watch) and waits for its answer. Returns what went wrong, if anything. */
  const sendRequest = useCallback(
    async (id: string, ask: boolean, body: Record<string, unknown>): Promise<string | null> => {
      const client = api.current;
      if (!client) return "Obsidian is not connected.";
      const dir = `${feedFolder.current}/replies`;
      const request = `${feedFolder.current}/requests/${id}${ask ? ".ask" : ""}.json`;
      try {
        const before = new Set(await client.list(dir));
        // What was already explained goes along, so drafts and follow-up answers build on it.
        await client.write(request, JSON.stringify({ ...body, asked: (optionsNow.current[id]?.answers ?? []).slice(-3), at: new Date().toISOString() }));
        const deadline = Date.now() + ANSWER_WAIT;
        while (Date.now() < deadline) {
          await sleep(1500);
          const fresh = (await client.list(dir)).filter((n) => n.startsWith(`${id} `) && isAnswerFile(n) === ask && !before.has(n));
          if (!fresh.length) continue;
          const failed = (await V.readReplies(client, feedFolder.current, fresh)).find((e) => e.error);
          await loadOptions(id);
          return failed ? `${ask ? "The question could not be answered" : "The drafts could not be written"}: ${failed.error}` : null;
        }
        await client.remove(request).catch(() => null);
        return "No answer after 90 seconds. The reply writer is not running: start it with digest.py --watch.";
      } catch {
        return "Obsidian did not take the request. Check that it is open.";
      }
    },
    [loadOptions],
  );

  const requestOptions = useCallback(
    async (req: OptionRequest) => {
      patchOptions(req.id, { busy: true, error: null });
      patchOptions(req.id, { busy: false, error: await sendRequest(req.id, false, { ...req, count: 3 }) });
    },
    [patchOptions, sendRequest],
  );

  const askAbout = useCallback(
    async (req: AskRequest) => {
      patchOptions(req.id, { asking: true, askError: null });
      patchOptions(req.id, { asking: false, askError: await sendRequest(req.id, true, { ...req }) });
    },
    [patchOptions, sendRequest],
  );

  const refreshStatus = useCallback(async () => {
    setStatus(await send<Status>({ kind: "status" }));
    setNow(Date.now());
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const s = (await chrome.storage.local.get([...SETTING_KEYS])) as Partial<Record<(typeof SETTING_KEYS)[number], string>>;
      const c: Cfg = { baseUrl: s.baseUrl || "http://127.0.0.1:27123", apiKey: s.apiKey || "", folder: s.folder || "X Bookmarks", feedFolder: s.feedFolder || "X Feed" };
      setCfg(c);
      feedFolder.current = c.feedFolder;
      if (s.uiAccent && s.uiAccent in ACCENTS) setAccentState(s.uiAccent as Accent);
      if (s.uiTheme && ["system", "light", "dark"].includes(s.uiTheme)) setThemeState(s.uiTheme as Theme);
      await refreshStatus();
      if (!c.apiKey) return setConn("nokey");
      const client = V.client({ baseUrl: c.baseUrl, apiKey: c.apiKey, fetchFn: (...a) => fetch(...a) });
      api.current = client;
      const ping = await client.ping().catch(() => null);
      if (!ping || !ping.ok) return setConn("offline");
      if (!ping.authenticated) return setConn("rejected");
      setConn("ok");
      const jobs: Promise<unknown>[] = [];
      const cached = ((await chrome.storage.local.get("dashIndex")).dashIndex as { at: number } | undefined)?.at ?? 0;
      if (index === true || (index === "stale" && Date.now() - cached > STALE_INDEX)) {
        jobs.push(
          V.fetchIndex(client, c.folder).then((list) => {
            const at = Date.now();
            setRows(list);
            setIndexAt(at);
            chrome.storage.local.set({ dashIndex: { at, rows: list } });
          }),
        );
      }
      jobs.push(
        V.fetchFeed(client, c.feedFolder, Date.now()).then(async (f) => {
          setFeed(f);
          const loaded = await Promise.all(
            f.digests.slice(0, 12).map(async (d) => ({ ...d, data: V.parseDigest(await client.read(`${c.feedFolder}/${d.name}`).catch(() => "")) })),
          );
          setDigests(loaded);
        }),
      );
      await Promise.allSettled(jobs);
    } finally {
      setLoading(false);
      setNow(Date.now());
    }
  }, [index, refreshStatus]);

  useEffect(() => {
    let alive = true;
    chrome.storage.local.get("dashIndex").then((got) => {
      const dashIndex = got.dashIndex as { at: number; rows: Row[] } | undefined;
      if (alive && dashIndex && Array.isArray(dashIndex.rows)) {
        setRows(dashIndex.rows);
        setIndexAt(dashIndex.at);
      }
    });
    refresh();
    const tick = window.setInterval(refreshStatus, 30e3);
    const onChanged = (ch: Record<string, unknown>) => {
      if (ch.notices || ch.cleanup) refreshStatus();
    };
    chrome.storage.onChanged.addListener(onChanged);
    return () => {
      alive = false;
      window.clearInterval(tick);
      chrome.storage.onChanged.removeListener(onChanged);
    };
  }, [refresh, refreshStatus]);

  const actions = useMemo(
    () => ({
      refresh,
      loadOptions,
      requestOptions,
      askAbout,
      async keep(names?: string[]) {
        const r = await send<{ kept?: string[]; folder?: string; error?: string }>({ kind: "cleanup-keep", names });
        await refreshStatus();
        return r;
      },
      async dismiss(id: string) {
        await send({ kind: "notice-dismiss", id });
        await refreshStatus();
      },
      async openNote(row: Row) {
        if (!api.current || !cfg) return false;
        return api.current.open(`${cfg.folder}/${row.f}`).then((r) => r.ok, () => false);
      },
      async set(values: Record<string, unknown>) {
        await chrome.storage.local.set(values);
        await refreshStatus();
      },
      setAccent(next: Accent) {
        setAccentState(next);
        chrome.storage.local.set({ uiAccent: next });
      },
      setTheme(next: Theme) {
        setThemeState(next);
        chrome.storage.local.set({ uiTheme: next });
      },
      retry: () => send<{ error?: string | null; written?: number }>({ kind: "retry" }).then((r) => refreshStatus().then(() => r)),
      refreshFeed: () => send({ kind: "feed-refresh-now" }).then(refreshStatus),
      notifyTest: () => send<{ ok: boolean; error?: string | null }>({ kind: "notify-test" }),
      openDashboard: (hash = "") => send({ kind: "open-dashboard", hash }),
    }),
    [refresh, refreshStatus, cfg, loadOptions, requestOptions, askAbout],
  );

  return { cfg, conn, rows, indexAt, status, feed, digests, options, accent, theme, now, loading, ...actions };
}

export type Store = ReturnType<typeof useStore>;

export const CONN_TEXT: Record<Conn, string> = {
  checking: "Checking Obsidian",
  ok: "Obsidian connected",
  nokey: "No API key",
  offline: "Obsidian is closed",
  rejected: "API key rejected",
};
