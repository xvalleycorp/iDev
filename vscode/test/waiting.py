#!/usr/bin/env python3
"""Thử hàng đợi tin nhắn của hub với hai agent giả: sửa, xoá, gửi ngay, Stop, khởi động lại. Không tốn token.
   python3 vscode/test/waiting.py bin/idev-hub"""
import atexit, hashlib, json, os, subprocess, sys, tempfile, threading, time
from pathlib import Path

bad = 0


def check(name, ok, more=""):
    global bad
    bad += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else more, flush=True)


class Link:
    def __init__(self, env):
        self.p = subprocess.Popen([sys.executable, os.path.abspath(sys.argv[1]), "bridge"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, env=env)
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


with tempfile.TemporaryDirectory(dir="/tmp") as tmp:  # đường dẫn ngắn, vì socket của macOS giới hạn 104 ký tự
    tmp = Path(tmp).resolve()
    (tmp / "p").mkdir()
    (tmp / "h").mkdir()
    env = {**os.environ, "IDEV_HOME": str(tmp / "h"), "IDEV_FAKE_ACP": os.path.abspath(Path(__file__).with_name("fake-acp.py"))}
    # Hub thử là một dịch vụ launchd mang tên riêng; gỡ nó dù bài thử dừng ở đâu.
    label = "vn.idev.hub." + hashlib.sha256(env["IDEV_HOME"].encode()).hexdigest()[:6]
    atexit.register(lambda: subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{label}"], capture_output=True))
    l = Link(env)
    see = lambda c: l.ask("open", chat=c)["ok"]
    said = lambda c: "".join(e["text"] for e in see(c)["events"] if e["t"] == "say")
    line = lambda c: [q["text"] for q in see(c)["queue"]]
    act = lambda c, what, which, **a: l.ask("queue", chat=c, act=what, key=next((q["key"] for q in see(c)["queue"] if q["text"] == which), "none"), **a)

    def rest(c):
        for _ in range(500):
            if see(c)["chat"]["state"] == "idle":
                return
            time.sleep(0.02)

    def start(agent, *texts):
        c = l.ask("new", agent=agent, path=str(tmp / "p"))["ok"]["id"]
        for t in texts:
            l.ask("send", chat=c, text=t, images=[])
        time.sleep(0.4)
        return c

    c = start("claude", "slow 1", "a", "b", "c")
    check("messages wait in order", line(c) == ["a", "b", "c"], line(c))
    act(c, "drop", "b")
    act(c, "edit", "c", text="c2")
    check("one deleted, one edited", line(c) == ["a", "c2"], line(c))
    check("an empty edit is refused", "error" in act(c, "edit", "a", text="  "))
    rest(c)
    check("the rest is sent as edited", said(c) == "<slow 1><a><c2>", said(c))
    check("a sent message cannot be edited", "already sent" in act(c, "edit", "a", text="x").get("error", ""))

    c = start("claude", "slow 1", "a", "b")
    act(c, "now", "b")
    time.sleep(0.3)
    check("Claude Code reads it without stopping", said(c) == "<slow 1>{b}" and see(c)["chat"]["state"] == "running" and line(c) == ["a"], (said(c), line(c)))
    check("and it shows in the session", [e["text"] for e in see(c)["events"] if e["t"] == "user"] == ["slow 1", "b"])
    rest(c)
    check("the queue goes on after", said(c) == "<slow 1>{b}<a>", said(c))

    c = start("agy", "slow 1", "a", "b")
    t = time.time()
    act(c, "now", "b")
    rest(c)
    check("Antigravity stops the step and starts on it", said(c) == "<slow 1><b><a>" and time.time() - t < 2, (said(c), time.time() - t))

    c = start("claude", "slow 1", "a", "b")
    key = see(c)["queue"][0]["key"]
    l.ask("queue", chat=c, act="hold", key=key)
    time.sleep(3.2)
    got = l.ask("queue", chat=c, act="edit", key=key, text="a2")
    rest(c)
    check("the queue waits for an edit in progress", said(c) == "<slow 1><a2><b>", (said(c), got))

    c = start("claude", "slow 1", "a")
    l.ask("cancel", chat=c)
    rest(c)
    time.sleep(0.3)
    check("Stop keeps the queue", line(c) == ["a"] and said(c) == "<slow 1>", (line(c), said(c)))
    l.ask("send", chat=c, text="new", images=[])
    time.sleep(0.5)
    check("the next message starts it again", said(c) == "<slow 1><new><a>", said(c))

    c = start("claude", "đoán")
    rest(c)
    time.sleep(0.3)
    check("Claude Code suggests the next message", see(c)["guess"] == "Ừ, sửa đi", see(c).get("guess"))
    l.ask("retire")
    time.sleep(1.5)
    l = Link(env)
    check("the suggestion is still there after a restart", see(c)["guess"] == "Ừ, sửa đi", see(c).get("guess"))
    l.ask("send", chat=c, text="slow khác", images=[])
    time.sleep(0.4)
    check("a new turn takes it away", see(c)["guess"] == "", see(c).get("guess"))
    rest(c)
    check("and an agent without suggestions has none", see(start("agy", "đoán"))["guess"] == "")

    c = start("claude", "slow 1", "a")
    l.ask("cancel", chat=c)
    rest(c)
    l.ask("retire")
    time.sleep(1.5)
    l = Link(env)
    check("it survives a restart of the hub", line(c) == ["a"], line(c))
    l.ask("star", chat=c, on=True)
    act(c, "now", "a")
    time.sleep(0.6)
    check("and can be sent from there", said(c).endswith("<a>") and not line(c), said(c))
    l.ask("retire")
    time.sleep(1.5)
    l = Link(env)
    check("a favorite is still one after a restart", see(c)["chat"]["star"] > 0)
    l.ask("color", keys=[f"chat:{c}", "project:/x/đặt lịch"], color="red")
    check("an unknown color is refused", "error" in l.ask("color", keys=["project:/x"], color="pink") and "error" in l.ask("color", keys=["../x"], color="red"))
    colors = lambda: json.loads((tmp / "h/colors.json").read_text())
    check("colors are kept on the host", colors() == {f"chat:{c}": "red", "project:/x/đặt lịch": "red"}, colors())
    l.ask("star", chat=c, on=False)
    check("and can be taken off", not see(c)["chat"]["star"])
    l.ask("remove", chat=c)
    check("a removed session leaves no color behind", colors() == {"project:/x/đặt lịch": "red"}, colors())
    l.ask("retire")
print("all good" if not bad else f"{bad} failed")
sys.exit(bad)
