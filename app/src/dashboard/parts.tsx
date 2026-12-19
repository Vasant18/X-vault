// Small pieces shared by the pages and the popup: icons the block does not ship, the dot
// avatar, priority pills, notices and the halftone year.
import { useMemo, type CSSProperties, type ReactNode, type SVGProps } from "react";
import { cn } from "@/lib/utils";
import { colorFor, fmt, longDate, plural, PRIORITY_LABEL, until, type Priority } from "@/lib/model";
import { V, type Notice, type Row } from "@/lib/vault";

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Svg({ size = 16, children, ...rest }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false" {...rest}>
      {children}
    </svg>
  );
}

export const BookmarkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M6 4.5A1.5 1.5 0 0 1 7.5 3h9A1.5 1.5 0 0 1 18 4.5V21l-6-4-6 4z" />
  </Svg>
);
export const PlusIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
export const PeopleIcon = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-4-6" />
  </Svg>
);
export const FeedIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
    <circle cx="5" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </Svg>
);
export const ReplyIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h9a7 7 0 0 1 7 7v4" />
  </Svg>
);
export const QuoteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4" />
    <path d="M21 13v2a3 3 0 0 1-3 3H3" />
  </Svg>
);
export const ExternalIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" />
  </Svg>
);
export const CopyIcon = (p: IconProps) => (
  <Svg {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2.5" />
    <path d="M5 15V6.5A1.5 1.5 0 0 1 6.5 5H15" />
  </Svg>
);
export const SparkIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9L12 3.5z" />
    <path d="M18.5 16l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z" />
  </Svg>
);
export const RefreshIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4" />
  </Svg>
);
export const TrashIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
  </Svg>
);
export const NoteIcon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 3H7.5A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21h9a1.5 1.5 0 0 0 1.5-1.5V7z" />
    <path d="M14 3v4h4M9 13h6M9 17h4" />
  </Svg>
);

const GRID = 5;

/** Which of the 5 by 5 dots are on for a name: mirrored left to right, the same every time. */
export function dotPattern(name: string) {
  let h = 2166136261;
  for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  const on: boolean[] = [];
  for (let row = 0; row < GRID; row++) {
    for (let col = 0; col < GRID; col++) {
      const half = Math.min(col, GRID - 1 - col);
      on.push(((h >>> (row * 3 + half)) & 1) === 1);
    }
  }
  // A name that hashes to almost nothing still gets a centre column.
  if (on.filter(Boolean).length < 6) for (let row = 0; row < GRID; row++) on[row * GRID + 2] = true;
  return on;
}

/** Dot avatar: X gives the vault no profile pictures, so each account gets its own pattern of dots in its own colour. */
export function Monogram({ name, size, className }: { name: string; size: 22 | 32 | 40; className?: string }) {
  const key = name.replace(/^@/, "").toLowerCase();
  const on = useMemo(() => dotPattern(key), [key]);
  return (
    <span className={cn("avatar mono", `avatar-${size}`, className)} style={{ "--c": colorFor(key) } as CSSProperties} aria-hidden="true">
      <svg viewBox="0 0 7 7" focusable="false">
        {on.map((lit, i) => (
          <circle key={i} cx={1.5 + (i % GRID)} cy={1.5 + Math.floor(i / GRID)} r={lit ? 0.42 : 0.16} opacity={lit ? 1 : 0.32} />
        ))}
      </svg>
    </span>
  );
}

// The block colours three states; the three reply priorities borrow them.
const KIND: Record<Priority, "review" | "open" | "merged"> = { now: "review", today: "open", optional: "merged" };

export function PriorityPill({ priority, action }: { priority: Priority; action: "reply" | "quote" }) {
  const Icon = action === "quote" ? QuoteIcon : ReplyIcon;
  return (
    <span className="pill" data-kind={KIND[priority]}>
      <Icon size={13} strokeWidth={2} />
      {PRIORITY_LABEL[priority]}
    </span>
  );
}

export function PriorityDot({ priority, action }: { priority: Priority; action: "reply" | "quote" }) {
  const Icon = action === "quote" ? QuoteIcon : ReplyIcon;
  return (
    <span className="status-dot" data-kind={KIND[priority]}>
      <Icon size={15} strokeWidth={1.9} />
    </span>
  );
}

export const priorityKind = (p: Priority) => KIND[p];

export function Notices({ notices, kept, archive, now, onKeep, onDismiss }: { notices: Notice[]; kept: number; archive: string; now: number; onKeep: () => void; onDismiss: (id: string) => void }) {
  if (!notices.length) return null;
  return (
    <div className="banners" aria-live="polite">
      {notices.map((n) => (
        <div key={n.id} className="banner" data-kind={n.kind}>
          <p>
            {n.text}
            {n.kind === "warning" && n.deleteAt && n.deleteAt > now ? <span className="banner-when"> That is {until(n.deleteAt, now)}.</span> : null}
          </p>
          {n.kind === "warning" && kept > 0 && <span className="banner-note">{plural(kept, "digest", "digests")} kept in {archive}</span>}
          {n.kind === "warning" && kept === 0 && (n.digests ?? 0) > 0 && (
            <button type="button" className="btn press" onClick={onKeep}>
              Keep the digests
            </button>
          )}
          <button type="button" className="btn btn-ghost press" onClick={() => onDismiss(n.id)}>
            Dismiss
          </button>
        </div>
      ))}
    </div>
  );
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * The last 53 weeks as a halftone: one dot a day, sized by how many saved posts were written
 * that day. A slow wave runs across the dots, so the picture breathes without changing its data.
 */
export function HalftoneYear({ rows, now, onPick }: { rows: Row[]; now: number; onPick: (day: string) => void }) {
  const cal = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rows) if (r.d) counts[r.d] = (counts[r.d] ?? 0) + 1;
    const c = V.calendar(counts, now, null);
    const filled = c.weeks.flat().flatMap((d) => (d && d.n ? [d.n] : [])).sort((a, b) => a - b);
    // The scale stops at the 97th percentile, so one unusual day does not flatten the rest.
    return { ...c, scale: filled.length ? Math.max(1, filled[Math.floor(filled.length * 0.97)]) : 1 };
  }, [rows, now]);

  const cell = 18, left = 30, top = 18;
  const labels: ReactNode[] = [];
  let lastMonth = -1, lastX = -100;
  cal.weeks.forEach((col, w) => {
    const first = col.find(Boolean);
    if (!first) return;
    const m = Number(first.key.slice(5, 7)) - 1, x = left + w * cell;
    if (m !== lastMonth && x - lastX > 30) {
      labels.push(<text key={`m${w}`} x={x} y={9}>{MONTHS[m]}</text>);
      lastX = x;
    }
    lastMonth = m;
  });

  return (
    <svg className="halftone" viewBox={`0 0 ${left + cal.weeks.length * cell} ${top + 7 * cell}`} role="img" aria-label={`${fmt(cal.total)} saved posts were written in the last 12 months. One dot a day.`}>
      {["Mon", "Wed", "Fri"].map((d, i) => (
        <text key={d} x={0} y={top + i * 2 * cell + cell / 2 + 3}>{d}</text>
      ))}
      {labels}
      {cal.weeks.map((col, w) =>
        col.map((day, d) => {
          if (!day) return null;
          const cx = left + w * cell + cell / 2, cy = top + d * cell + cell / 2;
          if (!day.n) return <circle key={day.key} className="ht-dot" cx={cx} cy={cy} r={1.4} />;
          const r = 1.9 + 6.3 * Math.pow(Math.min(day.n, cal.scale) / cal.scale, 0.7);
          return (
            <circle
              key={day.key}
              className="ht-dot ht-on"
              cx={cx}
              cy={cy}
              r={r.toFixed(2)}
              style={{ "--i": w + d } as CSSProperties}
              tabIndex={0}
              role="button"
              onClick={() => onPick(day.key)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onPick(day.key);
                }
              }}
            >
              <title>{`${plural(day.n, "post", "posts")} written on ${longDate(day.key)}`}</title>
            </circle>
          );
        }),
      )}
    </svg>
  );
}
