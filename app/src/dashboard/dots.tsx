// The dot pieces that give the dashboard its look: the topic mosaic and the countdown ring. The halftone year lives in parts.tsx because the popup uses it too.
import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { fmt, mosaic, OTHER_COLOR, type TopicCard } from "@/lib/model";

export function useIsDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const root = document.documentElement;
    // The class is set by an effect that runs before this one, after the first render read it.
    setDark(root.classList.contains("dark"));
    const watch = new MutationObserver(() => setDark(root.classList.contains("dark")));
    watch.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => watch.disconnect();
  }, []);
  return dark;
}

// The box in the units the split works in; close to the shape it is drawn at.
const MOSAIC_W = 100, MOSAIC_H = 16;
const MOSAIC_TILES = 11;

type MosaicTile = { id: string; name: string; color: string; count: number };

/** The biggest topics as tiles, sized by how many saved posts each holds. The small ones share the last tile. */
export function TopicMosaic({ topics, onPick }: { topics: TopicCard[]; onPick: (id: string) => void }) {
  const tiles = useMemo(() => {
    const rest = topics.slice(MOSAIC_TILES);
    const shown: MosaicTile[] = topics.slice(0, MOSAIC_TILES);
    if (rest.length) shown.push({ id: "", name: `${rest.length} smaller topics`, color: OTHER_COLOR, count: rest.reduce((a, t) => a + t.count, 0) });
    return mosaic(shown, (t) => t.count, 0, 0, MOSAIC_W, MOSAIC_H);
  }, [topics]);
  const total = topics.reduce((a, t) => a + t.count, 0) || 1;
  return (
    <ul className="mosaic" aria-label="Topics by size">
      {tiles.map(({ item, x, y, w, h }, i) => {
        const inside = (
          <>
            <span className="tile-name">{item.name}</span>
            <span className="tile-count">
              {fmt(item.count)}
              <i>{Math.round((item.count / total) * 100)}%</i>
            </span>
          </>
        );
        const style = { "--c": item.color, "--bar": i } as CSSProperties;
        return (
          <li key={item.id || "rest"} style={{ left: `${x}%`, top: `${(y / MOSAIC_H) * 100}%`, width: `${w}%`, height: `${(h / MOSAIC_H) * 100}%` }}>
            {item.id ? (
              <button type="button" className="tile press" style={style} onClick={() => onPick(item.id)} aria-label={`${item.name}, ${fmt(item.count)} posts`}>
                {inside}
              </button>
            ) : (
              <div className="tile" style={style}>
                {inside}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A ring that empties as the moment comes closer. part: how much of the wait is left, 0 to 1. */
export function Ring({ part, size = 74 }: { part: number; size?: number }) {
  const r = size / 2 - 5;
  const round = 2 * Math.PI * r;
  return (
    <svg className="cd-ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle className="cd-track" cx={size / 2} cy={size / 2} r={r} />
      <circle className="cd-fill" cx={size / 2} cy={size / 2} r={r} strokeDasharray={`${round * Math.min(1, Math.max(0, part))} ${round}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
    </svg>
  );
}
