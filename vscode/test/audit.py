#!/usr/bin/env python3
"""Thử idev-audit trên các repo nháp có cài sẵn lỗi. Không đụng dự án thật.   python3 vscode/test/audit.py bin/idev-audit"""
import json, os, random, re, string, subprocess, sys, tempfile, time
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

tool, bad = os.path.abspath(sys.argv[1]), 0
rnd = random.Random(7)
some = lambda n, more="": "".join(rnd.choice(string.ascii_letters + string.digits + more) for _ in range(n))


def check(name, ok, more=""):
    global bad
    bad += not ok
    print(("PASS " if ok else "FAIL ") + name, "" if ok else str(more)[:600], flush=True)


with tempfile.TemporaryDirectory() as tmp:
    home = Path(tmp).resolve()
    base, env = home / ".idev", {**os.environ, "HOME": str(home), "IDEV_HOME": str(home / ".idev"), "GIT_CONFIG_GLOBAL": "/dev/null", "GIT_AUTHOR_NAME": "a", "GIT_AUTHOR_EMAIL": "a@a", "GIT_COMMITTER_NAME": "a", "GIT_COMMITTER_EMAIL": "a@a"}
    base.mkdir()
    git = lambda p, *a, **e: subprocess.run(["git", *a], cwd=p, env={**env, **e}, check=True, capture_output=True, text=True).stdout
    call = lambda *a, say="": subprocess.run([sys.executable, tool, *a], env=env, input=say, capture_output=True, text=True)

    def report(*a):
        p = call("report", "m1", *a)
        if p.returncode:
            sys.exit(p.stderr)
        return json.loads(p.stdout)

    def put(p, **files):
        for n, t in files.items():
            f = p / n.replace("__", "/").replace("_dot_", ".")
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(t)

    hole, good, bare = home / "P/hole", home / "P/good", home / "P/có dấu cách"
    for p in (hole, good, bare):
        p.mkdir(parents=True)
    (base / "projects.conf").write_text(f"# x\nhole m1 {hole}\ngood m1 {good}\nbare m1 {bare}\nother m5 /x\n")
    (base / "checks.conf").write_text("hole network risk:src/auth\n")
    # Khoá giả được ghép lúc chạy, để tệp thử này không bị chính bộ dò báo
    ant, hub, tele, goog = "sk-" + "ant-api03-" + some(40, "-_"), "gh" + "p_" + some(36), str(rnd.randrange(10**9, 10**10)) + ":A" + "A" + some(33), "AI" + "za" + some(35)
    pem = "-----BEGIN " + "PRIVATE KEY-----\n" + some(64) + "\n" + some(64) + "\n-----END PRIVATE KEY-----\n"
    git(hole, "init", "-q", "-b", "main")
    put(hole, _dot_env=f"DB_PASSWORD={some(20)}\n")
    git(hole, "add", "-A"); git(hole, "commit", "-qm", "1", GIT_COMMITTER_DATE="2026-01-01T00:00:00", GIT_AUTHOR_DATE="2026-01-01T00:00:00")
    git(hole, "rm", "-q", "--cached", ".env")
    put(hole, src__a_dot_js=f"// một\nconst k = '{ant}'\nconst t = \"{hub}\"\n", src__b_dot_py=f"BOT = '{tele}'\nPARSE = '-----BEGIN PRIVATE KEY-----'\n", web_dot_js=f"key: '{goog}'\n", config__app_dot_pem=pem,
        vi_du_dot_md="sk-" + "ant-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx và gh" + "p_" + "a" * 36 + "\n", package_dot_json='{"dependencies": {"x": "^1"}, "scripts": {"test": "echo \\"Error: no test specified\\" && exit 1"}}', requirements_dot_txt="flask\nrequests==2.0\n",
        _dot_claude__settings_dot_json='{"permissions": {"allow": ["Bash(npm test)", "Bash(*)"], "defaultMode": "bypassPermissions"}}', _dot_mcp_dot_json=json.dumps({"mcpServers": {"x": {"env": {"API_KEY": some(30), "OTHER_KEY": "${OTHER_KEY}"}}}}))
    git(hole, "add", "src", "web.js", "config", "vi_du.md", "package.json", "requirements.txt", ".claude"); git(hole, "commit", "-qm", "2", GIT_COMMITTER_DATE="2026-01-02T00:00:00", GIT_AUTHOR_DATE="2026-01-02T00:00:00")
    os.utime(hole / ".mcp.json", (time.time() - 9 * 86400,) * 2)
    remote = home / "good.git"
    git(home, "init", "-q", "--bare", str(remote)); git(good, "init", "-q", "-b", "main"); git(good, "remote", "add", "origin", str(remote))
    put(good, _dot_gitignore=".env\n", _dot_env=f"API_KEY={some(20)}\n", README_dot_md="x", AGENTS_dot_md="x", a_dot_js="process.env.API_KEY", a_dot_test_dot_js="", package_dot_json='{"dependencies": {"x": "1"}}', package_lock="", _dot_env_dot_example="API_KEY=\n", tests__key_dot_pem=pem)
    (good / "package_lock").rename(good / "package-lock.json")
    git(good, "add", "-A"); git(good, "commit", "-qm", "1"); git(good, "push", "-q", "-u", "origin", "main")

    r = report()
    of = lambda r, scope: {i["code"]: i for i in r["items"] if i["scope"] == scope}
    h = of(r, "hole")
    check("keys are found, each with its kind and line", sorted(h["secret"]["where"]) == ["config/app.pem:1, private key", "src/a.js:2, Anthropic key", "src/a.js:3, GitHub token", "src/b.py:1, Telegram bot token"], h.get("secret"))
    check("a web key is a smaller matter", h["secret-web"]["where"] == ["web.js:1, Google API key"] and h["secret-web"]["level"] == "low", h.get("secret-web"))
    everything = json.dumps(r) + (base / "audit.json").read_text()
    check("no value of a key is ever written", not any(k in everything for k in (ant, hub, tele, goog, pem[30:60])))
    check("files with secrets: committed now, before, and unprotected", h["env"]["where"] == ["config/app.pem"] and h["env-past"]["where"] == [".env"] and h["env-loose"]["where"] == [".env"], [h.get(k) for k in ("env", "env-past", "env-loose")])
    check("rights of agents, and a key in their configuration", h["agent"]["n"] == 2 and h["agent-key"]["where"] == [".mcp.json: mcpServers.x.env.API_KEY"], (h.get("agent"), h.get("agent-key")))
    check("versions left open", h["lock"]["where"] == ["package.json", "requirements.txt, 1 of 2 without a version"], h.get("lock"))
    check("a sandbox exception, but not a risk line", h["gate"]["where"] == ["network"], h.get("gate"))
    check("no remote, old changes, no tests, no README", {"noremote", "dirty", "notest", "noreadme"} <= set(h) and h["noremote"]["where"] == ["2 commits"], set(h))
    check("a clean project has nothing", not of(r, "good"), of(r, "good"))
    check("a folder without git", "nogit" in of(r, "bare") and any(s["scope"] == "bare" for s in r["skipped"]))
    check("projects of other Macs are left alone", r["projects"] == ["hole", "good", "bare"])

    put(hole, docs__plans__security_dot_md="# security\n\n- [ ] Keys are committed to the repository: a.js:1. Revoke it.\n- [x] Dependencies are not pinned: package.json. Commit it.\n")
    seen = of(report("hole"), "hole")
    check("what is in the plan says so, with its item", seen["secret"]["planned"]["ref"].startswith("docs/plans/security.md#") and not seen["secret"]["planned"]["done"] and "planned" not in seen["agent"], seen["secret"])
    check("ticked in the plan but still there", seen["lock"]["planned"]["done"], seen["lock"])
    (hole / "docs/plans/security.md").unlink()
    check("gone from the plan, it is open again", "planned" not in of(report("hole"), "hole")["secret"])

    since = h["secret"]["since"]
    check("accepting hides it", call("accept", "hole|secret", "khoá thử").returncode == 0 and of(report("hole"), "hole")["secret"]["accepted"]["why"] == "khoá thử")
    put(hole, src__a_dot_js=f"// một\n// hai\nconst k = '{ant}'\nconst t = \"{hub}\"\n")
    check("moving a line does not bring it back", "accepted" in of(report("hole"), "hole")["secret"])
    put(hole, src__c_dot_js=f"const n = '{hub}'\n"); git(hole, "add", "src/c.js")
    now = of(report("hole"), "hole")["secret"]
    check("a new place does", "accepted" not in now and now["since"] == since, now)
    check("something not found cannot be accepted", call("accept", "good|secret", "x").returncode != 0)

    check("an AI review is kept with its commit", call("note", "good", "security", "claude", say="Ổn.").returncode == 0 and report("good")["reviews"]["good|security"]["behind"] == 0)
    put(good, b_dot_js="1"); git(good, "add", "-A"); git(good, "commit", "-qm", "2")
    check("and grows old as commits come", report("good")["reviews"]["good|security"]["behind"] == 1)

    (home / "a").write_text(json.dumps(report())); (home / "m5").write_text("")
    now = json.loads(call("state", "m1").stdout); r = report()
    check("a quick look tells which project moved on", now["rules"] == r["rules"] and now["stamps"] == r["stamps"] and now["stamps"]["bare"] == "" and len(now["stamps"]["good"]) == 40, now)
    text, data = call("merge", str(home / "a"), str(home / "m5")).stdout, json.loads(call("merge", "--json", str(home / "a"), str(home / "m5")).stdout)
    check("the summary leads with the serious ones", data["items"][0]["level"] == "high" and data["off"] == ["m5"] and "Not reached: m5" in text and text.startswith("Security: "), text[:300])
page = (Path(__file__).resolve().parents[1] / "media/audit.js").read_text().partition("const CHECKS")[2].partition("\n}\n")[0]
names = re.findall(r'\("([^"]+)", "(?:security|operations)", \w+\)', Path(sys.argv[1]).read_text())
check("the page announces every check there is", len(names) > 10 and sorted(names) == sorted(x for l in re.findall(r"\[(.*?)\]", page) for x in re.findall(r"'([^']+)'", l)), names)
sys.dont_write_bytecode = True; sys.path.insert(0, os.path.dirname(tool))
said = SourceFileLoader("au", tool); m = module_from_spec(spec_from_loader("au", said)); said.exec_module(m)
known = set(json.loads((Path(__file__).resolve().parents[1] / "l10n/hosts.json").read_text()))
said = [x for v in m.SAY.values() for x in v[2:]] + [x for v in m.UNCHECKED.values() for x in v] + names
check("every sentence of the audit can be translated", not set(said) - known, sorted(set(said) - known))
print("all good" if not bad else f"{bad} failed")
sys.exit(bad)
