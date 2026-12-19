// An account's handle with a card on hover or focus: what the vault holds from that account,
// and what today's feed says about it. Built on ObsidianUI's hover card.
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { authorInfo, colorFor, compact, fmt, longAgo, SERIES } from "@/lib/model";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/obsidianui/hover-card";
import { cn } from "@/lib/utils";
import { useDash } from "./context";
import { BookmarkIcon, dotPattern, ExternalIcon } from "./parts";

function Card({ handle }: { handle: string }) {
  const { store, topics, showBookmarks } = useDash();
  const { rows, feed, now } = store;
  const info = useMemo(() => authorInfo(rows, handle, now), [rows, handle, now]);
  const seen = useMemo(() => (feed?.posts ?? []).filter((p) => p.handle.toLowerCase() === handle.toLowerCase()), [feed, handle]);
  const name = seen.find((p) => p.name)?.name ?? rows.find((r) => r.h.toLowerCase() === handle.toLowerCase() && r.a)?.a ?? "";
  const followers = seen.find((p) => p.followers != null)?.followers ?? null;
  const about = [name && name.toLowerCase() !== handle.toLowerCase() ? name : "", followers != null ? `${compact(followers)} followers` : "", seen.some((p) => p.following) ? "you follow" : ""].filter(Boolean).join(", ");
  const peak = Math.max(1, ...info.activity);
  const color = colorFor(handle.toLowerCase());

  return (
    <div style={{ "--c": color } as CSSProperties}>
      <div className="xv-author-head">
        <span className="xv-mono" aria-hidden="true">
          <svg viewBox="0 0 7 7" focusable="false">
            {dotPattern(handle.toLowerCase()).map((lit, i) => (
              <circle key={i} cx={1.5 + (i % 5)} cy={1.5 + Math.floor(i / 5)} r={lit ? 0.42 : 0.16} opacity={lit ? 1 : 0.32} />
            ))}
          </svg>
        </span>
        <div>
          <p className="xv-author-name">@{handle}</p>
          {about && <p className="xv-author-sub">{about}</p>}
        </div>
      </div>

      <div className="xv-author-stats">
        <div>
          <b>{fmt(info.count)}</b>
          <span>saved</span>
        </div>
        <div>
          <b>{info.topics.length}</b>
          <span>{info.topics.length === 1 ? "topic" : "topics"}</span>
        </div>
        <div>
          <b>{fmt(seen.length)}</b>
          <span>in feed today</span>
        </div>
      </div>

      {info.count > 0 ? (
        <>
          <div className="xv-author-bars" role="img" aria-label="Posts saved from this account in each of the last 12 months">
            {info.activity.map((v, i) => (
              <i key={i} style={{ "--h": v / peak } as CSSProperties} />
            ))}
          </div>
          <p className="xv-author-note">
            Saved over the last 12 months{info.last ? `, most recently ${longAgo(info.last, now)}` : ""}
          </p>
          <div className="xv-author-topics">
            {info.topics.map((t) => (
              <span key={t.id}>
                <i style={{ "--c": topics.find((x) => x.id === t.id)?.color ?? SERIES[0] } as CSSProperties} />
                {t.name}
              </span>
            ))}
          </div>
        </>
      ) : (
        <p className="xv-author-note">Nothing from this account is in your vault yet.</p>
      )}

      <div className="xv-author-actions">
        {info.count > 0 && (
          <button type="button" onClick={() => showBookmarks({ q: `@${handle}` })}>
            <BookmarkIcon size={14} />
            Saved posts
          </button>
        )}
        <a href={`https://x.com/${handle}`} target="_blank" rel="noopener noreferrer">
          <ExternalIcon size={14} />
          Profile on X
        </a>
      </div>
    </div>
  );
}

/** "@handle" that opens the author card. Pass children to put something else in its place. */
export function Handle({ handle, className, children }: { handle: string; className?: string; children?: ReactNode }) {
  if (!handle || handle === "?") return <span className={className}>{children ?? "Unknown"}</span>;
  return (
    <HoverCard openDelay={260} closeDelay={120}>
      <HoverCardTrigger asChild>
        <span className={cn("handle", className)} tabIndex={children ? undefined : 0}>
          {children ?? `@${handle}`}
        </span>
      </HoverCardTrigger>
      <HoverCardContent className="xv-author" align="start" sideOffset={8} collisionPadding={12}>
        <Card handle={handle} />
      </HoverCardContent>
    </HoverCard>
  );
}
