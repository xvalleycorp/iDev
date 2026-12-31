#!/usr/bin/env python3
"""Thử spec, tiến độ và báo cáo với repo nháp, agent giả, không tốn token: python3 deliver.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile, time
from datetime import date, timedelta
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig"))
os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
D, P = a.deliver, a.plans
def here(d, what="_run"):
    old, sys.argv = sys.argv, ["idev-agent", what, str(d)]
    try: a.main()
    finally: sys.argv = old
a.launch, os.setpgrp, a.cage = here, lambda: None, lambda cwd: []
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:1500], flush=True)

(home / ".local/bin").mkdir(parents=True)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, subprocess, sys
from pathlib import Path
h = Path({str(home)!r}); rows = json.loads((h / "turns").read_text()); cmd, said = rows.pop(0); (h / "turns").write_text(json.dumps(rows))
text = sys.argv[2] if sys.argv[1] == "-p" else next(x for x in sys.argv if x.startswith("--print="))
with open(h / "got", "a") as g: g.write(json.dumps(text) + "\\n")
subprocess.run(cmd, shell=True, check=True)
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
'''); f.chmod(0o755)
p = home / "nhap"; p.mkdir()
def sh(c, day=0):
    when = f"{int(time.time()) - day * 86400} +0700"
    subprocess.run(["/bin/sh", "-ec", c], cwd=p, check=True, capture_output=True, env={**os.environ, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when})
def idev(*args, text=""):
    out, err, code = io.StringIO(), io.StringIO(), 0
    old, sys.argv, sys.stdin = sys.argv, ["idev-agent", args[0], str(p), *args[1:]], io.StringIO(text)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err): a.main()
    except SystemExit as e: code = e.code or 0
    finally: sys.argv = old
    return code, out.getvalue().strip(), err.getvalue().strip()
def turns(*rows): (home / "turns").write_text(json.dumps(rows)); (home / "got").write_text("")
def js(what):
    c, out, err = idev("plan", what, "--json"); assert c == 0, err
    return json.loads(out)
spec = lambda name="docs/specs/dat-lich.md": next(f for f in js("specs")["files"] if f["file"] == name)
part = lambda key: next(s for s in spec()["sections"] if s["key"] == key)
plan = lambda: (p / "docs/ROADMAP.md").read_text()

SPEC = """# Đặt lịch khám

Tài liệu này mô tả phần đặt lịch.

## 3 Thanh toán

### 3.1 Đặt cọc
Khách trả cọc 100.000 đồng để giữ lịch. Quá 15 phút chưa trả thì nhả khung giờ.

### 3.2 Hoàn cọc
Khách huỷ trước 24 giờ thì được hoàn đủ tiền cọc.

## 4 Nhắc lịch
Gửi tin nhắn cho khách trước giờ khám 2 tiếng.

## 5 Báo cáo
Phòng khám xem được số lịch theo ngày.

## 6 Ghi chú
"""
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/specs src")
(p / "docs/specs/dat-lich.md").write_text(SPEC); (p / "docs/specs/cu.md").write_text("# Cũ\n\n## Phần cũ\nKhông plan nào dùng tới nữa.\n"); (p / "src/pay.js").write_text("ok\n")
ROAD = """# Đợt 1

- [ ] G1 Đặt cọc khi giữ lịch
  - từ: docs/specs/dat-lich.md#31-đặt-cọc
  - phải đúng: quá 15 phút thì nhả khung giờ
    - kiểm: `grep -q ok src/pay.js`
- [ ] G2 Trang quản trị
  - dựa vào: G1
- [ ] G3 Nhắc lịch
  - từ: ../docs/specs/dat-lich.md#9-khong-co
""" + "".join(f"- [ ] V{n} Việc {n}\n" for n in range(1, 9))
(p / "docs/ROADMAP.md").write_text(ROAD); sh("git add .; git commit -qm 0", 20)

# ---- spec
check("a section is found by either way of writing its anchor", part("3-1-dat-coc")["got"] == "covered", spec())
check("a section with no item says so", part("3-2-hoan-coc")["got"] == "none" and part("5-bao-cao")["got"] == "none", spec())
check("an introduction and empty sections ask for nothing", [s["key"] for s in spec()["sections"]] == ["3-1-dat-coc", "3-2-hoan-coc", "4-nhac-lich", "5-bao-cao"], [s["key"] for s in spec()["sections"]])
check("an anchor that leads nowhere is pointed out", js("specs")["lost"] == ["docs/ROADMAP.md#G3"], js("specs")["lost"])
check("a spec no plan uses is listed but not counted", spec("docs/specs/cu.md")["used"] is False and any("3 parts of the specs have no item" in i["say"] for i in json.loads(idev("plan", "--json")[1])["insights"]), json.loads(idev("plan", "--json")[1])["insights"])
idev("plan", "prove", "docs/ROADMAP.md#G1"); idev("plan", "done", "docs/ROADMAP.md#G1"); sh("git add .; git commit -qm xong", 10)
check("nothing changed yet", not js("specs")["moved"], js("specs")["moved"])
(p / "docs/specs/dat-lich.md").write_text(SPEC.replace("15 phút", "30 phút"))
check("a spec that changed after the check is caught", js("specs")["moved"] == ["docs/ROADMAP.md#G1"] and part("3-1-dat-coc")["changed"], js("specs"))
(p / "docs/specs/dat-lich.md").write_text(SPEC + "\nLời thêm ở phần khác.\n")
check("a change elsewhere in the spec is not", not js("specs")["moved"], js("specs")["moved"])
(p / "docs/specs/dat-lich.md").write_text(SPEC)
c, out, err = idev("plan", "leave", "docs/specs/dat-lich.md#5-bao-cao")
check("a part can be left out on purpose", c == 0 and part("5-bao-cao")["got"] == "out" and "- [-] 5 Báo cáo\n  - từ: docs/specs/dat-lich.md#5-bao-cao" in plan(), (out, err, plan()))

(p / "docs/ROADMAP.md").write_text(plan() + "- [ ] Cả spec\n  - từ: docs/specs/dat-lich.md\n"); c, out, err = idev("plan", "report", "handover")
check("an item for the whole spec does not count as covering its parts", part("3-2-hoan-coc")["got"] == "wide" and part("3-1-dat-coc")["got"] == "covered" and part("5-bao-cao")["got"] == "out" and "chỉ được nhận chung" in out, (spec(), out))
(p / "docs/ROADMAP.md").write_text(plan().replace("- [ ] Cả spec\n  - từ: docs/specs/dat-lich.md\n", ""))

# ---- đề xuất
turns(["true", """Đây là đề xuất.
**ITEM:** Khách huỷ sớm được hoàn đủ cọc
FROM: #3-2-hoan-coc
QUOTE: "Khách huỷ trước 24 giờ thì được hoàn đủ tiền cọc."
MUST: huỷ đúng 24 giờ trước thì vẫn được hoàn
CHECK: `npm test -- refund`
MUST: không hoàn hai lần cho một lịch
ASK: Hoàn về thẻ hay ví?
ITEM: Khách nhận tin nhắc
FROM: #5-bao-cao
QUOTE: Gửi tin nhắn cho khách trước giờ khám 2 tiếng.
MUST: tin tới trước giờ khám
ITEM: Khách đăng nhập bằng vân tay
FROM: #4-nhac-lich
QUOTE: Hỗ trợ đăng nhập bằng vân tay trên điện thoại
MUST: vân tay sai thì không vào được
ITEM: G1 Đặt cọc khi giữ lịchh
FROM: #3-1-dat-coc
QUOTE: Khách trả cọc 100.000 đồng để giữ lịch
MUST: có cọc
GAP: Spec không nói ai trả phí hoàn tiền"""])
before = plan(); c, out, err = idev("plan", "draft", "docs/specs/dat-lich.md"); dr = spec()["draft"]
check("proposing writes nothing into the plan", c == 0 and plan() == before, (c, err))
check("the agent is told which parts have no item", "#3-2-hoan-coc" in (home / "got").read_text() and "G1 Đặt cọc" in json.loads((home / "got").read_text().splitlines()[0]))
check("a quote that is not in the spec is caught", [r["real"] for r in dr["rows"]] == [True, True, False, True], dr)
check("a wrong anchor is corrected from the quote", dr["rows"][1]["from"] == "4-nhac-lich", dr["rows"][1])
check("an item the plan already has is pointed out", dr["rows"][3]["like"].startswith("G1"), dr["rows"][3]); check("gaps are kept", len(dr["gaps"]) == 1)
c, out, err = idev("plan", "take", dr["id"], "1")
check("taking one writes it with its source, conditions and check", c == 0 and "- [ ] Khách huỷ sớm được hoàn đủ cọc\n  - từ: docs/specs/dat-lich.md#3-2-hoan-coc\n  - phải đúng: huỷ đúng 24 giờ trước thì vẫn được hoàn\n    - kiểm: `npm test -- refund`\n  - phải đúng: không hoàn hai lần cho một lịch\n  - hỏi: Hoàn về thẻ hay ví?" in plan(), (err, plan()))
check("its part of the spec is covered now", part("3-2-hoan-coc")["got"] == "covered")
c, out, err = idev("plan", "take", dr["id"], "1"); check("it is not taken twice", out == "nothing added" and plan().count("hoàn đủ cọc") == 1, out)
c, out, err = idev("plan", "take", dr["id"], "all")
check("taking all skips what is not in the spec and what is there already", plan().count("Khách nhận tin nhắc") == 1 and "vân tay" not in plan() and "lịchh" not in plan(), plan())
idev("plan", "skip", dr["id"], "3,4"); check("dismissed ones go away", spec()["draft"]["rows"] == [], spec()["draft"])
loose = D.read_draft("ITEM: Một\nFROM: #a\nQUOTE: phần a có chữ\nMUST: x\nCHECK: `npm test`\nMUST: y\nCHECK: `npm test -- y`\nITEM: Hai\nFROM: #a\nQUOTE: phần a có chữ\nMUST: z\nCHECK: `sh t.sh`\nMUST: t\nCHECK: `sh t.sh`", "# T\n## a\nphần a có chữ\n", [])["rows"]
check("a check that covers everything is not taken as evidence for one thing", loose[0]["checks"] == {"1": "npm test -- y"} and loose[0]["loose"] == ["npm test"] and loose[1]["checks"] == {} and loose[1]["loose"] == ["sh t.sh"], loose)
turns(["true", "Tôi không thấy gì."]); c, out, err = idev("plan", "draft", "docs/specs/dat-lich.md", "agy"); check("an unreadable answer is an error, not an empty success", spec()["draft"]["state"] == "failed", spec()["draft"])
check("a spec outside the project is refused", idev("plan", "draft", "../x.md")[0] != 0)
c, out, err = idev("plan", "draft", "docs/specs/khong-co.md"); check("a spec that is not there is refused", c != 0 and "no such spec" in err, err)

# ---- tiến độ
sh("git add .; git commit -qm spec", 9)
d = js("delivery"); check("too little history gives no date", d["forecast"]["why"] == "thin" and "likely" not in d["forecast"], d["forecast"])
for n in range(1, 7):
    (p / "docs/ROADMAP.md").write_text(plan().replace(f"- [ ] V{n} ", f"- [x] V{n} ")); sh("git add .; git commit -qm v", 8 - n)
(p / "docs/ROADMAP.md").write_text(plan() + "- [x] Việc cũ ghi lại sau\n- [ ] Việc mới thêm\n"); sh("git add .; git commit -qm them", 1)
d = js("delivery"); f = d["forecast"]
check("a finished item counts on the day it was ticked", d["moves"]["done"].get(str(date.today() - timedelta(days=5))) == ["docs/ROADMAP.md#V3"], d["moves"])
check("an item that arrives already ticked does not raise the pace", f["finished"] == 7, (f, d["moves"]["done"]))
check("then there is a range, not one date", f["why"] == "" and str(date.today()) < f["likely"] <= f["late"], f)
check("scope that grew is counted", d["added"] == 3 and d["line"][0]["total"] == 11 and d["line"][-1]["total"] == 15, (d["added"], d["line"][0], d["line"][-1]))
check("one point for each day, up to today", len(d["line"]) == 21 and d["line"][-1]["day"] == str(date.today()), len(d["line"]))
(p / "docs/ROADMAP.md").write_text(plan() + "- [ ] Thêm sáng\n"); sh("git add .; git commit -qm sang"); (p / "docs/ROADMAP.md").write_text(plan().replace("- [ ] Thêm sáng", "- [x] Thêm sáng"))
d2 = js("delivery")["moves"]; today = str(date.today()); check("an item added and finished on the same day counts as both", len(d2["done"].get(today, [])) == 1 and len(d2["added"].get(today, [])) == 1, (d2, today))
sh("git checkout -q docs/ROADMAP.md; git reset -q --hard HEAD~1")
check("a part left out is not scope", d["total"] == 15, d["total"])
(p / "docs/ROADMAP.md").write_text(plan().replace("G2 Trang quản trị\n", "G2 Trang quản trị\n  - hỏi: Ai được vào?\n") + "- [ ] G4 Báo cáo\n  - dựa vào: G2\n- [ ] G5 Xuất tệp\n  - dựa vào: G4\n")
d = js("delivery"); check("what holds up the most comes first", d["stuck"][0]["ref"] == "docs/ROADMAP.md#G2" and d["stuck"][0]["blocks"] == 2 and d["stuck"][0]["say"] == "Ai được vào?", d["stuck"][:2])

# ---- báo cáo
c, out, err = idev("plan", "report", "handover"); lim, each = out.find("## Giới hạn"), out.find("## Từng yêu cầu")
check("a handover starts with what is not done, in the plan's language", c == 0 and 0 < lim < each and "Trang quản trị (chờ trả lời)" in out[lim:each], (err, out))
check("it gives the check, its date and its commit", "quá 15 phút thì nhả khung giờ: đạt ngày" in out and "commit" in out, out)
check("ticked without evidence is a limit, not a success", "V1 Việc 1 (chưa có bằng chứng)" in out[lim:each], out[lim:each])
check("parts left out are named", "Đã bỏ khỏi phạm vi" in out and "5 Báo cáo" in out[lim:each]); check("and it says how to check again", "grep -q ok src/pay.js" in out.split("## Tự kiểm lại")[-1], out)
check("it names no agent", "Claude" not in out and "Antigravity" not in out)
c, out, err = idev("plan", "report", "week"); check("a report without an AI costs nothing", c == 0 and "V6 Việc 6" in out and "Tóm tắt" not in out, (err, out))
c, out, err = idev("plan", "report", "client"); check("the client's report has only questions for the client", "Cần phía khách trả lời" in out and "Ai được vào?" in out and "Cần bạn" not in out, out)
turns(["true", "LINE: Có 15 mục chưa rõ [1]\nLINE: Trang quản trị đang chờ trả lời ai được vào [4]\nLINE: Dự án sẽ xong trước 2031 [2]\nLINE: Mọi việc đều tốt\nLINE: Một dữ kiện không có [99]"])
rows = [l for l in out.splitlines() if l.startswith("- ")]; c, out, err = idev("plan", "report", "week", "claude"); good, _, held = out.partition("Câu bị giữ lại")
check("a sentence that does not match its facts is held back", c == 0 and "đang chờ trả lời ai được vào" in good and "2031" not in good and "2031" in held and "Mọi việc đều tốt" in held and "Một dữ kiện không có" in held, (err, out))
turns(["true", "Tuần này ổn."]); c, out, err = idev("plan", "report", "today", "claude"); check("with no usable sentence the plain report comes back", c == 0 and "wrote no usable summary" in err and "## Phạm vi" in out, (err, out))
check("an unknown report is refused", idev("plan", "report", "nam")[0] != 0 and idev("plan", "report", "handover", "docs/khac.md")[0] != 0)
os.environ["IDEV_IN_TASK"] = "1"; check("a running task may read but not take", idev("plan", "specs")[0] == 0 and idev("plan", "take", dr["id"], "3")[0] != 0 and idev("plan", "draft", "docs/specs/dat-lich.md")[0] != 0); del os.environ["IDEV_IN_TASK"]
en = {"books": [{"file": "p.md", "title": "P", "items": [{"title": "Sign in"}]}]}; check("an English plan gets an English report", D.words_of(en) is D.EN and set(D.EN) == set(D.VI) and set(D.EN["states"]) == set(D.VI["states"]))

shutil.rmtree(home)
print("all good" if not bad else f"{bad} failed"); sys.exit(bool(bad))
