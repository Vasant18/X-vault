"""Digest end to end against an in-memory vault. Never touches the real vault.

  test_digest.py               offline: fake model answer, checks note and state
"""
import datetime as dt
import json
import re
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace

import digest as D

passed = 0


def ok(cond, msg):
    global passed
    assert cond, msg
    passed += 1


class FakeVault:
    def __init__(self, files):
        self.files = dict(files)

    def list(self, folder):
        pre = folder.rstrip("/") + "/"
        return sorted({k[len(pre):] for k in self.files if k.startswith(pre) and "/" not in k[len(pre):]})

    def read(self, rel):
        return self.files.get(rel, "")

    def write(self, rel, text):
        self.files[rel] = text

    def delete(self, rel):
        self.files.pop(rel, None)


def rec(id_, handle, text, now, age_h, seen_min_ago=30, **kw):
    created = (now - dt.timedelta(hours=age_h)).astimezone(dt.timezone.utc)
    seen = (now - dt.timedelta(minutes=seen_min_ago)).astimezone(dt.timezone.utc)
    r = {"id": id_, "seenAt": seen.isoformat().replace("+00:00", "Z"), "op": "HomeTimeline", "handle": handle,
         "name": handle, "url": f"https://x.com/{handle}/status/{id_}", "text": text,
         "iso": created.isoformat().replace("+00:00", "Z"), "likes": 120, "retweets": 10, "replies": 30,
         "views": 20000, "followers": 50000, "following": False, "verified": False, "inReplyToHandle": None,
         "retweetedBy": None, "quoted": None, "media": [], "links": []}
    r.update(kw)
    return r


def raw(now, recs, hours_ago=0):
    h = now - dt.timedelta(hours=hours_ago)
    return {f"{D.FEED}/raw/{h:%Y-%m-%d-%H}.jsonl": "\n".join(json.dumps(r) for r in recs) + "\n"}


RealVault = D.Vault


def setup(tmp, vault):
    D.STATE, D.LOG = tmp / "state.json", tmp / "digest.log"
    D.Vault = lambda: vault
    D.notify = lambda *a: None


def offline():
    now = dt.datetime.now().replace(second=0, microsecond=0)
    recs = [
        rec("2200000000000000001", "ada_codes", "How would you design rate limiting for a multi-region API gateway? Q&amp;A below", now, 0.7, following=True),
        rec("2200000000000000002", "brand", "", now, 1),                                        # no text: dropped
        rec("2200000000000000003", "someone", "old take on kafka", now, 60),                    # too old: dropped
        rec("2200000000000000004", "linus_dev", "Specific knowledge is found by pursuing your curiosity.", now, 2, followers=2_900_000),
        rec("2200000000000000005", "early", "seen before the window", now, 1, seen_min_ago=400),  # outside window
    ]
    files = {**raw(now, recs), **raw(now, [], hours_ago=30),
             f"{D.FEED}/Digest {(now - dt.timedelta(hours=30)):%Y-%m-%d %H%M}.md": "old digest",
             f"{D.FEED}/Digest {(now - dt.timedelta(hours=2)):%Y-%m-%d %H%M}.md": "recent digest",
             f"{D.FEED}/raw/notes.md": "not a feed file"}
    vault = FakeVault(files)
    tmp = Path(tempfile.mkdtemp())
    setup(tmp, vault)
    D.save_state({"last_run": (now - dt.timedelta(hours=3)).isoformat(), "picked": {}})

    seen_cands = {}

    def fake_ask(cands, now_):
        seen_cands["ids"] = [c["id"] for c in cands]
        lines = D.candidate_lines(cands, now_)
        ok(all("n" in json.loads(l) for l in lines.splitlines()), "candidate lines are numbered JSON")
        n_arpit = next(i for i, c in enumerate(cands, 1) if c["handle"] == "ada_codes")
        picks = [{"n": n_arpit, "action": "reply", "priority": 1, "why": "Fresh design question in your lane.",
                  "draft": "token bucket per region + a global budget synced async. what's your tolerance for over-admit?",
                  "tweet": cands[n_arpit - 1]}]
        return ["System design questions", "Career advice"], picks, SimpleNamespace(input_tokens=1, output_tokens=1)

    D.ask_claude = fake_ask
    sys.argv = ["digest.py"]
    ok(D.main() == 0, "run succeeds")
    ok(seen_cands["ids"][0] == "2200000000000000001", "followed, fresh, on-topic question ranks first")
    ok(set(seen_cands["ids"]) == {"2200000000000000001", "2200000000000000004"}, f"filters: {seen_cands['ids']}")
    names = [k for k in vault.files if re.match(rf"{D.FEED}/Digest .*\.md$", k)]
    new = f"{D.FEED}/Digest {now:%Y-%m-%d %H%M}.md"
    ok(new in names, "digest note written")
    md = vault.files[new]
    ok("🔥 Reply in the next hour" in md and "@ada_codes" in md and "you follow" in md, "pick rendered")
    ok("https://x.com/intent/tweet?in_reply_to=2200000000000000001&text=token%20bucket" in md, "pre-filled reply link")
    ok("```text\ntoken bucket" in md and "System design questions" in md, "draft + themes")
    ok("Q&A below" in md and "&amp;" not in md, "HTML entities unescaped")
    ok("deleted in the nightly cleanup unless you keep it" in md and "expires:" not in md, "note says who deletes it")
    ok(any(v == "old digest" for v in vault.files.values()) and any(v == "recent digest" for v in vault.files.values()),
       "older digests are left for the extension's warned cleanup")
    ok(any(k.endswith(f"{(now - dt.timedelta(hours=30)):%Y-%m-%d-%H}.jsonl") for k in vault.files), "old raw files are left too")
    ok(f"{D.FEED}/raw/notes.md" in vault.files, "non-feed files left alone")
    st = D.load_state()
    ok("2200000000000000001" in st["picked"] and st["last_run"] == now.isoformat(), "state updated")

    # second run: the picked tweet is not offered again
    D.save_state({**st, "last_run": (now - dt.timedelta(hours=3)).isoformat()})
    D.ask_claude = lambda cands, now_: (seen_cands.__setitem__("ids2", [c["id"] for c in cands]), ([], [], SimpleNamespace(input_tokens=1, output_tokens=1)))[1]
    D.main()
    ok("2200000000000000001" not in seen_cands["ids2"], "already-picked tweet not offered again")

    # model failure: no note, last_run not advanced
    vault2 = FakeVault(raw(now, recs[:1]))
    setup(Path(tempfile.mkdtemp()), vault2)
    D.save_state({"last_run": (now - dt.timedelta(hours=3)).isoformat(), "picked": {}})

    def boom(*a):
        raise RuntimeError("gateway down")
    D.ask_claude = boom
    ok(D.main() == 1, "model failure returns 1")
    ok(not any("Digest" in k for k in vault2.files) and D.load_state()["last_run"] != now.isoformat(), "failure writes nothing")
    # settings and the model call
    ok(D.DEFAULTS["model"] == "claude-opus-5" and D.DEFAULTS["obsidian_url"].startswith("http://127.0.0.1"), "defaults: current model, local vault")
    ok(any(t.search("how do agents scale") for t in D.TOPICS) and not any(t.search("he said it again") for t in D.TOPICS), "topic words match whole word starts")
    key = D.CFG["obsidian_api_key"]
    D.CFG["obsidian_api_key"] = ""
    try:
        RealVault()
        ok(False, "a vault without a key must not start")
    except RuntimeError as e:
        ok("config.json" in str(e), "a missing vault key says where to set it")
    D.CFG["obsidian_api_key"] = key

    calls = []

    class Stream:
        def __init__(self, kind, kw):
            self.kind, self.kw = kind, kw

        def __enter__(self):
            calls.append((self.kind, sorted(self.kw)))
            if self.kind == "beta" and fail_beta[0]:
                raise TypeError("unexpected keyword argument 'fallbacks'")
            return self

        def __exit__(self, *a):
            return False

        def get_final_message(self):
            return self.kind

    fake = SimpleNamespace(messages=SimpleNamespace(stream=lambda **kw: Stream("plain", kw)),
                           beta=SimpleNamespace(messages=SimpleNamespace(stream=lambda **kw: Stream("beta", kw))))
    D.client = lambda: fake
    fail_beta = [False]
    D.CFG.update(fallback_model="claude-opus-4-8", anthropic_base_url="", model="claude-opus-5")
    ok(D.final_message(model="claude-opus-5", max_tokens=1, messages=[]) == "beta" and "fallbacks" in calls[-1][1], "a fallback model is sent with the request")
    fail_beta[0] = True
    ok(D.final_message(model="claude-opus-5", max_tokens=1, messages=[]) == "plain" and "fallbacks" not in calls[-1][1], "an SDK without the option gets the plain request")
    fail_beta[0] = False
    D.CFG["anthropic_base_url"] = "https://gateway.example"
    ok(D.final_message(model="claude-opus-5", max_tokens=1, messages=[]) == "plain", "a gateway gets the plain request")
    D.CFG.update(anthropic_base_url="", fallback_model="")
    ok(D.final_message(model="claude-opus-5", max_tokens=1, messages=[]) == "plain", "no fallback model, plain request")

    # ---- several drafts per pick ----
    t = rec("2200000000000000001", "ada_codes", "hi", now, 1)
    md = D.pick_md(1, {"action": "reply", "priority": 1, "why": "w", "tweet": t, "draft": "first one",
                       "drafts": [{"angle": "question", "text": "first one"}, {"angle": "counterpoint", "text": "second one"}]}, now)
    ok("**Draft reply · question:**\n```text\nfirst one\n```" in md and "**Option 2 · counterpoint:**\n```text\nsecond one\n```" in md, "every draft is written, with its angle")
    ok("text=first%20one" in md and md.count("on X (opens pre-filled)") == 1, "the pre-filled link carries the first draft")
    ok(D.clean_options([{"angle": "a · b: c", "text": " one "}, {"text": "ONE"}, "two", {"text": ""}, None]) ==
       [{"angle": "a b c", "text": "one"}, {"angle": "", "text": "two"}], "options: trimmed, no repeats, no empty ones")

    # ---- options on request ----
    asked = []

    def fake_final(**kw):
        asked.append(kw)
        return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text=json.dumps(
            {"options": [{"angle": "question", "text": "what breaks first?"}, {"angle": "tip", "text": "start with one region"},
                         {"angle": "humour", "text": "eventually consistent, like my sleep"}]}))])

    real_final, D.final_message = D.final_message, fake_final
    post = {"id": "2200000000000000009", "handle": "linus_dev", "text": "Sharding is easy until it is not."}
    out = D.write_options(post, "quote", "make it shorter", 2)
    ok(len(out) == 2 and out[0]["angle"] == "question", "options are capped at the count asked for")
    ok("quote post" in asked[-1]["system"] and "make it shorter" in asked[-1]["messages"][0]["content"] and "@linus_dev" in asked[-1]["messages"][0]["content"],
       "the request names the action, the post and the instruction")

    req_vault = FakeVault({**raw(now, [rec("2200000000000000009", "linus_dev", "Sharding is easy until it is not.", now, 1)]),
                           f"{D.FEED}/requests/2200000000000000009.json": json.dumps({"id": "2200000000000000009", "post": post, "action": "reply", "note": "", "count": 3}),
                           f"{D.FEED}/requests/readme.txt": "not a request"})
    ok(D.answer_requests(req_vault, now) == 1, "one request is answered")
    name = f"{D.FEED}/replies/2200000000000000009 {now:%Y-%m-%d %H%M%S}.json"
    ans = json.loads(req_vault.files[name])
    ok(len(ans["options"]) == 3 and ans["error"] is None and ans["action"] == "reply", "the answer is written next to the feed, named by post and time")
    ok(f"{D.FEED}/requests/2200000000000000009.json" not in req_vault.files and f"{D.FEED}/requests/readme.txt" in req_vault.files, "the request is removed, other files stay")
    ok(D.answer_requests(req_vault, now) == 0, "nothing left to answer")

    def broken(**kw):
        raise RuntimeError("model is down")

    D.final_message = broken
    req_vault.files[f"{D.FEED}/requests/2200000000000000010.json"] = json.dumps({"post": post})
    D.answer_requests(req_vault, now)
    bad = json.loads(req_vault.files[f"{D.FEED}/replies/2200000000000000010 {now:%Y-%m-%d %H%M%S}.json"])
    ok(bad["options"] == [] and "model is down" in bad["error"] and f"{D.FEED}/requests/2200000000000000010.json" not in req_vault.files,
       "a failed request is answered with the reason, not left waiting")
    D.final_message = real_final

    found = D.find_post(req_vault, "https://x.com/linus_dev/status/2200000000000000009?s=20")
    ok(found and found["handle"] == "linus_dev" and D.find_post(req_vault, "2200000000000000777") is None and D.find_post(req_vault, "nope") is None,
       "a logged post is found by link or id")
    ok(D.DRAFTS == 3, "three drafts per pick by default")

    # ---- drafts read as typed, questions about a post ----
    ok(D.typed("\u201cit\u2019s fine \u2014 mostly\u2026\u201d #rust #go") == "it's fine, mostly...", "long dashes, curly quotes and trailing hashtags are removed")
    ok(D.typed('he said "no" twice') == 'he said "no" twice' and D.typed("a #tag in the middle stays") == "a #tag in the middle stays", "ordinary text is left alone")
    ok("{voice}" in D.SYSTEM and "{voice}" in D.OPTIONS_SYSTEM and "em dashes" in D.VOICE, "both prompts carry the same voice rules")

    said = []

    def fake_answer(**kw):
        said.append(kw)
        if "drafts" in kw["system"]:
            return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text='{"options": [{"angle": "joke", "text": "one shard, forever"}]}')])
        return SimpleNamespace(stop_reason="end_turn", content=[SimpleNamespace(type="text", text=" Sharding splits one database into several. ")])

    D.final_message = fake_answer
    ok(D.answer_question(post, "") == "Sharding splits one database into several." and "Explain this post" in said[-1]["messages"][0]["content"],
       "a question without words asks for an explanation")
    ask_vault = FakeVault({f"{D.FEED}/requests/2200000000000000009.ask.json": json.dumps({"post": post, "question": "what is sharding?"}),
                           f"{D.FEED}/requests/2200000000000000009.json": json.dumps({"post": post, "note": "funny", "asked": [{"question": "what is sharding?", "answer": "Splitting a database."}]})})
    ok(D.answer_requests(ask_vault, now) == 2, "a question and a drafts request for the same post are both answered")
    got = json.loads(ask_vault.files[f"{D.FEED}/replies/2200000000000000009 {now:%Y-%m-%d %H%M%S} ask.json"])
    ok(got["kind"] == "ask" and got["question"] == "what is sharding?" and got["answer"].startswith("Sharding splits") and got["error"] is None,
       "the answer is stored next to the drafts, in its own file")
    drafted = next(k for k in said if "drafts" in k["system"])["messages"][0]["content"]
    ok("Splitting a database." in drafted and "funny" in drafted, "drafts are written with the tone asked for and what was already explained")
    ok(json.loads(ask_vault.files[f"{D.FEED}/replies/2200000000000000009 {now:%Y-%m-%d %H%M%S}.json"])["options"][0]["text"] == "one shard, forever", "and stored as before")
    D.final_message = real_final
    print(f"all {passed} digest checks passed")


if __name__ == "__main__":
    offline()
