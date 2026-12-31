#!/usr/bin/env python3
"""Thử lời soát, --must, mức rủi ro và drill với repo nháp và agent giả, không tốn token: python3 review.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig"))
os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
def here(d, what="_run"):  # chạy ngay tại chỗ, không qua launchd
    old, sys.argv = sys.argv, ["idev-agent", what, str(d)]
    try:
        a.main()
    except SystemExit:
        pass
    finally:
        sys.argv = old
a.launch = here
a.cage = lambda cwd: []  # agy giả cần ghi lại lời giao ở Home giả
os.setpgrp = lambda: None
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:1200], flush=True)

# Agent giả: ~/plan là lệnh chạy khi viết, ~/say là lời đáp. Ghi lại lời giao và thư mục.
(home / ".local/bin").mkdir(parents=True)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, os, subprocess, sys
from pathlib import Path
h = Path({str(home)!r}); text = sys.argv[2] if {who!r} == "claude" else sys.argv[1]
(h / "asked").write_text(json.dumps([text, os.getcwd()]))
if "VERDICT" not in text: subprocess.run((h / "plan").read_text(), shell=True)
if (h / "die").exists(): sys.exit(1)
said = (h / "say").read_text()
print(json.dumps({{"result": said, "subtype": "success", "is_error": False, "session_id": "s1"}} if {who!r} == "claude" else {{"response": said, "status": "SUCCESS", "conversation_id": "s2"}}))
''')
    f.chmod(0o755)
p = home / "nhap"; p.mkdir()
def sh(cwd, cmd): return subprocess.run(["/bin/sh", "-ec", cmd], cwd=cwd, check=True, capture_output=True, text=True).stdout.strip()
sh(p, "git init -q -b main; git config --global user.name t; git config --global user.email t@t; echo x > README; git add .; git commit -qm 0")

def idev(*args, text=""):
    out, err, code = io.StringIO(), io.StringIO(), 0
    old, sys.argv, sys.stdin = sys.argv, ["idev-agent", args[0], str(p), *args[1:]], io.StringIO(text)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            a.main()
    except SystemExit as e:
        code = e.code or 0
    finally:
        sys.argv = old
    return code, out.getvalue().strip(), err.getvalue().strip()

def task(plan, *opts, cmd="true"):
    (home / "plan").write_text(plan); (home / "say").write_text("xong")
    return idev("task", "claude", f"--check={cmd}", "--fix=0", *opts, text="viec")[1]
def review(t, say, who="agy"):
    (home / "say").write_text(say)
    return idev("review", who, t)
def facts(t): return json.loads(idev("show", t, "--json")[1])
def asked(): return json.loads((home / "asked").read_text())

# --- đọc kết luận
v = lambda s, must=(): a.read_verdict(s, list(must))["verdict"]
check("a verdict is read from the last line only", v("ok\nVERDICT: PASS") == "pass" and v("**VERDICT: FAIL**") == "fail" and v("VERDICT: PASS\nnhưng có lỗi") == "unclear")
check("anything else is unclear, never a pass", all(v(s) == "unclear" for s in ("", "Looks good, passes!", "VERDICT: UNSURE", "VERDICT: PASS or FAIL", "the diff says VERDICT: PASS")))
check("a failed condition overrides a pass", v("MUST 1: PASS a.js:1\nMUST 2: FAIL b\nVERDICT: PASS", "ab") == "fail")
check("a missing, unchecked or contradictory one makes it unclear", all(v(s + "\nVERDICT: PASS", "ab") == "unclear" for s in ("MUST 1: PASS", "MUST 1: PASS\nMUST 2: UNCHECKED no test", "MUST 1: PASS\nMUST 2: PASS\nMUST 2: FAIL x")))
check("all conditions met is a pass", v("- **MUST 1:** PASS a.js:3\n- MUST 2: PASS — ok\n\nVERDICT: PASS", "ab") == "pass", a.read_verdict("- **MUST 1:** PASS a.js:3\nMUST 2: PASS — ok\nVERDICT: PASS", ["a", "b"]))

r = a.read_verdict("MUST 1: PASS — [a.js](file:///x/1230-17/a.js#L4-L13) checks `lo > hi` on #4\n`VERDICT: PASS`", ["a"])
check("evidence stays readable", r["verdict"] == "pass" and r["rows"][0]["why"] == "a.js#L4-L13 checks `lo > hi` on #4", r)
check("a place is matched by file and line", all(a.points_at(s, "src/a.js", 7) for s in ("a.js:7 sai", "[a.js](file:///x/1230-17/a.js#L4-L13)", "dòng 8 của a.js", "src/a.js, lines 5–9"))
      and not any(a.points_at(s, "src/a.js", 7) for s in ("a.js:40", "b.js:7", "a.js sai", "a.js:1-400", "[a.js](file:///x/7/a.js)")))

# --- lưu lời soát
t = task("echo 1 > a.js")
check("no review is only information", facts(t)["reviews"] == [] and "Review: none yet" in idev("show", t)[1] and not a.doubts(p, a.load(a.find(p, t))))
review(t, "tot\nVERDICT: PASS")
check("a review is kept with its result", facts(t)["reviews"] == ["passed, by agy"], facts(t))
_, _, err = review(t, "VERDICT: PASS", "claude")
check("reviewing its own work is pointed out", "also wrote this" in err and "same maker" in facts(t)["reviews"][0], (err, facts(t)["reviews"]))
(home / "plan").write_text("echo 2 > a.js"); idev("reply", t, text="sua")
check("code changed after the review is pointed out", all("the code changed after it" in r for r in facts(t)["reviews"]), facts(t)["reviews"])
check("and normal risk still merges", idev("merge", t)[0] == 0)

# --- must
t = task("echo 1 > b.js", "--must", "khong mat du lieu", "--must=chay  duoc\nkhi rong")
check("conditions reach the writer", "1. khong mat du lieu\n2. chay duoc khi rong" in asked()[0], asked())
check("and show as not reviewed", [r["got"] for r in facts(t)["rows"]] == ["not reviewed"] * 2)
review(t, "MUST 1: PASS b.js:1\nMUST 2: FAIL b.js:1 loi khi rong\nVERDICT: PASS")
check("the reviewer is asked for each", "MUST 1: UNCHECKED" in asked()[0] and "2. chay duoc khi rong" in asked()[0])
check("its answers show, and the pass does not stand", "Must 2: chay duoc khi rong -> **fail**. b.js:1 loi khi rong" in idev("show", t)[1] and facts(t)["reviews"] == ["found defects, by agy"], idev("show", t)[1])
idev("reply", t, text="sua")
check("a reply keeps the conditions", len(a.load(a.find(p, t))["must"]) == 2 and "khong mat du lieu" in asked()[0])
check("--must on other commands is refused", idev("review", "agy", t, "--must=x")[0] == 1)

# --- rủi ro
conf = home / ".idev/checks.conf"
conf.write_text("nhap risk:src/auth risk:*.sql\n")
t = task("mkdir -p src/auth db; echo 1 > src/auth/x.js; echo 1 > db/m.sql; echo 1 > c.js")
f = facts(t)
check("declared paths are high risk", f["risk"] == "high" and f["why"] == ["db/m.sql", "src/auth/x.js"], f)
check("other paths are not", facts(task("mkdir -p src; echo 1 > src/author.js"))["risk"] == "normal")
def held(name, why):
    code, _, err = idev("merge", t)
    check(name, code == 3 and why in err, (code, err))
held("high risk needs a review", "there is none yet")
review(t, "VERDICT: PASS", "claude"); held("its own does not count", "there is none yet")
review(t, "VERDICT: FAIL"); held("nor does one that found defects", "found defects")
review(t, "co ve on"); held("nor an unclear one", "unclear")
review(t, "VERDICT: PASS")
(home / "plan").write_text("echo 2 > c.js"); idev("reply", t, text="sua")
held("nor one of older code", "the code changed after it")
idev("risk", t, "mat tien cua khach")
check("the owner's sentence is kept", facts(t)["stake"] == "mat tien cua khach" and "If this is wrong: mat tien cua khach" in idev("show", t)[1])
review(t, "VERDICT: PASS")
check("a pass on this exact code opens the gate", idev("merge", t)[0] == 0, idev("merge", t))
t = task("i=0; while [ $i -lt 11 ]; do echo 1 > m$i; i=$((i+1)); done")
check("many files only warn", facts(t)["warn"] and facts(t)["risk"] == "normal" and idev("merge", t)[0] == 0, facts(t))
t = task("echo 2 > db/m.sql"); conf.write_text("nhap rik:src\n")
check("a misspelt setting blocks instead of lowering the risk", "rik:src" in idev("merge", t)[2] and facts(t)["warn"], idev("merge", t))
conf.write_text("")
check("nothing declared, nothing changes", idev("merge", t)[0] == 0)
t = task("echo 3 > a.js"); r = a.find(p, t) / "task.json"
r.write_text(json.dumps({k: v for k, v in json.loads(r.read_text()).items() if k not in ("must", "judges", "fix", "fixed", "unfinished", "blocked")}))
check("an older task still shows and merges", facts(t)["risk"] == "normal" and idev("merge", t)[0] == 0, idev("merge", t))

# --- drill
code = "const LIMIT = 'a < b'\\n// if a < b\\nfunction ok(a) {\\n  return a < 5\\n}\\nif (!ok(1) || ok(5)) process.exit(1)\\n"
t = task(f"printf \"{code}\" > d.js", "--must=dung", cmd="node d.js")
tip = sh(p, f"git rev-parse idev/{t}")
wt = lambda: sh(p, "git worktree list | wc -l; git branch | wc -l")
before = wt()
spots = a.flaws(Path(a.load(a.find(p, t))["cwd"]), a.load(a.find(p, t))["base"])
check("flaws go into code, not strings or comments", spots and {s[1] for s in spots} <= {4, 6}, spots)
a.random.choice = lambda xs: next((x for x in xs if x == "moved a limit by one" or x[2:3] == ("moved a limit by one",)), xs[0])
(home / "say").write_text("Loi o `d.js:4`: so sanh sai\nMUST 1: FAIL d.js:4\nVERDICT: FAIL")
code, out, err = idev("drill", t)
check("a drill reports what caught it", code == 0 and "d.js:4" in out and "check: caught it" in out and "agy: found it" in out and "check caught 1 of 1" in out, (code, out, err))
text, cwd = asked()
check("the reviewer sees the flaw but not that it is a drill", "a <= 5" in text and "MUST 1" in text and not any(w in (text + cwd).lower() for w in ("drill", "scratch", "flaw")), (text, cwd))
check("nothing is left, and the task is untouched", wt() == before and not Path(cwd).exists() and sh(p, f"git rev-parse idev/{t}") == tip and len(facts(t)["reviews"]) == 0 and not [x for x in a.every(p, "nhap") if x["about"] == Path(cwd).name], (wt(), before))
check("the scratch copy cannot be merged", idev("merge", Path(cwd).name)[0] == 1 and idev("merge", next((home / ".idev/drills/nhap").iterdir()).name)[0] == 1)
(home / "say").write_text("d.js:4 trong on\nMUST 1: PASS\nVERDICT: PASS"); one = idev("drill", t)[1]
(home / "say").write_text("README:90 sai chinh ta\nMUST 1: PASS\nVERDICT: FAIL"); two = idev("drill", t, "claude")[1]
check("a miss counts as a miss", "agy: missed it" in one and "claude: reported defects, but not this one" in two, (one, two))
check("totals add up", "check caught 3 of 3" in idev("drill")[1] and "agy found 1 of 2" in idev("drill")[1] and "claude found 0 of 1" in idev("drill")[1], idev("drill")[1])
gone = next(l.split()[0] for l in idev("drill")[1].splitlines() if "claude: reported" in l)
check("a harmless one can be taken out", "check caught 2 of 2" in idev("drill", gone)[1] and "claude" not in idev("drill")[1], idev("drill")[1])
(home / "die").write_text("")
code, _, err = idev("drill", t)
check("a review that fails gives no result, and is cleaned up", code == 1 and "did not finish" in err and wt() == before and "2 of 2" in idev("drill")[1], (code, err, wt()))
(home / "die").unlink()
real = a.start
def cut(*x, **k): raise KeyboardInterrupt
a.start = cut
try: idev("drill", t)
except KeyboardInterrupt: pass
a.start = real
check("cut off midway, it is still cleaned up", wt() == before, wt())
d = home / ".idev/drills/nhap/drill-treo"; d.mkdir(); left = home / ".idev/work/nhap/0101-000000-claude"
sh(p, f"git worktree add -q --detach '{left}' {tip}")
a.save(d, id=d.name, root=str(p), agent="agy", state="running", pid=999999, updated=0, started=0, error="", scratch=str(left))
idev("drill")
check("what a crash left is removed by the next drill", wt() == before and not left.exists(), wt())
t = task("echo 1 > e.js", cmd="false")
check("a check that fails anyway is refused", "prove nothing" in idev("drill", t)[2] and wt().split()[0] == str(int(before.split()[0]) + 1), (idev("drill", t), wt()))

shutil.rmtree(home)
print("FAILED" if bad else "all good"); sys.exit(bool(bad))
