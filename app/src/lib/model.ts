// Turns bookmark rows and feed digests into what the dashboard shows. Pure: no DOM, no chrome.*.
import type { Digest, Draft, FeedPost, Pick, Row } from "./vault";

export type RangeId = "week" | "month" | "year";
export const RANGES: { id: RangeId; label: string }[] = [
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
  { id: "year", label: "Year" },
];

const DAY = 86400e3;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const TOPIC_NAMES: Record<string, string> = { ai: "AI", web3: "Web3", "system-design": "System design", "interview-prep": "Interview prep", "art-travel": "Art and travel" };

/** Series colours: the block's own data colours first, then a few that sit well beside them. */
export const SERIES = ["#f08a3c", "#9d8df5", "#2fd06f", "#4c9bff", "#f25f8a", "#2fd0b5", "#e2b93b", "#c084fc", "#60a5fa", "#fb7185", "#34d399", "#fbbf24"];
export const OTHER_COLOR = "#8b8b93";

export const topicName = (t: string) => TOPIC_NAMES[t] ?? t.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());
export const fmt = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many: string) => `${fmt(n)} ${n === 1 ? one : many}`;
export const clock = (ms: number) => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
export function ago(ms: number, now: number) {
  const m = Math.max(0, Math.round((now - ms) / 60e3));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (m < 48 * 60) return `${Math.round(m / 60)}h ago`;
  return `${Math.round(m / 1440)}d ago`;
}
export function until(ms: number, now: number) {
  const m = Math.max(0, Math.round((ms - now) / 60e3));
  return m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60} min`;
}
export const longDate = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
};

/** The same colour for the same name every time. */
export function colorFor(name: string) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return SERIES[h % SERIES.length];
}

export type Bucket = { label: string; from: number; to: number };

/** Columns of the activity chart: 7 days, ten 3-day steps, or 12 calendar months, all ending now. */
export function buckets(range: RangeId, now: number): Bucket[] {
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const out: Bucket[] = [];
  if (range === "year") {
    const first = new Date(now);
    first.setDate(1);
    first.setHours(0, 0, 0, 0);
    first.setMonth(first.getMonth() - 11);
    for (let i = 0; i < 12; i++) {
      const from = new Date(first);
      from.setMonth(first.getMonth() + i);
      const to = new Date(from);
      to.setMonth(from.getMonth() + 1);
      out.push({ label: MONTHS[from.getMonth()], from: from.getTime(), to: to.getTime() });
    }
    return out;
  }
  const [count, step] = range === "week" ? [7, 1] : [10, 3];
  for (let i = count - 1; i >= 0; i--) {
    const to = end.getTime() - i * step * DAY;
    const from = to - step * DAY;
    const d = new Date(from);
    out.push({ label: range === "week" ? WEEKDAYS[d.getDay()] : `${MONTHS[d.getMonth()]} ${d.getDate()}`, from, to });
  }
  return out;
}

export type Kpi = { id: string; label: string; icon: "bookmark" | "plus" | "people" | "feed" | "reply"; value: number; delta: number | null; spark: number[] };
export type Series = { id: string; label: string; color: string; values: number[] };
export type Leader = { handle: string; count: number; share: number; topic: string; color: string };

export type RangeView = {
  caption: string;
  kpis: Kpi[];
  labels: string[];
  series: Series[];
  totals: number[];
  leaders: Leader[];
  added: number;
};

const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const distinct = (rows: Row[]) => new Set(rows.map((r) => r.h).filter(Boolean)).size;

function topCounts(rows: Row[], key: (r: Row) => string, n: number) {
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (k) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}

/** Everything the Overview shows for one range. "Saved" always means the day the note reached the vault. */
export function rangeView(rows: Row[], range: RangeId, now: number, feedHours: number[], feedToday: number): RangeView {
  const cols = buckets(range, now);
  const start = cols[0].from;
  const span = cols[cols.length - 1].to - start;
  const inRange = rows.filter((r) => r.c >= start && r.c <= now);
  const before = rows.filter((r) => r.c >= start - span && r.c < start);
  const perCol = cols.map((b) => rows.filter((r) => r.c >= b.from && r.c < b.to));
  const olderThanRange = rows.filter((r) => r.c < start).length;

  let running = olderThanRange;
  const cumulative = perCol.map((list) => (running += list.length));
  const hoursSoFar = feedHours.slice(0, new Date(now).getHours() + 1);

  const kpis: Kpi[] = [
    { id: "total", label: "Posts in the vault", icon: "bookmark", value: rows.length, delta: pct(rows.length, olderThanRange), spark: cumulative },
    { id: "saved", label: "Saved", icon: "plus", value: inRange.length, delta: pct(inRange.length, before.length), spark: perCol.map((l) => l.length) },
    { id: "authors", label: "Authors saved", icon: "people", value: distinct(inRange), delta: pct(distinct(inRange), distinct(before)), spark: perCol.map(distinct) },
    { id: "feed", label: "Feed posts today", icon: "feed", value: feedToday, delta: null, spark: hoursSoFar.length > 1 ? hoursSoFar : [0, 0] },
  ];

  const top = topCounts(inRange, (r) => r.t, 5).map(([t]) => t);
  const series: Series[] = top.map((t, i) => ({ id: t, label: topicName(t), color: SERIES[i], values: perCol.map((l) => l.filter((r) => r.t === t).length) }));
  const rest = perCol.map((l) => l.filter((r) => !top.includes(r.t)).length);
  if (rest.some(Boolean)) series.push({ id: "other", label: "Other", color: OTHER_COLOR, values: rest });

  const leaders: Leader[] = topCounts(inRange, (r) => r.h, 5).map(([handle, count]) => {
    const mine = inRange.filter((r) => r.h === handle);
    return { handle, count, share: count / (inRange.length || 1), topic: topCounts(mine, (r) => r.t, 1)[0]?.[0] ?? "general", color: colorFor(handle) };
  });

  const d0 = new Date(start), d1 = new Date(now);
  const day = (d: Date) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const caption = range === "year" ? `${MONTHS[d0.getMonth()]} ${d0.getFullYear()} to ${MONTHS[d1.getMonth()]} ${d1.getFullYear()}` : `${day(d0)} to ${day(d1)}, ${d1.getFullYear()}`;

  return { caption, kpis, labels: cols.map((b) => b.label), series, totals: perCol.map((l) => l.length), leaders, added: inRange.length };
}

export type TopicCard = { id: string; name: string; color: string; count: number; authors: number; top: string[]; activity: number[]; last: number; curated: number };

/** One card per topic, biggest first. activity: notes saved in each of the last 12 months. */
export function topicCards(rows: Row[], now: number): TopicCard[] {
  const months = buckets("year", now);
  const by = new Map<string, Row[]>();
  for (const r of rows) by.set(r.t, [...(by.get(r.t) ?? []), r]);
  return [...by.entries()]
    .sort((a, b) => b[1].length - a[1].length)
    .map(([id, list], i) => ({
      id,
      name: topicName(id),
      color: i < SERIES.length ? SERIES[i] : OTHER_COLOR,
      count: list.length,
      authors: distinct(list),
      top: topCounts(list, (r) => r.h, 3).map(([h]) => h),
      activity: months.map((b) => list.filter((r) => r.c >= b.from && r.c < b.to).length),
      last: Math.max(0, ...list.map((r) => r.c)),
      curated: list.filter((r) => r.k).length,
    }));
}

export type Priority = "now" | "today" | "optional";
export const PRIORITY_LABEL: Record<Priority, string> = { now: "Reply now", today: "Worth it today", optional: "Optional" };

/** postId: the post on X, or the pick's own id when the digest note has no link. */
export type ReplyPick = Pick & { id: string; postId: string; priority: Priority; digest: string; digestAt: number };

export const postIdOf = (url: string | null) => (/\/status\/(\d+)/.exec(url ?? "") ?? [])[1] ?? "";

const priorityOf = (title: string): Priority => (/next hour/i.test(title) ? "now" : /today/i.test(title) ? "today" : "optional");

/** Picks of every digest in the feed folder, newest digest first, most urgent first inside a digest. */
export function replyPicks(digests: { name: string; at: number; data: Digest }[]): ReplyPick[] {
  const order: Priority[] = ["now", "today", "optional"];
  return [...digests]
    .sort((a, b) => b.at - a.at)
    .flatMap((d) =>
      d.data.groups
        .flatMap((g) => g.picks.map((p) => ({ ...p, id: `${d.name}#${p.n}`, postId: postIdOf(p.postUrl) || `${d.name}#${p.n}`, priority: priorityOf(g.title), digest: d.name, digestAt: d.at })))
        .sort((a, b) => order.indexOf(a.priority) - order.indexOf(b.priority) || a.n - b.n),
    );
}

/** "❤ 151 · 🔁 8 · 💬 22 · 👁 5.1K" from the digest note, as named counts. "?" means X did not send it. */
export function pickStats(line: string) {
  const n = line.split(" · ").map((x) => x.replace(/^\S+\s*/, "").trim());
  const get = (i: number) => (n[i] && n[i] !== "?" ? n[i] : null);
  return { likes: get(0), reposts: get(1), replies: get(2), views: get(3) };
}

export const firstLine = (text: string, max = 110) => {
  const line = text.split("\n").find((l) => l.trim()) ?? "";
  return line.length > max ? `${line.slice(0, max - 1).trimEnd()}…` : line;
};

/** A post the side panel can draft for: one the digest picked, one from the feed log, or both. */
export type Target = {
  id: string;
  handle: string;
  text: string;
  quoted: { handle: string; text: string } | null;
  url: string | null;
  action: "reply" | "quote";
  drafts: Draft[];
  pick: ReplyPick | null;
  post: FeedPost | null;
};

export function findTarget(id: string, picks: ReplyPick[], posts: FeedPost[]): Target | null {
  const pick = picks.find((p) => p.postId === id) ?? null;
  const post = posts.find((p) => p.id === id) ?? null;
  if (!pick && !post) return null;
  return {
    id,
    handle: pick?.handle ?? post!.handle,
    text: post?.text || pick?.text || "",
    quoted: post?.quoted ?? pick?.quoted ?? null,
    url: pick?.postUrl ?? post?.url ?? null,
    action: pick?.action ?? "reply",
    drafts: pick?.drafts ?? [],
    pick,
    post,
  };
}

/** X's own compose box with the text filled in. Nothing is posted until the person presses Post there. */
export function composeUrl(t: Target, action: "reply" | "quote", text: string) {
  if (!/^\d+$/.test(t.id)) {
    if (!t.pick?.actUrl) return null;
    const u = new URL(t.pick.actUrl);
    u.searchParams.set("text", text);
    return u.href;
  }
  const u = new URL("https://x.com/intent/tweet");
  if (action === "reply") u.searchParams.set("in_reply_to", t.id);
  u.searchParams.set("text", text);
  if (action === "quote") u.searchParams.set("url", t.url ?? `https://x.com/${t.handle}/status/${t.id}`);
  return u.href;
}

export const compact = (n: number | null) => (n == null ? null : n < 1000 ? String(n) : n < 1e6 ? `${(n / 1000).toFixed(n < 1e4 ? 1 : 0).replace(/\.0$/, "")}K` : `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`);

/** When the post was written; the moment it was logged if X sent no date. */
export const postTime = (p: FeedPost) => Date.parse(p.iso) || p.seenAt;

export type FeedSort = "new" | "liked" | "replies";
export type FeedFilter = { q: string; sort: FeedSort; following: boolean; drafted: boolean };

export function filterFeed(posts: FeedPost[], f: FeedFilter, hasDrafts: (id: string) => boolean) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = posts.filter((p) => {
    if (f.following && !p.following) return false;
    if (f.drafted && !hasDrafts(p.id)) return false;
    if (!words.length) return true;
    const hay = `@${p.handle} ${p.name} ${p.text} ${p.quoted?.text ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (f.sort === "liked") return list.sort((a, b) => (b.likes ?? -1) - (a.likes ?? -1));
  if (f.sort === "replies") return list.sort((a, b) => (b.replies ?? -1) - (a.replies ?? -1));
  return list.sort((a, b) => postTime(b) - postTime(a));
}

export type BookmarkFilter = { q: string; topic: string; sort: "saved" | "posted" | "author" };

export function filterBookmarks(rows: Row[], f: BookmarkFilter) {
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = rows.filter((r) => {
    if (f.topic && r.t !== f.topic) return false;
    if (!words.length) return true;
    const hay = `@${r.h} ${r.a} ${r.s} ${topicName(r.t)}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
  if (f.sort === "saved") return list.sort((a, b) => b.c - a.c);
  if (f.sort === "posted") return list.sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : b.c - a.c));
  return list.sort((a, b) => a.h.toLowerCase().localeCompare(b.h.toLowerCase()) || b.c - a.c);
}

/** "today", "12 days ago", "8 months ago": for dates far enough back that hours do not matter. */
export function longAgo(ms: number, now: number) {
  const days = Math.max(0, Math.floor((now - ms) / DAY));
  if (days < 1) return "today";
  if (days < 31) return days === 1 ? "yesterday" : `${days} days ago`;
  if (days < 365) return `${Math.round(days / 30.4)} months ago`.replace(/^1 months/, "1 month");
  const years = Math.floor(days / 365);
  return years === 1 ? "1 year ago" : `${years} years ago`;
}

export type AuthorInfo = { count: number; topics: { id: string; name: string; count: number }[]; activity: number[]; first: number; last: number };

/** What the vault holds from one account. activity: notes saved in each of the last 12 months. */
export function authorInfo(rows: Row[], handle: string, now: number): AuthorInfo {
  const key = handle.toLowerCase();
  const mine = rows.filter((r) => r.h.toLowerCase() === key);
  const saved = mine.map((r) => r.c).filter(Boolean);
  return {
    count: mine.length,
    topics: topCounts(mine, (r) => r.t, 3).map(([id, count]) => ({ id, name: topicName(id), count })),
    activity: buckets("year", now).map((b) => mine.filter((r) => r.c >= b.from && r.c < b.to).length),
    first: saved.length ? Math.min(...saved) : 0,
    last: saved.length ? Math.max(...saved) : 0,
  };
}

/** An older saved post to look at again. The same seed gives the same post, so it holds still between refreshes. */
export function rediscover(rows: Row[], now: number, seed: number): Row | null {
  const old = rows.filter((r) => r.s && r.c && now - r.c > 30 * DAY);
  const pool = old.length ? old : rows.filter((r) => r.s);
  if (!pool.length) return null;
  let h = (seed + 1) * 2654435761;
  h = (h ^ (h >>> 15)) >>> 0;
  return pool[h % pool.length];
}

export type Tile<T> = { item: T; x: number; y: number; w: number; h: number };

/** Splits a box into one tile per item, each with an area in proportion to its value. Sizes are in the box's own units. */
export function mosaic<T>(items: T[], value: (item: T) => number, x: number, y: number, w: number, h: number): Tile<T>[] {
  if (!items.length) return [];
  if (items.length === 1) return [{ item: items[0], x, y, w, h }];
  const total = items.reduce((a, i) => a + value(i), 0) || 1;
  let acc = value(items[0]), cut = 1;
  while (cut < items.length - 1 && acc + value(items[cut]) <= total / 2) acc += value(items[cut++]);
  const f = acc / total;
  const a = items.slice(0, cut), b = items.slice(cut);
  return w >= h
    ? [...mosaic(a, value, x, y, w * f, h), ...mosaic(b, value, x + w * f, y, w * (1 - f), h)]
    : [...mosaic(a, value, x, y, w, h * f), ...mosaic(b, value, x, y + h * f, w, h * (1 - f))];
}
