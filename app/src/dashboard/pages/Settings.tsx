import { useEffect, useId, useState, type CSSProperties } from "react";
import { ACCENTS, CONN_TEXT, type Accent, type Theme } from "@/lib/store";
import { CheckIcon } from "@/obsidianui/icons";
import { Segmented, Switch } from "@/obsidianui/ui";
import { useDash } from "../context";

const THEMES = [
  { id: "system", label: "System" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
] as const satisfies readonly { id: Theme; label: string }[];

const pad = (n: number) => String(n).padStart(2, "0");

export function SettingsPage() {
  const { store, toast } = useDash();
  const id = useId();
  const { status, cfg } = store;
  const cleanup = status?.cleanup;
  const feed = status?.feed;
  const [time, setTime] = useState("23:30");
  const [warn, setWarn] = useState("30");
  useEffect(() => {
    if (cleanup) {
      setTime(`${pad(cleanup.hour)}:${pad(cleanup.minute)}`);
      setWarn(String(cleanup.warnMin));
    }
  }, [cleanup?.hour, cleanup?.minute, cleanup?.warnMin]);

  function saveTime(value: string) {
    setTime(value);
    const [h, m] = value.split(":").map((n) => parseInt(n, 10));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) store.set({ cleanupHour: h, cleanupMinute: m });
  }
  function saveWarn(value: string) {
    setWarn(value);
    const n = parseInt(value, 10);
    if (n >= 5 && n <= 180) store.set({ cleanupWarnMin: n });
  }

  return (
    <div className="page-content settings">
      <header className="page-head enter" style={{ "--i": 1 } as CSSProperties}>
        <div className="page-head-text">
          <h1 className="page-title">Settings</h1>
          <p className="page-sub">Changes here apply right away.</p>
        </div>
      </header>

      <div className="settings-form">
        <section className="card settings-card enter" style={{ "--i": 2 } as CSSProperties} aria-labelledby={`${id}-look`}>
          <h2 id={`${id}-look`} className="card-title">
            Appearance
          </h2>
          <ul className="setting-list">
            <li className="setting-row">
              <div>
                <p className="setting-title">Theme</p>
                <p className="setting-detail">System follows the light or dark setting of this computer.</p>
              </div>
              <Segmented label="Theme" options={THEMES} value={store.theme} onChange={store.setTheme} />
            </li>
            <li className="setting-row">
              <div>
                <p id={`${id}-accent`} className="setting-title">
                  Accent color
                </p>
                <p className="setting-detail">Tints buttons, selections and highlights, here and in the popup.</p>
              </div>
              <div className="swatches" role="radiogroup" aria-labelledby={`${id}-accent`}>
                {(Object.keys(ACCENTS) as Accent[]).map((a) => (
                  <button key={a} type="button" role="radio" aria-checked={store.accent === a} aria-label={ACCENTS[a].label} className="swatch press has-tip tip-top" data-tip={ACCENTS[a].label} style={{ "--swatch": ACCENTS[a].ui } as CSSProperties} onClick={() => store.setAccent(a)}>
                    <CheckIcon size={13} strokeWidth={2.6} />
                  </button>
                ))}
              </div>
            </li>
          </ul>
        </section>

        <section className="card settings-card enter" style={{ "--i": 2.5 } as CSSProperties} aria-labelledby={`${id}-feed`}>
          <h2 id={`${id}-feed`} className="card-title">
            Feed and reply digest
          </h2>
          <ul className="setting-list">
            <li className="setting-row">
              <div>
                <p id={`${id}-log`} className="setting-title">
                  Log my Home and Following feed
                </p>
                <p id={`${id}-log-d`} className="setting-detail">
                  Posts that load in your timeline are logged so the digest can pick the ones worth a reply. Ads are dropped.
                </p>
              </div>
              <Switch checked={Boolean(feed?.enabled)} onChange={(v) => store.set(v ? { feedEnabled: true } : { feedEnabled: false, feedRefresh: false })} labelledBy={`${id}-log`} describedBy={`${id}-log-d`} />
            </li>
            <li className="setting-row">
              <div>
                <p id={`${id}-bg`} className="setting-title">
                  Refresh a pinned x.com/home tab in the background
                </p>
                <p id={`${id}-bg-d`} className="setting-detail">
                  About every 30 minutes, never while you are looking at that tab. This is automated activity on your account.
                </p>
              </div>
              <Switch checked={Boolean(feed?.refresh)} onChange={(v) => store.set(v ? { feedEnabled: true, feedRefresh: true } : { feedRefresh: false })} labelledBy={`${id}-bg`} describedBy={`${id}-bg-d`} />
            </li>
          </ul>
        </section>

        <section className="card settings-card enter" style={{ "--i": 3 } as CSSProperties} aria-labelledby={`${id}-clean`}>
          <h2 id={`${id}-clean`} className="card-title">
            Daily cleanup
          </h2>
          <ul className="setting-list">
            <li className="setting-row">
              <div>
                <p id={`${id}-del`} className="setting-title">
                  Delete the feed every day
                </p>
                <p id={`${id}-del-d`} className="setting-detail">
                  Digests and logged posts are deleted once a day. You always get a warning first, here and as a notification on this computer.
                </p>
              </div>
              <Switch checked={Boolean(cleanup?.enabled)} onChange={(v) => store.set({ cleanupEnabled: v })} labelledBy={`${id}-del`} describedBy={`${id}-del-d`} />
            </li>
            <li className="setting-row">
              <div>
                <p className="setting-title">When</p>
                <p className="setting-detail">The time of the delete, and how many minutes before it the warning comes.</p>
              </div>
              <div className="inline-fields">
                <label className="field">
                  <span className="sr-only">Delete at</span>
                  <input type="time" value={time} onChange={(e) => saveTime(e.target.value)} />
                </label>
                <label className="field">
                  <span className="sr-only">Minutes of warning</span>
                  <input type="number" min={5} max={180} value={warn} onChange={(e) => saveWarn(e.target.value)} />
                </label>
              </div>
            </li>
            <li className="setting-row">
              <div>
                <p className="setting-title">Notifications</p>
                <p className="setting-detail">If the test does not appear, allow notifications for Google Chrome in your system settings.</p>
              </div>
              <button type="button" className="btn press" onClick={async () => toast((await store.notifyTest())?.ok ? "Test notification sent" : "Chrome could not send it")}>
                Send a test
              </button>
            </li>
          </ul>
        </section>

        <section className="card settings-card enter" style={{ "--i": 3.5 } as CSSProperties} aria-labelledby={`${id}-conn`}>
          <h2 id={`${id}-conn`} className="card-title">
            Obsidian
          </h2>
          <ul className="setting-list">
            <li className="setting-row">
              <div>
                <p className="setting-title">{CONN_TEXT[store.conn]}</p>
                <p className="setting-detail">
                  {cfg ? `${cfg.baseUrl}, bookmarks in "${cfg.folder}", feed in "${cfg.feedFolder}".` : ""} The API key, folders and the authors saved in full are on their own page.
                </p>
              </div>
              <a className="btn press" href="../options.html">
                Connection and folders
              </a>
            </li>
          </ul>
        </section>

        <p className="about enter" style={{ "--i": 4 } as CSSProperties}>
          X-vault is Drop 01 of a set of small open tools. It runs on this computer only: your posts go from X to your vault, and nowhere else.
        </p>
      </div>
    </div>
  );
}
