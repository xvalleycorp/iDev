#!/usr/bin/env python3
"""Thử việc giữ phiên gọn: mức nén theo token của Claude Code, phần trăm của agent khác, và phiên mới nối tiếp phiên cũ. Agent giả, không tốn token.
   python3 vscode/test/compact.py bin/idev-hub"""
import atexit, hashlib, importlib.machinery, importlib.util, json, os, subprocess, sys, tempfile, threading, time
from pathlib import Path

bad, hub = 0, os.path.abspath(sys.argv[1])


def check(name, ok, more=""):
    global bad
    bad += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else more, flush=True)


class Link:
    def __init__(self, env):
        self.p = subprocess.Popen([sys.executable, hub, "bridge"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
        self.n, self.back = 0, {}
        threading.Thread(target=self.read, daemon=True).start()

    def read(self):
        for l in self.p.stdout:
            d = json.loads(l)
            if d.get("id"):
                self.back[d["id"]] = d

    def ask(self, op, **a):
        self.n += 1
        n = self.n
        self.p.stdin.write(json.dumps({"id": n, "op": op, **a}) + "\n")
        self.p.stdin.flush()
        end = time.time() + 20
        while n not in self.back:
            if time.time() > end:
                sys.exit(f"no answer to {op}")
            time.sleep(0.01)
        return self.back.pop(n)


with tempfile.TemporaryDirectory(dir="/tmp") as tmp:
    tmp = Path(tmp).resolve()
    (tmp / "p").mkdir()
    (tmp / "h").mkdir()
    log = tmp / "h/fake.log"
    env = {**os.environ, "IDEV_HOME": str(tmp / "h"), "IDEV_FAKE_ACP": os.path.abspath(Path(__file__).with_name("fake-acp.py"))}
    label = "vn.idev.hub." + hashlib.sha256(env["IDEV_HOME"].encode()).hexdigest()[:6]
    atexit.register(lambda: subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{label}"], capture_output=True))
    l = Link(env)
    see = lambda c: l.ask("open", chat=c)["ok"]
    sent = lambda who, *what: [p for w, m, p in map(json.loads, log.read_text().splitlines()) if w == who and m in what]
    window = lambda p: (((p.get("_meta") or {}).get("claudeCode") or {}).get("options") or {})
    texts = lambda who: [b["text"] for p in sent(who, "session/prompt") for b in p["prompt"]]

    def say(c, text):
        l.ask("send", chat=c, text=text, images=[])
        for _ in range(500):
            got = see(c)
            if got["chat"]["state"] == "idle" and any(e["t"] == "user" and e["text"] == text for e in got["events"]):
                return got
            time.sleep(0.02)

    new = lambda agent: l.ask("new", agent=agent, path=str(tmp / "p"), chosen={"model": "b"})["ok"]["id"]
    c = new("claude")
    got = say(c, "long 1")
    check("Claude Code opens with 200k", window(sent("claude", "session/new")[0]) == {"extraArgs": {"autocompact": "200000"}}, sent("claude", "session/new"))
    check("the ring counts against that, not the model's window", got["usage"] == {"used": 150000, "size": 200000, "max": 1000000}, got["usage"])
    check("iDev does not compact by itself then", texts("claude") == ["long 1"], texts("claude"))

    d = l.ask("autocompact", chat=c, enabled=True, threshold=85, limit=300000, scope="session")["ok"]
    check("a size for one session", (d["autocompact"]["limit"], d["autocompact"]["scope"], d["size"], d["max"], d["buffer"]) == (300000, "session", 300000, 1000000, 33000), d)
    check("nothing is reopened before it is needed", not sent("claude", "session/resume"))
    say(c, "long 2")
    back = sent("claude", "session/resume")
    check("the next turn uses the new size in the same conversation", len(back) == 1 and window(back[0]) == {"extraArgs": {"autocompact": "300000"}} and back[0]["sessionId"] == "s1", back)
    check("the chosen model stays", next(o for o in see(c)["options"] if o["id"] == "model")["currentValue"] == "b")
    say(c, "long 3")
    check("only once", len(sent("claude", "session/resume")) == 1)

    e = new("claude")
    say(e, "xin chào")
    check("another session keeps the size of the host", window(sent("claude", "session/new")[1]) == {"extraArgs": {"autocompact": "200000"}})
    l.ask("autocompact", chat=e, enabled=False, threshold=85, limit=200000, scope="host")
    say(e, "long 4")
    check("switched off means Claude Code does not either", window(sent("claude", "session/resume")[-1]) == {"settings": {"autoCompactEnabled": False}} and see(e)["usage"]["size"] == 1000000, see(e)["usage"])
    check("a session with a size of its own is left alone", see(c)["autocompact"]["limit"] == 300000 and see(c)["autocompact"]["enabled"])
    l.ask("autocompact", chat=e, enabled=True, threshold=85, limit=5, scope="host")
    check("a size Claude Code would refuse is corrected", see(e)["autocompact"]["limit"] == 100000)

    l.ask("autocompact", chat=e, enabled=False, threshold=70, scope="host")
    check("the size from Settings needs no session", l.ask("compact-size", limit=250000).get("ok") == 250000)
    check("it changes the host's size only, not on or off nor the percentage", [see(e)["autocompact"][k] for k in ("limit", "enabled", "threshold")] == [250000, False, 70], see(e)["autocompact"])
    check("and not a session with a size of its own", see(c)["autocompact"]["limit"] == 300000)
    l.ask("autocompact", chat=e, enabled=True, threshold=85, limit=150000, scope="host")
    say(e, "long 4b")
    l.ask("compact-size", limit=250000)
    say(e, "long 4c")
    check("an open session follows on its next turn", window(sent("claude", "session/resume")[-1]) == {"extraArgs": {"autocompact": "250000"}}, sent("claude", "session/resume")[-1])
    check("too small is corrected there too", l.ask("compact-size", limit=5).get("ok") == 100000)

    a = new("agy")
    got = see(a)
    check("Antigravity keeps the percentage", "limit" not in got["autocompact"] and got["autocompact"]["threshold"] == 85, got["autocompact"])
    l.ask("autocompact", chat=a, enabled=True, threshold=50, scope="session")
    say(a, "long 5")
    check("below it nothing happens", texts("agy") == ["long 5"], texts("agy"))
    check("and it gets no options meant for Claude", all("_meta" not in p for p in sent("agy", "session/new", "session/resume")))
    check("the size of the host survives a change made there", see(e)["autocompact"]["limit"] == 100000)

    # phiên mới nối tiếp
    for i in range(1, 7):
        say(e, f"câu {i}")
    n = l.ask("continue", chat=e)["ok"]
    old, got = see(e), see(n["id"])
    check("a new session with the same agent and choices", (n["agent"], got["events"][0]["t"], len(got["events"])) == ("claude", "note", 1) and "xin chào" in got["events"][0]["text"], got["events"])
    say(n["id"], "/help")
    check("a command goes out as it is", texts("claude")[-1] == "/help")
    got = say(n["id"], "làm tiếp đi")
    t = texts("claude")[-1]
    check("the first message carries the summary", t.endswith("Current request:\nlàm tiếp đi") and "began with: xin chào" in t and "User: câu 6" in t and "User: câu 3" in t and "User: câu 2" not in t and "Agent: <câu 6>" in t, t)
    check("the chat shows only what was written", [x["text"] for x in got["events"] if x["t"] == "user"] == ["/help", "làm tiếp đi"])
    say(n["id"], "rồi sao")
    check("and only once", texts("claude")[-1] == "rồi sao")
    check("the old session is untouched", see(e)["events"] == old["events"])
    check("nothing to continue in an empty one", "empty" in l.ask("continue", chat=new("claude")).get("error", ""), "")

    # ~/.claude/settings.json: chỉ đụng khi chủ chỉnh, và chỉ đúng những gì iDev ghi
    os.environ.pop("IDEV_HOME", None)
    loader = importlib.machinery.SourceFileLoader("hub", hub)
    m = importlib.util.module_from_spec(importlib.util.spec_from_loader("hub", loader))
    sys.dont_write_bytecode = True
    loader.exec_module(m)
    m.HOME, m.BASE = tmp / "home", tmp / "home/.idev"
    m.AUTOCOMPACT_FILE, f = m.BASE / "autocompact.json", m.HOME / ".claude/settings.json"
    f.parent.mkdir(parents=True)
    m.BASE.mkdir()
    own = lambda **d: f.write_text(json.dumps(d))
    own(autoCompactWindow=500000)
    check("a size already set in Claude Code counts", m.read_autocompact()["limit"] == 500000)
    own(autoCompactWindow="auto")
    check("auto means iDev's size, and it does not claim to be Claude Code's", (m.read_autocompact()["limit"], m.read_autocompact()["claudeSynced"]) == (200000, False))
    own(model="opus", env={"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "85", "X": "1"})
    m.AUTOCOMPACT_FILE.write_text('{"enabled": true, "threshold": 85}')
    check("after a choice both agree", m.write_autocompact(True, 85, 300000)["claudeSynced"])
    check("the percentage iDev once wrote goes away, the rest stays", json.loads(f.read_text()) == {"model": "opus", "env": {"X": "1"}, "autoCompactEnabled": True, "autoCompactWindow": 300000}, f.read_text())
    own(env={"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "60"})
    m.write_autocompact(True, 75)
    check("a percentage of the owner's stays, and a change for Antigravity sets no size", json.loads(f.read_text()) == {"env": {"CLAUDE_AUTOCOMPACT_PCT_OVERRIDE": "60"}, "autoCompactEnabled": True}, f.read_text())
    check("the size chosen in iDev is kept", m.read_autocompact()["limit"] == 300000 and m.read_autocompact()["threshold"] == 75)
    f.write_text("{ broken")
    m.write_autocompact(False, 75, 200000)
    check("a file iDev cannot read is not overwritten", f.read_text() == "{ broken" and m.read_autocompact()["enabled"] is False)
print("FAILED" if bad else "all good")
sys.exit(bool(bad))
