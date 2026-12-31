#!/usr/bin/env python3
"""Thử idev-usage bằng tiến trình nháp, chạy ngay trên máy cần thử: python3 usage.py ĐƯỜNG_DẪN/idev-usage
Không dừng thứ gì không phải do bài này tạo ra."""
import os, socket, subprocess, sys, tempfile, time
from importlib.machinery import SourceFileLoader
from importlib.util import module_from_spec, spec_from_loader
from pathlib import Path

sys.dont_write_bytecode = True
l = SourceFileLoader("u", sys.argv[1]); u = module_from_spec(spec_from_loader("u", l)); l.exec_module(u)
bad = 0
def check(name, ok, more=""):
    global bad
    bad += not ok
    print("PASS" if ok else "FAIL", name, "" if ok else str(more)[:600], flush=True)

t = Path(tempfile.mkdtemp()).resolve()
(t / "x.c").write_text('''#include <unistd.h>
#include <stdlib.h>
#include <arpa/inet.h>
int main(int c, char **v) { if (fork()) _exit(0); setsid();
 if (c > 2 && atoi(v[2])) { struct sockaddr_in a = {.sin_family = AF_INET, .sin_port = htons(atoi(v[2]))}; a.sin_addr.s_addr = inet_addr("127.0.0.1"); connect(socket(AF_INET, SOCK_STREAM, 0), (void *)&a, sizeof a); }
 if (c > 3) for (;;) ; sleep(600); }''')
subprocess.run(["cc", "-w", "-o", t / "agy", t / "x.c"], check=True)
s = socket.create_server(("127.0.0.1", 0)); port = str(s.getsockname()[1])
def start(*a):
    subprocess.run([t / "agy", *a])
    time.sleep(0.5)
    return int(subprocess.run(["pgrep", "-nf", f"^{t}/agy"], capture_output=True, text=True).stdout)
alive = lambda p: subprocess.run(["kill", "-0", str(p)], capture_output=True).returncode == 0
quiet, busy, linked, gradle, stranger = start("--hub", "0"), start("--hub", "0", "spin"), start("--hub", port), start("org.gradle.GradleDaemon", "0"), start("--other", "0")
try:
    d = u.look()
    ids = {int(i["id"].split(":")[1]): i for i in d["items"] if i["kind"] in ("left", "daemon", "vscode")}
    check("abandoned Antigravity helper is offered", quiet in ids, d["items"])
    check("idle Gradle server is offered", ids.get(gradle, {}).get("kind") == "daemon")
    check("a busy helper is not", busy not in ids)
    check("a helper with a connection is not", linked not in ids)
    check("an unknown process is not", stranger not in ids)
    jobs = {int(x.split("\t")[0]) for x in u.out("launchctl", "list").splitlines() if x[0].isdigit() and not x.split("\t")[2].startswith(("com.apple.", "application."))}
    check("no service is ever offered", not jobs & set(ids), jobs & set(ids))
    check("memory is measured", d["groups"] and d["groups"][0]["mem"] > 100 * u.MB and d["total"] > 8 << 30)
    check("GPU is measured", 0 <= d.get("gpu", -1) <= 100 and d["gpuCores"] > 0 and all(0 <= g["gpu"] <= 110 for g in d["groups"]), {k: d.get(k) for k in ("gpu", "gpuMem", "gpuCores")})
    print("    ", d["gpu"], "% GPU,", [(g["name"], g["gpu"]) for g in d["groups"] if g["gpu"]], d["volumes"])
    r = u.free([f"left:{quiet}:Mon Jan 1 00:00:00 2001", f"left:{stranger}:x", f"daemon:{linked}:x", "model:no-such-model", "vscode:1:x", "other:1"])
    check("a reused pid, a stranger or a made-up id is refused", not any(x["ok"] for x in r) and all(map(alive, (quiet, stranger, linked))), r)
    r = u.free([ids[quiet]["id"], ids[gradle]["id"]])
    check("offered ones stop", all(x["ok"] for x in r) and not alive(quiet) and not alive(gradle), r)
    check("everything else keeps running", all(map(alive, (busy, linked, stranger))))
finally:
    subprocess.run(["pkill", "-f", f"^{t}/agy"])

# ổ ngoài: USB thường, APFS trong container, ổ cắm mà chưa mount, thư mục mạng có dấu cách
D = lambda **k: k
v = {x["name"]: x for x in u.volumes(D(AllDisksAndPartitions=[
    D(DeviceIdentifier="disk4", Size=9, Partitions=[D(DeviceIdentifier="disk4s1", VolumeName="EFI"), D(DeviceIdentifier="disk4s2")]),
    D(DeviceIdentifier="disk5", APFSPhysicalStores=[D(DeviceIdentifier="disk4s2")], APFSVolumes=[D(DeviceIdentifier="disk5s1", VolumeName="My Disk", MountPoint="/Volumes/My Disk")]),
    D(DeviceIdentifier="disk6", Size=77, Partitions=[D(DeviceIdentifier="disk6s1", VolumeName="EFI"), D(DeviceIdentifier="disk6s2", VolumeName="Backup")]),
    D(DeviceIdentifier="disk7", Size=5, Partitions=[D(DeviceIdentifier="disk7s1", VolumeName="iOS Simulator", MountPoint="/Library/x")])]), {"disk4", "disk6"},
    "/dev/disk5s1 on /Volumes/My Disk (apfs, local, read-only)\n//me@10.0.0.1/My Share on /Volumes/My Share (smbfs, nodev)\n/dev/disk3s1 on / (apfs, local)",
    "Filesystem 1024-blocks Used Available Capacity iused ifree %iused Mounted on\n/dev/disk5s1 100 60 40 60% 1 2 0% /Volumes/My Disk\n//me@10.0.0.1/My Share 200 50 150 25% 1 2 3% /Volumes/My Share\n")}
check("external and network volumes are read", set(v) == {"My Disk", "Backup", "My Share"} and v["My Disk"]["free"] == 40960 and v["My Disk"]["readonly"] and v["Backup"]["path"] == "" and v["Backup"]["total"] == 77
      and v["My Share"]["total"] == 204800 and v["My Share"]["from"] == "10.0.0.1/My Share", v)

home = u.HOME = t / "home"
for rel in (".npm/_cacache/a/b", ".gradle/caches/x", ".cache/uv/x", ".cache/huggingface/m", "real/x"):
    (home / rel).mkdir(parents=True); (home / rel / "f").write_bytes(b"x" * (30 << 20))
(home / "Library/Caches").mkdir(parents=True); (home / "Library/Caches/pnpm").symlink_to(home / "real"); (home / ".cache/uv/link").symlink_to(home / "real")
got = {i["id"] for i in u.disk()["items"]}
check("caches are listed, models and links are not", {"npm cache", "uv cache"} <= got and "pnpm cache" not in got and not any("ugging" in x for x in got), got)
u.CACHES["npm cache"] = (*u.CACHES["npm cache"][:2], "no-such-command")  # máy thử có thể đang chạy npm thật
p = subprocess.Popen(["/bin/sh", "-c", "sleep 60; : gradle"])
r = {x["id"]: x for x in u.clean(["npm cache", "uv cache", "Gradle cache", "pnpm cache", "../../x"])}
p.kill()
check("chosen caches are emptied", r["npm cache"]["ok"] and not list((home / ".npm/_cacache").iterdir()) and r["uv cache"]["ok"], r)
check("a cache in use, a link and an unknown name are left alone", not any(r[k]["ok"] for k in ("Gradle cache", "pnpm cache", "../../x")) and (home / ".gradle/caches/x/f").exists(), r)
check("files behind links and models survive", (home / "real/x/f").exists() and (home / ".cache/huggingface/m/f").exists())
subprocess.run(["rm", "-rf", str(t)])
print("FAILED" if bad else "ALL PASS", bad)
