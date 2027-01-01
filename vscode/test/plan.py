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

# ---- bằng chứng gắn với đúng câu phát biểu
W, R = p / "docs/plans/words.md", "docs/plans/words.md#"
def write(text): W.write_text(text); sh("git add .; git commit -qm words")
FIRST = """# Câu chữ

- [x] W1 Chuyển tiền
  - phải đúng: tổng số dư không đổi
    - kiểm: `test -f src/ga.js`
  - phải đúng: số dư không âm
    - kiểm: `test -f src/login.js`
  - tin: cơ sở dữ liệu không mất lệnh ghi
- [x] W2 Hoàn tiền
  - dựa vào: W1
  - phải đúng: hoàn đủ
  - kiểm: `true`
- [x] W3 Sao kê
  - dựa vào: W2
  - tin: giờ máy chủ đúng
  - kiểm: `true`
"""
write(FIRST); idev("plan", "prove"); w1, w2, w3 = item("W1"), item("W2"), item("W3")
check("all three hold to begin with", [x["state"] for x in (w1, w2, w3)] == ["holds"] * 3, [(x["state"], x["say"]) for x in (w1, w2, w3)])
check("what an item leans on includes what lies below it, at any depth", [(x["say"], x["ref"]) for x in w3["under"]] == [("cơ sở dữ liệu không mất lệnh ghi", R + "W1")] == [(x["say"], x["ref"]) for x in w2["under"]] and w1["under"] == [], (w2["under"], w3["under"]))
write(FIRST.replace("tổng số dư không đổi", "chuyển tiền không báo lỗi")); w1, w2 = item("W1"), item("W2")
check("rewording a condition ends its evidence though the code is the same", w1["state"] == "stale" and "reworded" in w1["say"] and "file" not in w1["say"], (w1["state"], w1["say"]))
check("only for that condition, and it keeps the old words", [(g["was"], g["old"]) for g in w1["goals"]] == [("tổng số dư không đổi", [a.REWORDED]), ("", [])], w1["goals"])
check("what rests on it is out of date too", w2["state"] == "stale", w2["say"])
check("the overview says so once, and not as changed code", "before what must hold was reworded" in says() and "1 item held once, but the code" not in says(), says())
c = idev("plan", "prove"); check("checking everything again does not approve the new words", "left out 1 item" in c[1] and R + "W1" in c[1] and item("W1")["state"] == "stale", c)
c = idev("plan", "report", "handover", "docs/plans/words.md"); check("the handover does not claim it either", "trước khi yêu cầu được viết lại" in c[1] or "before the requirement was reworded" in c[1], c)
c = idev("plan", "prove", R + "W1"); check("proving that one item does", item("W1")["state"] == "holds" and item("W2")["state"] == "holds", (c, item("W1")["say"]))
write(FIRST.replace("tổng số dư không đổi", "chuyển tiền không báo lỗi").replace("  - tin: cơ sở", "  - phải đúng: không chuyển cho chính mình\n  - tin: cơ sở")); w1 = item("W1")
check("a new condition is open, the others stand", w1["state"] == "open" and [g["got"] for g in w1["goals"]] == ["pass", "pass", "none"], (w1["say"], w1["goals"]))
write(FIRST.replace("  - tin: giờ máy chủ đúng\n", "  - phải đúng: đủ mọi giao dịch\n")); w3 = item("W3")
check("the first condition an item gets is not covered by the check that ran before it", w3["was"] == "open" and [g["got"] for g in w3["goals"]] == ["none"], (w3["was"], w3["say"], w3["goals"]))
write(FIRST.replace("`test -f src/ga.js`", "`X`").replace("`test -f src/login.js`", "`test -f src/ga.js`").replace("`X`", "`test -f src/login.js`")); w1 = item("W1")
check("swapping two checks does not carry their evidence along", all(g["old"] for g in w1["goals"]), w1["goals"])
write(FIRST.replace("hoàn đủ", "**hoàn   đủ**")); check("formatting is not rewording", item("W2")["was"] == "holds", item("W2")["say"])
write(FIRST.replace("test -f src/ga.js", "test -f src/khong.js")); idev("plan", "prove", R + "W1"); write(W.read_text().replace("tổng số dư không đổi", "tổng số dư gần đúng")); w1 = item("W1")
check("new words do not hide a check that fails", w1["state"] == "broken", (w1["state"], w1["say"]))
write(FIRST); turns(["true", "\n".join(f"CLAIM {n}: REFUTED - sai" for n in range(1, 4))]); idev("plan", "challenge", "agy", "docs/plans/words.md"); check("a dispute is about the words it disputed", item("W2")["state"] == "disputed", item("W2")["say"])
write(FIRST.replace("hoàn đủ", "hoàn đủ trong bảy ngày")); check("and ends with them", item("W2")["state"] != "disputed", item("W2")["say"])
d = next(x for x in (a.BASE / "proofs/nhap").glob("proof-*/task.json") if any(q["key"] == "W2" for q in json.loads(x.read_text())["plans"])); old = json.loads(d.read_text())
check("evidence from before iDev kept the words says nothing about them", a.recast({"key": "W2"}, item("W2"), ["true"]) == {})

# ---- agent tự sửa đề bài
write(FIRST); turns(["sed -i.bak 's/hoàn đủ/hoàn gần đủ/; s/- \\[x\\] W3/- [ ] W3/' docs/plans/words.md; rm docs/plans/*.bak; echo '- [ ] W4 Mới' >> docs/plans/words.md; echo 5 > src/hoan.js", "xong"])
c, t6, err = idev("task", "claude", "--plan", R + "W2"); i = item("W2")["tasks"][-1]
check("an agent that rewrites its own condition is pointed out", len(i["planned"]) == 2 and "what must hold of “W2 Hoàn tiền”" in i["planned"][0] and "the tick of “W3" in i["planned"][1], i)
check("where the owner decides, without blocking", "changed what the plan asks for" in idev("show", t6)[1] and not any("plan asks" in x for x in a.doubts(p, a.load(a.find(p, t6)))), idev("show", t6)[1][:900])
c = idev("merge", t6); w2 = item("W2"); check("and still after the merge", c[0] == 0 and w2["tasks"][-1]["planned"] and "own change to what the plan asks for" in says(), (c, says()))
check("its evidence is about the words it was given", w2["state"] == "stale" and [g["was"] for g in w2["goals"]] == ["hoàn đủ"], (w2["state"], w2["say"], w2["goals"]))
turns(["echo '  - ghi chú: xong' >> docs/plans/words.md", "xong"]); c, t7, err = idev("task", "claude", "--plan", R + "W3"); check("a note or a new item is not", item("W3")["tasks"][-1]["planned"] == [], item("W3")["tasks"][-1])

# ---- tìm lỗ hở trước khi giao việc
for f in (p / "docs").rglob("*.md"): f.unlink()
H = "docs/plans/holes.md#"
(p / "docs/plans/holes.md").write_text("""# Lỗ hở

- [ ] H1 Chuyển tiền
  - từ: docs/spec.md
  - quyết: chỉ trong nước
  - phải đúng: chuyển tiền không báo lỗi
    - kiểm: `test -f src/ga.js`
  - **phải đúng:** số dư không âm
- [ ] H2 Sao kê
- [x] H3 Đã xong
  - phải đúng: mở được
- [ ] H4 In sao kê
  - phải đúng: in đủ trang
"""); sh("git add -A .; git commit -qm holes")
check("work nobody looked at is counted", look()["loophole"]["left"] == 2, look()["loophole"])
turns(["true", """CONDITION 1: **LOOPHOLE** - `chuyen` trả về ngay, không ghi gì, người gửi vẫn thấy "xong"
**BETTER 1:** sau khi chuyển, tổng số dư không đổi và người nhận có thêm đúng số tiền
CHECK 1: WEAK — tệp rỗng cũng qua
CONDITION 2: TIGHT
CHECK 2: WEAK - không có lệnh nào
CONDITION 3: LOOPHOLE
MISSING 1: không chuyển được cho chính mình
WHY: tự chuyển làm tiền sinh ra
MISSING 1: phải nhanh
MISSING 9: không có mục này
WHY: x"""])
c = idev("plan", "loopholes"); sent = got(); h1, h2, h4 = item("H1"), item("H2"), item("H4"); lid = h1["loopholes"][0]["id"]
check("only open items with conditions are read, with their checks and decisions", sent[0][0] == "agy" and all(w in sent[0][1] for w in ("CONDITION 1: chuyển tiền không báo lỗi", "test -f src/ga.js", "chỉ trong nước", "CONDITION 3: in đủ trang")) and "H3" not in sent[0][1] and "H2" not in sent[0][1], sent)
check("a loophole counts only with a wrong result to show", [(h["about"], h["n"]) for h in h1["loopholes"]] == [("words", 1), ("check", 2), ("missing", 3)] and h4["loopholes"] == [], (h1["loopholes"], h4["loopholes"]))
check("one it could not name is unsure, not fine", h4["probed"]["unsure"] == 1 and h1["probed"]["unsure"] == 0 and h2["probed"] is None, (h4["probed"], h1["probed"]))
check("the command says it plainly", c[0] == 0 and "is also met by: `chuyen` trả về ngay" in c[1] and f"take {lid} N" in c[1], c)
check("it changes nothing by itself", "chuyển tiền không báo lỗi" in (p / "docs/plans/holes.md").read_text() and h1["state"] == "todo" and "wrong result would pass" in says(), says())
turns(["echo 1 > src/chuyen.js", "xong"]); c, t8, err = idev("task", "claude", "--plan", H + "H1"); sent = got()[0][1]
check("the agent that gets it is told how not to pass", "meets the words of “chuyển tiền không báo lỗi”: `chuyen` trả về ngay" in sent and "passes the check of" in sent and "tự chuyển" not in sent, sent)
subprocess.run(["git", "worktree", "remove", "--force", a.load(a.find(p, t8))["cwd"]], cwd=p); shutil.rmtree(a.find(p, t8))
os.environ["IDEV_IN_TASK"] = "1"; c = idev("plan", "take", lid, "1"); os.environ.pop("IDEV_IN_TASK"); check("an agent inside a task cannot take one", c[0] == 1 and "không báo lỗi" in (p / "docs/plans/holes.md").read_text(), c)
c = idev("plan", "take", lid, "all"); check("nor can they be taken all at once", c[0] == 1 and "one by one" in c[2], c)
c = idev("plan", "take", lid, "1"); t = (p / "docs/plans/holes.md").read_text(); h1 = item("H1")
check("taking one rewords the condition and keeps its check", "  - phải đúng: sau khi chuyển, tổng số dư không đổi và người nhận có thêm đúng số tiền\n    - kiểm: `test -f src/ga.js`\n" in t and h1["own"] == {"0": "test -f src/ga.js"}, (c, t))
check("the weak check is still weak under the new words, which need no second look", [h["about"] for h in h1["loopholes"]] == ["check", "missing"] and h1["loopholes"][0]["text"].startswith("sau khi chuyển") and h1["probed"], (h1["loopholes"], h1["probed"]))
c = idev("plan", "take", lid, "2"); check("words cannot fix a check", c[0] == 1 and "words cannot fix" in c[2] and len(item("H1")["loopholes"]) == 2, c)
c = idev("plan", "take", lid, "3", "không ai chuyển được cho chính mình"); t = (p / "docs/plans/holes.md").read_text(); h1 = item("H1")
check("a missing one is added in the owner's words", h1["must"][2:] == ["không ai chuyển được cho chính mình"] and [h["about"] for h in h1["loopholes"]] == ["check"] and h1["probed"], (c, h1["must"], h1["loopholes"]))
c = idev("plan", "take", lid, "3", "thêm lần nữa"); check("one decision is made once", c[0] == 1 and "already" in c[2] and len(item("H1")["must"]) == 3, (c, item("H1")["must"]))
(p / "docs/plans/holes.md").write_text(t.replace("test -f src/ga.js", "test -s src/ga.js")); check("another check ends what was said about the old one", item("H1")["loopholes"] == [], item("H1")["loopholes"])
(p / "docs/plans/holes.md").write_text(t); idev("plan", "skip", lid, "2"); check("one left as it is stays away", item("H1")["loopholes"] == [] and "wrong result would pass" not in says(), item("H1")["loopholes"])
c = idev("plan", "loopholes"); check("nothing is read twice for nothing", c[0] == 1 and "read already" in c[2], c)
turns(["true", "CONDITION 1: TIGHT\nCONDITION 1: LOOPHOLE - x\nCONDITION 2: TIGHT\nCONDITION 3: TIGHT"]); c = idev("plan", "loopholes", "claude", H + "H1"); sent = got()[0]
check("named, it is read again, by the AI asked for, knowing what was accepted", sent[0] == "claude" and "do not report them again" in sent[1] and "tệp rỗng cũng qua" in sent[1] and item("H1")["probed"]["unsure"] == 1, (c, sent, item("H1")["probed"]))
(p / "docs/plans/holes.md").write_text(t.replace("số dư không âm", "số dư đúng")); check("new words need a new look", item("H1")["probed"] is None and look()["loophole"]["left"] == 1, item("H1")["probed"])
(p / "docs/plans/holes.md").write_text(t)
turns(["true", "MISSING 1: đủ mọi giao dịch\nWHY: sao kê trống vẫn mở được"]); c = idev("plan", "loopholes", "agy", H + "H2"); h2 = item("H2"); check("an item without conditions gets proposals for them", [h["text"] for h in h2["loopholes"]] == ["đủ mọi giao dịch"], (c, h2))
turns(["true", "Tôi không rõ."]); c = idev("plan", "loopholes", "agy", H + "H4"); check("an answer without a readable line is a failure, and the last good one stands", c[0] == 1 and "no line iDev can read" in c[2] and item("H4")["probed"]["unsure"] == 1, (c, item("H4")["probed"]))
P.reword(p, H + "H1", "số dư không âm", "số dư: từ 0 trở lên"); check("a bold label and a colon survive", "  - **phải đúng:** số dư: từ 0 trở lên\n" in (p / "docs/plans/holes.md").read_text() and "số dư: từ 0 trở lên" in item("H1")["must"], (p / "docs/plans/holes.md").read_text())
# ---- cài lỗi thử chính lệnh kiểm
L = a.plant
code = 'def f(a, b):\n    """a == b\n    and true"""\n    x = "a and b"  # a or b\n    save(a)\n    log(a)\n    if not a and b >= 2 + 1:\n        return g(a,\n                 h(b))\n    return a == b\n'
spots = L.bends("x.py", code, list(range(1, 11)))
check("flaws go into code, not into strings, comments or log lines", {(s[1], s[2]) for s in spots} == {(5, "left out a step"), (7, "swapped and/or"), (7, "moved a limit by one"), (7, "changed a number by one"), (7, "removed a not from a check"), (10, "flipped a comparison")}, spots)
check("only on the lines asked for", [s[1] for s in L.bends("x.py", code, [10])] == [10])
js = "/* a == b\n   a && b */\nfunction f(a) {\n  save(a);\n  if (a)\n    save(b);\n  call(1,\n    save(c));\n  const t = `x\n   a && b`;\n  return a && t; // a || b\n}\n"
check("the same in a C-like language", {(s[1], s[2]) for s in L.bends("x.js", js, list(range(1, 13)))} == {(4, "left out a step"), (11, "swapped and/or")}, L.bends("x.js", js, list(range(1, 13))))
f = home / "crlf.js"; f.write_bytes(b"a == b\r\n\xff\r\n"); s = L.bends("crlf.js", L.text_of(f), [1])[0]; L.bend(f, 1, s[4]); check("planting changes nothing else in the file", f.read_bytes() == b"a != b\r\n\xff\r\n", f.read_bytes())
many = [("x.js", n, k, f"{n}{k}", f"{n}{k}'") for n in range(30) for k in "ab"]; one = L.pick(many, [], "s")
check("flaws are spread over lines and kinds, and the same code gets the same ones", len(one) == L.MOST and len({s[1] for s in one}) == L.MOST and sum(s[2] == "a" for s in one) == L.MOST // 2 and L.pick(many, [], "s") == one, one)
late, bad_ = L.flaw(many[59]), L.flaw(one[0])
got_ = L.pick(many, [{"flaws": [{**late, "caught": False}, {**bad_, "caught": False, "harmless": True}]}], "s")
check("what got past last time is tried first, a harmless one never again", got_[0] == many[59] and one[0] not in got_, got_)
began = time.time(); rc = a.bounded(["/bin/sh", "-c", "sleep 30 & sleep 30"], 0.3); check("a flaw that makes the check hang is cut off", rc == 124 and time.time() - began < 5, rc)

(p / ".gitignore").write_text("node_modules\n__pycache__\n")
CMD = "python3 -c \"import sys; sys.path.insert(0, 'src'); from han import rut; assert rut(5, 3) and not rut(5, 9)\""
F = "docs/plans/plant.md"
(p / F).write_text(f"- [ ] L1 Rút tiền có hạn mức\n  - phải đúng: không rút quá số dư\n    - kiểm: `{CMD}`\n- [x] L2 Có tệp\n  - kiểm: `test -f src/ga.js`\n")
sh("git add .; git commit -qm plant")
turns([r"printf 'SO = []\ndef ghi(so):\n    SO.append(so)\ndef rut(co, can):\n    ghi(can)\n    return can <= co and can > 0 and co == int(co)\n' > src/han.py", "xong"])
c = idev("task", "claude", "--plan", F + "#L1"); t9 = c[1]; idev("diff", t9, "--seen"); m = idev("merge", t9); idev("plan", "done", F + "#L1"); sh("git add .; git commit -qm L1")
check("before anyone tries, nothing is said about the check", item("L1")["planted"] is None and item("L1")["state"] == "holds", (c, m, item("L1")["say"]))
trees = lambda: subprocess.run(["git", "worktree", "list"], cwd=p, capture_output=True, text=True).stdout
had = trees(); head = sh("git status --porcelain").stdout; c = idev("plan", "prove", F + "#L1"); l1 = item("L1"); pl = l1["planted"] or {"missed": []}; pid = pl.get("id", "")
kinds = sorted(f["kind"] for f in pl["missed"])
check("proving an item also tries its check on broken code", c[0] == 0 and "holds" in c[1] and (pl.get("tried"), pl.get("caught")) == (7, 3) and kinds == ["left out a step", "left out a step", "moved a limit by one", "moved a limit by one"], (c, pl))
check("it says where and what", any(f["file"] == "src/han.py" and f["line"] == 6 and "can < co" in f["new"] for f in pl["missed"]) and "src/han.py:6" in c[1] and f"skip {pid} N" in c[1], (c, pl))
check("a finding, not a gate: the item still holds", l1["state"] == "holds" and "did not notice a small flaw" in says(), (l1["state"], says()))
check("the project is untouched and the scratch copy gone", trees() == had and sh("git status --porcelain").stdout == head and "can <= co" in (p / "src/han.py").read_text(), trees())
c = idev("plan", "prove", F + "#L2"); check("no merged task, so nothing is guessed", c[0] == 0 and "does not know which code" in c[1] and item("L2")["planted"] is None, c)
n = next(f["n"] for f in pl["missed"] if f["line"] == 3)
os.environ["IDEV_IN_TASK"] = "1"; c = idev("plan", "skip", pid, str(n)); os.environ.pop("IDEV_IN_TASK"); check("an agent inside a task cannot call one harmless", c[0] == 1 and len(item("L1")["planted"]["missed"]) == 4, c)
c = idev("plan", "skip", pid, "all"); check("nor can all be waved away at once", c[0] == 1 and len(item("L1")["planted"]["missed"]) == 4, c)
c = idev("plan", "take", pid, str(n)); check("there is nothing to take", c[0] == 1 and "add a test" in c[2], c)
c = idev("plan", "skip", pid, "../../x"); c2 = idev("plan", "skip", "plant-../x", "1"); check("a strange number or ID is refused", c[0] == 1 and c2[0] == 1, (c, c2))
idev("plan", "skip", pid, str(n)); pl = item("L1")["planted"]; check("a harmless one stops counting", (pl["tried"], pl["caught"], len(pl["missed"])) == (6, 3, 3), pl)
turns(["mkdir -p tests; echo x > tests/a", "xong"]); c = idev("task", "agy", "--plan", F + "#L1"); sent = got()[0][1]
check("the agent that gets the item is told what to test", "src/han.py:6, moved a limit by one" in sent and "new test files" in sent and "SO.append(so)" not in sent, sent)
subprocess.run(["git", "worktree", "remove", "--force", a.load(a.find(p, c[1]))["cwd"]], cwd=p); shutil.rmtree(a.find(p, c[1]))
better = CMD.replace("rut(5, 9)", "rut(5, 9) and rut(5, 5) and not rut(5, 0); import han; assert len(han.SO) == 4")
(p / F).write_text((p / F).read_text().replace(CMD, better)); check("another check ends what was said about the old one", item("L1")["planted"] is None and "did not notice" not in says(), item("L1")["planted"])
sh("git add .; git commit -qm hon"); c = idev("plan", "prove", F + "#L1"); pl = item("L1")["planted"]
check("a better check notices them all, and the harmless one is not tried again", c[0] == 0 and (pl["tried"], pl["caught"], pl["missed"]) == (6, 6, []) and pl["id"] != pid, (c, pl))
sh("sed -i.bak 's/can > 0/can >= 1/' src/han.py; rm src/han.py.bak; git add .; git commit -qm 'nguoi khac sua'"); check("changed code ends it too", item("L1")["planted"] is None, item("L1")["planted"])
c = idev("plan", "prove", F + "#L1"); check("lines rewritten by someone else are not this item's", "no flaw planted: the code its tasks wrote has no place" not in c[1] and item("L1")["planted"]["places"] == 2 and all(f["line"] in (3, 5) for f in item("L1")["planted"]["missed"]), (c, item("L1")["planted"]))
now_ = (p / F).read_text(); (p / F).write_text(now_.replace(f"    - kiểm: `{better}`\n", f"    - kiểm: `{better}`\n  - phải đúng: có tệp\n    - kiểm: `true`\n"))
c = idev("plan", "prove", F + "#L1"); pl = item("L1")["planted"]; check("with two checks, one that notices is enough", len(item("L1")["own"]) == 2 and pl["tried"] == pl["caught"] > 0, (c, pl))
(p / F).write_text(now_)
real = a.verify; seen_ = []
def shaky(d, info, env, limit=0):  # lần chạy cuối trên mã lành lại hỏng
    seen_.append(limit); return ("check failed", {"check_rc": 1}) if len(seen_) > 2 else ("", {"check_rc": 0, "check_at": "", "blocked": []})
stamps = []
def quick(d, info, env, limit=0):  # lệnh kiểm nhanh hơn một giây
    stamps.append(int((Path(info["cwd"]) / "src/han.py").stat().st_mtime)); rc = subprocess.run(["git", "diff", "--quiet"], cwd=info["cwd"]).returncode; subprocess.run(["git", "checkout", "-q", "--", "."], cwd=info["cwd"]); return "sai" if rc else "", {"check_rc": rc, "check_at": "", "blocked": []}
a.verify = quick; idev("plan", "prove", F + "#L1"); a.verify = real; pl = item("L1")["planted"]
check("no two versions of a file share a second, or Python would run the old one", pl["caught"] == pl["tried"] > 0 and len(stamps) == 3 + pl["tried"] and len(set(stamps[1:])) == 2 + pl["tried"], (stamps, pl))
a.verify = shaky; c = idev("plan", "prove", F + "#L1"); a.verify = real
check("a check that also fails on good code proves nothing about flaws", "also failed on code without a flaw" in c[1] and item("L1")["planted"]["tried"] == 0 and item("L1")["planted"]["note"], (c, item("L1")["planted"]))
# ---- bằng chứng mạnh tới đâu
step = lambda name: next((x["n"] for x in look()["strength"]["ladder"] if x["got"] == name), 0)
W = a.weights; J = {"text": "a", "cmd": "c", "item": 0}
(home / "w").mkdir(); (home / "w/t.py").write_text("x\n" * 5); (home / "w/(tabs)").mkdir(); (home / "w/(tabs)/[id].test.tsx").write_text("x\n"); subprocess.run("git init -q; git add .", shell=True, cwd=home / "w")
def judged(answer, n=1): return W.read(home / "w", answer, [J] * n)
check("a level counts only with a place that exists", [judged(f"CONDITION 1: ALL - 0 tới 3\nAT 1: {at_}")["rows"][0]["got"] for at_ in ("t.py:5", "`t.py:2`, x.py:1", "t.py:99", "x.py:1", "../w/t.py:1", "", "(tabs)/[id].test.tsx:1", "(t.py:3)", f"{home}/w/t.py:1, /etc/hosts.x:1, ../y.py:1")] == ["all", "all", *["unsure"] * 4, "all", "all", "all"])
check("two different levels, or none of its reasons, are no answer", [judged(x + "\nAT 1: t.py:1")["rows"][0]["got"] for x in ("CONDITION 1: ALL - x\nCONDITION 1: FEW - y", "CONDITION 1: SURE", "CONDITION 1: **MANY** — 500 giỏ")] == ["unsure", "unsure", "many"])
r_ = judged("**CONDITION 1:** SURE - kiểu không chứa được\nAT 1: ./t.py:1\nBEYOND 1: x\nTEST 1: y\nCONDITION 9: ALL - x", 2)["rows"]
check("what is sure needs no test, and what was not answered is not guessed", (r_[0]["got"], r_[0]["beyond"], r_[0]["test"], r_[1]["got"], len(r_)) == ("sure", "", "", "unsure", 2), r_)
idev("plan", "prove", F + "#L1"); idev("plan", "prove", F + "#L2"); before = look()["strength"]; was_ = (item("L1")["state"], item("L2")["state"])
check("evidence nobody has read is counted as just that", before["left"] >= 2 and step("unweighed") >= 2 and item("L1")["weighed"] is None and before["last"] is None, (before, was_))
others = [i["ref"] for b in look()["books"] for i in b["items"] if i["weigh"] and not i["ref"].startswith(F)]
turns(["true", """CONDITION 1: FEW - rút 3, 9, 5 và 0 khi có 5
AT 1: docs/plans/plant.md:3, src/han.py:6
BEYOND 1: số dư bằng 0
TEST 1: mọi cặp số dư và số rút từ 0 tới 20, 441 cặp, so với luật: được khi 0 < rút <= số dư
CONDITION 2: NONE - chỉ xem có tệp
AT 2: src/ga.js:1"""])
c = idev("plan", "weigh", F); sent = got()[0]; l1, l2 = item("L1"), item("L2"); wid = (l1["weighed"] or {"id": "x"})["id"]
check("one file at a time, each condition with its command, and the files behind it", c[0] == 0 and "CONDITION 1: không rút quá số dư" in sent[1] and better in sent[1] and "CONDITION 2: L2 Có tệp" in sent[1] and "src/han.py" in sent[1] and "CONDITION 3" not in sent[1], (c, sent))
check("the AI that wrote least reads", sent[0] == "agy", sent[0])
check("its words, its place and its proposal are kept", [(r["got"], r["at"][-1]["file"], bool(r["test"])) for i in (l1, l2) for r in i["weighed"]["rows"]] == [("few", "src/han.py", True), ("none", "src/ga.js", False)], (l1["weighed"], l2["weighed"]))
check("the command says it plainly", "a few examples, rút 3, 9, 5" in c[1] and "src/han.py:6" in c[1] or "plant.md:3" in c[1] and "not tried: số dư bằng 0" in c[1] and f"skip {wid} N" in c[1], c)
check("a finding, not a gate: no state moves", (l1["state"], l2["state"]) == was_ and (step("few"), step("none")) == (1, 1) and look()["strength"]["left"] == before["left"] - 2 and "passes without trying what must hold" in says(), (was_, l1["state"], l2["state"], look()["strength"], says()))
c = idev("plan", "weigh", F); check("nothing is read twice for nothing", c[0] == 1 and "nothing to weigh" in c[2], c)
turns(["mkdir -p tests; echo x > tests/a", "xong"]); c = idev("task", "agy", "--plan", F + "#L1"); sent = got()[0][1]
check("the agent that gets the item is asked for that test", "441 cặp" in sent and "số dư bằng 0" in sent and "not with a copy of the code" in sent, sent)
subprocess.run(["git", "worktree", "remove", "--force", a.load(a.find(p, c[1]))["cwd"]], cwd=p); shutil.rmtree(a.find(p, c[1]))
os.environ["IDEV_IN_TASK"] = "1"; c = idev("plan", "skip", wid, "1"); os.environ.pop("IDEV_IN_TASK"); check("an agent inside a task cannot turn the test down", c[0] == 1 and item("L1")["weighed"]["rows"][0]["test"], c)
c = [idev("plan", "take", wid, "1"), idev("plan", "skip", wid, "all"), idev("plan", "skip", wid, "2")]; check("there is nothing to take, and only a proposed test can be turned down, by number", [x[0] for x in c] == [1, 1, 1] and "asked to write the test" in c[0][2], c)
c = idev("plan", "skip", wid, "1"); r_ = item("L1")["weighed"]["rows"][0]; check("turned down, the level stays and the test goes", c[0] == 0 and (r_["got"], r_["test"]) == ("few", "") and "441 cặp" not in a.brief(p, F + "#L1", "", [], "")[0], (c, r_))
turns(["true", "CONDITION 1: ALL - số dư và số rút từ 0 tới 20\nAT 1: src/han.py:6"]); c = idev("plan", "weigh", "claude", F + "#L1"); sent = got()[0]
check("named, it is read again, by the AI asked for, knowing what was turned down", sent[0] == "claude" and "do not propose them again" in sent[1] and "441 cặp" in sent[1] and step("all") == 1 and step("few") == 0 and item("L2")["weighed"], (c, sent, look()["strength"]))
missed_ = item("L1")["planted"]; check("an AI's word and a flaw that got past are set against each other", bool(missed_ and missed_["missed"]) == ("said to have every case tried" in says()), (missed_, says()))
turns(["true", "Tôi không rõ."]); c = idev("plan", "weigh", "agy", F + "#L1"); check("an answer without a readable line is a failure, and the last good one stands", c[0] == 1 and "no line iDev can read" in c[2] and item("L1")["weighed"]["rows"][0]["got"] == "all" and look()["strength"]["last"]["state"] == "failed", (c, item("L1")["weighed"]))
now_ = (p / F).read_text(); (p / F).write_text(now_.replace("không rút quá số dư", "không rút quá hạn")); check("new words need a new look", item("L1")["weighed"] is None, item("L1")["weighed"])
(p / F).write_text(now_.replace("not rut(5, 9)", "not rut(5, 8)")); check("so does another check", item("L1")["weighed"] is None, item("L1")["weighed"]); (p / F).write_text(now_)
sh("echo 1 > src/khac.js; git add .; git commit -qm khac"); check("code of other items does not end it", item("L1")["weighed"] and item("L2")["weighed"] is None, (item("L1")["weighed"], item("L2")["weighed"]))
sh("echo '# x' >> src/han.py; git add .; git commit -qm han"); check("its own code does", item("L1")["weighed"] is None and step("all") == 0, item("L1")["weighed"])
check("a check that has to run again is not weighed", item("L2")["state"] == "stale" and not item("L2")["weigh"], item("L2")["state"])
idev("plan", "prove", F + "#L1"); check("proving it again does not bring back what was said about older code", item("L1")["weigh"] and item("L1")["weighed"] is None and look()["strength"]["left"] >= 1, item("L1")["weighed"])
c = idev("plan", "weigh", "docs/plans/holes.md#H2"); check("without a passing check there is nothing to weigh", c[0] == 1 and "Prove it first" in c[2], c)
# ---- máy thiếu gói, gõ ngược thứ tự, agent hết lượt
MISS = {"maven, offline": "[ERROR] Non-resolvable import POM: The following artifacts could not be resolved: io.grpc:grpc-bom:pom:1.84.2 (absent): Cannot access central (https://repo.maven.apache.org/maven2) in offline mode and the artifact io.grpc:grpc-bom:pom:1.84.2 has not been downloaded from it before. @ line 249, column 19",
        "maven, no network": "[ERROR] Non-resolvable import POM: The following artifacts could not be resolved: a:b:pom:1 (absent): Could not transfer artifact a:b:pom:1 from/to central (https://repo.maven.apache.org/maven2): repo.maven.apache.org: nodename nor servname provided, or not known @ line 249, column 19",
        "gradle": "      > No cached version of com.google.code.gson:gson:2.10.1 available for offline mode.",
        "cargo, offline": "error: no matching package named `itoa` found\nnote: offline mode (via `--offline`) can sometimes cause surprising resolution failures",
        "cargo, no network": "  [6] Couldn't resolve host name (Could not resolve host: index.crates.io)",
        "npm, offline": "npm error code ENOTCACHED", "npm, no network": "npm error code ENOTFOUND",
        "go": 'm.go:2:8: golang.org/x/text@v0.14.0: Get "https://proxy.golang.org/x": dial tcp: lookup proxy.golang.org: no such host'}
log_ = home / "log"; log_.mkdir()
def why_(text): (log_ / "check.log").write_text("building\n" + text + "\n"); return a.hopeless(log_, 1)
check("missing packages are told from broken code, for each tool", all("packages are missing" in why_(t) for t in MISS.values()), [k for k, t in MISS.items() if not why_(t)])
code_ = ["[ERROR] There are test failures.\n" + MISS["maven, offline"], "[ERROR] COMPILATION ERROR :\n" + MISS["maven, offline"], "[WARNING] in offline mode and the artifact x has not been downloaded", "expected 200: getaddrinfo ENOTFOUND db.local", "ERROR: No matching distribution found for six==9.9", "AssertionError"]
check("a failure of the code stays one", not any(why_(t) for t in code_), [t for t in code_ if why_(t)])
L1 = F + "#L1"; (p / "miss.txt").write_text(MISS["maven, offline"] + "\n"); sh("git add .; git commit -qm miss")
c = idev("plan", "prove", L1, "cat miss.txt; exit 1"); check("a host without the packages cannot tell, which is not a failure", c[0] == 1 and "could not tell" in c[1] and "packages are missing" in c[1] and "FAILS" not in c[1] and item("L1")["state"] != "broken", (c, item("L1")["state"]))
idev("plan", "prove", L1); FEW = "CONDITION 1: FEW - rút 3\nAT 1: src/han.py:6"
turns(["true", FEW]); c = idev("plan", "weigh", L1, "claude"); check("the agent may come after the item", c[0] == 0 and got()[0][0] == "claude", (c, got()))
turns(["true", "CONDITION 1: TIGHT\nCONDITION 2: TIGHT\nCONDITION 3: TIGHT"]); c = idev("plan", "loopholes", H + "H1", "claude"); check("for loopholes too", c[0] == 0 and got()[0][0] == "claude", (c, got()))
turns(["true", "CLAIM 1: UNPROVEN - chưa rõ"]); c = idev("plan", "challenge", L1, "claude"); check("and for a challenge", c[0] == 0 and got()[0][0] == "claude", (c, got()))
turns(); c = [idev("plan", do, *x) for do in ("weigh", "loopholes", "challenge") for x in ((L1, "cluade"), ("cluade",), ("claude", "agy"), (F, "docs/plans/holes.md"))]
check("a word it does not know is said, and no agent is started", all(x[0] == 1 and ("neither an agent" in x[2] or "at most" in x[2]) for x in c) and got() == [], c)
OUT = "Individual quota reached. Please upgrade your subscription to increase your limits. Resets in 49h29m50s."
def spent_(who, said=OUT):  # agent thật trả lỗi này thay cho lời đáp
    f = home / ".local/bin" / who; old = f.read_text(); f.write_text("#!/usr/bin/env python3\nprint(" + repr(json.dumps({"status": "ERROR", "error": said, "is_error": True, "result": said, "subtype": "success"})) + ")\n"); return lambda: f.write_text(old)
back = spent_("agy")
c = idev("plan", "weigh", L1); check("an agent without quota left: the command for the other one", c[0] == 1 and "Resets in 49h" in c[2] and f"Claude Code can do this instead: idev plan nhap weigh claude '{L1}'" in c[2], c)
c = idev("plan", "loopholes", "agy", H + "H1"); check("for loopholes", f"idev plan nhap loopholes claude '{H}H1'" in c[2], c)
c = idev("plan", "challenge", "agy", L1); check("for a challenge", f"idev plan nhap challenge claude '{L1}'" in c[2], c)
c = idev("ask", "agy", text="?"); check("for a question", 'idev ask nhap claude "..."' in c[2], c)
turns(["echo 2 > src/khac.js", "xong"]); by = idev("task", "claude", text="sửa")[1]; c = idev("review", "agy", by); check("but the writer is not proposed as the reviewer", c[0] == 1 and "Resets in" in c[2] and "instead" not in c[2], c)
c = idev("task", "agy", "--plan", L1); t_ = a.load(a.find(p, c[1])); check("for a task, with its plan item", t_["state"] == "failed" and f"idev task nhap claude --plan '{L1}'" in t_["error"], (c, t_["error"]))
back(); back = spent_("claude", "You've hit your limit · resets 3am"); c = idev("ask", "claude", text="?"); check("the same the other way round", 'Antigravity can do this instead: idev ask nhap agy "..."' in c[2], c)
back(); back = spent_("agy", "the model is overloaded"); c = idev("ask", "agy", text="?"); check("any other error stays as it is", "overloaded" in c[2] and "instead" not in c[2], c); back()
late = [f.name for f in [Path(at), *Path(at).parent.glob("idev_*.py")] if "\nfrom __future__ import annotations\n" not in f.read_text()]
check("every part also starts on Python 3.9, which macOS comes with", not late, late)
shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else "FAILED"); sys.exit(bool(bad))
