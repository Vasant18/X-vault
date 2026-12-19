// The command palette (Cmd/Ctrl+K): pages, actions, and one search over bookmarks, logged feed
// posts, topics and authors. Built from ObsidianUI's command and dialog components.
import { useMemo, useState, type ReactNode } from "react";
import { AtSign, Bookmark, Hash, Home, Layers, MessageCircle, Moon, RefreshCw, Rss, Settings, Shield, Sun } from "lucide-react";
import { filterBookmarks, filterFeed, firstLine, fmt, PRIORITY_LABEL, topicName } from "@/lib/model";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/obsidianui/command";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/obsidianui/dialog";
import { Kbd } from "@/obsidianui/kbd";
import { useDash, type Page } from "./context";

const PAGES: { page: Page; label: string; icon: ReactNode }[] = [
  { page: "overview", label: "Overview", icon: <Home size={15} /> },
  { page: "bookmarks", label: "Bookmarks", icon: <Bookmark size={15} /> },
  { page: "topics", label: "Topics", icon: <Layers size={15} /> },
  { page: "replies", label: "Replies", icon: <MessageCircle size={15} /> },
  { page: "settings", label: "Settings", icon: <Settings size={15} /> },
];

type Entry = { key: string; icon: ReactNode; title: string; sub?: string; hint?: string; run: () => void };

function Row({ entry, onRun }: { entry: Entry; onRun: (run: () => void) => void }) {
  return (
    <CommandItem value={entry.key} onSelect={() => onRun(entry.run)}>
      <span className="xv-pal-icon">{entry.icon}</span>
      <span className="xv-pal-text">
        <span className="xv-pal-title">{entry.title}</span>
        {entry.sub && <span className="xv-pal-sub">{entry.sub}</span>}
      </span>
      {entry.hint && <span className="xv-pal-hint">{entry.hint}</span>}
    </CommandItem>
  );
}

export function Palette({ open, onOpenChange, dark }: { open: boolean; onOpenChange: (open: boolean) => void; dark: boolean }) {
  const { store, picks, topics, navigate, select, showBookmarks, toast } = useDash();
  const [q, setQ] = useState("");
  const words = q.trim().toLowerCase();
  const has = (text: string) => !words || text.toLowerCase().includes(words);

  const pages: Entry[] = PAGES.filter((p) => has(p.label)).map((p) => ({ key: `page-${p.page}`, icon: p.icon, title: p.label, run: () => navigate(p.page) }));

  const actions: Entry[] = [
    { key: "act-refresh", icon: <RefreshCw size={15} />, title: "Read the vault again", run: () => void store.refresh().then(() => toast("Up to date")) },
    ...(store.status?.feed.refresh ? [{ key: "act-feed", icon: <Rss size={15} />, title: "Refresh the feed now", run: () => void store.refreshFeed().then(() => toast("Feed refresh started")) }] : []),
    { key: "act-theme", icon: dark ? <Sun size={15} /> : <Moon size={15} />, title: dark ? "Switch to the light theme" : "Switch to the dark theme", run: () => store.setTheme(dark ? "light" : "dark") },
    ...(store.feed?.digests.length
      ? [
          {
            key: "act-keep",
            icon: <Shield size={15} />,
            title: "Keep today's digests",
            run: () => void store.keep().then((r) => (!r || r.error ? toast(`The digests could not be kept: ${r?.error ?? "no answer"}`, "error") : toast(r.kept?.length ? `${r.kept.length} kept in ${r.folder}` : "There are no digests to keep"))),
          },
        ]
      : []),
  ].filter((a) => has(a.title));

  const found = useMemo(() => {
    if (!words) return { bookmarks: [], posts: [], topics: [], authors: [] };
    const counts = new Map<string, number>();
    for (const r of store.rows) if (r.h && r.h.toLowerCase().includes(words.replace(/^@/, ""))) counts.set(r.h, (counts.get(r.h) ?? 0) + 1);
    return {
      bookmarks: filterBookmarks(store.rows, { q: words, topic: "", sort: "saved" }).slice(0, 6),
      posts: filterFeed(store.feed?.posts ?? [], { q: words, sort: "new", following: false, drafted: false }, () => false).slice(0, 5),
      topics: topics.filter((t) => t.name.toLowerCase().includes(words)).slice(0, 4),
      authors: [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4),
    };
  }, [words, store.rows, store.feed, topics]);

  const replies: Entry[] = words
    ? found.posts.map((p) => ({ key: `post-${p.id}`, icon: <Rss size={15} />, title: firstLine(p.text || p.quoted?.text || "Media only", 90), sub: `@${p.handle}, from your feed today`, run: () => (navigate("replies"), select({ kind: "post", id: p.id })) }))
    : picks.slice(0, 3).map((p) => ({ key: `pick-${p.id}`, icon: <MessageCircle size={15} />, title: firstLine(p.text || p.quoted?.text || "Media only", 90), sub: `@${p.handle}`, hint: PRIORITY_LABEL[p.priority], run: () => (navigate("replies"), select({ kind: "post", id: p.postId })) }));

  const bookmarks: Entry[] = found.bookmarks.map((r) => ({ key: `bm-${r.f}`, icon: <Bookmark size={15} />, title: r.s || "No text", sub: `${r.h ? `@${r.h}` : "Unknown"}, ${topicName(r.t)}`, hint: r.d, run: () => (navigate("bookmarks"), select({ kind: "bookmark", file: r.f })) }));
  const topicRows: Entry[] = found.topics.map((t) => ({ key: `topic-${t.id}`, icon: <Hash size={15} />, title: t.name, hint: `${fmt(t.count)} posts`, run: () => showBookmarks({ topic: t.id }) }));
  const authors: Entry[] = found.authors.map(([handle, count]) => ({ key: `author-${handle}`, icon: <AtSign size={15} />, title: `@${handle}`, hint: `${fmt(count)} saved`, run: () => showBookmarks({ q: `@${handle}` }) }));

  const run = (job: () => void) => {
    onOpenChange(false);
    setQ("");
    job();
  };
  const groups: [string, Entry[]][] = [
    ["Go to", pages],
    ["Do", actions],
    [words ? "From your feed today" : "Worth a reply", replies],
    ["Bookmarks", bookmarks],
    ["Topics", topicRows],
    ["Authors", authors],
  ];

  return (
    <Dialog open={open} onOpenChange={(next) => (onOpenChange(next), next || setQ(""))}>
      <DialogContent className="xv-palette" overlayClassName="xv-palette-overlay" showCloseButton={false}>
        <DialogTitle className="sr-only">Search X-vault</DialogTitle>
        <DialogDescription className="sr-only">Find a bookmark, a post from your feed, a topic or an author, or run an action.</DialogDescription>
        <Command shouldFilter={false} loop>
          <CommandInput value={q} onValueChange={setQ} placeholder="Search bookmarks, feed posts, topics, authors" />
          <CommandList>
            <CommandEmpty>Nothing matches "{q}".</CommandEmpty>
            {groups.map(([heading, entries]) =>
              entries.length ? (
                <CommandGroup key={heading} heading={heading}>
                  {entries.map((e) => (
                    <Row key={e.key} entry={e} onRun={run} />
                  ))}
                </CommandGroup>
              ) : null,
            )}
          </CommandList>
        </Command>
        <div className="xv-pal-foot">
          <span>
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> move
          </span>
          <span>
            <Kbd>↵</Kbd> open
          </span>
          <span>
            <Kbd>esc</Kbd> close
          </span>
          <span className="xv-pal-brand">{fmt(store.rows.length)} saved posts</span>
        </div>
      </DialogContent>
    </Dialog>
  );
}
