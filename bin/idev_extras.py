"""Skill, plugin và MCP server mà phiên Claude Code của một dự án nạp sẵn: nặng bao nhiêu, có dùng không, và tắt riêng cho dự án đó.

Không chạy Claude để hỏi: đọc lịch sử phiên, nơi Claude Code tự ghi những gì nó đã đưa vào. Phiên nào nạp món gì thì tính cho đúng phiên đó.
Tắt là ghi vào .claude/settings.local.json của dự án, tệp riêng của máy này, không vào Git. Không gỡ, không xoá, không đụng cấu hình chung của máy.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import time
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

HOME = Path.home()
DAYS = 30
PER = 2.8  # ký tự cho một token ở phần này, đo trên phiên thật khi tắt từng món; /context của Claude Code báo thấp hơn
ENOUGH = 5  # ít phiên hơn thì chưa kết luận được là không dùng
SMALL = {"skill": 100, "plugin": 500, "mcp": 500}  # nhẹ hơn chừng này token thì tắt không đáng. Tắt plugin hay server là mất hẳn khả năng đó, nên phải nặng hơn mới gợi ý
ACCOUNT = "anthropic-skills"
HIDDEN = "user-invocable-only"  # agent không thấy, chủ vẫn gõ /tên được
OFF = ("off", HIDDEN)
LISTS = ("skill_listing", "deferred_tools_delta", "mcp_instructions_delta", "agent_listing_delta")
MARKS = tuple(f'"{x}"'.encode() for x in LISTS)
FROM = {"plugin": "plugin", "user": "your skills on this host", "account": "your claude.ai account", "project": "this project", "builtin": "Claude Code itself", "mcp": "MCP server"}


class Wrong(Exception):
    pass


def ledger():
    """Bảng giá và luật "thư mục nào thuộc dự án nào" lấy từ idev-cost, để hai nơi không nói khác nhau."""
    said = SourceFileLoader("idev_cost", str(Path(__file__).resolve().with_name("idev-cost")))
    m = module_from_spec(spec_from_loader("idev_cost", said))
    said.exec_module(m)
    return m


def load(f: Path, strict: bool = False) -> dict:
    try:
        d = json.loads(f.read_text()) if f.exists() else {}
        assert isinstance(d, dict)
        return d
    except (OSError, ValueError, AssertionError):
        if strict:
            raise Wrong(f"cannot read {f}: fix it first, iDev does not overwrite it")
        return {}


def part(d: dict, k: str, kind=dict):
    return d[k] if isinstance(d.get(k), kind) else kind()


def plain(server: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]", "_", server)


class Setup:
    """Những gì đang khai trên máy này, để biết món nào còn đó và tên thật của nó."""

    def __init__(self, project: Path):
        self.project, self.file = project, project / ".claude/settings.local.json"
        mine, shared, self.local = (load(f) for f in (HOME / ".claude/settings.json", project / ".claude/settings.json", self.file))
        layers = (mine, shared, self.local)
        self.plugins, self.skills = {}, {}
        for x in layers:
            self.plugins.update(part(x, "enabledPlugins"))
            self.skills.update(part(x, "skillOverrides"))
        self.denied = {s.get("serverName") for x in layers for s in part(x, "deniedMcpServers", list) if isinstance(s, dict)}
        state = load(HOME / ".claude.json")
        here = part(part(state, "projects"), str(project))
        names = [*part(state, "mcpServers"), *part(here, "mcpServers"), *part(load(project / ".mcp.json"), "mcpServers"), *(x for x in part(state, "claudeAiMcpEverConnected", list) if isinstance(x, str))]
        self.servers = {plain(n): n for n in names}
        self.stopped = set(part(here, "disabledMcpServers", list))  # chủ tự tắt bằng /mcp

    def plugin(self, name: str) -> str:
        return next((k for k in self.plugins if k.split("@")[0] == name), "")

    def skill(self, name: str) -> str:
        """Skill này từ đâu tới. Rỗng: không còn trên máy."""
        if name.startswith(ACCOUNT + ":"):
            return "account"
        at = name.replace(":", "/")
        if (HOME / ".claude/skills" / at).exists():
            return "user"
        return "project" if (self.project / ".claude/skills" / at).exists() or (self.project / f".claude/commands/{at}.md").exists() else "builtin"


def split_skills(a: dict) -> dict[str, int]:
    """Tên skill -> số ký tự nó chiếm trong danh sách."""
    text, at = a.get("content") or "", []
    for n in a.get("names") or []:
        if m := re.search(rf"^- {re.escape(n)}(?=:|$)", text, re.M):
            at.append((m.start(), n))
    at.sort()
    return {n: (at[i + 1][0] if i + 1 < len(at) else len(text)) - s for i, (s, n) in enumerate(at)}


def pieces(a: dict) -> dict[tuple[str, str], int]:
    """Một lần Claude Code đưa danh sách vào phiên: (loại, tên) -> số ký tự."""
    got, kind = {}, a.get("type")

    def add(k, n):
        got[k] = got.get(k, 0) + n

    if kind == "skill_listing":
        for n, c in split_skills(a).items():
            add(("skill", n), c)
    elif kind == "deferred_tools_delta":
        for n, l in zip(a.get("addedNames") or [], a.get("addedLines") or []):
            if n.startswith("mcp__"):
                add(("mcp", n.split("__")[1]), len(l) + 1)
        for n, l in zip(a.get("surfacedNames") or [], a.get("surfacedDefinitions") or []):  # vài công cụ được đưa vào trọn vẹn ngay
            if n.startswith("mcp__"):
                add(("mcp", n.split("__")[1]), len(json.dumps(l, ensure_ascii=False)))
    elif kind == "mcp_instructions_delta":
        for n, l in zip(a.get("addedNames") or [], a.get("addedBlocks") or []):
            add(("mcp", n), len(l))
    elif kind == "agent_listing_delta":
        for n, l in zip(a.get("addedTypes") or [], a.get("addedLines") or []):
            if ":" in n:
                add(("agent", n), len(l) + 1)
    return got


def used_in(m: dict):
    """Những món mà một câu trả lời của Claude đã gọi tới."""
    for b in m.get("content") or []:
        if not isinstance(b, dict) or b.get("type") != "tool_use":
            continue
        n, x = b.get("name") or "", b.get("input") or {}
        if n.startswith("mcp__"):
            yield "mcp", n.split("__")[1]
        elif n == "Skill" and isinstance(x.get("skill"), str):
            yield "skill", x["skill"].lstrip("/")
        elif n in ("Agent", "Task") and ":" in str(x.get("subagent_type") or ""):
            yield "agent", x["subagent_type"]


def sessions(project: Path, cost) -> list[Path]:
    """Tệp lịch sử của dự án này trong DAYS ngày, cũ trước. Tệp của subagent đi theo phiên mẹ."""
    f = cost.BASE / "projects.conf"
    rows = [l.split(None, 2) for l in f.read_text().splitlines() if l and not l.startswith("#")] if f.exists() else []
    where = cost.Where(next((r[1] for r in rows if len(r) == 3 and r[2].strip().rstrip("/") == str(project)), ""))
    since, got = time.time() - DAYS * 86400, []
    for folder in (HOME / ".claude/projects").glob("*"):
        for p in folder.glob("*.jsonl"):
            subs = [q for q in folder.glob(f"{p.stem}/subagents/**/*.jsonl")]
            new = [q for q in (p, *subs) if q.stat().st_mtime >= since]
            if not new:
                continue
            with open(p, "rb") as h:
                m = re.search(rb'"cwd":("(?:[^"\\]|\\.)*")', h.read(400_000))
            if m and where(json.loads(m[1]))[1] == str(project):
                got += new
    return sorted(got, key=lambda q: q.stat().st_mtime)


def read(files: list[Path], cost) -> dict:
    """Đọc các phiên: món nào được nạp, tốn bao nhiêu, dùng khi nào."""
    since = time.time() - DAYS * 86400
    size, spent, used, held, opens, seen, total, runs = {}, {}, {}, {}, [], set(), 0.0, 0
    for f in files:
        side, now, fresh, big, first, last = "/subagents/" in str(f), {}, set(), {}, 0, 0
        with open(f, "rb") as h:
            for l in h:
                listed = any(x in l for x in MARKS)
                if not listed and b'"usage"' not in l and b"<command-name>" not in l and b'"compact_boundary"' not in l:
                    continue
                try:
                    d = json.loads(l)
                except ValueError:
                    continue
                kind, ts = d.get("type"), cost.stamp(d.get("timestamp"))
                if d.get("subtype") == "compact_boundary":  # nén xong thì Claude Code đưa danh sách vào lại
                    now, fresh = {}, set()
                elif kind == "attachment" and listed:
                    a = d.get("attachment") or {}
                    if a.get("type") in LISTS:
                        if a["type"] == "skill_listing" and a.get("isInitial"):
                            now = {k: v for k, v in now.items() if k[0] != "skill"}
                        for k, v in pieces(a).items():
                            now[k] = now.get(k, 0) + v
                            fresh.add(k)
                            big[k] = max(big.get(k, 0), v)
                elif kind == "user" and ts >= since:
                    text = (d.get("message") or {}).get("content")
                    for n in re.findall(r"<command-name>/?([^<]+)</command-name>", text if isinstance(text, str) else json.dumps(text, ensure_ascii=False)):
                        used.setdefault(("skill", n.strip()), []).append(ts)
                elif kind == "assistant" and ts >= since:
                    m = d.get("message") or {}
                    for k in used_in(m):
                        used.setdefault(k, []).append(ts)
                    u = m.get("usage")
                    if not isinstance(u, dict) or m.get("id") in seen or m.get("model") in (None, "<synthetic>"):
                        continue
                    seen.add(m.get("id"))
                    n = lambda k: u.get(k) if isinstance(u.get(k), int) else 0  # noqa: E731
                    w, again = n("cache_creation_input_tokens"), n("cache_read_input_tokens")
                    w1 = min(n1, w) if isinstance(n1 := (u.get("cache_creation") or {}).get("ephemeral_1h_input_tokens"), int) else 0
                    whole = n("input_tokens") + w + again
                    total += cost.price(m["model"], ts, n("input_tokens"), w - w1, w1, again, n("output_tokens"), int(u.get("speed") == "fast")) or 0
                    if not first:
                        first = whole
                        if not side and whole < 120_000 and now:
                            opens.append(whole)
                    r = cost.rates(m["model"], ts, whole)
                    if r and now:
                        for k, v in now.items():  # món vừa vào, hay cache đã mất: ghi lại; còn lại là đọc từ cache
                            rate = r[2 if w1 else 1] if k in fresh or again < min(first, last or first) * 0.5 else r[3]
                            spent[k] = spent.get(k, 0) + v / PER * rate / 1e6
                            held.setdefault(k, set()).add(f)
                    fresh, last = set(), whole
        size.update(big)  # lần đưa vào nặng nhất trong phiên mới nhất: server nối lại giữa chừng chỉ đưa vào vài tên
        runs += not side and first > 0
    return {"size": size, "spent": spent, "used": used, "held": held, "opens": sorted(opens[-5:]), "total": total, "runs": runs}


def survey(project: Path) -> dict:
    """Mọi món, gộp theo thứ có thể tắt: một plugin chỉ tắt được cả gói."""
    cost, box = ledger(), Setup(project)
    got, items = read(sessions(project, cost), cost), {}

    def item(kind, name, source, off):
        return items.setdefault(f"{kind}/{name}", {"id": f"{kind}/{name}", "kind": kind, "name": name, "source": source, "off": off, "chars": 0, "spent": 0.0, "uses": 0, "last": 0, "in": set(), "parts": []})

    def home(k):
        """Món này thuộc về đâu. None: không còn, hoặc do ứng dụng đang chạy Claude tự đưa vào nên không tắt được từ đây."""
        kind, n = k
        if kind == "mcp":
            key = plain(n)
            if key.startswith("plugin_") or n.startswith("plugin:"):
                owner = next((p for p in box.plugins if key.startswith(f"plugin_{plain(p.split('@')[0])}_")), "")
                return item("plugin", owner, "plugin", not box.plugins[owner]) if owner else None
            real = box.servers.get(key)
            return item("mcp", real, "mcp", real in box.denied) if real and real not in box.stopped else None
        if ":" in n and (owner := box.plugin(n.split(":")[0])):
            return item("plugin", owner, "plugin", not box.plugins[owner])
        if kind == "agent" or (":" in n and not n.startswith(ACCOUNT + ":")):
            return None  # plugin đã gỡ
        return item("skill", n, box.skill(n), box.skills.get(n) in OFF)

    for k, v in got["size"].items():
        if x := home(k):
            x["chars"] += v
            x["spent"] += got["spent"].get(k, 0)
            x["in"] |= got["held"][k]
            if x["kind"] == "plugin" and k[0] != "mcp":
                x["parts"].append(k[1])
    alias = {n.split(":")[1]: n for kind, n in got["size"] if kind == "skill" and n.startswith(ACCOUNT + ":")}
    for (kind, n), when in got["used"].items():
        n = alias.get(n, n) if kind == "skill" else n
        if (kind, n) in got["size"] or kind != "skill" or ":" in n:  # lệnh có sẵn như /compact không phải skill
            if x := home((kind, n)):
                x["uses"] += len(when)
                x["last"] = max(x["last"], *when)
    # Món đã tắt ở đây thì phiên mới không còn ghi nó nữa, nhưng vẫn phải hiện để bật lại được.
    for n, on in part(box.local, "enabledPlugins").items():
        if not on:
            item("plugin", n, "plugin", True)
    for n, how in part(box.local, "skillOverrides").items():
        if how in OFF:
            item("skill", n, box.skill(n), True)
    for s in part(box.local, "deniedMcpServers", list):
        if isinstance(s, dict) and s.get("serverName"):
            item("mcp", s["serverName"], "mcp", True)
    enough, out = got["runs"] >= ENOUGH, []
    for x in items.values():
        x["tokens"], x["sessions"] = round(x.pop("chars") / PER), len(x.pop("in"))
        x["parts"] = sorted(set(x["parts"]))
        x["share"] = round(x.pop("spent") / got["total"], 5) if got["total"] else 0
        # Đồ đi kèm Claude Code và đồ của chính dự án là có chủ ý: vẫn tắt được, nhưng iDev không gợi ý.
        x["suggest"] = enough and not x["off"] and not x["uses"] and x["tokens"] >= SMALL[x["kind"]] and x["source"] in ("plugin", "user", "account", "mcp")
        x["here"] = x["off"] and off_here(box.local, x["kind"], x["name"])
        out.append(x)
    out.sort(key=lambda x: (x["off"], -x["tokens"], x["id"]))
    o = got["opens"]
    return {"days": DAYS, "sessions": got["runs"], "enough": enough, "opens": o[len(o) // 2] if o else 0, "items": out,
            "tokens": sum(x["tokens"] for x in out if x["suggest"]), "share": round(sum(x["share"] for x in out if x["suggest"]), 4)}


def off_here(local: dict, kind: str, name: str) -> bool:
    if kind == "plugin":
        return part(local, "enabledPlugins").get(name) is False
    if kind == "skill":
        return part(local, "skillOverrides").get(name) in OFF
    return any(isinstance(s, dict) and s.get("serverName") == name for s in part(local, "deniedMcpServers", list))


def private(project: Path, f: Path) -> None:
    """Tệp này là của riêng máy: đang nằm trong Git thì không đụng, chưa được bỏ qua thì ghi vào .git/info/exclude."""
    git = lambda *a: subprocess.run(["git", "-C", str(project), *a], capture_output=True, text=True)  # noqa: E731
    name = str(f.relative_to(project))
    if git("rev-parse", "--git-dir").returncode:
        return
    if git("ls-files", "--error-unmatch", name).returncode == 0:
        raise Wrong(f"{name} is committed in this project, so a change would reach everyone who uses it. Take it out of Git first")
    if git("check-ignore", "-q", name).returncode:
        at = Path(git("rev-parse", "--path-format=absolute", "--git-common-dir").stdout.strip()) / "info/exclude"
        at.parent.mkdir(exist_ok=True)
        old = at.read_text() if at.exists() else ""
        at.write_text(old + ("" if not old or old.endswith("\n") else "\n") + f"/{git('rev-parse', '--show-prefix').stdout.strip()}{name}\n")


def change(project: Path, words: list[str]) -> str:
    """off|on MÓN…, hoặc off unused"""
    do, want = words[0], words[1:]
    if do not in ("off", "on") or not want:
        raise Wrong("usage: idev extras PROJECT [off|on NAME… | off unused]")
    known = {x["id"]: x for x in survey(project)["items"]}
    if want == ["unused"] and do == "off":
        want = [k for k, x in known.items() if x["suggest"]]
        if not want:
            return "nothing to turn off: everything is used here, or there are too few sessions to tell"
    if odd := [w for w in want if w not in known]:
        raise Wrong(f"not found here: {', '.join(odd)}. Use the names that idev extras shows, such as skill/pdf")
    f = project / ".claude/settings.local.json"
    d = load(f, strict=True)
    if do == "on" and (far := [w for w in want if known[w]["off"] and not known[w]["here"]]):
        raise Wrong(f"{', '.join(far)}: turned off in the settings of this host or in the project's shared settings, not by iDev. Change it there")
    private(project, f)
    for w in want:
        kind, name = w.split("/", 1)
        key = {"plugin": "enabledPlugins", "skill": "skillOverrides", "mcp": "deniedMcpServers"}[kind]
        box = d.setdefault(key, [] if kind == "mcp" else {})
        if not isinstance(box, list if kind == "mcp" else dict):
            raise Wrong(f"{key} in {f} is not what Claude Code expects: fix it first")
        if kind == "mcp":
            box[:] = [s for s in box if not (isinstance(s, dict) and s.get("serverName") == name)] + ([{"serverName": name}] if do == "off" else [])
        elif do == "off":
            box[name] = False if kind == "plugin" else HIDDEN
        elif off_here(d, kind, name):
            del box[name]
        if not box:
            del d[key]
    f.parent.mkdir(exist_ok=True)
    at = Path(os.path.realpath(f))
    tmp = at.with_name(f".{at.name}.{os.getpid()}")
    tmp.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    if at.exists():
        os.chmod(tmp, at.stat().st_mode & 0o777)
    tmp.replace(at)
    return f"{do}: {', '.join(want)}. New sessions of this project follow it"


def ago(ts: float) -> str:
    n = int((time.time() - ts) / 86400)
    return "today" if n < 1 else "yesterday" if n == 1 else f"{n} days ago"


def percent(x: float) -> str:
    return f"{x * 100:.1f}%" if x >= 0.001 else "under 0.1%"


def table(project: Path) -> str:
    o = survey(project)
    if not o["items"]:
        return f"No Claude Code session here recorded what it loaded in the last {DAYS} days."
    out = [f"Claude Code sessions here open with about {o['opens'] / 1000:.0f}k tokens before any work ({o['sessions']} sessions in {DAYS} days)." if o["opens"] else f"{o['sessions']} sessions in {DAYS} days."]
    for x in o["items"]:
        state = f"off{'' if x['here'] else ' (not by iDev)'}" if x["off"] else f"used {x['uses']}x, last {ago(x['last'])}" if x["uses"] else "not used"
        out.append(f"  {x['id']:44} {'about ' + format(x['tokens'], ',') if x['tokens'] else 'unknown':>12} tokens  {state:28} {FROM[x['source']]}{', ' + str(len(x['parts'])) + ' skills' if x['parts'] else ''}{'  <- can go' if x['suggest'] else ''}")
    if o["tokens"]:
        out.append(f"Not used here: about {o['tokens']:,} tokens at every start, {percent(o['share'])} of what Claude Code used in this project. Turn them off here only: idev extras PROJECT off unused")
    elif not o["enough"]:
        out.append(f"Too few sessions to tell what is not needed: {o['sessions']}, iDev waits for {ENOUGH}.")
    out.append("A skill that is off can still be started by typing /its-name. A plugin or MCP server that is off is gone from this project until you turn it on.")
    return "\n".join(out)
