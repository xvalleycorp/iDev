"""Kiểm chính lệnh kiểm: cài từng lỗi nhỏ vào mã mà một mục đang dựa vào, xem lệnh kiểm có thấy không.
Ở đây chỉ chọn chỗ và đọc kết quả; chạy trong bản nháp và sandbox là việc của idev-agent."""
from __future__ import annotations
import ast
import random
import re
from collections import Counter
from pathlib import Path

MOST = 10  # số lỗi thử một lần
FLAWS = (
    ("flipped a comparison", r"(?<=\s)(===|!==|==|!=)(?=\s)", {"===": "!==", "!==": "===", "==": "!=", "!=": "=="}),
    ("moved a limit by one", r"(?<=\s)(<=|>=|<|>)(?=\s)", {"<=": "<", "<": "<=", ">=": ">", ">": ">="}),
    ("swapped and/or", r"(&&|\|\||(?<=\s)and(?=\s)|(?<=\s)or(?=\s))", {"&&": "||", "||": "&&", "and": "or", "or": "and"}),
    ("flipped true and false", r"\b(true|false|True|False)\b", {"true": "false", "false": "true", "True": "False", "False": "True"}),
    ("changed a number by one", r"(?<=[+*/-] )(\d+)\b", None),
    ("removed a not from a check", r"(?<=if )(not |!(?=\w))|(?<=if \()(!(?=\w))", {"not ": "", "!": ""}),
)
LEFT_OUT = "left out a step"
STEP = re.compile(r"\s+(?!(?:if|for|while|switch|return|catch|throw|with|yield|assert)\b)(?:await |self\.|this\.)?[A-Za-z_][\w.]*\(.*\);?\s*$")
TALK = re.compile(r"\b(log|logs|logger|logging|console|print\w*|debug|trace|warn\w*|NSLog|super)\b", re.I)  # bỏ đi thì không ai coi là lỗi
QUOTES = r'"(?:\\.|[^"\\\n])*"|\'(?:\\.|[^\'\\\n])*\''
MUTE = {"#": re.compile(rf'"""[\s\S]*?"""|\'\'\'[\s\S]*?\'\'\'|{QUOTES}|#[^\n]*'),
        "/": re.compile(rf'"""[\s\S]*?"""|/\*[\s\S]*?\*/|//[^\n]*|`(?:\\[\s\S]|[^`\\])*`|{QUOTES}')}


def bends(name: str, text: str, lines: list[int]) -> list[tuple[str, int, str, str, str]]:
    """Mọi chỗ cài được một lỗi trên các dòng này: (tệp, dòng, loại, dòng cũ, dòng mới). Bỏ qua chữ trong chuỗi và chú thích."""
    kind_of, rows, want, got = Path(name).suffix, text.split("\n"), set(lines), []
    quiet = [m.span() for m in MUTE["#" if kind_of in (".py", ".rb") else "/"].finditer(text)]
    at, k = 0, 0
    for n, line in enumerate(rows, 1):
        while k < len(quiet) and quiet[k][1] <= at:
            k += 1
        mute = [(a - at, b - at) for a, b in quiet[k:k + 200] if a < at + len(line)]
        at += len(line) + 1
        if n not in want or line.strip().startswith(("*", "--", "#", "import ", "from ", "using ")):
            continue
        for kind, find, swap in FLAWS:
            for m in re.finditer(find, line):
                if not any(a <= m.start() < b for a, b in mute):
                    got.append((name, n, kind, line, line[:m.start()] + (swap[m[0]] if swap else str(int(m[0]) + 1)) + line[m.end():]))
        if STEP.match(line) and not TALK.search(line) and not any(a <= len(line) - len(line.lstrip()) < b for a, b in mute):
            # Bỏ hẳn một lời gọi. Chỉ làm khi chắc mã còn chạy được, vì mã không dịch nổi thì lệnh kiểm nào cũng thấy.
            new = line[:len(line) - len(line.lstrip())] + ("pass" if kind_of == ".py" else ";")
            if kind_of == ".py" and parses(rows, n, new) or kind_of in (".js", ".mjs", ".cjs", ".jsx", ".ts", ".tsx", ".java", ".cs", ".c", ".cc", ".cpp", ".m", ".php") and line.rstrip().endswith(";") and whole(rows, n):
                got.append((name, n, LEFT_OUT, line, new + ("\r" if line.endswith("\r") else "")))
    return got


def whole(rows: list[str], n: int) -> bool:
    """Dòng này là trọn một câu lệnh: ngoặc khép đủ, và dòng trước đã kết thúc."""
    before = next((r.strip() for r in reversed(rows[:n - 1]) if r.strip() and not r.strip().startswith("//")), "{")
    return rows[n - 1].count("(") == rows[n - 1].count(")") and before.endswith((";", "{", "}", "*/"))


def parses(rows: list[str], n: int, new: str) -> bool:
    try:
        ast.parse("\n".join(rows))
        ast.parse("\n".join([*rows[:n - 1], new, *rows[n:]]))
        return True
    except (SyntaxError, ValueError, RecursionError):
        return False


def text_of(f: Path) -> str:
    return f.read_bytes().decode("utf-8", "surrogateescape")


def bend(f: Path, line: int, new: str) -> None:
    """Thay đúng một dòng, giữ nguyên mọi byte khác, kể cả kiểu xuống dòng."""
    rows = text_of(f).split("\n")
    rows[line - 1] = new
    f.write_bytes("\n".join(rows).encode("utf-8", "surrogateescape"))


def same(a: dict, b: dict) -> bool:
    return all(a[k] == b[k] for k in ("file", "kind", "old", "new"))


def flaw(s: tuple) -> dict:
    return {"file": s[0], "line": s[1], "kind": s[2], "old": s[3].strip(), "new": s[4].strip()}


def pick(spots: list[tuple], runs: list[dict], seed: str) -> list[tuple]:
    """Chọn lỗi để thử: lỗi lần trước lọt thì thử lại trước, lỗi chủ bảo vô hại thì thôi, còn lại rải đều các loại và các dòng.
    Cùng mã thì chọn như nhau, để chạy lại không ra kết quả khác."""
    old = [f for r in runs for f in r["flaws"]]
    fine, now = [f for f in old if f.get("harmless")], {(f["file"], f["kind"], f["old"], f["new"]): f for f in old}
    last = [f for f in now.values() if not f["caught"]]
    todo = [s for s in spots if not any(same(flaw(s), f) for f in fine)]
    random.Random(seed).shuffle(todo)
    got = [s for s in todo if any(same(flaw(s), f) for f in last)][:MOST]
    todo = [s for s in todo if s not in got]
    kinds, lines = Counter(s[2] for s in got), Counter(s[:2] for s in got)
    while todo and len(got) < MOST:
        s = min(todo, key=lambda s: (lines[s[:2]], kinds[s[2]]))
        todo.remove(s)
        got.append(s)
        kinds[s[2]] += 1
        lines[s[:2]] += 1
    return got


def left(item: dict, run: dict | None, since) -> dict | None:
    """Kết quả còn nói về hôm nay không: mã hay lệnh kiểm đã đổi thì phải thử lại."""
    now = {c for c in [item["check"], *item["own"].values()] if c}
    if not run or now and now != set(run["checks"]) or since(run["at"], run["files"] or None):
        return None
    real = [f for f in run["flaws"] if not f.get("harmless")]
    return {"id": run["id"], "when": run.get("ended") or run["started"], "tried": len(real), "caught": sum(f["caught"] for f in real), "places": run["places"], "note": run.get("note", ""),
            "missed": [{k: f[k] for k in ("n", "file", "line", "kind", "old", "new")} for f in real if not f["caught"]]}


def say(got: dict) -> str:
    """Kết quả cho dòng lệnh."""
    if not got["tried"]:
        return f"no flaw planted: {got['note'] or 'every one that was tried is marked harmless'}"
    out = [f"planted {got['tried']} small flaw{'s' if got['tried'] > 1 else ''} in the code behind it, one at a time, in a scratch copy. The check noticed {got['caught']}" + (f" ({got['note']})" if got["note"] else "")]
    for f in got["missed"]:
        out += [f"  {f['n']}. it still passes with this: {f['kind']} at {f['file']}:{f['line']}", f"     was: {f['old']}", f"     now: {f['new'] or '(nothing)'}"]
    if got["missed"]:
        out.append(f"add a test that fails for it, then prove the item again. If a flaw does no harm: idev plan PROJECT skip {got['id']} N")
    return "\n".join(out)
