// Side panel. For a post from the feed: the post, why it was picked (if it was), and the reply
// options, which can be edited here before one opens in X's own compose box. For a bookmark:
// what the note holds and the two places to open it. Nothing is ever posted from here.
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { ago, clock, compact, composeUrl, firstLine, longDate, pickStats, postTime, PRIORITY_LABEL, topicName, type Target } from "@/lib/model";
import { V, type Row } from "@/lib/vault";
import { PanelIcon, TriangleIcon } from "@/obsidianui/icons";
import { Segmented } from "@/obsidianui/ui";
import { useDash } from "./context";
import { CopyIcon, ExternalIcon, FeedIcon, Monogram, NoteIcon, priorityKind, QuoteIcon, ReplyIcon, SparkIcon } from "./parts";

export type Phase = "in" | "out" | "pre";

type Props = {
  target?: Target;
  row?: Row;
  phase: Phase;
  open: boolean;
  visible: boolean;
  panelRef: RefObject<HTMLElement | null>;
  hideRef: RefObject<HTMLButtonElement | null>;
  onHide: () => void;
};

const X_LIMIT = 280;
const ACTIONS = [
  { id: "reply", label: "Reply" },
  { id: "quote", label: "Quote" },
] as const;

export function Details({ target, row, phase, open, visible, panelRef, hideRef, onHide }: Props) {
  const { uid } = useDash();
  const panelId = `${uid}-details`;
  const titleId = `${uid}-details-title`;
  const heading = target ? `Reply to @${target.handle}` : "Bookmark";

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
            {target ? <TargetBody target={target} /> : row ? <BookmarkBody row={row} /> : null}
          </div>
        </div>
      </div>

      <div className="enter composer-slot" style={{ "--i": 3 } as CSSProperties}>
        {target ? <ReplyComposer key={target.id} target={target} /> : row ? <BookmarkActions row={row} /> : null}
      </div>
    </aside>
  );
}

function TargetBody({ target }: { target: Target }) {
  const { store } = useDash();
  const { pick, post } = target;
  const stats = pick ? pickStats(pick.stats) : null;
  const seen = post ? [post.likes, post.replies, post.views].map(compact) : [stats?.likes, stats?.replies, stats?.views];
  const counts = [seen[0] && `${seen[0]} likes`, seen[1] && `${seen[1]} replies`, seen[2] && `${seen[2]} views`].filter(Boolean).join(", ");
  const about = post
    ? [post.followers != null && `${compact(post.followers)} followers`, post.following && "you follow", post.repostedBy && `reposted by @${post.repostedBy}`, post.replyTo && `replying to @${post.replyTo}`].filter(Boolean)
    : (pick?.meta ?? []);
  const Icon = pick ? (pick.action === "quote" ? QuoteIcon : ReplyIcon) : FeedIcon;
  return (
    <>
      <p className="status" data-kind={pick ? priorityKind(pick.priority) : "open"}>
        <Icon size={15} />
        {pick ? PRIORITY_LABEL[pick.priority] : "From your feed"}
      </p>
      <h2 className="details-title">{firstLine(target.text || target.quoted?.text || "Media only", 84)}</h2>

      <dl className="kv">
        <div>
          <dt>Author</dt>
          <dd>
            <Monogram name={target.handle} size={22} />@{target.handle}
          </dd>
        </div>
        <div>
          <dt>Posted</dt>
          <dd>{post ? ago(postTime(post), store.now) : `${pick!.age} before ${clock(pick!.digestAt)}`}</dd>
        </div>
        {counts && (
          <div>
            <dt>Seen by</dt>
            <dd>{counts}</dd>
          </div>
        )}
        {about.length > 0 && (
          <div>
            <dt>About</dt>
            <dd>{about.join(", ")}</dd>
          </div>
        )}
      </dl>

      <Disclosure key={`t-${target.id}`} title="Post">
        {target.text.split(/\n{2,}/).map((para, i) => (
          <p key={i} className="pre">
            {para}
          </p>
        ))}
        {target.quoted && (
          <blockquote className="quoted">
            <b>@{target.quoted.handle}</b>
            {target.quoted.text}
          </blockquote>
        )}
      </Disclosure>
      {pick?.why && (
        <Disclosure key={`w-${target.id}`} title="Why this one">
          <p>{pick.why}</p>
        </Disclosure>
      )}
    </>
  );
}

const NO_OPTIONS = { items: [], busy: false, error: null };
const sentence = (s: string) => s.replace(/^./, (c) => c.toUpperCase());

/** The reply options for one post, a box to write your own, and the button that asks for more. */
function ReplyComposer({ target }: { target: Target }) {
  const { uid, toast, store } = useDash();
  const { loadOptions, requestOptions } = store;
  const asked = store.options[target.id] ?? NO_OPTIONS;
  const choices = useMemo(() => [...target.drafts, ...asked.items], [target.drafts, asked.items]);
  const [action, setAction] = useState<"reply" | "quote">(target.action);
  const [choice, setChoice] = useState<number | "custom">(choices.length ? 0 : "custom");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const waiting = useRef(false);
  const count = useRef(choices.length);
  const inputId = `${uid}-composer`;
  const canAsk = /^\d+$/.test(target.id);

  useEffect(() => {
    loadOptions(target.id);
  }, [loadOptions, target.id]);

  // Fresh options take the box: the first of a set that was just asked for, or the first one
  // found for a post that had none (unless something is already typed under Custom).
  useEffect(() => {
    const before = count.current;
    count.current = choices.length;
    if (choices.length <= before) return;
    if (waiting.current) {
      waiting.current = false;
      setChoice(before);
    } else if (before === 0) setChoice((c) => (c === "custom" && !edits.custom ? 0 : c));
  }, [choices.length, edits.custom]);

  const value = edits[String(choice)] ?? (choice === "custom" ? "" : (choices[choice]?.text ?? ""));
  const hasValue = value.trim().length > 0;
  const url = hasValue ? composeUrl(target, action, value.trim()) : null;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (url) window.open(url, "_blank", "noopener,noreferrer");
  }

  function ask() {
    waiting.current = true;
    const { post, pick } = target;
    requestOptions({
      id: target.id,
      action,
      note: note.trim(),
      post: { handle: target.handle, text: target.text, likes: post?.likes, replies: post?.replies, views: post?.views, followers: post?.followers, quoted: target.quoted ? { handle: target.quoted.handle, text: target.quoted.text } : (pick?.quoted ?? null) },
    });
  }

  return (
    <form className="composer draft" onSubmit={submit} data-has-value={hasValue}>
      <div className="draft-top">
        <span className="draft-label">{choices.length ? `${choices.length} options` : "No options yet"}</span>
        <Segmented label="Reply or quote post" options={ACTIONS} value={action} onChange={setAction} className="seg-mini" />
      </div>

      <div className="opts" role="radiogroup" aria-label="Which draft">
        {choices.map((c, i) => (
          <button key={i} type="button" role="radio" aria-checked={choice === i} className="opt press" onClick={() => setChoice(i)}>
            <i>{i + 1}</i>
            {c.label ? sentence(c.label) : `Option ${i + 1}`}
          </button>
        ))}
        <button type="button" role="radio" aria-checked={choice === "custom"} className="opt opt-custom press" onClick={() => setChoice("custom")}>
          Write my own
        </button>
      </div>

      <label htmlFor={inputId} className="sr-only">
        {action === "quote" ? "Quote post" : "Reply"} text
      </label>
      <textarea
        id={inputId}
        className="composer-input"
        rows={5}
        value={value}
        placeholder={choice === "custom" ? "Write your own reply here" : "Write your reply"}
        onChange={(e) => setEdits((all) => ({ ...all, [String(choice)]: e.target.value }))}
      />

      <div className="composer-row">
        <button
          type="button"
          className="chip chip-icon press has-tip tip-top"
          data-tip="Copy the text"
          aria-label="Copy the text"
          onClick={async () => {
            await navigator.clipboard.writeText(value);
            toast("Copied");
          }}
        >
          <CopyIcon size={15} />
        </button>
        {target.url && (
          <a className="chip chip-icon press has-tip tip-top" data-tip="Open the post on X" aria-label="Open the post on X" href={target.url} target="_blank" rel="noopener noreferrer">
            <ExternalIcon size={15} />
          </a>
        )}
        <span className="draft-count" data-over={value.length > X_LIMIT}>
          {value.length}/{X_LIMIT}
        </span>
        <button type="submit" className="btn btn-primary press" disabled={!url}>
          {action === "quote" ? "Quote on X" : "Reply on X"}
        </button>
      </div>

      {canAsk && (
        <div className="ask">
          <label htmlFor={`${inputId}-note`} className="sr-only">
            What the new options should be like
          </label>
          <input
            id={`${inputId}-note`}
            className="ask-input"
            value={note}
            placeholder="Optional: shorter, funnier, ask a question"
            disabled={asked.busy}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (!asked.busy) ask();
              }
            }}
          />
          <button type="button" className="btn press ask-btn" disabled={asked.busy} data-busy={asked.busy} onClick={ask}>
            <SparkIcon size={14} />
            {asked.busy ? "Writing" : choices.length ? "Write 3 more" : "Write 3 options"}
          </button>
        </div>
      )}
      {asked.busy && (
        <p className="ask-note" role="status">
          Writing three {action === "quote" ? "quote posts" : "replies"} from different angles. This takes about 15 seconds.
        </p>
      )}
      {asked.error && !asked.busy && (
        <p className="ask-note" data-error="true" role="alert">
          {asked.error}
        </p>
      )}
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
