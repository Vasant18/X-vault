# X-vault

**Drop 01.** Every post you bookmark on X becomes a note in your Obsidian vault, by itself.
A dashboard shows what you saved, and an optional digest finds posts in your feed that are worth
a reply and writes three drafts for each.

Everything runs on your own computer. Nothing is ever posted for you.

![The dashboard overview](docs/overview.png)

## What you get

- **Bookmarks, saved for you.** Click Bookmark on X and a Markdown note appears in your vault a
  few seconds later: the full text, the quoted post, links, media and counts. Bookmarks made on
  your phone are picked up when you open the Bookmarks page in Chrome.
- **A dashboard.** How much you saved and when, your topics as a map, the authors you save most,
  and one click to open a post on X or its note in Obsidian. Press **Cmd/Ctrl+K** to search
  bookmarks, feed posts, topics and authors from one box. Hover a handle to see what you have
  saved from that account. Each day the overview brings back one older post from your vault.
- **Reply drafts (optional).** The extension logs the posts in your Home timeline. Every 3 hours a
  small script asks Claude which ones are worth a reply and writes three drafts for each, in your
  voice and from different angles. Every other logged post is listed too: press **Write 3 options**
  on any of them (funny, blunt, short, or whatever you type), or write your own. Not sure what a
  post is about? **Ask about this post** explains it first. You edit the text in the dashboard and
  open it in X's own compose box.
- **Whole accounts (optional).** Name a few handles and every post of theirs that loads is saved,
  with threads joined into one note.
- **A feed that cleans up after itself.** The logged posts and digests are deleted once a day. You
  get a warning first and one button to keep what you want.

| Replies, with every reply option in the side panel | Topics | Popup |
|---|---|---|
| ![Replies](docs/replies.png) | ![Topics](docs/topics.png) | ![Popup](docs/popup.png) |

![Search everything with Cmd/Ctrl+K](docs/search.png)

![All posts from the feed: three funny reply options written on request for one of them](docs/all-posts.png)

The screenshots use invented accounts and posts.

## How it works

![X-vault's architecture](docs/diagrams/xvault-architecture.svg)

A hook in the page reads X's own answers, the ones your browser already receives,
and the extension's service worker turns each post into a note and writes it into
the vault. The dashboard reads the vault back. The digest, if you set it up, reads
the logged feed from the vault and writes its drafts there too.

| | |
|---|---|
| [The extension's parts, the dashboard, the digest](docs/diagrams/components.svg) | ![](docs/diagrams/components.svg) |
| [A bookmark becomes a note](docs/diagrams/bookmark-flow.svg) | ![](docs/diagrams/bookmark-flow.svg) |
| [The digest, and Write 3 options](docs/diagrams/digest-flow.svg) | ![](docs/diagrams/digest-flow.svg) |

The PlantUML sources and the Excalidraw file are beside the renders in
[docs/diagrams](docs/diagrams).

The extension talks to Obsidian through the
[Local REST API](https://github.com/coddingtonbear/obsidian-local-rest-api) plugin, on
`127.0.0.1`. There is no server of its own and no account to create.

## What you need

- Google Chrome (or another Chromium browser) on a computer.
- [Obsidian](https://obsidian.md) with the **Local REST API** community plugin.
- Only for reply drafts: Python 3.10 or newer and an [Anthropic API key](https://console.anthropic.com).

Built and used on macOS. The extension is plain Chrome and should behave the same on Windows and
Linux; the digest's installer is for macOS, with a cron line for Linux below.

## Install (about 5 minutes)

1. **Get the code.** `git clone https://github.com/Vasant18/X-vault.git` (or download the ZIP).
2. **Obsidian.** Settings → Community plugins → install and enable **Local REST API**. In its
   settings turn on **Enable Non-encrypted (HTTP) Server** and copy the **API key**.
3. **Chrome.** Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and
   pick the `extension` folder of this repo.
4. **Connect.** Click the X-vault icon → **Settings** → **Connection and folders**. Paste the API
   key, press **Test the connection**, then **Save settings**.
5. **Try it.** Reload any open x.com tab and bookmark a post. Open the dashboard from the popup.

If you already have X-vault notes in the vault (a second computer, a new Chrome profile), the
extension reads them once before it writes, so no post is saved twice.

## Using it

### Bookmarks
Nothing to do: bookmark as usual. A note looks like this:

```markdown
---
type: bookmark
tags: [bookmark, topic/ai]
source: X
author: "Ada Codes"
handle: "@ada_codes"
url: https://x.com/ada_codes/status/2109378763305767194
date: YYYY-MM-DD
---

# @ada_codes: LLM agents are like interns give them a crisp spec

- **Author:** Ada Codes (@ada_codes) · **Date:** YYYY-MM-DD · [View on X](https://x.com/...)
- **Likes:** 12,034 · **Reposts:** 1,200 · **Views:** 980,123

## Post

LLM agents are like interns: give them a crisp spec.
```

The topic tag comes from a keyword list in `extension/lib.js` (`TOPICS`); edit it to fit what you
read. To add your own fields or sections to every note, fill in **Extra frontmatter lines** and
**Extra text in every note** under Connection and folders. **Topic tag prefix** changes
`topic/ai` to, say, `area/ai`.

If Obsidian is closed, notes wait in a queue (the icon shows the count) and are written when it
opens again.

### Dashboard
- **Overview:** the count, a year of saved posts as dots, what you saved this week, month or year
  by topic, and your most saved authors.
- **Bookmarks:** search by words or `@handle`, filter by topic, open a post or its note.
- **Topics:** one card per topic with its main authors and the last 12 months.
- **Replies:** the posts picked for you with three drafts each, and every logged post under
  **All posts** (needs feed logging; the drafts need the digest, below).
- **Settings:** light or dark, accent colour, feed logging, the daily cleanup.

### Save everything an account posts
Connection and folders → **Authors saved in full** → one handle per line. Open their profile and
scroll. Each post is saved under `X Authors/<handle>/`; a thread becomes one note. Replies to other
people and reposts are skipped.

### Reply drafts from your feed
1. Dashboard → Settings → turn on **Log my Home and Following feed**. Optionally turn on
   **Refresh a pinned x.com/home tab in the background** (about every 30 minutes, never while you
   are looking at that tab, quiet between 01:00 and 07:00).
2. Set up the digest:
   ```sh
   cd digest
   cp config.example.json config.json     # put in the Obsidian key and your Anthropic key
   cp profile.example.md profile.md       # who you are, your topics, your voice
   ./install-macos.sh                     # creates .venv, a job every 3 hours, and the reply writer
   ```
   On Linux: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt`, then a cron
   line such as `0 */3 * * * cd /path/to/X-vault/digest && .venv/bin/python digest.py`, and keep
   `.venv/bin/python digest.py --watch` running (a systemd user service, or a terminal).
3. Open **Replies** in the dashboard.
   - **Picked for you** is the digest's short list. Each post has three drafts; choose one by its
     angle (for example "Question", "Counterpoint"), or **Write my own**.
   - **All posts** is everything logged from your feed, with search, sorting and two filters.
     Open any post and press **Write 3 options**. **Write 3 more** adds another set.
   - Set the tone before you press it: **Funny**, **Blunt**, **Short**, **Question**, or type
     your own instruction ("mention Rust", "disagree politely").
   - **Ask about this post** (in the panel, above the drafts) explains a post before you reply:
     **Explain this post**, **What is the context?**, **Is this right?**, or your own question.
     Drafts written afterwards use what was explained. The answer comes from the text of the
     post and the post it quotes; images, links and replies are not read.
   - Switch between **Reply** and **Quote**, edit the text, then press **Reply on X**. X opens
     with your text filled in; you post it yourself.

**Write 3 options** and **Ask about this post** are answered by `digest.py --watch`, the reply
writer the installer starts. The dashboard leaves a small request file in the feed folder, the
writer answers in about ten seconds,
and your Anthropic key stays in `digest/config.json`, never in the browser. If the button says the
writer is not running, start it with `.venv/bin/python digest.py --watch`.

Useful commands, from the `digest` folder:

```sh
.venv/bin/python digest.py --dry        # show the ranked posts, call no model, write nothing
.venv/bin/python digest.py --hours 6    # make a digest now from the last 6 hours
.venv/bin/python digest.py --draft URL  # three reply options for one logged post, now
.venv/bin/python digest.py --draft URL --note "funny"
.venv/bin/python digest.py --ask URL    # explain one logged post (--question "..." asks something else)
.venv/bin/python digest.py --watch      # the reply writer (the installer keeps one running)
tail digest.log                         # what each run did
./install-macos.sh remove               # stop both jobs
```

The drafts are written to read like something typed on a phone: short, one thought, plain words,
no hashtags or long dashes, and none of the phrases that give machine text away. The rules are the
`VOICE` text near the top of `digest.py`; your own `profile.md` is read with them and wins where
the two differ. Read a draft before you post it all the same: it is your name on it.

Each run sends up to 120 posts and your profile to the Anthropic API and costs real money on
your account. As a rough guide, on the default model (`claude-opus-5`) a run is about 10 to 30
cents with a busy feed, and there are about 8 runs a day. Each **Write 3 options** or question
sends one post and your profile, and costs about a cent. Set `model` in `config.json` to
`claude-sonnet-5` or `claude-haiku-4-5` to pay less. If the model declines a request,
`fallback_model` answers it instead; set it to `""` to turn that off. `drafts_per_pick` (1 to 5)
sets how many drafts each pick gets.

### Daily cleanup
The feed is meant to be thrown away. Every day at 23:30 the digests, the logged posts and the
drafts and answers written for them are deleted.
30 minutes before, you get a system notification and a notice in the dashboard with a
**Keep the digests** button, which copies them to `X Feed Archive/` first. If Chrome or Obsidian is
closed at that time, the warning and the cleanup happen when both are open again. A digest that
arrives after the warning stays until the next day. Change the time, or turn it off, in Settings.
Bookmarks are never deleted.

## Privacy and safety

- **Local.** Posts go from your browser to your vault on `127.0.0.1`. The extension sends nothing
  to any other server and has no analytics.
- **The digest is the one exception.** If you set it up, the posts it ranks, the posts you ask
  options or questions about, and your `profile.md` go to the Anthropic API under your own key. Without the
  digest, nothing leaves your computer.
- **It never posts, likes or follows.** "Reply on X" only opens X's compose box.
- **Background refresh is automated activity on your account.** It reloads one tab and scrolls it.
  It is off by default. Keep the interval long, and decide for yourself whether it fits X's rules
  for your account.
- **Unofficial.** X-vault is not affiliated with X or Obsidian. It reads the same answers your
  browser already receives; if X changes them, capture can stop until this repo is updated.
- Your API keys stay in Chrome's extension storage and in `digest/config.json`, which Git ignores.

## Limits

- Only the Chrome profile with the extension captures. Phone bookmarks arrive when you open the
  Bookmarks page in that Chrome.
- Removing a bookmark on X does not delete the note.
- Topics come from keywords, so some notes land in the wrong topic.
- Profile pictures are not stored; the dashboard shows coloured initials.
- Chrome and Obsidian must both be open for anything to be written.

## For developers

```
extension/   the Chrome extension (load this folder). extension/ui is build output.
app/         React source of the dashboard and popup; builds into extension/ui
digest/      the optional reply digest (Python)
tests/       checks for the extension, and a preview with invented data
```

```sh
# extension logic (no browser needed)
for t in test test_author test_feed test_cleanup test_vault; do node tests/$t.js; done

# dashboard and popup
cd app && npm install && npm run build       # typecheck, then build into ../extension/ui

# look at the pages without loading the extension
node tests/preview.js --dark && node app/scripts/shot.mjs "file:///tmp/xbm-preview/ui/dashboard.html" /tmp/shot.png
node app/scripts/load-check.mjs              # loads the real extension in a throwaway headless Chrome

# digest
cd digest && .venv/bin/python test_digest.py
```

To start the extension with your own settings (folder names, the tag prefix, extra note text),
put them in `extension/defaults.local.json`, for example `{"folder": "Reading/X", "tagPrefix": "area"}`.
The keys are the ones the settings page saves; the file only fills what is not set yet, and Git
ignores it.

The dashboard starts from the Analytics Dashboard block of [ObsidianUI](https://www.obsidianui.dev)
(MIT) and uses its command palette, hover card and loader components; see
`app/src/obsidianui/NOTICE.txt`. Fonts: Inter, JetBrains Mono and Doto (OFL), bundled.

## Drops

X-vault is Drop 01 of a set of small tools I use every day and am opening up one at a time. More
are coming. Issues and pull requests are welcome.

## Licence

MIT. See [LICENSE](LICENSE).
