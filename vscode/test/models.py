#!/usr/bin/env python3
"""Thử việc iDev tự chọn model, lên bậc khi kiểm hỏng và ghi chi phí, với repo nháp và agent giả, không tốn token: python3 models.py ĐƯỜNG_DẪN/idev-agent"""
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
    sys.argv = ["idev-agent", what, str(d)]
    a.main()
a.launch = here
os.setpgrp = lambda: None
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:900], flush=True)

# Claude giả: mỗi phiên mới một mã, giá cộng dồn trong phiên như bản thật. agy giả: chỉ báo token.
(home / ".local/bin").mkdir(parents=True)
fake = home / ".local/bin/claude"
fake.write_text(f'''#!/usr/bin/env python3
import json, subprocess, sys
from pathlib import Path
h, v = Path({str(home)!r}), sys.argv
opt = lambda k: v[v.index(k) + 1] if k in v else ""
cmd, *rest = (h / "plan").read_text().splitlines() or ["true"]
(h / "plan").write_text("\\n".join(rest))
said = json.loads((h / "said").read_text()) if (h / "said").exists() else []
talk = opt("--resume") or f"s{{len(said) + 1}}"
said.append({{"text": v[2], "resume": opt("--resume"), "model": opt("--model"), "effort": opt("--effort"), "talk": talk}})
(h / "said").write_text(json.dumps(said))
subprocess.run(cmd, shell=True)
total = 0.25 * sum(s["talk"] == talk for s in said)
print(json.dumps({{"result": "ran", "subtype": "success", "is_error": False, "session_id": talk, "total_cost_usd": total, "usage": {{"input_tokens": 1, "output_tokens": 9}},
                  "modelUsage": {{"claude-haiku-5-5": {{"costUSD": 0.0001}}, "claude-" + (opt("--model") or "x"): {{"costUSD": total}}}}}}))
''')
agy = home / ".local/bin/agy"
agy.write_text(f'''#!/usr/bin/env python3
import json, sys
from pathlib import Path
Path({str(home / "agy-said")!r}).write_text(json.dumps(sys.argv))
print(json.dumps({{"conversation_id": "c", "status": "SUCCESS", "response": "OK", "usage": {{"total_tokens": 1200}}}}))
''')
for f in (fake, agy): f.chmod(0o755)
a.cage = lambda cwd: []  # hàng rào của agy có bài thử riêng, và nó không cho đọc thư mục nhà nháp
p = home / "nhap"; p.mkdir()
subprocess.run(["/bin/sh", "-ec", "git init -q -b main; git config --global user.name t; git config --global user.email t@t; echo 0 > n; git add .; git commit -qm 0"], cwd=p, check=True)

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

def said(): return json.loads((home / "said").read_text())
def job(cmd, plan, *opts, text="viec goc", agent="claude"):
    (home / "plan").write_text("\n".join(plan)); (home / "said").unlink(missing_ok=True)
    code, out, err = idev(cmd, agent, *opts, text=text)
    return code, out, err, said() if (home / "said").exists() else []
def used(s): return [(x["model"], x["effort"]) for x in s]
def book(): return [json.loads(x) for x in (home / ".idev/runs.jsonl").read_text().splitlines()]

_, _, err, s = job("ask", ["true"])
check("a question starts with Sonnet", used(s) == [("sonnet", "medium")], s)
check("and says so, with the reason", "using sonnet, medium, because it reads" in err, err)
_, t, _, s = job("task", ["echo 3 > n"])
check("a task without a check starts with Opus", used(s) == [("opus", "medium")], s)
check("the job's page tells what it used", "opus, medium" in idev("show", t)[1] and "$0.25 at API prices, 10 tokens" in idev("show", t)[1], idev("show", t)[1])

# Lên bậc: cùng phiên với effort cao hơn, rồi Opus ở phiên mới.
_, t, _, s = job("task", ["echo 1 > n", "echo 2 > n", "echo 3 > n"], "--check=grep -q 3 n", text="viec goc")
i = a.load(a.find(p, t))
check("a failed check gets more effort, then a larger model", used(s) == [("sonnet", "medium"), ("sonnet", "high"), ("opus", "medium")] and i["state"] == "done", (used(s), i["error"]))
check("more effort goes on in the same session", s[1]["resume"] == "s1", s[1]["resume"])
check("the larger model starts a new one", s[2]["resume"] == "", s[2]["resume"])
check("and is given the job, the change and the failure", all(w in s[2]["text"] for w in ("viec goc", "git diff " + i["base"][:12], "idev ran the check")) and "fix 1 of 2" not in s[2]["text"], s[2]["text"])
check("the cost of a resumed session is not counted twice", [r["cost"] for r in i["runs"]] == [0.25, 0.25, 0.25], i["runs"])
check("the real model is on record", [r["real"] for r in i["runs"]] == ["claude-sonnet", "claude-sonnet", "claude-opus"], i["runs"])
check("the page shows the way up", "sonnet, medium -> sonnet, high -> opus, medium" in idev("show", t)[1], idev("show", t)[1])
(home / "plan").write_text("echo 33 > n")
idev("reply", t, text="them nua")
check("a reply stays in the last session, on its model", (said()[-1]["resume"], said()[-1]["model"]) == (s[2]["talk"], "opus"), said()[-1])
_, t, _, s = job("task", [f"echo {x} > n" for x in (1, 2, 4, 5)], "--check=grep -q 3 n", "--fix=3")
check("three fixes end on Opus with high effort", used(s)[-1] == ("opus", "high") and s[3]["resume"] == s[2]["talk"], used(s))
check("then it is up to the owner", a.load(a.find(p, t))["state"] == "failed")

# Chủ đã chọn thì iDev không xen vào.
_, _, err, s = job("task", ["echo 1 > n", "echo 2 > n", "echo 4 > n"], "--check=grep -q 3 n", "--model=haiku")
check("a model on the command stays for every fix", used(s) == [("haiku", "")] * 3 and [x["resume"] for x in s] == ["", "s1", "s1"] and "using" not in err, (used(s), err))
_, _, _, s = job("ask", ["true"], "--effort=low")
check("so does an effort", used(s) == [("", "low")], used(s))
check("an unknown effort is refused", job("ask", ["true"], "--effort=lots")[0] == 2)

job("ask", [], agent="agy")
v = json.loads((home / "agy-said").read_text())
check("Antigravity keeps its own model", "--model" not in v and "--effort" not in v, v)
check("its tokens are on record", book()[-1]["agent"] == "agy" and book()[-1]["runs"][0]["tokens"] == 1200, book()[-1])

# Chủ đổi lựa chọn.
idev("models", "use", "ask", "opus", "high")
check("the owner's choice is used", used(job("ask", ["true"])[3]) == [("opus", "high")])
idev("models", "use", "ask", "haiku", "--all"); check("this project goes before every project", used(job("ask", ["true"])[3]) == [("opus", "high")])
idev("models", "auto", "ask"); check("without it, the choice for every project counts", used(job("ask", ["true"])[3]) == [("haiku", "")])
idev("models", "auto", "--all"); check("auto goes back to iDev's own", used(job("ask", ["true"])[3]) == [("sonnet", "medium")])
idev("models", "off", "--all"); check("off leaves the agent's default", used(job("ask", ["true"])[3]) == [("", "")])
idev("models", "on"); check("one project can turn it back on", used(job("ask", ["true"])[3]) == [("sonnet", "medium")])
check("mistakes are named", all(idev("models", *w)[0] == 1 for w in (["use", "nothing", "opus"], ["use", "ask", "opus", "lots"], ["use", "ask", "a;b"], ["use", "ask"], ["what"])))
os.environ["IDEV_IN_TASK"] = "1"; check("a running task cannot change it", idev("models", "off")[0] == 1); del os.environ["IDEV_IN_TASK"]
f = home / ".idev/models.json"; f.write_text("{"); check("a broken file is said, not ignored", "cannot read" in job("ask", ["true"])[2]); f.unlink()

# Bảng số liệu sống lâu hơn task.
shown = idev("models")[1]
n = len(list((home / ".idev/tasks/nhap").iterdir()))
check("a job counts once however often it ran", len({r["id"] for r in book()}) == n < len(book()), (n, len(book())))
check("the table compares by where a job started", "task+check with claude, sonnet, medium: 1 of 2 finished, 0 passed the check at the first try, 2 moved to a larger model" in shown, shown)
check("failed jobs are in the price of finished ones", "$2.00 per finished job" in shown, shown)  # 4 lượt + 4 lượt, mỗi lượt $0.25, một việc xong
shutil.rmtree(home / ".idev/tasks"); check("it survives the tasks being cleaned up", idev("models")[1] == shown)

check("every kind iDev starts has a choice", set(__import__("re").findall(r'kind="(\w+)"', Path(at).read_text())) - {"drill", "proof", "plant"} == set(a.route.RULES) - {"task+check"})  # drill gọi agent qua review, proof và plant chỉ chạy lệnh
shutil.rmtree(home)
print("FAILED" if bad else "all good"); sys.exit(bool(bad))
