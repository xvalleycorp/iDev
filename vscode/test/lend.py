#!/usr/bin/env python3
"""Thử cho mượn và chuyển hẳn: hai máy giả (hai thư mục HOME, ssh giả), hub thật, agent giả. Không đụng máy thật, không tốn token.
   python3 vscode/test/lend.py bin/idev"""
import atexit, hashlib, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

bad, idev = 0, os.path.abspath(sys.argv[1])
bin_ = Path(idev).parent
top = Path(tempfile.mkdtemp(dir="/tmp", prefix="lend-")).resolve()


def check(name, ok, more=""):
    global bad
    bad += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else more, flush=True)


def sh(cwd, cmd):
    p = subprocess.run(cmd, shell=True, cwd=cwd, capture_output=True, text=True)
    if p.returncode:
        sys.exit(f"{cmd}: {p.stderr}")
    return p.stdout.strip()


(top / "fake").mkdir()
# ssh giả: máy là một thư mục HOME. Mọi thứ khác (login shell, trích dẫn, stdin nhị phân) chạy như thật.
(top / "fake/ssh").write_text(f"""#!/bin/bash
while [ $# -gt 0 ]; do case "$1" in -o) shift 2;; -*) shift;; *) break;; esac; done
h=$1; shift
[ ! -e {top}/$h.down ] || {{ echo "ssh: connect to host $h: timed out" >&2; exit 255; }}
cd {top}/$h; export HOME={top}/$h IDEV_HOME={top}/$h/.idev SHELL=/bin/bash; case "$*" in *idev_lend*) echo "Welcome to $h";; esac; exec sh -c "$*"
""")
(top / "fake/ssh").chmod(0o755)
(top / "hosts.conf").write_text("one 10.255.255.1 x %s/one/Labs One\ntwo 10.255.255.2 x %s/two/Labs Two\n" % (top, top))
(top / "projects.conf").write_text("")
env = {**os.environ, "PATH": f"{top}/fake:{os.environ['PATH']}", "IDEV_CONF": str(top / "hosts.conf"), "IDEV_BOOK": str(top / "projects.conf"), "IDEV_CACHE": str(top / "cache"),
       "IDEV_FAKE_ACP": os.path.abspath(Path(__file__).with_name("fake-acp.py")), "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}
os.environ.update({k: v for k, v in env.items() if k.startswith("GIT_")})
env.pop("IDEV_IN_TASK", None)
# Thùng rác giả: của thật là của người đang ngồi máy, dù HOME là gì.
(top / "fake/trash").write_text('#!/bin/sh\nmkdir -p "$HOME/.Trash" && mv "$1" "$HOME/.Trash/"\n')
(top / "fake/trash").chmod(0o755)
env["IDEV_TRASH"] = str(top / "fake/trash")
homes = {h: top / h for h in ("one", "two")}


def over():
    for h in homes.values():
        label = "vn.idev.hub." + hashlib.sha256(str(h / ".idev").encode()).hexdigest()[:6]
        subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{label}"], capture_output=True) if sys.platform == "darwin" else subprocess.run(["pkill", "-F", str(h / ".idev/hub.pid")], capture_output=True)
    shutil.rmtree(top, ignore_errors=True)


atexit.register(over)
for n, h in homes.items():
    (h / ".idev").mkdir(parents=True)
    (h / "Labs").mkdir()
    (h / ".idev/bin").symlink_to(bin_)
    (h / ".idev/host").write_text(n + "\n")


def run(*a, **kw):
    p = subprocess.run([idev, *a], env={**env, **kw}, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    return p.returncode, p.stdout, p.stderr


def hub(h, op, **a):
    p = subprocess.run([sys.executable, str(bin_ / "idev-hub"), "ask"], env={**env, "HOME": str(homes[h]), "IDEV_HOME": str(homes[h] / ".idev")}, input=json.dumps({"op": op, **a}), capture_output=True, text=True)
    return json.loads(p.stdout) if p.returncode == 0 else p.stderr.strip()


def say(h, c, text):
    hub(h, "send", chat=c, text=text, images=[], key=str(time.time()))
    for _ in range(100):
        got = hub(h, "open", chat=c)
        if got["chat"]["state"] == "idle" and any(e["t"] == "user" and e["text"] == text for e in got["events"]):
            return got
        time.sleep(0.05)
    sys.exit("no answer")


def chats(h):
    return sorted(c["id"] for c in json.loads(subprocess.run([sys.executable, "-c", f"""
import socket,json
s=socket.socket(socket.AF_UNIX); s.connect({str(homes[h] / '.idev/hub.sock')!r}); f=s.makefile(); f.readline(); print(json.dumps(json.loads(f.readline())["chats"]))"""], capture_output=True, text=True).stdout))


def files(d):
    got = {}
    for f in sorted(d.rglob("*")):
        r = str(f.relative_to(d))
        if not r.startswith((".git/worktrees", ".git/index")) and not f.is_dir():
            got[r] = os.readlink(f) if f.is_symlink() else f.read_bytes()
    return got


book = lambda: (top / "projects.conf").read_text()
coded = lambda p: re.sub(r"[^A-Za-z0-9]", "-", str(p))
home = homes["one"] / "Labs/shop"
home.mkdir()
sh(home, "git init -qb main; echo a > a; echo keep > keep; mkdir -p src 'thư mục'; echo x > src/x; chmod +x src/x; echo y > 'thư mục/tệp'; ln -s src/x link; mkdir empty; echo .env > .gitignore; git add .; git commit -qm 1; echo SECRET=1 > .env; mkdir -p node_modules/big; echo n > node_modules/big/n; echo b > b; git add b; git stash -q; echo open >> a")
code, out, err = run("project", "-H", "one", "attach", str(home), "shop")
check("attach", code == 0, err)
run("project", "-H", "one", "group", "Shops", "shop")

# Hai cuộc trò chuyện; lịch sử Claude Code của cuộc đầu; một task có worktree.
c = hub("one", "new", agent="claude", path=str(home))["id"]
say("one", c, f"look at {home}/a and {home}x")
g = hub("one", "new", agent="agy", path=str(home))["id"]
say("one", g, "hello")
quiet = hub("one", "new", agent="agy", path=str(home))["id"]
say("one", quiet, "quiet")
sid = "11111111-2222-3333-4444-555555555555"
for f in (homes["one"] / ".idev/chats" / f"{c}.json",):
    hub("one", "retire")
    time.sleep(1)
    r = json.loads(f.read_text())
    f.write_text(json.dumps({**r, "session": sid}))
log = homes["one"] / ".claude/projects" / coded(home) / f"{sid}.jsonl"
log.parent.mkdir(parents=True)
L = lambda **d: json.dumps(d, ensure_ascii=False, separators=(",", ":")) + "\n"
old = (L(type="user", uuid="u1", cwd=str(home), message={"content": f"Đọc {home}/a\u2028và {home}-2"})
       + L(type="assistant", uuid="a1", cwd=str(home), message={"content": [{"type": "thinking", "thinking": f"in {home}", "signature": "sig"}, {"type": "text", "text": f"half \ud83d {home}"}]}).replace("\ud83d", "\\ud83d")
       + '{"type": "user",  "uuid":"u2","note":"odd spacing"}\n' + L(type="api-request-shape", uuid="q", hash="h", text=str(home)))
log.write_bytes(old.encode())
(log.parent / "other-session-id.jsonl").write_text(L(type="user", uuid="z", cwd=str(home)))
(log.parent / "memory").mkdir()
(log.parent / "memory/MEMORY.md").write_text("one\n")
work = homes["one"] / ".idev/work/shop/0101-aaaa"
sh(home, f"git worktree add -qb idev/0101-aaaa {work}; cd {work}; echo t > t; git add t; git commit -qm task")
td = homes["one"] / ".idev/tasks/shop/0101-aaaa"
td.mkdir(parents=True)
(td / "task.json").write_text(json.dumps({"id": "0101-aaaa", "project": "shop", "root": str(home), "cwd": str(work), "branch": "idev/0101-aaaa", "state": "done", "started": 1, "updated": 1, "kind": "task", "title": "t", "agent": "claude", "talk": "task-talk-1"}))
(homes["one"] / ".idev/models.json").write_text(json.dumps({str(home): {"on": True}, "/else": {"x": 1}}))
was = files(home)
before = {n: p for n, p in ((n, files(homes["two"])) for n in ["two"])}

check("an unknown project", "not in the list" in run("lend", "nope", "two")[2])
check("to its own host", "already lives" in run("lend", "shop", "one")[2])
check("a task may not", "may not" in run("lend", "shop", "two", IDEV_IN_TASK="1")[2])
hub("one", "send", chat=g, text="slow", images=[], key="s")
code, _, err = run("lend", "shop", "two")
check("not while a session runs, and everything stays as it was", code and "is running" in err and "# away" not in book() and not (homes["two"] / ".idev/guest/shop").exists() and not (homes["one"] / ".idev/lent/shop.json").exists(), err)
while hub("one", "open", chat=g)["chat"]["state"] != "idle":
    time.sleep(0.1)
(work / "dirty").write_text("x")
check("not with loose changes in a task", "not committed" in run("lend", "shop", "two")[2])
(work / "dirty").unlink()

code, out, err = run("lend", "shop", "two")
guest = homes["two"] / ".idev/guest/shop/shop"
check("lend", code == 0, (out, err))
there = files(guest)
strip = lambda d: {k: v for k, v in d.items() if not k.startswith("node_modules")}
check("the same files, with .env, links, modes and empty folders, without node_modules", there == strip(was) and os.access(guest / "src/x", os.X_OK) and (guest / "empty").is_dir(), set(there) ^ set(was))
check("home is untouched", files(home) == was)
same = "git status --porcelain | grep -v node_modules; git stash list; git log --oneline --all"
check("git agrees", sh(guest, same) == sh(home, same), (sh(guest, same), sh(home, same)))
check("commands go there by themselves", run("where", "shop")[1].strip() == f"two:{guest}" and run("run", "shop", "--", "pwd")[1].strip().endswith(str(guest)), run("where", "shop"))
check("-H home is refused", "working on two" in run("run", "-H", "one", "shop", "--", "pwd")[2])
check("the group stays under home", "# group@one: Shops = shop" in book(), book())
run("project", "-H", "one", "group", "Shops", "shop")
check("and survives a change to it", "# group@one: Shops = shop" in book() and "# away: shop one" in book(), book())
for a in (("detach", "shop"), ("rename", "shop", "x"), ("remove", "shop", "--yes")):
    check(f"no {a[0]} while lent", run("project", *a)[0] != 0 and "shop" in book() and home.exists())
check("not lent twice", "already working on two" in run("lend", "shop", "two")[2])
check("the list on both hosts", all((h / ".idev/projects.conf").read_text() == book() for h in homes.values()))
check("sessions show there and not at home", chats("two") == sorted([c, g, quiet]) and chats("one") == [], (chats("two"), chats("one")))
check("home takes no message", "working on two" in str(hub("one", "send", chat=c, text="x", images=[])))
check("home takes no agent work", "working on two" in subprocess.run([sys.executable, str(bin_ / "idev-agent"), "tasks", str(home)], env={**env, "HOME": str(homes["one"])}, capture_output=True, text=True).stderr)
far = homes["two"] / ".claude/projects" / coded(guest)
now = (far / f"{sid}.jsonl").read_bytes().decode().split("\n")
check("the history speaks of the new folder", json.loads(now[0])["cwd"] == str(guest) and json.loads(now[0])["message"]["content"] == f"Đọc {guest}/a\u2028và {home}-2", now[0])
check("signed thinking is not touched", json.loads(now[1])["message"]["content"][0]["thinking"] == f"in {home}" and json.loads(now[1])["message"]["content"][1]["text"] == f"half \ud83d {guest}", now[1])
check("other lines are the same bytes", now[2:4] == old.split("\n")[2:4])
check("sessions iDev does not know stay", not (far / "other-session-id.jsonl").exists() and (far / "memory/MEMORY.md").read_text() == "one\n")
w2 = homes["two"] / ".idev/work/shop/0101-aaaa"
t = json.loads((homes["two"] / ".idev/tasks/shop/0101-aaaa/task.json").read_text())
check("the task has its worktree there", (w2 / "t").exists() and (t["root"], t["cwd"]) == (str(guest), str(w2)), t)
check("its models too", json.loads((homes["two"] / ".idev/models.json").read_text()) == {str(guest): {"on": True}})
st = json.loads(run("status", "--json")[1])
of = {h["name"]: [p for p in h["info"]["projects"]] for h in st}
check("status knows where it belongs", of["one"] == [] and of["two"][0]["home"] == "one" and [len(h["info"]["tasks"]) for h in st] == [0, 1], of)

# Làm việc ở máy mượn.
sh(guest, "echo new > new; rm keep; git mv src/x src/y; git add -A; git commit -qm 2; git branch side; mkdir node_modules; echo g > node_modules/g; echo more >> a; echo S=2 > .env; rmdir empty; rm link; mkdir link; echo d > link/d")
sh(w2, "echo t2 > t; git commit -qam task2")
(far / f"{sid}.jsonl").open("ab").write(L(type="user", uuid="u3", cwd=str(guest), message={"content": f"at {guest}/a"}).encode())
(far / "new-session-id.jsonl").write_text(L(type="user", uuid="n", cwd=str(guest)))
(far / "memory/MEMORY.md").write_text("two\n")
say("two", g, "more there")
n2 = hub("two", "new", agent="claude", path=str(guest))["id"]
hub("two", "send", chat=g, text="slow", images=[], key="s2")
check("not back while a session runs", "is running" in run("back", "shop")[2] and "# away" in book())
while hub("two", "open", chat=g)["chat"]["state"] != "idle":
    time.sleep(0.1)
check("and the guest goes on working", "more again" in str(say("two", g, "more again")["events"]))

code, out, err = run("back", "shop", "--keep")
check("--keep brings the files and stays", code == 0 and (home / "new").exists() and "# away" in book() and guest.exists() and chats("one") == [], (out, err))
sh(guest, "echo newer > new; git commit -qam 3")
(home / "a").write_text("changed at home\n")
(home / "only-home").write_text("h\n")
sh(guest, "echo and there >> a")
code, out, err = run("back", "shop")
check("a file changed on both sides stops it, with nothing lost", code and "  a\n" in err and (home / "a").read_text() == "changed at home\n" and guest.exists() and "# away" in book(), err)
check("the guest works again after that", isinstance(hub("two", "open", chat=g), dict))
stuck = subprocess.Popen(["sleep", "300"], cwd=guest)
want = files(guest)
(homes["two"] / ".claude/history.jsonl").write_text(L(display="hi", project=str(guest)) + L(display="other", project="/x"))
code, out, err = run("back", "shop", "--force")
check("back", code == 0 and "Checksums match" in out and "Nothing of shop is left" in out, (out, err))
check("what ran there was stopped", stuck.wait(5) != 0 and "sleep" in err, err)
got = files(home)
check("home has exactly the work, its own new file, and its node_modules", {k: v for k, v in got.items() if k != "only-home" and not k.startswith(("node_modules", ".git/refs/idev", ".git/objects"))} == {k: v for k, v in want.items() if not k.startswith(("node_modules", ".git/objects"))} and "node_modules/big/n" in got and "only-home" in got and "node_modules/g" not in got and not (home / "empty").exists(), set(got) ^ set(want))
check("git is sound", not sh(home, "git fsck --no-dangling 2>&1 | grep -v '^notice' || true") and sh(home, "git log -1 --format=%s") == "3")
check("the version from home was put aside", (homes["one"] / ".idev/lent/shop.kept/a").read_text() == "changed at home\n")
check("the list is as before", re.search(rf"^shop\s+one\s+{home}$", book(), re.M) and "# away" not in book() and "# clean" not in book() and "# group@one: Shops = shop" in book(), book())
check("sessions are home", chats("one") == sorted([c, g, quiet, n2]) and chats("two") == [], (chats("one"), chats("two")))
lines = log.read_bytes().decode()
check("the old history kept every byte, new lines follow", lines.startswith(old) and json.loads(lines[len(old):])["message"]["content"] == f"at {home}/a", lines[len(old):])
check("sessions started there came too", (log.parent / "new-session-id.jsonl").exists() and (log.parent / "other-session-id.jsonl").exists() and (log.parent / "memory/MEMORY.md").read_text() == "two\n")
r = lambda i: json.loads((homes["one"] / f".idev/chats/{i}.json").read_text())
check("Antigravity starts anew with a summary where it went on, and not where it did not", (r(g)["session"], r(g)["handoff"]) == ("", True) and r(quiet)["session"] and not r(quiet).get("handoff") and r(c)["session"] == sid, (r(g), r(quiet)))
check("the task is home with its new commit", (work / "t").read_text() == "t2\n" and not sh(work, "git status --porcelain") and json.loads((td / "task.json").read_text())["cwd"] == str(work))
check("models are home, others untouched", json.loads((homes["one"] / ".idev/models.json").read_text()) == {"/else": {"x": 1}, str(home): {"on": True}})
left = [str(f.relative_to(homes["two"])) for f in homes["two"].rglob("*") if "shop" in str(f.relative_to(homes["two"])) or f.is_file() and not {"bin", "com.apple.python", "arg0-macos", "arg0"} & set(f.parts) and "shop" in f.read_bytes().decode(errors="replace")]
check("the other host kept nothing", set(left) <= {".idev/projects.conf", ".idev/hub.log", ".idev/fake.log"}, left)
check("another project's typed history there stays", "other" in (homes["two"] / ".claude/history.jsonl").read_text())
check("home takes messages again", "welcome back" in str(say("one", g, "welcome back")["events"]))
check("nothing to bring back", "is not lent" in run("back", "shop")[2])

# Mất nối lúc dọn, rồi mất hẳn máy mượn.
code, out, err = run("lend", "shop", "two")
check("lend again", code == 0, (out, err))
sh(guest, "echo z > z")
real = (top / "fake/ssh").read_text()
(top / "fake/ssh").write_text(real.replace("h=$1; shift\n", 'h=$1; shift\ncase "$*" in *wipe*) echo down >&2; exit 255;; esac\n'))
code, out, err = run("back", "shop")
check("home is complete even if cleaning up fails, and the list remembers it", code and "not cleaned up" in err and (home / "z").exists() and "# clean: shop two" in book() and guest.exists(), (out, err))
(top / "fake/ssh").write_text(real)
code, out, err = run("back", "shop")
check("back again finishes it", code == 0 and not guest.parent.exists() and "# clean" not in book() and (home / "z").exists(), (out, err))
run("lend", "shop", "two")
(top / "two.down").touch()
check("a lost host: back says so and changes nothing", run("back", "shop")[0] and "# away" in book())
code, out, err = run("back", "shop", "--abandon")
check("--abandon works at home again", code == 0 and "# away" not in book() and run("where", "shop")[1].strip() == f"one:{home}" and c in chats("one"), (out, err))
(top / "two.down").unlink()
check("and never deletes what is there", guest.exists() and "never came back" in run("lend", "shop", "two")[2] and guest.exists())
check("home still works after that refusal", isinstance(hub("one", "open", chat=c), dict))

# Chuyển hẳn.
cafe = homes["one"] / "Labs/cafe"
cafe.mkdir()
cafe.chmod(0o755)
sh(cafe, "git init -qb main; echo a > a; echo .env > .gitignore; git add .; git commit -qm 1; git branch side; echo S=1 > .env; mkdir node_modules; echo n > node_modules/n; echo open >> a; mkdir empty")
run("project", "-H", "one", "attach", str(cafe), "cafe")
run("project", "-H", "one", "group", "Shops", "cafe")
m = hub("one", "new", agent="claude", path=str(cafe))["id"]
say("one", m, "remember")
hub("one", "color", keys=[f"project:{cafe}", f"chat:{m}", f"project:{home}"], color="blue")
clog = homes["one"] / ".claude/projects" / coded(cafe) / "cafe-session-1.jsonl"
clog.parent.mkdir(parents=True)
clog.write_text(L(type="user", uuid="c1", cwd=str(cafe), message={"content": f"in {cafe}/a"}))
cw = homes["one"] / ".idev/work/cafe/0102-bbbb"
sh(cafe, f"git worktree add -qb idev/0102-bbbb {cw}; cd {cw}; echo t > t; git add t; git commit -qm task")
ct = homes["one"] / ".idev/tasks/cafe/0102-bbbb"
ct.mkdir(parents=True)
(ct / "task.json").write_text(json.dumps({"id": "0102-bbbb", "project": "cafe", "root": str(cafe), "cwd": str(cw), "branch": "idev/0102-bbbb", "state": "done", "started": 1, "updated": 1, "kind": "task", "title": "t", "agent": "claude"}))
new = homes["two"] / "Labs/cafe"
# Ở máy mới từng có một dự án cùng chỗ: lịch sử cũ của nó phải còn, kể cả khi chuyển không thành.
past = homes["two"] / ".claude/projects" / coded(new) / "from-long-ago.jsonl"
past.parent.mkdir(parents=True)
past.write_text(L(type="user", uuid="p", cwd=str(new)))
was, listed = files(cafe), book()


def untouched(name, got, want):
    check(name, got[0] and want in got[2] and files(cafe) == was and re.sub("# rev.*", "", book()) == re.sub("# rev.*", "", listed) and not new.exists() and past.exists() and len(list(past.parent.iterdir())) == 1
          and not (homes["two"] / ".idev/tasks/cafe/0102-bbbb").exists() and m in chats("one") and m not in chats("two") and not list((homes["one"] / ".idev/lent").glob("cafe*")) and not list((homes["two"] / ".idev/lent").glob("cafe*")), got)


untouched("move: a task may not", run("move", "cafe", "two", IDEV_IN_TASK="1"), "may not")
untouched("move: not to its own host", run("move", "cafe", "one"), "already lives")
untouched("move: a folder needs its whole path", run("move", "cafe", "two", "x/y"), "whole path")
(homes["two"] / "Labs/taken").mkdir()
untouched("move: nothing is overwritten", run("move", "cafe", "two", str(homes["two"] / "Labs/taken")), "already exists")
sh(cafe, f"git worktree add -qb extra {top}/one/Labs/cafe-extra")
was = files(cafe)
untouched("move: other worktrees are named", run("move", "cafe", "two"), "cafe-extra")
sh(cafe, f"git worktree remove {top}/one/Labs/cafe-extra")
was = files(cafe)
stand = subprocess.Popen(["sleep", "300"], cwd=cafe)
untouched("move: not while a program works in it", run("move", "cafe", "two"), "sleep")
stand.kill(); stand.wait()
import plistlib
agent = homes["one"] / "Library/LaunchAgents/my.cafe.plist"
agent.parent.mkdir(parents=True)
agent.write_bytes(plistlib.dumps({"Label": "my.cafe", "ProgramArguments": ["/bin/sh", f"{cafe}-2/run"]}))
later = homes["one"] / "Library/LaunchAgents/my.other.plist"
later.write_bytes(plistlib.dumps({"Label": "my.other", "WorkingDirectory": str(cafe)}))
got = run("move", "cafe", "two")
untouched("move: nor while the computer starts something from it", got, "my.other, started by")
check("a folder with a similar name is not it", "my.cafe" not in got[2])
later.unlink()
hub("one", "send", chat=m, text="slow", images=[], key="m")
untouched("move: not while a session runs", run("move", "cafe", "two"), "is running")
while hub("one", "open", chat=m)["chat"]["state"] != "idle":
    time.sleep(0.1)
# Đứt đúng lúc mọi thứ đã sang tới nơi mà danh bạ chưa đổi.
(top / "fake/ssh").write_text(real.replace("h=$1; shift\n", 'h=$1; shift\ncase "$*" in *coming*landed*) echo down >&2; exit 255;; esac\n'))
untouched("move: cut off at the last moment, all is as before", run("move", "cafe", "two"), "down")
(top / "fake/ssh").write_text(real)
check("and the session still answers at home", "still here" in str(say("one", m, "still here")["events"]))
was = files(cafe)

(top / "fake/ssh").write_text(real.replace("h=$1; shift\n", 'h=$1; shift\ncase "$*" in *wipe*) echo down >&2; exit 255;; esac\n'))
code, out, err = run("move", "cafe", "two")
check("move: cleaning up can fail, the project has moved all the same", code and "now lives on two" in out and "not cleaned up" in err and "# clean: cafe one" in book() and run("where", "cafe")[1].strip() == f"two:{new}" and cafe.exists(), (out, err))
check("the old copy takes no work", m in chats("two") and m not in chats("one") and "working on two" in str(hub("one", "new", agent="claude", path=str(cafe))), (chats("one"), chats("two")))
(top / "fake/ssh").write_text(real)
code, out, err = run("back", "cafe")
check("doing it again finishes it", code == 0 and "the Trash" in out and not cafe.exists() and "# clean" not in book(), (out, err))
check("the same files there, without node_modules", files(new) == strip(was) and (new / "empty").is_dir() and new.stat().st_mode & 0o777 == 0o755, ([k for k in {**files(new), **strip(was)} if files(new).get(k) != strip(was).get(k)], (new / "empty").is_dir(), oct(new.stat().st_mode)))
check("git is sound there", not sh(new, "git fsck --no-dangling 2>&1 | grep -v '^notice' || true") and "side" in sh(new, "git branch") and sh(new, "git status --porcelain") .split("\n")[0].strip() == "M a", sh(new, "git status --porcelain"))
check("its group stays behind, with the others in it", "# group@one: Shops = shop" in book(), book())
bag = homes["one"] / ".Trash"
check("the old folder is in the Trash, whole", files(bag / "cafe") == was)
check("so are its sessions and tasks", {f.name for f in (bag / "cafe sessions").rglob("*")} >= {"cafe-session-1.jsonl", f"{m}.json", "0102-bbbb"} and not clog.exists() and not ct.exists() and not cw.exists())
check("the history went along and speaks of the new folder", json.loads((past.parent / "cafe-session-1.jsonl").read_text())["message"]["content"] == f"in {new}/a" and past.exists())
check("the session goes on there", "hello there" in str(say("two", m, "hello there")["events"]) and "remember" in str(hub("two", "open", chat=m)["events"]))
check("the task has its worktree there", (homes["two"] / ".idev/work/cafe/0102-bbbb/t").exists())
tint = lambda h: json.loads((homes[h] / ".idev/colors.json").read_text())
check("colors went along", tint("two") == {f"project:{new}": "blue", f"chat:{m}": "blue"} and tint("one") == {f"project:{home}": "blue"}, (tint("one"), tint("two")))
check("no marks left", not [f for h in homes.values() for f in (h / ".idev/lent").glob("cafe*")])
probe = "import sys; sys.path.insert(0, 'bin'); import idev_lend as l\ndef old(act, root, **more): raise l.Wrong(sys.argv[1])\nl.hub = old; l.fade(l.Path('/x'))"
tried = [subprocess.run([sys.executable, "-c", probe, w], cwd=Path(__file__).resolve().parents[2], capture_output=True).returncode for w in ("unknown request fade", "down")]
check("a hub from before this version does not stop the cleanup, other trouble does", tried[0] == 0 and tried[1] != 0, tried)
other = homes["one"] / "Labs/thư mục/cafe mới"
code, out, err = run("move", "cafe", "one", str(other))
check("move: back again, to a folder of another name", code == 0 and "a" in files(other) and not new.exists() and run("where", "cafe")[1].strip() == f"one:{other}" and run("run", "cafe", "--", "pwd")[1].strip().endswith("cafe mới"), (out, err))
check("with its sessions", "round trip" in str(say("one", m, "round trip")["events"]) and m not in chats("two"))
code, out, err = run("lend", "cafe", "two")
check("a lent project cannot be moved", code == 0 and "Bring it back first" in run("move", "cafe", "two")[2], (out, err))

print("FAILED" if bad else "all good")
sys.exit(bool(bad))
