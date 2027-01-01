#!/usr/bin/env python3
"""Thử phần đếm của idev-cost trên lịch sử nháp, không đụng lịch sử thật: python3 vscode/test/cost.py bin/idev-cost"""
import json, os, re, subprocess, sys, tempfile, time
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

REAL, bad, NOW = os.path.abspath(sys.argv[1]), 0, time.time()
RESET = int(NOW // 60 * 60 + 2 * 86400)
iso = lambda t: time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(t))
line = lambda **d: json.dumps(d, separators=(",", ":"))


def check(name, ok, more=""):
    global bad
    bad += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else more)


def call(ses, n, home, ago=3600, model="claude-opus-5-6", load=1_000_000, read=0, out=0, where="p"):
    return line(type="assistant", timestamp=iso(NOW - ago), cwd=f"{home}/{where}", sessionId=ses, message={"id": f"m-{ses}-{n}", "model": model, "usage": {"input_tokens": 0, "cache_creation_input_tokens": load, "cache_read_input_tokens": read, "output_tokens": out}})


way = lambda ses, how, provider="anthropic": line(type="api-request-route", provider=provider, credential=how, sessionId=ses)


# agy và codex giả: trả lời đúng hình dạng mà bản thật trả (agy 1.6.7, codex 0.180.0)
FAKE = """#!%s
import json, os, sys
f = os.path.expanduser("~/fake-" + os.path.basename(sys.argv[0]))
if not os.path.exists(f): sys.exit(1)
d = json.load(open(f))
if "agy" in f:
    print("Logged in as x@example.com" if "login" in sys.argv else json.dumps(d))
else:
    for l in sys.stdin:
        m = json.loads(l)
        if "id" in m: print(json.dumps({"id": m["id"], "result": d.get(m["method"], {})}), flush=True)
""" % sys.executable


class Mac:
    def __init__(self, root, name):
        self.name, self.home = name, root / name
        self.log = self.home / ".claude/projects/x"
        self.log.mkdir(parents=True)
        (self.home / "bin").mkdir()
        for n in ("agy", "codex"):
            (self.home / "bin" / n).write_text(FAKE)
            (self.home / "bin" / n).chmod(0o755)

    def run(self, *a, say=""):
        env = {**os.environ, "HOME": str(self.home), "IDEV_HOME": str(self.home / ".idev"), "PATH": f"{self.home}/bin:{os.environ['PATH']}"}
        env.pop("CODEX_HOME", None)
        p = subprocess.run([sys.executable, REAL, *a], env=env, input=say, capture_output=True, text=True)
        if p.returncode:
            sys.exit(p.stderr)
        return p.stdout

    def limit(self, pct, ago=60, who="A", scope=None):
        (self.home / ".claude.json").write_text(json.dumps({"oauthAccount": {"accountUuid": who, "organizationRateLimitTier": "default_claude_max_5x"}, "cachedUsageUtilization": {"accountUuid": who, "fetchedAtMs": (NOW - ago) * 1000,
            "utilization": {"limits": [{"group": "weekly", "percent_precise": pct, "resets_at": iso(RESET), "scope": scope}]}}}))


    def agy(self, **pools):
        """tên nhóm = (% tuần đã dùng, giờ đặt lại)"""
        (self.home / "fake-agy").write_text(json.dumps({"command": {"data": {"groups": [{"name": n.replace("_", " ") + " models", "buckets": [
            {"window": "weekly", "remaining_fraction": 1 - u / 100, "reset_time": iso(at)}, {"window": "5h", "remaining_fraction": 1, "reset_time": ""}]} for n, (u, at) in pools.items()]}}}))

    def codex(self, used, at, *rows, provider="openai", limits=True, model="gpt-6.2-sol", plan=True):
        d = self.home / ".codex/sessions/2027/01/01"
        d.mkdir(parents=True, exist_ok=True)
        if plan:
            (self.home / ".codex/auth.json").write_text("{}")
            w = lambda n, u, t: {"usedPercent": u, "windowDurationMins": n, "resetsAt": t}
            (self.home / "fake-codex").write_text(json.dumps({"account/read": {"account": {"type": "chatgpt", "email": "x@example.com", "planType": "plus"}}, "account/rateLimits/read": {"rateLimits": {}, "rateLimitsByLimitId": {"codex": {"primary": w(300, 7, at), "secondary": w(10080, used, at)}}}}))
        out = [{"type": "session_meta", "payload": {"session_id": "cx", "id": "cx", "cwd": f"{self.home}/p", "model_provider": provider, "thread_source": "user", "source": "exec"}}]
        for n, (where, fresh, read, wrote, text) in enumerate(rows):
            out += [{"type": "turn_context", "payload": {"cwd": f"{self.home}/{where}"}}, {"timestamp": iso(NOW - 600), "type": "token_usage_record", "payload": {"thread_id": "cx", "response_id": f"r{n}", "model": model, "usage": {"input_tokens": fresh + read + wrote, "cached_input_tokens": read, "cache_write_input_tokens": wrote, "output_tokens": text, "reasoning_output_tokens": text // 2}}},
                    {"type": "event_msg", "payload": {"type": "token_count", "rate_limits": {"limit_id": "codex", "primary": {"used_percent": 1}} if limits else None}}]
        (d / "rollout-x.jsonl").write_text("\n".join(json.dumps({"timestamp": iso(NOW - 600), **x}) for x in out) + "\n")


def everything(tmp, macs, days="0"):
    for m in macs:
        (tmp / f"{m.name}.ids").write_text(m.run("ids", m.name, days))
    macs[0].run("share", *(str(tmp / f"{m.name}.ids") for m in macs))
    for m in macs:
        (tmp / f"{m.name}.out").write_text(m.run("report", m.name, days, say=(tmp / f"{m.name}.ids.drop").read_text()))
    return json.loads(macs[0].run("merge", "", "--json", *(str(tmp / f"{m.name}.out") for m in macs)))


with tempfile.TemporaryDirectory(dir=Path.home() / ".idev", prefix="thu-") as t:  # không để ở /tmp, vì idev-cost gộp thư mục tạm lại
    t = Path(t).resolve()
    a, b = Mac(t, "a"), Mac(t, "b")
    put = lambda m, f, *rows: (m.log / f).write_text("\n".join(rows) + "\n")
    put(a, "1.jsonl", way("s1", "login"), call("s1", 1, a.home), call("s1", 1, a.home, out=0), call("s1", 2, a.home))
    put(a, "2.jsonl", way("s2", "key"), call("s2", 1, a.home))
    put(a, "3.jsonl", way("s3", "login"), way("s3", "key"), call("s3", 1, a.home))
    put(a, "4.jsonl", way("s4", "token", "customEndpoint"), call("s4", 1, a.home, model="qwen4-35b"))
    put(a, "5.jsonl", way("s5", "none"), call("s5", 1, a.home))
    put(b, "1.jsonl", way("s1", "login"), call("s1", 1, a.home), call("s1", 2, a.home))  # phiên của máy a, chép sang máy b
    put(b, "6.jsonl", way("s6", "login"), call("s6", 1, b.home, where="q"))
    a.limit(40, ago=60)
    b.limit(30, ago=9000)
    o = everything(t, [a, b])
    cost = {}
    for c in o["cells"]:
        x = cost.setdefault(c[14], [0, 0, 0])
        x[0] += c[6]; x[1] += c[11]; x[2] += c[15] or 0
    check("a call written on two lines counts once, a session copied to another Mac too", cost["plan"][0] == 4, cost)
    check("only an API key is billed in USD", cost["api"][:2] == [1, 5.0] and cost["api"][2] == 0, cost)
    check("a session signed in both ways is kept apart", cost["either"][0] == 1 and cost["either"][2] == 0, cost)
    check("a model of your own has tokens and no price", cost["own"][:2] == [1, 0], cost)
    check("a session that does not say counts as the plan the Mac is on", "s5" in [s["id"] for s in o["sessions"] if s["pay"] == "plan"])
    check("the newest reading of any Mac is the limit", o["limits"][0]["pct"] == 40 and o["limits"][0]["tier"] == "Max 5x", o["limits"])
    check("project shares add up to the measured limit", abs(cost["plan"][2] - 40) < 0.01, cost)
    q = next(p for p in o["projects"] if p["name"].endswith("q"))
    check("each project gets its part", abs(q["plan"] - 10) < 0.01, q)

    with open(a.log / "1.jsonl", "a") as f:
        f.write(call("s1", 3, a.home, ago=30) + "\n" + call("s1", 4, a.home, ago=20)[:80])
    o = everything(t, [a, b])
    check("new lines are read, a half written one waits", sum(c[6] for c in o["cells"] if c[14] == "plan") == 5)
    a.limit(50, ago=10)
    a.run("plan")
    n = a.run("ids", "a", "0")
    check("readings of the limit are kept", len(json.loads(n)["plan"]) == 1 and json.loads(n)["plan"][0][6] == 50, n[:300])

    c = Mac(t, "c")
    c.limit(20)
    put(c, "1.jsonl", way("l", "login"), *(call("l", n, c.home, ago=9000 - n * 10, load=1000, read=200_000, out=500) for n in range(40)))
    (c.log / "s/subagents").mkdir(parents=True)
    put(c, "s/subagents/2.jsonl", *(call("l", 100 + n, c.home, load=50_000, out=2000) for n in range(20)))
    o = everything(t, [c])
    kinds = {f["kind"]: f for f in o["findings"]}
    check("long sessions and large subagents are found", {"long", "helpers"} <= set(kinds), list(kinds))
    check("savings are given in the unit it is paid in", kinds["helpers"]["pay"] == "plan" and 0 < kinds["helpers"]["plan"] < 20, kinds.get("helpers"))
    put(c, "1.jsonl", way("l", "login"))
    (c.home / ".claude.json").unlink()
    x = Mac(t, "d")
    put(x, "1.jsonl", call("z", 1, x.home))
    o = everything(t, [x])
    check("without a plan it is USD", o["cells"][0][14] == "api" and not o["limits"], o["cells"])

    # Ba hãng, ba gói: cùng một bảng giới hạn, cùng cách chia phần, mỗi gói một tuần riêng
    e, soon = Mac(t, "e"), int(NOW // 60 * 60 + 86400)
    put(e, "1.jsonl", way("k", "login"), call("k", 1, e.home), call("k", 2, e.home, ago=5.5 * 86400))
    e.limit(40)
    e.agy(Gemini=(30, soon), Claude_and_GPT=(0, NOW + 1))
    e.codex(20, soon, ("p", 1_000_000, 0, 0, 0), ("q", 0, 10_000_000, 0, 200_000))
    o = everything(t, [e])
    lim = {(l["pay"], l["kind"]): l for l in o["limits"]}
    check("every provider shows its week and its 5 hours", set(lim) == {("plan", "weekly"), *((w, k) for w in ("google", "google2", "codex") for k in ("weekly", "session"))}, sorted(lim))
    check("with the same fields", len({tuple(sorted(l)) for l in o["limits"]}) == 1 and lim["google", "weekly"]["pct"] == 30 and lim["codex", "weekly"]["pct"] == 20 and lim["codex", "session"]["pct"] == 7 and lim["codex", "weekly"]["tier"] == "Plus", o["limits"])
    check("when each starts over", lim["google", "weekly"]["resets"] == soon == lim["codex", "weekly"]["resets"] and lim["plan", "weekly"]["resets"] == RESET, lim)
    check("and a pace", lim["google", "weekly"]["pace"] == 35.0 and lim["codex", "weekly"]["pace"] == 23.3, [l["pace"] for l in o["limits"]])
    check("one that is not running yet says so", lim["google2", "weekly"]["idle"] and not lim["google", "weekly"]["idle"])
    p = {x["name"]: x for x in o["projects"]}
    cx = sum(x["codex"] for x in p.values())
    # Giá 6.2-sol: dự án p 1M vào = $2, nhưng trên 272k nên gấp đôi = $4; q 10M đọc lại = $1 x 2, ra 0,2M = $2 x 1,5 -> $5
    check("Codex use is shared out by price, like Claude's", abs(cx - 20) < 0.01 and abs(next(x for n, x in p.items() if n.endswith("p"))["codex"] - 20 * 4 / 9) < 0.01, p)
    check("the plans are not added up", abs(sum(x["plan"] for x in p.values()) - 40) < 0.01 and not any(x["google"] for x in p.values()), p)
    check("each plan counts from its own week", sum(c[6] for c in o["cells"] if c[14] == "plan") == 1 and o["since"] <= soon - 7 * 86400)
    say = e.run("merge", "", str(t / "e.out"))
    check("the text names every provider", all(x in say for x in ("Claude Max 5x, weekly limit: 40% used", "Antigravity, Gemini weekly limit: 30% used", "Codex Plus, weekly limit: 20% used", "Claude and GPT weekly limit: 0% used, starts with the next use", "On the Codex plan: about 20%")), say)
    e.run("plan")
    (e.home / "fake-agy").unlink()
    o = everything(t, [e])
    check("without an answer the last reading stays", any(l["pay"] == "google" and l["pct"] == 30 for l in o["limits"]), o["limits"])
    for name, kw, want in (("x1", {"provider": "fake"}, "own"), ("x2", {"limits": False, "plan": False}, "api")):
        m2 = Mac(t, name)
        m2.codex(0, soon, ("p", 1000, 0, 0, 10), **kw)
        o = everything(t, [m2])
        check(f"Codex on {'another endpoint is not on the plan' if want == 'own' else 'an API key is in USD'}", [c[14] for c in o["cells"]] == [want], o["cells"])
# Lời khuyên hiện trên trang Cost qua từ điển: mọi câu, số ít lẫn số nhiều, phải có trong l10n/hosts.json.
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(REAL))
got = SourceFileLoader("co", REAL); m = module_from_spec(spec_from_loader("co", got)); got.exec_module(m)
shapes = [re.compile(r"[\d,]+".join(re.escape(x) for x in re.split(r"\{\d\}", s))) for k in json.loads((Path(__file__).resolve().parents[1] / "l10n/hosts.json").read_text()) for s in k.split("|")]
said = [x for _, say, fix in m.ADVICE.values() for x in (fix, *(say.format(calls=f"{n:,} call{'s' * (n > 1)}", compactions=f"{n:,} compaction{'s' * (n > 1)}", times="Once" if n == 1 else f"{n:,} times", first=48) for n in (1, 1234)))]
check("every piece of advice can be translated", all(any(s.fullmatch(x) for s in shapes) for x in said), str([x for x in said if not any(s.fullmatch(x) for s in shapes)]))
print("all good" if not bad else f"{bad} failed")
sys.exit(bad)
