import { type CSSProperties } from "react";
import { ago, plural, type TopicCard } from "@/lib/model";
import { ArrowRightIcon } from "@/obsidianui/icons";
import { Digits, formatCount } from "@/obsidianui/ui";
import { useDash } from "../context";
import { TopicMosaic } from "../dots";
import { BookmarkIcon, PeopleIcon } from "../parts";

export function TopicsPage() {
  const { store, topics, showBookmarks } = useDash();
  return (
    <div className="page-content">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Topics</h1>
          <p className="page-sub">
            {plural(topics.length, "topic", "topics")} across {plural(store.rows.length, "saved post", "saved posts")}
          </p>
        </div>
      </header>

      {topics.length === 0 ? (
        <div className="empty enter" style={{ "--i": 2 } as CSSProperties}>
          <p className="empty-title">No topics yet</p>
          <p className="empty-sub">Each bookmark gets a topic when it is saved. Bookmark a post on X to start.</p>
        </div>
      ) : (
        <>
          <div className="enter" style={{ "--i": 1.6 } as CSSProperties}>
            <TopicMosaic topics={topics} onPick={(id) => showBookmarks({ topic: id })} />
          </div>
          <ul className="repo-grid" aria-label="Topics">
          {topics.map((t, i) => (
            <TopicTile key={t.id} topic={t} index={i} now={store.now} onOpen={() => showBookmarks({ topic: t.id })} />
          ))}
          </ul>
        </>
      )}
    </div>
  );
}

function TopicTile({ topic, index, now, onOpen }: { topic: TopicCard; index: number; now: number; onOpen: () => void }) {
  const peak = Math.max(1, ...topic.activity);
  return (
    <li className="card repo topic enter" style={{ "--i": 2 + index * 0.3, "--c": topic.color } as CSSProperties}>
      <div className="repo-head">
        <i className="topic-dot" aria-hidden="true" />
        <h2 className="repo-name">{topic.name}</h2>
        <span className="tag">#{index + 1}</span>
        <button type="button" className="link-more topic-open" onClick={onOpen} aria-label={`See the ${topic.name} posts`}>
          See posts
          <ArrowRightIcon size={14} />
        </button>
      </div>
      <p className="repo-desc">{topic.top.length ? `Mostly ${topic.top.map((h) => `@${h}`).join(", ")}` : "No author recorded"}</p>

      <div className="mini-bars" role="img" aria-label={`Notes saved in each of the last 12 months, at most ${peak} in a month`}>
        {topic.activity.map((v, i) => (
          <span key={i} style={{ "--h": v / peak, "--bar": i } as CSSProperties} />
        ))}
      </div>

      <div className="repo-foot">
        <span className="repo-stat">
          <BookmarkIcon size={13} strokeWidth={1.9} />
          <Digits value={topic.count} format={formatCount} delay={420 + index * 60} /> posts
        </span>
        <span className="repo-stat">
          <PeopleIcon size={13} strokeWidth={1.9} />
          {formatCount(topic.authors)} authors
        </span>
        <span className="repo-updated">{topic.last ? `Last saved ${ago(topic.last, now)}` : ""}</span>
      </div>
    </li>
  );
}
