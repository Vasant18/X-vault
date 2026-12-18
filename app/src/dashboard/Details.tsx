// Side panel. For a reply pick: the post, why it was picked, and the draft, which can be
// edited here before it opens in X's own compose box. For a bookmark: what the note holds
// and the two places to open it. Nothing is ever posted from here.
import { useId, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { ago, clock, composeUrl, firstLine, longDate, pickStats, PRIORITY_LABEL, topicName, type ReplyPick } from "@/lib/model";
import { V, type Row } from "@/lib/vault";
import { PanelIcon, TriangleIcon } from "@/obsidianui/icons";
import { useDash } from "./context";
import { CopyIcon, ExternalIcon, Monogram, NoteIcon, priorityKind, QuoteIcon, ReplyIcon } from "./parts";

export type Phase = "in" | "out" | "pre";

type Props = {
  pick?: ReplyPick;
  row?: Row;
  phase: Phase;
  open: boolean;
  visible: boolean;
  panelRef: RefObject<HTMLElement | null>;
  hideRef: RefObject<HTMLButtonElement | null>;
  onHide: () => void;
};

const X_LIMIT = 280;

export function Details({ pick, row, phase, open, visible, panelRef, hideRef, onHide }: Props) {
  const { uid } = useDash();
  const panelId = `${uid}-details`;
  const titleId = `${uid}-details-title`;
  const heading = pick ? `${pick.action === "quote" ? "Quote" : "Reply to"} @${pick.handle}` : "Bookmark";

  return (
    <aside ref={panelRef} id={panelId} className="details" data-open={open} inert={!visible} aria-labelledby={titleId}>
      <header className="details-bar enter" style={{ "--i": 1 } as CSSProperties}>
        <button ref={hideRef} type="button" className="icon-btn press has-tip tip-below details-hide" data-tip="Hide the panel" aria-label="Hide the panel" aria-expanded={visible} aria-controls={panelId} onClick={onHide}>
          <PanelIcon side="right" open size={15} />
        </button>
        <span id={titleId} className="details-bar-title">
          <span key={heading} className="swap-in">
            {heading}
          </span>
        </span>
      </header>

      <div className="details-scroll">
        <div className="details-body enter" style={{ "--i": 2 } as CSSProperties}>
          <div className="details-swap" data-phase={phase}>
            {pick ? <PickBody pick={pick} /> : row ? <BookmarkBody row={row} /> : null}
          </div>
        </div>
      </div>

      <div className="enter composer-slot" style={{ "--i": 3 } as CSSProperties}>
        {pick ? <DraftComposer key={pick.id} pick={pick} /> : row ? <BookmarkActions row={row} /> : null}
      </div>
    </aside>
  );
}

function PickBody({ pick }: { pick: ReplyPick }) {
  const stats = pickStats(pick.stats);
  const Icon = pick.action === "quote" ? QuoteIcon : ReplyIcon;
  const counts = [stats.likes && `${stats.likes} likes`, stats.replies && `${stats.replies} replies`, stats.views && `${stats.views} views`].filter(Boolean).join(", ");
  return (
    <>
      <p className="status" data-kind={priorityKind(pick.priority)}>
        <Icon size={15} />
        {PRIORITY_LABEL[pick.priority]}
      </p>
      <h2 className="details-title">{firstLine(pick.text || pick.quoted?.text || "Media only", 84)}</h2>

      <dl className="kv">
        <div>
          <dt>Author</dt>
          <dd>
            <Monogram name={pick.handle} size={22} />@{pick.handle}
          </dd>
        </div>
        <div>
          <dt>Age</dt>
          <dd>
            {pick.age} old at {clock(pick.digestAt)}
          </dd>
        </div>
        {counts && (
          <div>
            <dt>Seen by</dt>
            <dd>{counts}</dd>
          </div>
        )}
        {pick.meta.length > 0 && (
          <div>
            <dt>About</dt>
            <dd>{pick.meta.join(", ")}</dd>
          </div>
        )}
      </dl>

      <Disclosure key={`t-${pick.id}`} title="Post">
        {pick.text.split(/\n{2,}/).map((para, i) => (
          <p key={i} className="pre">
            {para}
          </p>
        ))}
        {pick.quoted && (
          <blockquote className="quoted">
            <b>@{pick.quoted.handle}</b>
            {pick.quoted.text}
          </blockquote>
        )}
      </Disclosure>
      {pick.why && (
        <Disclosure key={`w-${pick.id}`} title="Why this one">
          <p>{pick.why}</p>
        </Disclosure>
      )}
    </>
  );
}

function DraftComposer({ pick }: { pick: ReplyPick }) {
  const { uid, toast } = useDash();
  const [value, setValue] = useState(pick.draft);
  const inputId = `${uid}-composer`;
  const hasValue = value.trim().length > 0;
  const url = hasValue ? composeUrl(pick, value.trim()) : null;
  const verb = pick.action === "quote" ? "Quote on X" : "Reply on X";

  function submit(e: FormEvent) {
    e.preventDefault();
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <form className="composer draft" onSubmit={submit} data-has-value={hasValue}>
      <label htmlFor={inputId} className="sr-only">
        Draft {pick.action === "quote" ? "quote post" : "reply"}
      </label>
      <textarea id={inputId} className="composer-input" rows={5} value={value} placeholder="Write your reply" onChange={(e) => setValue(e.target.value)} />
      <div className="composer-row">
        <button
          type="button"
          className="chip chip-icon press has-tip tip-top"
          data-tip="Copy the draft"
          aria-label="Copy the draft"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            toast("Draft copied");
          }}
        >
          <CopyIcon size={15} />
        </button>
        {pick.postUrl && (
          <a className="chip chip-icon press has-tip tip-top" data-tip="Open the post on X" aria-label="Open the post on X" href={pick.postUrl} target="_blank" rel="noopener noreferrer">
            <ExternalIcon size={15} />
          </a>
        )}
        <span className="draft-count" data-over={value.length > X_LIMIT}>
          {value.length}/{X_LIMIT}
        </span>
        <button type="submit" className="btn btn-primary press" disabled={!url}>
          {verb}
        </button>
      </div>
    </form>
  );
}

function BookmarkBody({ row }: { row: Row }) {
  const { store } = useDash();
  return (
    <>
      <p className="status" data-kind="open">
        <NoteIcon size={15} />
        {topicName(row.t)}
      </p>
      <h2 className="details-title">{row.s || "No text"}</h2>
      <dl className="kv">
        <div>
          <dt>Author</dt>
          <dd>
            <Monogram name={row.h || "?"} size={22} />
            {row.h ? `@${row.h}` : "Unknown"}
          </dd>
        </div>
        {row.a && row.a.toLowerCase() !== row.h.toLowerCase() && (
          <div>
            <dt>Name</dt>
            <dd>{row.a}</dd>
          </div>
        )}
        <div>
          <dt>Posted</dt>
          <dd>{row.d ? longDate(row.d) : "Unknown"}</dd>
        </div>
        <div>
          <dt>Saved</dt>
          <dd>{row.c ? `${longDate(V.dayKey(row.c))}, ${ago(row.c, store.now)}` : "Unknown"}</dd>
        </div>
        {row.k ? (
          <div>
            <dt>Curated</dt>
            <dd>Yes</dd>
          </div>
        ) : null}
      </dl>
      <Disclosure key={`n-${row.f}`} title="Note">
        <p>
          <code className="code-chip">{row.f}</code>
        </p>
        <p>{row.p ? "The text of this post was not on the page when you bookmarked it. It fills in the next time the post shows up on your Bookmarks page on X." : "The title above is the start of the post. The full text, links and media are in the note."}</p>
      </Disclosure>
    </>
  );
}

function BookmarkActions({ row }: { row: Row }) {
  const { store, toast } = useDash();
  const url = V.xUrl(row.u);
  return (
    <div className="panel-actions">
      {url && (
        <a className="btn btn-primary press" href={url} target="_blank" rel="noopener noreferrer">
          <ExternalIcon size={15} />
          Open on X
        </a>
      )}
      <button type="button" className="btn press" onClick={async () => toast((await store.openNote(row)) ? "Opened in Obsidian" : "Obsidian did not open the note")}>
        <NoteIcon size={15} />
        Open the note
      </button>
    </div>
  );
}

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <div className="acc" data-open={open}>
      <button type="button" className="acc-head" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
        <TriangleIcon size={10} className="acc-tri" />
        {title}
      </button>
      <div className="acc-panel" id={id}>
        <div className="acc-inner">{children}</div>
      </div>
    </div>
  );
}
