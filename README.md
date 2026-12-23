# X-vault

Every post you bookmark on X becomes a note in your Obsidian vault, by itself. A
dashboard shows what you saved; an optional digest picks posts in your feed worth
a reply and drafts three for each. It all runs on your computer and never posts
for you.

![The dashboard](docs/overview.png)

| Replies, with every option in the side panel | Topics | Popup |
|---|---|---|
| ![Replies](docs/replies.png) | ![Topics](docs/topics.png) | ![Popup](docs/popup.png) |

The screenshots use invented accounts and posts.

## What it does

- **Bookmarks become notes** a few seconds after you click Bookmark: full text,
  the quoted post, links, media and counts, tagged by topic. Phone bookmarks
  arrive when you open the Bookmarks page in Chrome.
- **A dashboard** of what you saved, when, by topic and by author, searchable
  from one box (Cmd/Ctrl+K).
- **Reply drafts**, optional: every 3 hours the digest asks Claude which feed
  posts are worth a reply and writes three drafts in your voice. **Write 3
  options** does the same for any post, in the tone you ask for.
- **Whole accounts**, optional: name a handle and every post of theirs that loads
  is saved, threads joined into one note.
- **A feed that cleans up after itself**: logged posts and digests are deleted
  daily, after a warning and a button to keep them. Bookmarks are never deleted.

## Install (about 5 minutes)

You need Chrome, [Obsidian](https://obsidian.md) with the **Local REST API**
community plugin, and, only for reply drafts, Python 3.10+ and an Anthropic API key.

1. `git clone https://github.com/Vasant18/X-vault.git`
2. In Obsidian, enable **Local REST API**, turn on its non-encrypted HTTP server,
   and copy its API key.
3. In `chrome://extensions`, turn on Developer mode, **Load unpacked**, and pick
   the repo's `extension` folder.
4. X-vault icon → **Settings** → **Connection and folders**: paste the key,
   **Test the connection**, **Save settings**.
5. Reload an x.com tab and bookmark a post.

Reply drafts: `cd digest && cp config.example.json config.json && cp profile.example.md profile.md && ./install-macos.sh`
(Linux: a cron line, in the [guide](docs/guide.md#reply-drafts-from-your-feed)).

## How it works

![How a post reaches your vault](docs/diagrams/xvault-architecture.svg)

A hook in the page reads the answers X already sends your browser; the
extension's service worker turns each post into a note and writes it to the vault
over the Local REST API on `127.0.0.1`. No server of its own, no account.

## Privacy

Without the digest, nothing leaves your computer. With it, the posts it ranks,
the posts you ask about and your `profile.md` go to the Anthropic API under your
own key: a run costs roughly 10–30 cents on the default model, about 8 runs a day.
Background refresh of a pinned home tab is automated activity on your account;
it is off by default. X-vault is not affiliated with X or Obsidian.

## Limits

Only the Chrome profile with the extension captures. Removing a bookmark on X
does not remove the note. Topics come from keywords and are sometimes wrong.
Chrome and Obsidian must both be open for anything to be written.

[The full guide](docs/guide.md) · [Diagrams](docs/diagrams) · Drop 01 of a set of small everyday tools · MIT
