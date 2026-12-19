import { createContext, useContext } from "react";
import type { BookmarkFilter, ReplyPick, TopicCard } from "@/lib/model";
import type { Store } from "@/lib/store";

export type Page = "overview" | "bookmarks" | "topics" | "replies" | "settings";

/** What the side panel shows: a post to reply to (by its id on X) or a bookmark. */
export type Selection = { kind: "post"; id: string } | { kind: "bookmark"; file: string } | null;

export type BookmarkView = BookmarkFilter & { day: string };

type Dash = {
  store: Store;
  picks: ReplyPick[];
  topics: TopicCard[];
  uid: string;
  page: Page;
  navigate: (page: Page) => void;
  selection: Selection;
  select: (next: Selection) => void;
  bookmarks: BookmarkView;
  showBookmarks: (change: Partial<BookmarkView>) => void;
  setBookmarks: (change: Partial<BookmarkView>) => void;
  toast: (text: string, kind?: "ok" | "error") => void;
  openPalette: () => void;
};

export const DashContext = createContext<Dash | null>(null);

export function useDash() {
  const ctx = useContext(DashContext);
  if (!ctx) throw new Error("useDash must be used inside <App>");
  return ctx;
}
