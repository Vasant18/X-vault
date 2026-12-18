// Typed door to the extension's own vault.js (REST client, bookmark index, digest parser).
// vault.js stays plain JS in the extension folder because the service worker and the node
// tests load it too; importing it here only makes it part of this bundle.
import "../../../extension/vault.js";

/** One bookmark note. f file, c created (ms), d post date, h handle, a author, u url, t topic, s snippet, p pending, k curated. */
export type Row = { f: string; c: number; d: string; h: string; a: string; u: string; t: string; s: string; p: number; k: number };

export type Pick = {
  n: number;
  action: "reply" | "quote";
  handle: string;
  age: string;
  meta: string[];
  text: string;
  quoted: { handle: string; text: string } | null;
  stats: string;
  why: string;
  draft: string;
  actUrl: string | null;
  postUrl: string | null;
};

export type Digest = { created: string | null; summary: string; themes: string[]; groups: { title: string; picks: Pick[] }[]; picks: number };

export type Feed = { digests: { name: string; at: number }[]; raw: { name: string; at: number }[]; hours: number[]; today: number };

export type Api = {
  base: string;
  ping(): Promise<{ ok: boolean; authenticated: boolean }>;
  read(rel: string): Promise<string>;
  open(rel: string): Promise<Response>;
};

export type CalendarDay = { key: string; n: number } | null;

type VaultLib = {
  client(o: { baseUrl: string; apiKey: string; fetchFn: typeof fetch }): Api;
  fetchIndex(api: Api, folder: string): Promise<Row[]>;
  fetchFeed(api: Api, folder: string, now: number): Promise<Feed>;
  parseDigest(md: string): Digest;
  calendar(counts: Record<string, number>, now: number, year: number | null): { weeks: CalendarDay[][]; max: number; total: number };
  dayKey(ms: number): string;
  fileTime(name: string): number | null;
  xUrl(u: string): string | null;
};

export const V = (globalThis as unknown as { __XBM2OBS_VAULT: VaultLib }).__XBM2OBS_VAULT;

/** What the service worker answers to { kind: "status" }. */
export type Status = {
  queued: number;
  known: number;
  pending: number;
  hasKey: boolean;
  baseUrl: string;
  folder: string;
  last: { at: string; written?: number; updated?: number; upgraded?: number; placeholder?: number; failed?: number; error?: string | null; author?: boolean }[];
  authors: { folder: string; authors: { handle: string; notes: number; threads: number; cut: number; waiting: number }[] };
  feed: { enabled: boolean; refresh: boolean; queued: number; today: number; lastWrite: string | null; lastRefresh: string | null; lastError: string | null; followerKeys: string | null };
  cleanup: { enabled: boolean; hour: number; minute: number; warnMin: number; archive: string; folder: string; deleteAt: number; warnAt: number; warned: boolean; kept: string[]; last: { at: number; digests: number; raw: number; kept: number; error: string | null } | null };
  notices: Notice[];
};

export type Notice = { id: string; kind: "warning" | "done" | "error"; at: number; text: string; deleteAt?: number; digests?: number; raw?: number };

export const send = <T = unknown>(msg: Record<string, unknown>) => chrome.runtime.sendMessage(msg) as Promise<T>;
