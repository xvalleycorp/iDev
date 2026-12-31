#!/usr/bin/env python3
"""Thử plan và sổ bằng chứng với repo nháp, agent giả, không tốn token: python3 plan.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile, time
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig"))
os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
P = a.plans
def here(d, what="_run"):
    old, sys.argv = sys.argv, ["idev-agent", what, str(d)]
    try: a.main()
    finally: sys.argv = old
a.launch, os.setpgrp = here, lambda: None
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:1500], flush=True)

(home / ".local/bin").mkdir(parents=True)
for who in ("claude", "agy"):  # mỗi lượt: một dòng JSON [lệnh, lời đáp] trong ~/turns
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, subprocess, sys
from pathlib import Path
h = Path({str(home)!r}); rows = json.loads((h / "turns").read_text()); cmd, said = rows.pop(0); (h / "turns").write_text(json.dumps(rows))
text = sys.argv[2] if sys.argv[1] == "-p" else next(x for x in sys.argv if x.startswith("--print="))
with open(h / "got", "a") as g: g.write(json.dumps([{who!r}, text]) + "\\n")
subprocess.run(cmd, shell=True, check=True)
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
''')
    f.chmod(0o755)
a.cage = lambda cwd: []
p = home / "nhap"; p.mkdir()
sh = lambda c: subprocess.run(["/bin/sh", "-ec", c], cwd=p, check=True, capture_output=True)
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/orders src test node_modules/x; echo node_modules > .gitignore")
PLAN = """# Lộ trình

- không phải việc
```
- [ ] trong khối mã
```
## Đăng nhập

- [ ] G1 Khách cũ đăng nhập được
      bằng **Google**
  - từ: docs/specs/auth.md#cu
  - phải đúng: không tạo tài khoản trùng
  - kiểm: `grep -q ok src/login.js`
  - ghi chú khác
  - [x] việc con
- [ ] Đăng xuất
  - kiểm: xem bằng mắt trên điện thoại
  - hỏi: có xoá phiên ở máy khác không?
- [x] Trang chủ
- [~] Đang dở
"""
(p / "docs/ROADMAP.md").write_text(PLAN)
(p / "docs/orders/bang.md").write_text("# Bảng\n\n| # | Hạng mục | TT |\n|---|---|---|\n| 1 | CI chạy tự động | ⬜ |\n| 2 | Có logo \\| favicon | ✅ |\n| — | Đang làm trang | 🟡 |\n")
(p / "docs/huong-dan.md").write_text("- [ ] không phải plan\n")
(p / "node_modules/x/ROADMAP.md").write_text("- [ ] của gói khác\n")
(p / "src/login.js").write_text("ok\n"); (p / "src/other.js").write_text("1\n")
sh("git add .; git commit -qm 0")

def idev(*args, text=""):
    out, err, code = io.StringIO(), io.StringIO(), 0
    old, sys.argv, sys.stdin = sys.argv, ["idev-agent", args[0], str(p), *args[1:]], io.StringIO(text)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err): a.main()
    except SystemExit as e: code = e.code or 0
    finally: sys.argv = old
    return code, out.getvalue().strip(), err.getvalue().strip()
def turns(*rows): (home / "turns").write_text(json.dumps(rows)); (home / "got").write_text("")
got = lambda: [json.loads(l) for l in (home / "got").read_text().splitlines()]
def look():
    c, out, err = idev("plan", "--json"); assert c == 0, err
    return json.loads(out)
def item(word):
    return next(i for b in look()["books"] for i in b["items"] if word in i["title"])

# ---- đọc
books = {b["file"]: b for b in P.load(p)}
check("only files named like plans are read", set(books) == {"docs/ROADMAP.md", "docs/orders/bang.md"}, books.keys())
its = books["docs/ROADMAP.md"]["items"]
check("lists: every item, none from code blocks", [i["mark"] for i in its] == ["todo", "done", "todo", "done", "doing"], its)
g = its[0]
check("an item carries its title, source, condition and check", (g["key"], g["title"], g["from"], g["must"], g["check"], g["section"]) == ("G1", "G1 Khách cũ đăng nhập được bằng Google", ["docs/specs/auth.md#cu"], ["không tạo tài khoản trùng"], "grep -q ok src/login.js", "Đăng nhập"), g)
check("prose after check: is a note, never a command", its[2]["check"] == "" and "bằng mắt" in its[2]["notes"][0], its[2])
check("tables with a status column", [(i["title"], i["mark"]) for i in books["docs/orders/bang.md"]["items"]] == [("CI chạy tự động", "todo"), ("Có logo \\| favicon", "done"), ("Đang làm trang", "doing")], books["docs/orders/bang.md"])
i = item("Trang chủ")
check("a tick alone is a claim, not evidence", i["state"] == "claimed", i["say"])
check("an open question in the plan waits for the owner", item("Đăng xuất")["state"] == "asked")

# ---- sửa
G1 = "docs/ROADMAP.md#G1"
r = idev("plan", "answer", item("Đăng xuất")["ref"], "Có, xoá hết")
t = (p / "docs/ROADMAP.md").read_text()
check("an answer becomes a decision in the plan", "  - quyết: có xoá phiên ở máy khác không? → Có, xoá hết\n" in t and "hỏi:" not in t, (r, t))
idev("plan", "note", G1, "dùng  OAuth"); t = (p / "docs/ROADMAP.md").read_text()
check("a note goes under its item, before sub-items, in the plan's language", "  - ghi chú khác\n  - quyết: dùng OAuth\n  - [x] việc con" in t, t)
r = idev("plan", "add", G1, "Mục mới cho trang đăng nhập"); t = (p / "docs/ROADMAP.md").read_text()
check("a new item goes after the item and its sub-items", "  - [x] việc con\n- [ ] Mục mới cho trang đăng nhập\n- [ ] Đăng xuất" in t and r[1].startswith("docs/ROADMAP.md#"), (r, t))
row = next(i for i in books["docs/orders/bang.md"]["items"] if "CI" in i["title"]); idev("plan", "done", f"docs/orders/bang.md#{row['key']}")
check("ticking a table row changes only its icon", "| 1 | CI chạy tự động | ✅ |" in (p / "docs/orders/bang.md").read_text())
c = idev("plan", "note", f"docs/orders/bang.md#{row['key']}", "x"); check("a note under a table row is refused, not misplaced", c[0] == 1 and "table row" in c[2], c)
c = idev("plan", "add", "../ngoai/ROADMAP.md", "x"); check("cannot write outside the project", c[0] == 1 and not (home / "ngoai").exists(), c)
(p / "docs/plans").mkdir(); (home / "that.md").write_text("- [ ] ngoài\n"); (p / "docs/plans/link.md").symlink_to(home / "that.md")
c = idev("plan", "done", "docs/plans/link.md#" + P.parse("- [ ] ngoài")["items"][0]["key"]); check("nor through a symlink", c[0] == 1 and "[ ]" in (home / "that.md").read_text(), c)
(p / "docs/plans/link.md").unlink()
c = idev("plan", "add", "docs/plans/moi.md", "Việc đầu tiên"); check("a new plan file is created", c[0] == 0 and (p / "docs/plans/moi.md").read_text() == "# moi\n\n- [ ] Việc đầu tiên\n", (c, (p / "docs/plans/moi.md").exists() and (p / "docs/plans/moi.md").read_text()))
(p / "docs/plans/crlf.md").write_bytes(b"# A\r\n\r\n- [ ] one\r\n- [ ] two \xff\r\n"); k = P.parse("- [ ] one")["items"][0]["key"]
idev("plan", "done", f"docs/plans/crlf.md#{k}"); idev("plan", "note", f"docs/plans/crlf.md#{k}", "yes")
check("line endings and odd bytes survive", (p / "docs/plans/crlf.md").read_bytes() == b"# A\r\n\r\n- [x] one\r\n  - decided: yes\r\n- [ ] two \xff\r\n", (p / "docs/plans/crlf.md").read_bytes())
os.environ["IDEV_IN_TASK"] = "1"; c = idev("plan", "done", G1); os.environ.pop("IDEV_IN_TASK"); check("an agent inside a task cannot tick its own item", c[0] == 1, c)
sh("git add .; git commit -qm plan")

# ---- giao, hỏi, trả lời
turns(["true", "Tôi cần hỏi.\nQUESTION: Email trùng thì gộp hay báo lỗi?"], ["echo ok google > src/login.js", "Xong.\n- **DECIDED:** dùng thư viện X vì nhẹ"])
c, t1, err = idev("task", "claude", "--plan", G1, text="nhanh nhé")
sent = got()[0][1]
check("the agent gets the item, its condition and what was decided", all(w in sent for w in ("G1 Khách cũ", "không tạo tài khoản trùng", "dùng OAuth", "nhanh nhé", "docs/specs/auth.md")), sent)
i = item("Khách cũ")
check("its question waits for the owner", i["state"] == "asked" and i["asks"] == ["Email trùng thì gộp hay báo lỗi?"], i["say"])
check("and merging meanwhile says so", idev("merge", t1)[0] == 3)
c = idev("plan", "answer", G1, "Báo lỗi")
i = item("Khách cũ")
check("the answer goes to the plan and to the agent", "Email trùng thì gộp hay báo lỗi? → Báo lỗi" in (p / "docs/ROADMAP.md").read_text() and "Báo lỗi" in got()[1][1], c)
check("then the item is ready to decide, checked but not reviewed", (i["state"], i["gates"]["check"]["got"], i["gates"]["review"]["got"]) == ("decide", "pass", "none"), (i["say"], i["gates"]))
turns(["true", "ổn\nMUST 1: PASS - src/login.js:1\nVERDICT: PASS"]); idev("review", "agy", t1)
i = item("Khách cũ"); check("a review by the other agent shows", i["gates"]["review"]["got"] == "pass" and i["tasks"][0]["rows"][0]["got"] == "pass", i["gates"])

# ---- gộp rồi vẫn theo dõi
sh("git add .; git commit -qm 'plan'"); idev("check", t1); idev("diff", t1, "--seen")
c = idev("merge", t1); i = item("Khách cũ")
check("merged and proven, but the owner has not ticked it", c[0] == 0 and i["state"] == "merged" and i["gates"]["owner"]["got"] == "pass", (c, i["say"]))
check("the review is older than the code that was merged", i["gates"]["review"]["got"] == "pass" and i["gates"]["review"]["old"] == ["the task's branch, before the merge"], i["gates"]["review"])
idev("plan", "done", G1); check("ticked: it holds on today's code", item("Khách cũ")["state"] == "holds")
says = lambda: " | ".join(x["say"] for x in look()["insights"])
check("a choice the agent made is pointed out", "choices an agent made" in says(), says())
idev("plan", "note", G1, "dùng thư viện X vì nhẹ"); check("until it is in the plan", "choices an agent made" not in says(), says())
sh("echo 2 > src/other.js; git add .; git commit -qm khac"); check("a change elsewhere leaves it standing", item("Khách cũ")["state"] == "holds")
sh("echo ok hai >> src/login.js; git add .; git commit -qm sua"); i = item("Khách cũ")
check("a change to its files makes the evidence old", i["state"] == "stale" and i["gates"]["check"]["old"] == ["src/login.js"], (i["say"], i["gates"]))
c = idev("plan", "prove", G1); check("proving again brings it back", c[0] == 0 and item("Khách cũ")["state"] == "holds", (c, item("Khách cũ")["say"]))
sh("echo hong > src/login.js; git add .; git commit -qm hong"); c = idev("plan", "prove"); i = item("Khách cũ")
check("and says when it no longer holds", c[0] == 1 and i["state"] == "broken" and "FAILS" in c[1], (c, i["say"]))
check("every gate it went through is kept", [h["name"] for h in i["history"]].count("check") == 3 and {"review", "owner"} <= {h["name"] for h in i["history"]}, [(h["name"], h["got"]) for h in i["history"]])
c = idev("drop", t1); i = item("Khách cũ"); check("cleaning up the task keeps its evidence", c[0] == 0 and "review" in {h["name"] for h in i["history"]} and i["state"] == "broken", (c, i["history"]))
check("proving leaves no worktree behind", len(a.git(p, "worktree", "list").splitlines()) == 1, a.git(p, "worktree", "list"))
c = idev("plan", "prove", item("Trang chủ")["ref"], "khong-co-lenh-nay"); i = item("Trang chủ")
check("a check that cannot run proves nothing either way", c[0] == 1 and i["state"] == "claimed" and i["gates"]["check"]["got"] == "unclear", (c, i["say"], i["gates"]["check"]))
sh("echo ok > src/login.js; git add .; git commit -qm lai"); idev("plan", "prove")

# ---- phản biện
turns(["true", "CLAIM 1: HOLDS - src/login.js:1\n**CLAIM 2: REFUTED** - src/home.js không có\nCLAIM 3: HOLDS\nCLAIM 3: REFUTED\nGAP: không có mục nào cho quên mật khẩu"])
c = idev("plan", "challenge"); i, j, o = item("Khách cũ"), item("Trang chủ"), look()
sent = got()
check("the AI that did not write it is asked", sent[0][0] == "agy" and "CLAIM 1: G1" in sent[0][1], sent)
check("it is not shown what the writer said about its own work", "Xong." not in sent[0][1])
n = [x for x in o["challenge"]["gaps"]]; states = {i["title"]: i["state"] for b in o["books"] for i in b["items"]}
check("its answers land on the items", i["gates"]["challenge"]["got"] == "pass" and "disputed" in states.values() and n == ["không có mục nào cho quên mật khẩu"], (states, n))
who = next(x for b in o["books"] for x in b["items"] if x["state"] == "disputed")
check("a dispute carries the reason", "src/home.js" in who["say"], who["say"])
sh("echo z > src/moi.js; git add .; git commit -qm moi"); check("and expires with the code too", next(x for b in look()["books"] for x in b["items"] if x["key"] == who["key"])["state"] != "disputed")

# ---- gộp không đọc, không kiểm, không test
turns(["for n in $(seq 200); do echo $n; done > src/to.js", "xong"]); k = item("Mục mới")["ref"]
c, t2, err = idev("task", "claude", "--plan", k); i = item("Mục mới")
check("work nothing has checked says so", i["state"] == "decide" and "nothing has checked it" in i["say"], i["say"])
check("so do its insights", "nothing says what done means" in says() and "without adding or changing a test" in says(), says())
idev("merge", t2, "--force"); i = item("Mục mới"); s = says()
check("a forced merge stays visible", i["state"] == "claimed" and i["gates"]["owner"]["got"] == "forced" and "against a warning" in s, (i["say"], s))
check("so does one nobody opened", "without the changes being opened" in s, s)
(p / "docs/ROADMAP.md").write_text((p / "docs/ROADMAP.md").read_text().replace("- [ ] Mục mới", "- [ ] Các mục mới"))
check("rewording an item keeps its history", item("Các mục mới")["tasks"][0]["id"] == t2)
check("but not onto a lookalike with another number", a.near({"title": "Xong đợt 2 của trang"}, "Xong đợt 1 của trang") == 0)
n = look()["numbers"]; check("numbers", n["merged"] == 2 and n["ran"] >= 1 and n["states"]["asked" if "asked" in n["states"] else "todo"] >= 1, n)
c = idev("plan"); check("the plain view reads well", c[0] == 0 and "items:" in c[1], c)

# ---- rủi ro cao: chủ nói trước rồi mới thấy lời soát
(home / ".idev/checks.conf").write_text("nhap risk:src/login*\n")
turns(["echo ok ba > src/login.js", "xong"], ["true", "MUST 1: PASS\nVERDICT: PASS"]); c, t3, err = idev("task", "claude", "--plan", G1); idev("review", "agy", t3)
i = item("Khách cũ")
sealed = json.dumps(i, ensure_ascii=False)
check("a high-risk review stays covered until the owner has spoken", i["tasks"][-1].get("sealed") and i["gates"]["review"]["got"] == "hidden" and all(h["got"] == "hidden" for h in i["history"] if h["task"].endswith("agy") and h["name"] == "review" and h["when"] >= i["tasks"][-1]["started"]), (i["gates"]["review"], i["say"]))
idev("risk", t3, "mất tài khoản"); check("then it opens", item("Khách cũ")["gates"]["review"]["got"] == "pass")

# ---- từng điều phải đúng có bằng chứng riêng, và mục dựa vào nhau
(p / "docs/plans/goals.md").write_text("""# Mục tiêu

- [x] T1 Nền
  - phải đúng: có tệp a
    - kiểm: `test -f src/ga.js`
  - phải đúng: có tệp b
    - kiểm: `test -f src/gb.js`
- [x] T2 Tầng hai
  - dựa vào: T1
  - tin: đĩa không hỏng
  - phải đúng: có tệp c
  - phải đúng: chạy nhanh
  - kiểm: `test -f src/ga.js`
- [x] T3 Tầng ba
  - dựa vào: docs/plans/goals.md#T2, T9
  - kiểm: `true`
""")
sh("echo 1 > src/ga.js; echo 1 > src/gb.js; git add .; git commit -qm goals"); T = "docs/plans/goals.md#"
t = item("T1 Nền"); check("a check under a condition is that condition's own", t["check"] == "" and t["own"] == {"0": "test -f src/ga.js", "1": "test -f src/gb.js"}, t)
idev("plan", "prove", T + "T1", "test -f src/ga.js"); t = item("T1 Nền")
check("one checked condition does not cover the other", t["state"] == "open" and [g["got"] for g in t["goals"]] == ["pass", "none"], (t["state"], t["say"], t["goals"]))
c = idev("plan", "prove"); t, u, w = item("T1 Nền"), item("T2 Tầng"), item("T3 Tầng")
check("checking again runs every check", t["state"] == "holds" and all(g["got"] == "pass" for g in t["goals"]), (c, t["say"]))
check("a check shared by two conditions covers neither by itself", u["was"] == "open" and "2 of 2" in u["say"], (u["state"], u["say"]))
check("what rests on it is open too", w["was"] == "holds" and w["state"] == "open" and "T2" in w["say"], (w["was"], w["state"], w["say"]))
check("an unknown name to rest on is pointed out", "not in the plans" in says(), says())
turns(["true", "ổn"]); k = P.find(p, T + "T2")[2]["key"]
turns(["true", "\n".join(f"CLAIM {n}: HOLDS - đọc rồi" for n in range(1, 13))]); idev("plan", "challenge", "agy", "docs/plans/goals.md"); u = item("T2 Tầng")
check("an AI reading it counts, and is listed as taken on trust", u["state"] == "holds" and [x["kind"] for x in look()["trust"] if x["ref"] == T + "T2"] == ["said", "read", "read"], (u["say"], look()["trust"]))
check("then what rests on it holds again", item("T3 Tầng")["state"] == "holds", item("T3 Tầng")["say"])
c = idev("plan", "check", T + "T2@2", "test -f src/nhanh.js"); u = item("T2 Tầng")
check("a check can be added to one condition", u["own"] == {"1": "test -f src/nhanh.js"} and "  - phải đúng: chạy nhanh\n    - kiểm: `test -f src/nhanh.js`" in (p / "docs/plans/goals.md").read_text(), (c, u["own"]))
sh("git add .; git commit -qm x; git rm -q src/gb.js; git commit -qm mat"); idev("plan", "prove", T + "T1"); t, w = item("T1 Nền"), item("T3 Tầng")
check("one broken condition breaks its item, and what rests on it two levels up", t["state"] == "broken" and [g["got"] for g in t["goals"]] == ["pass", "fail"] and w["state"] in ("stale", "open"), (t["say"], t["goals"], w["say"]))
turns(["echo them > src/moi2.js", "xong"]); c, t4, err = idev("task", "claude", "--plan", T + "T1", "--check", "test -f src/ga.js")
check("a check that passes without the change says so", a.load(a.find(p, t4))["blind"] is True and "without" in idev("show", t4)[1], a.load(a.find(p, t4)))
turns(["echo 1 > src/gb.js", "xong"]); c, t5, err = idev("task", "claude", "--plan", T + "T1"); i = a.load(a.find(p, t5))
check("one that needs the change does not", i["blind"] is False and i["check"] == "(test -f src/ga.js) && (test -f src/gb.js)", i)
check("and the worktree is put back", a.git(Path(i["cwd"]), "status", "--porcelain") == "" and (Path(i["cwd"]) / "src/gb.js").exists())
shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else "FAILED"); sys.exit(bool(bad))
