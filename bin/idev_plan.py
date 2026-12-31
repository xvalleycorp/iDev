"""Đọc và sửa plan viết bằng Markdown nằm sẵn trong repo của dự án. Không biết gì về task hay agent.

Một mục là một dòng `- [ ]`, hoặc một hàng trong bảng có cột ✅/🟡/⬜. Dưới dòng `- [ ]` có thể ghi thêm:
  - từ: docs/specs/auth.md#tai-khoan-cu        (from:)
  - phải đúng: không tạo tài khoản trùng email  (must:, nhiều dòng được)
  - kiểm: `npm test -- auth`                    (check:, chỉ nhận lệnh trong dấu nháy ngược)
    Thụt vào dưới một dòng `phải đúng` thì lệnh đó là bằng chứng của riêng điều đó; ngang hàng thì cho cả mục.
  - dựa vào: G2, docs/ROADMAP.md#G3             (needs:, mục khác phải đứng vững thì mục này mới đứng vững)
  - tin: cổng thanh toán báo đúng một lần        (trust:, điều đang tin mà không kiểm)
  - hỏi: …                                      (question:)
  - quyết: …                                    (decided:)
"""
from __future__ import annotations

import hashlib
import os
import re
import subprocess
import unicodedata
from pathlib import Path

NAMED = re.compile(r"(^|/)(roadmap|backlogs?|plans?|orders?|specs?|todo|tasks|milestones?|sprints?)(/|[-_.][^/]*$)|[-_](plan|roadmap|backlog|todo|tasks)\.md$|(^|/)test[-_ ]?plan", re.I)
SKIP = {"node_modules", "build", "dist", "vendor", "Pods", "DerivedData", "worktrees", "templates"}
BOX = re.compile(r"^(\s*)(?:[-*+]|\d+[.)])\s+\[([ xX~/-])\]\s+(.*\S)\s*$")
BULLET = re.compile(r"^(\s*)(?:[-*+]|\d+[.)])\s+(.*\S)\s*$")
WORDS = {"from": "từ|nguồn|from|source", "must": "phải đúng|must", "check": "kiểm|check", "needs": "dựa vào|cần có|needs|depends on", "trust": "tin|giả định|trust|assume", "asks": "hỏi|question", "said": "quyết|quyết định|decided|decision"}
FIELD = re.compile("^(?:" + "|".join(f"(?P<{k}>{v})" for k, v in WORDS.items()) + r")\s*:\s*(?P<text>.+)$", re.I)
ICONS = {"done": "✅☑✔", "doing": "🟡🔄🚧", "todo": "⬜⏳🔲☐⚪", "cut": "🚫"}
MARKS = {" ": "todo", "x": "done", "X": "done", "~": "doing", "/": "doing", "-": "cut"}
SAY = {"vi": {"from": "từ", "must": "phải đúng", "check": "kiểm", "needs": "dựa vào", "trust": "tin", "said": "quyết", "asks": "hỏi"}, "en": {"from": "from", "must": "must", "check": "check", "needs": "needs", "trust": "trust", "said": "decided", "asks": "question"}}
MOST = 1_000_000


class Wrong(Exception):
    pass


def one(text: str) -> str:
    return " ".join(text.split())


def clean(text: str) -> str:
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)
    return one(re.sub(r"\*\*|__|`|~~", "", text))


def is_plan(name: str, named: re.Pattern = NAMED) -> bool:
    return bool(name and named.search(name)) and not any(x in SKIP or (x.startswith(".") and x != ".kiro") for x in Path(name).parts)


def files(project: Path, named: re.Pattern = NAMED) -> list[str]:
    """Tệp Markdown có tên hay thư mục cho thấy là plan. Bỏ thứ git bỏ, và thư mục ẩn trừ .kiro."""
    p = subprocess.run(["git", "ls-files", "-co", "--exclude-standard", "-z", "--", "*.md"], cwd=project, capture_output=True, text=True)
    if p.returncode == 0:
        names = p.stdout.split("\0")
    else:
        names = []
        for d, dirs, fs in os.walk(project):
            at = Path(d).relative_to(project)
            dirs[:] = [x for x in dirs if x not in SKIP and (not x.startswith(".") or x == ".kiro") and len(at.parts) < 5]
            names += [str(at / f) for f in fs if f.lower().endswith(".md")]
    return sorted({n for n in names if is_plan(n, named) and (project / n).is_file()})[:400]


def cells(line: str) -> list[str]:
    return [c.strip() for c in re.split(r"(?<!\\)\|", line.strip().strip("|"))]


def icon(cell: str) -> str:
    cell = cell.lstrip("* ")
    return next((k for k, v in ICONS.items() if cell[:1] and cell[0] in v), "")


def name_of(title: str, used: dict) -> tuple[str, str]:
    """(khoá, mã ghi sẵn). Khoá là mã ở đầu mục nếu có, không thì suy từ lời của mục."""
    m = re.match(r"([A-Z]{1,5}-?\d+(?:\.\d+)*)(?=[\s.:)])", title)
    key = m[1] if m else hashlib.sha1(re.sub(r"\W+", "", unicodedata.normalize("NFC", title).lower()).encode()).hexdigest()[:8]
    used[key] = used.get(key, 0) + 1
    return (key if used[key] == 1 else f"{key}-{used[key]}"), m[1] if m else ""


def parse(text: str) -> dict:
    lines, items, used, heads = [l.rstrip("\r") for l in text.split("\n")], [], {}, []
    title, fence, stack, i = "", "", [], 0

    def new(raw: str, mark: str, at: int, **more) -> dict:
        shown = clean(raw)
        key, own = name_of(shown, used)
        it = {"key": key, "id": own, "title": shown, "mark": mark, "line": at + 1, "end": at, "depth": 0, "section": " / ".join(h for _, h in heads),
              "kind": "box", "from": [], "must": [], "at": [], "own": {}, "check": "", "needs": [], "trust": [], "asks": [], "said": [], "notes": [], **more}
        items.append(it)
        return it

    while i < len(lines):
        line = lines[i]
        if m := re.match(r"\s*(```+|~~~+)", line):
            fence = "" if fence and m[1].startswith(fence) else fence or m[1][:3]
            i += 1
            continue
        if fence:
            i += 1
            continue
        if m := re.match(r"(#{1,6})\s+(.*\S)", line):
            deep, stack = len(m[1]), []
            if deep == 1 and not title:
                title, heads = clean(m[2]), []
            else:
                heads = [h for h in heads if h[0] < deep] + [(deep, clean(m[2]))]
        elif line.lstrip().startswith("|") and i + 1 < len(lines) and re.match(r"\s*\|?[\s:|-]*-[\s:|-]*$", lines[i + 1]):
            stack, start = [], i + 2
            i = start
            while i < len(lines) and lines[i].lstrip().startswith("|"):
                i += 1
            rows = [cells(l) for l in lines[start:i]]
            wide = max(map(len, rows), default=0)
            votes = [sum(1 for r in rows if len(r) > c and icon(r[c])) for c in range(wide)]
            if votes and max(votes) * 2 >= len(rows):
                col = votes.index(max(votes))
                for n, r in enumerate(rows):
                    words = [c for k, c in enumerate(r) if k != col and len(re.findall(r"[^\W\d_]", clean(c))) >= 3]
                    if len(r) > col and icon(r[col]) and words:
                        new(words[0], icon(r[col]), start + n, kind="row", col=col, notes=[clean(w)[:300] for w in words[1:2]])
            continue
        elif m := BOX.match(line):
            deep, at, raw = len(m[1].expandtabs(4)), i, m[3]
            stack = [s for s in stack if s[0] < deep]
            while i + 1 < len(lines) and lines[i + 1].strip() and len(lines[i + 1]) - len(lines[i + 1].lstrip()) > len(m[1]) and not BULLET.match(lines[i + 1]) and not re.match(r"\s*(```|~~~|\|)", lines[i + 1]):
                i += 1
                raw += " " + lines[i].strip()
            it = new(raw, MARKS[m[2]], at, depth=len(stack))
            stack.append((deep, it))
            it["end"] = i
        elif stack and line.strip():
            deep = len(line.expandtabs(4)) - len(line.expandtabs(4).lstrip())
            while stack and stack[-1][0] >= deep:
                stack.pop()
            if stack and (b := BULLET.match(line)):
                it, body = stack[-1][1], b[2]
                f = FIELD.match(unicodedata.normalize("NFC", body).replace("**", ""))
                kind = next((k for k in WORDS if f and f[k]), "")
                if it is items[-1]:
                    it["end"] = i  # phần của riêng mục, trước mục con đầu tiên
                if kind == "check":
                    c = re.fullmatch(r"`([^`]+)`.*", f["text"].strip())
                    if c and it.get("_at") and deep > it["_at"][0]:
                        it["own"].setdefault(str(it["_at"][1]), c[1].strip())  # thụt dưới một dòng `phải đúng`
                    elif c:
                        it["check"] = it["check"] or c[1].strip()
                    else:
                        it["notes"].append(clean(body)[:300])  # lời dặn xem bằng mắt, không phải lệnh
                elif kind:
                    it[kind].append(clean(f["text"]) if kind != "from" else f["text"].strip().strip("`"))
                    if kind == "must":
                        it["at"].append(i)
                    it["_at"] = (deep, len(it["must"]) - 1) if kind == "must" else None
                else:
                    it["notes"].append(clean(body)[:300])
        i += 1
    for it in items:
        it.pop("_at", None)
    return {"title": title, "items": items}


def load(project: Path) -> list[dict]:
    got = []
    for name in files(project):
        f = project / name
        try:
            if f.stat().st_size > MOST:
                continue
            p = parse(f.read_text(errors="replace"))
        except OSError:
            continue
        if p["items"]:
            got.append({"file": name, "title": p["title"] or Path(name).stem, "items": p["items"]})
    return got


# ---------------------------------------------------------------- sửa: mỗi lần một dòng, chỉ khi tìm đúng mục

def path_of(project: Path, name: str) -> Path:
    f = (project / name).resolve()
    if not f.is_relative_to(project.resolve()) or f.suffix.lower() != ".md" or ".git" in f.parts:
        raise Wrong(f"not a Markdown file in this project: {name}")
    return f


def split(ref: str) -> tuple[str, str]:
    name, _, key = ref.rpartition("#")
    if not name or not key:
        raise Wrong(f"not a plan item: {ref} (it looks like docs/ROADMAP.md#a1b2c3d4)")
    return name, key


def find(project: Path, ref: str) -> tuple[Path, list[str], dict]:
    name, key = split(ref)
    f = path_of(project, name)
    if not f.is_file():
        raise Wrong(f"no such plan: {name}")
    text = f.read_bytes().decode(errors="surrogateescape")
    it = next((x for x in parse(text)["items"] if x["key"] == key), None)
    if not it:
        raise Wrong(f"{name} has no item {key} any more, refresh and look again")
    return f, text.split("\n"), it


def save(f: Path, lines: list[str]):
    tmp = f.with_name(f".{f.name}.idev")
    tmp.write_bytes("\n".join(lines).encode(errors="surrogateescape"))
    os.chmod(tmp, f.stat().st_mode & 0o777 if f.exists() else 0o644)
    tmp.replace(f)


def tongue(lines: list[str]) -> str:
    return "vi" if re.search(r"[ăâđêôơưạảấầẩậắằẳặẹẻẽếềểệỉịọỏốồổộớờởợụủứừửựỳỵỷỹ]", "\n".join(lines), re.I) else "en"


def mark(project: Path, ref: str, to: str):
    f, lines, it = find(project, ref)
    n = it["line"] - 1
    if it["kind"] == "box":
        lines[n] = re.sub(r"\[[ xX~/-]\]", {"done": "[x]", "todo": "[ ]", "cut": "[-]"}[to], lines[n], count=1)
    else:
        old = next(c for c in lines[n] if any(c in v for v in ICONS.values()))
        lines[n] = lines[n].replace(old, ICONS[to][0], 1)
    save(f, lines)


def tell(project: Path, ref: str, kind: str, text: str, goal: int = 0):
    """Ghi một dòng `quyết:` hay `phải đúng:`… dưới mục."""
    f, lines, it = find(project, ref)
    if it["kind"] != "box":
        raise Wrong("this item is a table row, there is no place under it. Turn it into a `- [ ]` line to keep notes with it")
    pad = re.match(r"\s*", lines[it["line"] - 1])[0] + "  "
    at = it["end"]
    if goal:  # lệnh kiểm của riêng điều `phải đúng` thứ goal, thụt vào dưới nó
        if goal > len(it["at"]):
            raise Wrong(f"this item has {len(it['at'])} things that must hold, there is no number {goal}")
        if str(goal - 1) in it["own"]:
            raise Wrong("it already has a check, change it in the plan file")
        at = it["at"][goal - 1]
        pad = re.match(r"\s*", lines[at])[0] + "  "
    lines.insert(at + 1, f"{pad}- {SAY[tongue(lines)][kind]}: {one(text)}" + ("\r" if lines[0].endswith("\r") else ""))
    save(f, lines)


def reword(project: Path, ref: str, old: str, new: str):
    """Viết lại một dòng `phải đúng:`, giữ nguyên lệnh kiểm thụt dưới nó."""
    f, lines, it = find(project, ref)
    if old not in it["must"]:
        raise Wrong("that condition was changed in the meantime, look again")
    if not one(new):
        raise Wrong("the condition is empty")
    at = it["at"][it["must"].index(old)]
    m = re.match(r"(\s*(?:[-*+]|\d+[.)])\s+(?:\*\*)?[^:]+:(?:\*\*)?\s*)[^\r]*(\r?)$", lines[at])
    lines[at] = m[1] + one(new) + m[2]
    save(f, lines)


def settle(project: Path, ref: str, answer: str):
    """Trả lời các dòng `hỏi:` của mục: đổi thành `quyết:`, giữ câu hỏi."""
    f, lines, it = find(project, ref)
    word = SAY[tongue(lines)]["said"]
    for n in range(it["line"], it["end"] + 1):
        if m := re.match(r"(\s*[-*+]\s+)(?:\*\*)?(?:hỏi|question)(?:\*\*)?\s*:\s*(.*?)(\r?)$", unicodedata.normalize("NFC", lines[n]), re.I):
            lines[n] = f"{m[1]}{word}: {m[2]} → {one(answer)}{m[3]}"
    save(f, lines)


def add(project: Path, where: str, text: str, box: str = " ") -> str:
    """Thêm một mục sau mục đã chỉ, hoặc vào cuối tệp. Tệp chưa có thì tạo."""
    text = one(text)
    if not text:
        raise Wrong("the item is empty")
    if "#" in where:
        f, lines, it = find(project, where)
        if it["kind"] != "box":
            raise Wrong("this section is a table, add the row in the file")
        pad = re.match(r"\s*", lines[it["line"] - 1])[0]
        at = it["end"] + 1
        while at < len(lines) and lines[at].strip() and len(lines[at]) - len(lines[at].lstrip()) > len(pad):
            at += 1  # sau cả các mục con
    else:
        f = path_of(project, where)
        if not NAMED.search(str(f.relative_to(project.resolve()))):
            raise Wrong("iDev only reads plans whose name or folder says so, for example docs/plans/login.md or docs/ROADMAP.md")
        lines = f.read_bytes().decode(errors="surrogateescape").split("\n") if f.is_file() else [f"# {f.stem}", "", ""]
        f.parent.mkdir(parents=True, exist_ok=True)
        while len(lines) > 1 and not lines[-1].strip():
            lines.pop()
        if not BULLET.match(lines[-1]) and not lines[-1].startswith(" "):
            lines.append("")
        pad, at = "", len(lines)
        lines.append("")
    lines.insert(at, f"{pad}- [{box}] {text}" + ("\r" if lines[0].endswith("\r") else ""))
    save(f, lines)
    got = parse("\n".join(lines))["items"]
    return f"{f.relative_to(project.resolve())}#{next(x['key'] for x in got if x['line'] == at + 1)}"
