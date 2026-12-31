#!/usr/bin/env python3
"""Thử việc đếm và tắt skill, plugin, MCP server theo dự án, trong thư mục nhà nháp: python3 extras.py ĐƯỜNG_DẪN/idev-agent"""
import json, os, subprocess, sys, tempfile, time
from pathlib import Path

at = str(Path(sys.argv[1]).resolve())
(Path.home() / ".idev").mkdir(exist_ok=True)
tmp = tempfile.TemporaryDirectory(dir=Path.home() / ".idev", prefix="thu-")  # không để ở /tmp, vì idev-cost gộp thư mục tạm lại
home = Path(tmp.name).resolve()
env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig"), "PYTHONDONTWRITEBYTECODE": "1"}
for k in ("IDEV_HOME", "IDEV_IN_TASK"): env.pop(k, None)
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:900], flush=True)
def run(*a, p=None, **more):
    r = subprocess.run([sys.executable, at, "extras", str(p or proj), *a], env={**env, **more}, capture_output=True, text=True)
    return r.returncode, r.stdout, r.stderr
def survey(p=None):
    o = json.loads(run("--json", p=p)[1])
    return o, {x["id"]: x for x in o["items"]}
def git(*a, p=None): return subprocess.run(["git", "-C", str(p or proj), *a], env=env, capture_output=True, text=True, check=True).stdout

proj, few = home / "Labs/shop", home / "Labs/few"
for p in (proj, few):
    p.mkdir(parents=True)
    git("init", "-q", p=p)
(home / ".claude/skills/pdf-old").mkdir(parents=True); (proj / ".claude/skills/release").mkdir(parents=True)
(home / ".claude/settings.json").write_text(json.dumps({"enabledPlugins": {"clouds@market": True, "lsp@market": True}, "skillOverrides": {"banned": "off"}}))
(home / ".claude.json").write_text(json.dumps({"mcpServers": {"screen": {}, "quiet": {}}, "claudeAiMcpEverConnected": ["claude.ai Big Docs"]}))

NOW, SKILLS = time.time(), {"pdf-old": 900, "release": 900, "chart": 900, "clouds:deploy": 2000, "clouds:sql": 1500, "anthropic-skills:docx": 1200, "anthropic-skills:xlsx": 1200, "gone:thing": 900}
def write(p, name, n, *, model="claude-opus-5-6", ago=86400, extra=(), names=SKILLS, sub=False):
    t = iter(range(10**6)); base = {"cwd": str(p), "sessionId": name}
    row = lambda **d: json.dumps({**base, "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(NOW - ago + next(t))), **d}, separators=(",", ":"))
    put = lambda **a: row(type="attachment", attachment=a)
    text = "\n".join(f"- {k}: ".ljust(v - 1, "x") for k, v in names.items())
    rows = [put(type="skill_listing", content=text, names=list(names), isInitial=True, skillCount=len(names)),
            put(type="deferred_tools_delta", addedNames=["mcp__screen__click", "mcp__claude_ai_Big_Docs__read", "mcp__from-app__x", "WebSearch"], addedLines=["c" * 139, "d" * 139, "e" * 139, "w"]),
            put(type="mcp_instructions_delta", addedNames=["claude.ai Big Docs", "plugin:clouds:api"], addedBlocks=["i" * 2660, "p" * 280])]
    turn = lambda i, load, read, *use: row(type="assistant", message={"id": f"{name}-{i}", "model": model, "content": list(use), "usage": {"input_tokens": 5, "cache_creation_input_tokens": load, "cache_creation": {"ephemeral_1h_input_tokens": load}, "cache_read_input_tokens": read, "output_tokens": 100}})
    rows += [turn(0, 30000, 0), *(turn(i, 1000, 29000 + i * 1000) for i in range(1, n)), *(turn(100 + i, 1000, 50000, x) if x["type"] == "tool_use" else row(**x) for i, x in enumerate(extra))]
    f = home / ".claude/projects" / p.name / (f"boss/subagents/{name}.jsonl" if sub else f"{name}.jsonl")
    f.parent.mkdir(parents=True, exist_ok=True); f.write_text("\n".join(rows) + "\n")
use = lambda n, **x: {"type": "tool_use", "name": n, "input": x}
write(proj, "boss", 5, extra=[use("Skill", skill="chart"), use("mcp__screen__click"), {"type": "user", "message": {"content": "<command-name>/xlsx</command-name>"}}])
for i in range(4): write(proj, f"s{i}", 5)
write(few, "f", 5)

o, x = survey()
check("sessions and what they open with", (o["sessions"], o["opens"], o["enough"]) == (5, 30005, True), o)
check("a plugin is one item, with its skills and its server", x["plugin/clouds@market"]["tokens"] == round((2000 + 1500 + 280) / 2.8) and x["plugin/clouds@market"]["parts"] == ["clouds:deploy", "clouds:sql"], x["plugin/clouds@market"])
check("a server counts its tools and its instructions", x["mcp/claude.ai Big Docs"]["tokens"] == 1000, x["mcp/claude.ai Big Docs"])
check("where a skill comes from", [x[f"skill/{n}"]["source"] for n in ("pdf-old", "release", "chart", "anthropic-skills:docx")] == ["user", "project", "builtin", "account"])
check("use is seen: by the agent, by hand, by a server's tool", x["skill/chart"]["uses"] == 1 and x["skill/anthropic-skills:xlsx"]["uses"] == 1 and x["mcp/screen"]["uses"] == 1, x)
check("only what is unused and not on purpose is proposed", {k for k, v in x.items() if v["suggest"]} == {"plugin/clouds@market", "skill/pdf-old", "skill/anthropic-skills:docx", "mcp/claude.ai Big Docs"}, {k for k, v in x.items() if v["suggest"]})
check("what cannot be switched here is left out", not [k for k in x if "gone" in k or "from-app" in k or "lsp" in k], list(x))
whole = (30000 * 8 * 5 + 1000 * 8 * 22 + sum(29000 + i * 1000 for i in range(1, 5)) * .2 * 5 + 50000 * .2 * 2 + 5 * 4 * 27 + 100 * 20 * 27) / 1e6
part = 1000 * (8 * 5 + .2 * 22) / 1e6
check("its share of the cost: loaded once, then read from the cache", abs(x["mcp/claude.ai Big Docs"]["share"] - part / whole) < 1e-4, (x["mcp/claude.ai Big Docs"]["share"], part / whole))
check("too few sessions: nothing is proposed", survey(few)[0]["enough"] is False and not survey(few)[0]["tokens"])
check("the text says how to go on", "off unused" in run()[1] and "Too few sessions" in run(p=few)[1])

f = proj / ".claude/settings.local.json"
f.write_text('{"permissions": {"allow": ["Bash(ls)"]}, "deniedMcpServers": [{"serverName": "other"}]}')
before = (home / ".claude/settings.json").read_text(), (home / ".claude.json").read_text()
code, said, err = run("off", "unused")
d = json.loads(f.read_text())
check("turned off in the project's own file, the rest stays", code == 0 and d == {"permissions": {"allow": ["Bash(ls)"]}, "deniedMcpServers": [{"serverName": "other"}, {"serverName": "claude.ai Big Docs"}], "enabledPlugins": {"clouds@market": False}, "skillOverrides": {"pdf-old": "user-invocable-only", "anthropic-skills:docx": "user-invocable-only"}}, (said, err, d))
check("the settings of the host are untouched", before == ((home / ".claude/settings.json").read_text(), (home / ".claude.json").read_text()))
check("and Git does not see the file", "settings.local" not in git("status", "--porcelain", "-uall"), git("status", "--porcelain", "-uall"))
o, x = survey()
check("what is off stays in the list and can come back", x["skill/pdf-old"]["off"] and x["skill/pdf-old"]["here"] and not o["tokens"], x["skill/pdf-old"])
check("nothing left to propose", "nothing to turn off" in run("off", "unused")[1])
run("off", "mcp/screen"); run("off", "mcp/screen")
check("twice is once", [s["serverName"] for s in json.loads(f.read_text())["deniedMcpServers"]].count("screen") == 1)
run("on", "mcp/screen", "mcp/claude.ai Big Docs", "plugin/clouds@market", "skill/pdf-old", "skill/anthropic-skills:docx")
check("turned on again, the file is as it was", json.loads(f.read_text()) == {"permissions": {"allow": ["Bash(ls)"]}, "deniedMcpServers": [{"serverName": "other"}]}, f.read_text())
check("an unknown name changes nothing", run("off", "skill/nope")[0] == 1 and run("maybe", "skill/chart")[0] == 1)
write(proj, "s9", 2, names={**SKILLS, "banned": 600})
check("off in the settings of the host is not iDev's to turn on", survey()[1]["skill/banned"]["off"] and not survey()[1]["skill/banned"]["here"] and "not by iDev" in run("on", "skill/banned")[2], run("on", "skill/banned"))
check("a running task may not", run("off", "unused", IDEV_IN_TASK="1")[0] == 1)
f.write_text("{ broken"); check("a broken file is left alone", run("off", "skill/chart")[0] == 1 and f.read_text() == "{ broken")
f.write_text("{}"); git("add", "-f", str(f))
check("a file that is in Git is left alone", "committed" in run("off", "skill/chart")[2] and f.read_text() == "{}", run("off", "skill/chart"))
write(proj, "helper", 3, sub=True, extra=[use("Skill", skill="pdf-old")])
check("use by a subagent counts, its session does not", survey()[1]["skill/pdf-old"]["uses"] == 1 and survey()[0]["sessions"] == 6, survey()[0]["sessions"])
print("END", "ok" if not bad else f"{bad} failed")
sys.exit(bool(bad))
