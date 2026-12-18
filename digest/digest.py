#!/usr/bin/env python3
"""Reads the feed that the X-vault extension logged, asks Claude which posts are worth a reply
or a quote post, and writes a digest note with a draft for each into the vault. Run it on a
schedule (see the README). Nothing is ever posted to X, and this script deletes nothing: the
extension removes digests and raw feed files once a day, after a warning.

  digest.py               normal run
  digest.py --dry         show the ranked candidates, no model call, nothing written
  digest.py --hours 6     look back 6 hours instead of "since the last run"

Settings are in config.json next to this file (copy config.example.json).
"""
import argparse
import datetime as dt
import html
import json
import math
import os
import re
import ssl
import subprocess
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import anthropic

HERE = Path(__file__).resolve().parent
STATE = HERE / "state.json"
LOG = HERE / "digest.log"
PROFILE = HERE / "profile.md"

CONFIG = HERE / "config.json"

DEFAULT_WINDOW_H = 3
MAX_WINDOW_H = 12
MAX_CANDIDATES = 120
MAX_TWEET_AGE_H = 48

DEFAULTS = {
    # Obsidian Local REST API. The plain HTTP port needs no certificate; it listens only on this machine.
    "obsidian_url": "http://127.0.0.1:27123",
    "obsidian_api_key": "",          # or the OBSIDIAN_API_KEY environment variable
    "obsidian_cert": "",             # only for an https:// url: path to the plugin's certificate
    "feed_folder": "X Feed",         # the same folder as in the extension's settings
    "model": "claude-opus-5",
    "fallback_model": "claude-opus-4-8",   # takes over if the model declines a request; "" turns this off
    "anthropic_api_key": "",         # empty: the SDK reads ANTHROPIC_API_KEY or your `ant auth login` profile
    "anthropic_base_url": "",        # only if you reach Claude through a gateway
    "max_picks": 10,
    # Words that mark a post as on-topic for you. Ranking only; the model reads profile.md for the real picture.
    "topics": ["ai", "llm", "agent", "open source", "startup", "founder", "design", "backend", "frontend",
               "security", "career", "hiring", "interview", "product", "engineer"],
}


def load_config():
    cfg = dict(DEFAULTS)
    if CONFIG.exists():
        cfg.update(json.loads(CONFIG.read_text()))
    cfg["obsidian_api_key"] = cfg["obsidian_api_key"] or os.environ.get("OBSIDIAN_API_KEY", "")
    return cfg


CFG = load_config()
FEED = CFG["feed_folder"]
MAX_PICKS = int(CFG["max_picks"])
# A topic word matches at the start of a word, so "scal" finds "scaling" and "ai" does not find "said".
TOPICS = [re.compile(r"\b" + re.escape(str(t).lower())) for t in CFG["topics"]]


def log(msg):
    line = f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {msg}"
    print(line)
    with LOG.open("a") as f:
        f.write(line + "\n")


def notify(title, text):
    """Desktop notification where the system has one (macOS, or notify-send on Linux)."""
    try:
        if sys.platform == "darwin":
            # Passed as arguments, not pasted into the script: AppleScript cannot parse JSON-style \uXXXX escapes.
            subprocess.run(["osascript", "-e", "on run argv", "-e", "display notification (item 2 of argv) with title (item 1 of argv)",
                            "-e", "end run", title, text], timeout=10, check=False)
        elif sys.platform.startswith("linux"):
            subprocess.run(["notify-send", title, text], timeout=10, check=False)
    except Exception:
        pass


# ---------- vault (Obsidian Local REST API) ----------

class Vault:
    def __init__(self):
        self.base = CFG["obsidian_url"].rstrip("/")
        self.key = CFG["obsidian_api_key"]
        if not self.key:
            raise RuntimeError("no Obsidian API key: set obsidian_api_key in config.json")
        # The plugin's https port uses its own certificate; give its path in obsidian_cert to trust it.
        self.ctx = ssl.create_default_context(cafile=CFG["obsidian_cert"]) if self.base.startswith("https") and CFG["obsidian_cert"] else None

    def _req(self, method, rel, body=None, accept=None):
        url = f"{self.base}/vault/{urllib.parse.quote(rel)}"
        headers = {"Authorization": f"Bearer {self.key}"}
        if body is not None:
            headers["Content-Type"] = "text/markdown"
        if accept:
            headers["Accept"] = accept
        req = urllib.request.Request(url, data=body.encode() if body is not None else None, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, context=self.ctx, timeout=30) as r:
                return r.status, r.read()
        except urllib.error.HTTPError as e:
            return e.code, e.read()

    def list(self, folder):
        st, body = self._req("GET", folder.rstrip("/") + "/")
        return json.loads(body).get("files", []) if st == 200 else []

    def read(self, rel):
        st, body = self._req("GET", rel)
        return body.decode("utf-8", "replace") if st == 200 else ""

    def write(self, rel, text):
        st, _ = self._req("PUT", rel, text)
        if st >= 300:
            raise RuntimeError(f"vault write {rel}: {st}")

    def delete(self, rel):
        self._req("DELETE", rel)


# ---------- Claude ----------

def client():
    return anthropic.Anthropic(api_key=CFG["anthropic_api_key"] or None, base_url=CFG["anthropic_base_url"] or None, timeout=600.0)


# ---------- state ----------

def load_state():
    try:
        return json.loads(STATE.read_text())
    except Exception:
        return {"last_run": None, "picked": {}}


def save_state(s):
    STATE.write_text(json.dumps(s, indent=1))


# ---------- feed ----------

RAW_RE = re.compile(r"^(\d{4})-(\d\d)-(\d\d)-(\d\d)\.jsonl$")
DIGEST_RE = re.compile(r"^Digest (\d{4})-(\d\d)-(\d\d) (\d\d)(\d\d)\.md$")


def raw_hour(name):
    m = RAW_RE.match(name)
    return dt.datetime(*map(int, m.groups())) if m else None


def load_feed(vault, since):
    recs = {}
    for name in vault.list(f"{FEED}/raw"):
        h = raw_hour(name)
        if not h or h + dt.timedelta(hours=1) < since:
            continue
        for line in vault.read(f"{FEED}/raw/{name}").splitlines():
            try:
                r = json.loads(line)
            except ValueError:
                continue
            seen = dt.datetime.fromisoformat(r["seenAt"].replace("Z", "+00:00")).astimezone().replace(tzinfo=None)
            if seen >= since:
                r["text"] = html.unescape(r.get("text") or "")      # X's full_text keeps &amp; &lt; &gt;
                if r.get("quoted"):
                    r["quoted"]["text"] = html.unescape(r["quoted"].get("text") or "")
                recs[r["id"]] = r
    return list(recs.values())


def engaged_authors():
    text = PROFILE.read_text() if PROFILE.exists() else ""
    m = re.search(r"## Accounts I engage with most.*?\n(.*?)(\n## |\Z)", text, re.S)
    return {h.strip().lower() for h in re.split(r"[,\s]+", m.group(1)) if h.strip()} if m else set()


def age_hours(r, now):
    created = dt.datetime.fromisoformat(r["iso"].replace("Z", "+00:00")).astimezone().replace(tzinfo=None)
    return max((now - created).total_seconds() / 3600, 0.05)


def rank(recs, now, picked, engaged):
    out = []
    for r in recs:
        if r["id"] in picked or not (r.get("text") or r.get("quoted")):
            continue
        age = age_hours(r, now)
        if age > MAX_TWEET_AGE_H:
            continue
        eng = (r.get("likes") or 0) + 2 * (r.get("retweets") or 0) + 3 * (r.get("replies") or 0)
        text = (r.get("text") or "").lower() + " " + ((r.get("quoted") or {}).get("text") or "").lower()
        hits = sum(1 for topic in TOPICS if topic.search(text))
        score = (math.log1p(eng / age) + 1.5 * bool(r.get("following")) + 2 * (r["handle"].lower() in engaged)
                 + 0.6 * min(hits, 4) + ("?" in text) + 0.3 * math.log10((r.get("followers") or 0) + 1)
                 - 0.7 * bool(r.get("inReplyToHandle")) - 0.15 * min(age, 24))
        out.append((score, r))
    out.sort(key=lambda x: -x[0])
    return [r for _, r in out[:MAX_CANDIDATES]]


def human(n):
    if n is None:
        return "?"
    return f"{n / 1e6:.1f}M" if n >= 1e6 else f"{n / 1e3:.1f}K" if n >= 1e3 else str(n)


def ago(h):
    return f"{int(h * 60)}m" if h < 1 else f"{h:.0f}h" if h < 48 else f"{h / 24:.0f}d"


# ---------- model ----------

SYSTEM = """You triage an X (Twitter) home feed for one person and pick the posts most worth engaging with.
Read their profile carefully: it says what they care about, where they can add real value, who they
engage with, what to skip, and how they write.

Pick up to {max_picks} posts (fewer is better than weak picks; zero is fine) where a reply or a quote
post from this person would add something real and get seen. Weigh: topic fit, whether they can add
expertise or a sharp take, the author being someone they follow or engage with, and timing (young,
fast-rising posts from big accounts reward early replies). Skip ads, bait, giveaways and pile-ons.

For each pick write a draft in their voice that they can post after a quick edit. A reply responds to
the post directly. A quote post ("quote") stands on its own as a take for their own followers. Never
mention their employer, product or anything internal. Do not invent facts or personal stories; if a
draft needs a detail only they know, write it in [brackets] for them to fill in.

Answer with JSON only, no prose and no code fences:
{{"themes": ["one-line summary of what the feed was about", "..."],
  "picks": [{{"n": <candidate number>, "action": "reply" | "quote", "priority": 1 | 2 | 3,
             "why": "one sentence: why this post, why now", "draft": "the reply or quote text"}}]}}
priority 1 = reply in the next hour, 2 = worth it today, 3 = optional. 2 to 4 themes.

<profile>
{profile}
</profile>"""


def candidate_lines(cands, now):
    lines = []
    for i, r in enumerate(cands, 1):
        d = {"n": i, "author": "@" + r["handle"], "followers": r.get("followers"), "following": bool(r.get("following")),
             "age": ago(age_hours(r, now)), "likes": r.get("likes"), "reposts": r.get("retweets"),
             "replies": r.get("replies"), "views": r.get("views"), "text": (r.get("text") or "")[:700]}
        if r.get("inReplyToHandle"):
            d["replying_to"] = "@" + r["inReplyToHandle"]
        if r.get("quoted"):
            d["quoting"] = {"author": "@" + r["quoted"]["handle"], "text": (r["quoted"].get("text") or "")[:300]}
        if r.get("media"):
            d["media"] = r["media"]
        lines.append(json.dumps(d, ensure_ascii=False))
    return "\n".join(lines)


def final_message(**request):
    """One streamed request. With a fallback model set, a declined request is answered by that model
    in the same call. A gateway or an older SDK that does not know the option gets the plain request."""
    c = client()
    fallback = CFG["fallback_model"]
    if fallback and fallback != request["model"] and not CFG["anthropic_base_url"]:
        try:
            with c.beta.messages.stream(betas=["server-side-fallback-2026-06-01"], fallbacks=[{"model": fallback}], **request) as stream:
                return stream.get_final_message()
        except (anthropic.BadRequestError, TypeError) as e:
            log(f"fallback option not accepted ({type(e).__name__}); sending the plain request")
    with c.messages.stream(**request) as stream:
        return stream.get_final_message()


def ask_claude(cands, now):
    system = SYSTEM.format(max_picks=MAX_PICKS, profile=PROFILE.read_text() if PROFILE.exists() else "")
    user = f"Feed candidates, one JSON object per line ({len(cands)} posts):\n\n{candidate_lines(cands, now)}"
    msg = final_message(model=CFG["model"], max_tokens=16000, system=system, messages=[{"role": "user", "content": user}])
    if msg.stop_reason == "refusal":
        raise RuntimeError(f"model refused: {getattr(msg, 'stop_details', None)}")
    text = "".join(b.text for b in msg.content if b.type == "text")
    if msg.stop_reason == "max_tokens":
        raise RuntimeError("model output was cut at max_tokens")
    a, b = text.find("{"), text.rfind("}")
    if a < 0 or b < a:
        raise RuntimeError(f"no JSON in model output: {text[:300]!r}")
    out = json.loads(text[a:b + 1])
    picks = []
    for p in out.get("picks", [])[:MAX_PICKS]:
        n = p.get("n")
        if isinstance(n, int) and 1 <= n <= len(cands) and p.get("action") in ("reply", "quote") and p.get("draft"):
            picks.append({**p, "tweet": cands[n - 1], "priority": p.get("priority") if p.get("priority") in (1, 2, 3) else 2})
    return out.get("themes", [])[:4], picks, msg.usage


# ---------- digest note ----------

def quote_block(text, depth=1):
    pre = "> " * depth
    return "\n".join(pre + ln if ln.strip() else pre.rstrip() for ln in text.splitlines()) or pre + "*(media only)*"


def intent(p):
    t = p["tweet"]
    if p["action"] == "reply":
        q = {"in_reply_to": t["id"], "text": p["draft"]}
    else:
        q = {"text": p["draft"], "url": t["url"]}
    return "https://x.com/intent/tweet?" + urllib.parse.urlencode(q, quote_via=urllib.parse.quote)


def pick_md(i, p, now):
    t = p["tweet"]
    head = f"### {i}. {'↩️ Reply' if p['action'] == 'reply' else '🔁 Quote'} · @{t['handle']} · {ago(age_hours(t, now))} ago"
    meta = [f"{human(t.get('followers'))} followers"]
    if t.get("following"):
        meta.append("you follow")
    if t.get("retweetedBy"):
        meta.append(f"reposted by @{t['retweetedBy']}")
    if t.get("inReplyToHandle"):
        meta.append(f"replying to @{t['inReplyToHandle']}")
    body = [head, "*" + " · ".join(meta) + "*", "", quote_block((t.get("text") or "")[:600])]
    if t.get("quoted"):
        body += [">", f"> **@{t['quoted']['handle']}:**", quote_block((t["quoted"].get("text") or "")[:300], 2)]
    body += ["", f"❤ {human(t.get('likes'))} · 🔁 {human(t.get('retweets'))} · 💬 {human(t.get('replies'))} · 👁 {human(t.get('views'))}",
             "", f"**Why:** {p.get('why', '')}", "", f"**Draft {'reply' if p['action'] == 'reply' else 'quote post'}:**",
             "```text", p["draft"].strip(), "```",
             f"[{'Reply' if p['action'] == 'reply' else 'Quote'} on X (opens pre-filled)]({intent(p)}) · [Open post]({t['url']})", ""]
    return "\n".join(body)


def digest_md(now, since, seen, cands, themes, picks):
    out = ["---", "type: feed-digest", f"created: {now:%Y-%m-%dT%H:%M}",
           f"picks: {len(picks)}", "---", "", f"# Feed digest · {now:%a %d %b, %H:%M}", "",
           f"*{seen} posts seen since {since:%a %H:%M} · {len(cands)} shortlisted · {len(picks)} picks · "
           f"deleted in the nightly cleanup unless you keep it. Drafts are never posted for you.*", ""]
    if themes:
        out += ["## What your feed was about", *[f"- {t}" for t in themes], ""]
    groups = [(1, "🔥 Reply in the next hour"), (2, "👍 Worth it today"), (3, "🤷 Optional")]
    n = 0
    for pr, title in groups:
        ps = [p for p in picks if p["priority"] == pr]
        if not ps:
            continue
        out += [f"## {title}", ""]
        for p in ps:
            n += 1
            out.append(pick_md(n, p, now))
    if not picks:
        out += ["Nothing worth a reply this time.", ""]
    return "\n".join(out)


# ---------- main ----------

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--hours", type=float)
    args = ap.parse_args()

    now = dt.datetime.now().replace(second=0, microsecond=0)
    state = load_state()
    picked = {k: v for k, v in state.get("picked", {}).items()
              if now - dt.datetime.fromisoformat(v) < dt.timedelta(hours=MAX_TWEET_AGE_H)}
    if args.hours:
        since = now - dt.timedelta(hours=args.hours)
    elif state.get("last_run"):
        since = max(dt.datetime.fromisoformat(state["last_run"]), now - dt.timedelta(hours=MAX_WINDOW_H))
    else:
        since = now - dt.timedelta(hours=DEFAULT_WINDOW_H)

    try:
        vault = Vault()
        recs = load_feed(vault, since)
    except RuntimeError as e:
        log(str(e))
        return 1
    except (urllib.error.URLError, OSError) as e:
        log(f"vault unreachable (is Obsidian open?): {e}")
        return 1
    cands = rank(recs, now, picked, engaged_authors())
    log(f"window {since:%m-%d %H:%M} → {now:%H:%M}: {len(recs)} posts, {len(cands)} candidates")

    if args.dry:
        for i, r in enumerate(cands[:40], 1):
            print(f"{i:3}. @{r['handle']:<18} {ago(age_hours(r, now)):>4} {human(r.get('followers')):>6} "
                  f"{'F' if r.get('following') else ' '} {(r.get('text') or '')[:90]!r}")
        return 0

    if not cands:
        state["last_run"] = now.isoformat()
        state["picked"] = picked
        save_state(state)
        log("nothing new")
        return 0

    try:
        themes, picks, usage = ask_claude(cands, now)
    except (anthropic.APIError, RuntimeError, ValueError) as e:
        log(f"digest failed: {type(e).__name__}: {e}")
        notify("X-vault digest failed", str(e)[:120])
        return 1

    name = f"{FEED}/Digest {now:%Y-%m-%d %H%M}.md"
    vault.write(name, digest_md(now, since, len(recs), cands, themes, picks))
    for p in picks:
        picked[p["tweet"]["id"]] = now.isoformat()
    state["last_run"] = now.isoformat()
    state["picked"] = picked
    save_state(state)
    log(f"wrote '{name}': {len(picks)} picks (tokens in {usage.input_tokens}, out {usage.output_tokens})")
    top = sum(1 for p in picks if p["priority"] == 1)
    if picks:
        notify("X-vault digest", f"{len(picks)} posts worth a reply" + (f", {top} right now" if top else "") + ". Open the dashboard to see the drafts.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
