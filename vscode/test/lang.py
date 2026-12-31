#!/usr/bin/env python3
"""Thử cài đặt ngôn ngữ của các bản phân tích với repo nháp, agent giả, không tốn token: python3 lang.py ĐƯỜNG_DẪN/idev-agent"""
import contextlib, io, json, os, re, shutil, subprocess, sys, tempfile
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
at = str(Path(sys.argv[1]).resolve())
home = Path(tempfile.mkdtemp()).resolve()
os.environ.update(HOME=str(home), GIT_CONFIG_GLOBAL=str(home / ".gitconfig")); os.environ.pop("IDEV_IN_TASK", None)
l = SourceFileLoader("a", at); a = module_from_spec(spec_from_loader("a", l)); l.exec_module(a)
def here(d, what="_run"):
    old, sys.argv = sys.argv, ["idev-agent", what, str(d)]
    try: a.main()
    finally: sys.argv = old
a.launch, os.setpgrp, a.cage = here, lambda: None, lambda cwd: []
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:1800], flush=True)
(home / ".local/bin").mkdir(parents=True)
for who in ("claude", "agy"):
    f = home / ".local/bin" / who
    f.write_text(f'''#!/usr/bin/env python3
import json, sys
from pathlib import Path
h = Path({str(home)!r}); rows = json.loads((h / "turns").read_text()); said = rows.pop(0); (h / "turns").write_text(json.dumps(rows))
text = sys.argv[2] if sys.argv[1] == "-p" else next(x for x in sys.argv if x.startswith("--print="))
with open(h / "got", "a") as g: g.write(json.dumps([{who!r}, text]) + "\\n")
if said == "HỎNG": sys.exit("hết hạn mức")
print(json.dumps({{"result": said, "response": said, "status": "SUCCESS", "subtype": "success", "session_id": "s", "conversation_id": "s"}}))
'''); f.chmod(0o755)
p = home / "nhap"; p.mkdir()
sh = lambda c: subprocess.run(["/bin/sh", "-ec", c], cwd=p, check=True, capture_output=True)
sh("git init -q -b main; git config --global user.name t; git config --global user.email t@t; mkdir -p docs/plans src")
(p / "docs/plans/so-tay.md").write_text("# Sổ tay\n\n- [x] Lưu từ khi học xong bài\n- [ ] Chip nguồn trên thẻ\n")
(p / "docs/specs").mkdir(); (p / "docs/specs/dat-lich.md").write_text("# Đặt lịch\n\n## Giờ mở cửa\n\nMở lúc 8 giờ.\n")
sh("printf 'mot\\nhai\\n' > src/luu.js; git add .; git commit -qm dau")
def idev(*x, lang=None, stdin=""):
    out, err, code, old, sin = io.StringIO(), io.StringIO(), 0, sys.argv, sys.stdin
    os.environ.pop("IDEV_LANGUAGE", None)
    if lang is not None: os.environ["IDEV_LANGUAGE"] = lang
    sys.argv, sys.stdin = ["idev-agent", x[0], str(p), *x[1:]], io.StringIO(stdin)
    try:
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err), contextlib.suppress(BrokenPipeError): a.main()
    except SystemExit as e: code = e.code if isinstance(e.code, int) else 1 if e.code else 0
    finally: sys.argv, sys.stdin = old, sin; os.environ.pop("IDEV_LANGUAGE", None)
    return code, out.getvalue().strip(), err.getvalue().strip()
turns = lambda *r: ((home / "turns").write_text(json.dumps(r)), (home / "got").unlink(missing_ok=True))
got = lambda: [json.loads(x)[1] for x in (home / "got").read_text().splitlines()]
VI, EN = "The owner chose Vietnamese", "The owner chose English"

for lang in (None, "auto", "", "xx; rm -rf /"):
    turns("ok"); idev("ask", "claude", lang=lang, stdin="Why?")
    check(f"language {lang!r} leaves the prompt as it was", "The owner chose" not in got()[0] and "in the language of the prompt" in got()[0], got())
turns("ok"); r = idev("ask", "claude", lang="vi", stdin="Why? Answer in the language this project's documents are written in."); t = got()[0]
check("a question gets the chosen language, said last", t.rstrip().endswith("exactly as given.") and VI in t and "Answer briefly, in Vietnamese." in t and "in the language of the prompt" not in t, (r, t))
turns("CLAIM 1: HOLDS - ok"); r = idev("plan", "challenge", "agy", lang="en"); check("a challenge of a Vietnamese plan can come in English", EN in got()[0], (r, got()))
turns("ITEM 1: DONE - it is there\nAT: src/luu.js:1", "ITEM 1: AGREE - yes"); r = idev("plan", "sweep", "start", lang="en"); g = got()
check("a sweep and its second opinion use one language", len(g) == 2 and all(EN in x for x in g), (r, g))
check("what a sweep puts into the plan stays in the plan's language", "GOAL and MUST go into the plan file" in g[0] and "GOAL and MUST go" not in g[1], g)
turns("ITEM: Mở lúc 8 giờ"); r = idev("plan", "draft", "docs/specs/dat-lich.md", "claude", lang="en"); check("items drafted for the plan keep the language of the spec", "The owner chose" not in got()[0] and "Write in the language of the spec" in got()[0], (r, got()))

turns("xong", "xong nữa", "lại", "thôi"); c, out, err = idev("task", "claude", lang="vi", stdin="Add a file"); g = got()[0]
check("a task answers in it, the code does not change language", VI in g and "code, comments, commit messages and documents you edit keep" in g, (out, err, g))
tid = out.split()[-1]
idev("reply", tid, stdin="More"); check("a reply that says nothing about it keeps it", VI in got()[1], got())
idev("reply", tid, lang="en", stdin="More"); check("a new choice counts from the next reply", EN in got()[2], got())
idev("reply", tid, lang="auto", stdin="More"); check("Auto takes it off again", "The owner chose" not in got()[3], got())

turns("ok"); idev("ask", "claude", lang="pt-br", stdin="Why?"); check("any of the languages can be chosen", "The owner chose Brazilian Portuguese" in got()[0] and "Answer briefly, in Brazilian Portuguese." in got()[0], got())
vi, en = idev("plan", "report", "week")[1], idev("plan", "report", "week", lang="en")[1]
check("a report follows the plan, or the choice", "## Phạm vi" in vi and "## Scope" in en and "## Phạm vi" not in en, (vi, en))
turns("LINE: One of two is done [1]."); r = idev("plan", "report", "week", "claude", lang="en"); check("its summary is asked for in the same language", "sentences in English" in got()[0] and EN in got()[0], (r, got()))

# Lớp bash: ssh không mang biến môi trường theo, nên lựa chọn phải nằm trong chính câu lệnh gửi đi.
top, box = Path(at).parent.parent, home / "box"; (box / "bin").mkdir(parents=True); (box / "path").mkdir()
shutil.copy(top / "bin/idev", box / "bin/idev"); (box / "hosts.conf").write_text("xa 192.0.2.1 u /tmp/x Xa\n"); (box / "projects.conf").write_text("thu xa /tmp/x/thu\n")
(box / "path/ssh").write_text(f'#!/bin/sh\necho "$*" >> {box}/sent\ncat >/dev/null\n'); (box / "path/ssh").chmod(0o755)
def far(lang):
    (box / "sent").unlink(missing_ok=True)
    env = {**os.environ, "PATH": f"{box}/path:{os.environ['PATH']}", "IDEV_CONF": str(box / "hosts.conf"), "IDEV_BOOK": str(box / "projects.conf"), "IDEV_CACHE": str(box / "c"), **({"IDEV_LANGUAGE": lang} if lang else {})}
    r = subprocess.run(["bash", str(box / "bin/idev"), "ask", "thu", "claude", "Why?"], env=env, capture_output=True, text=True)
    return ((box / "sent").read_text() if (box / "sent").exists() else "") + r.stderr
check("the choice travels to another host", "IDEV_LANGUAGE=en" in far("en"), far("en"))
check("every language does", all(f"IDEV_LANGUAGE={x}" in far(x) for x in a.LANGS), list(a.LANGS))
js = (top / "vscode/words.js").read_text(); offered = json.loads((top / "vscode/package.json").read_text())["contributes"]["configuration"]
offered = {k: v["enum"] for c in (offered if isinstance(offered, list) else [offered]) for k, v in c["properties"].items() if k in ("idev.language", "idev.displayLanguage")}
check("iDev, the extension and its settings know the same languages", json.loads(re.search(r"CODES = (\[.*?\])", js)[1].replace("'", '"')) == list(a.LANGS) and all(set(v) == {"auto", *a.LANGS} for v in offered.values()) and len(offered) == 2, (list(a.LANGS), offered))
check("anything else does not", "IDEV_LANGUAGE" not in far("$(touch /tmp/no)") and "IDEV_LANGUAGE" not in far(None) and "idev-agent" in far(None), far(None))
shutil.rmtree(home, ignore_errors=True)
print("all good" if not bad else f"{bad} failed"); sys.exit(bool(bad))
