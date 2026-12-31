#!/usr/bin/env python3
"""Thêm lịch sử ba tuần, một spec và một đề xuất của AI vào dự án nháp, để xem tab Spec và Delivery. Không cần Studio hay token.
python3 deliver-demo.py THƯ_MỤC  rồi  IDEV_TEST_IDEV=THƯ_MỤC/idev node look.js deliver THƯ_MỤC_ẢNH"""
import json, os, subprocess, sys, time
from pathlib import Path
root = Path(sys.argv[1]).resolve()
subprocess.run([sys.executable, str(Path(__file__).with_name("plan-demo.py")), str(root)], check=True, stdout=subprocess.DEVNULL)
home = root / "home"; p = home / "Labs/dat-lich"; env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig")}; env.pop("IDEV_IN_TASK", None)
def git(*a, day=0, **more): when = f"{int(time.time()) - day * 86400} +0700"; return subprocess.run(["git", *a], cwd=p, env={**env, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when, **more}, check=True, capture_output=True, text=True).stdout.strip()
(p / "docs/specs/dat-lich.md").write_text("""# Đặt lịch khám

Phần đặt lịch cho phòng khám.

## 3.1 Đặt cọc
Khách trả cọc 100.000 đồng để giữ lịch. Quá 15 phút chưa trả thì nhả khung giờ.

## 3.2 Hoàn cọc
Khách huỷ trước 24 giờ thì được hoàn đủ tiền cọc. Huỷ muộn hơn thì không hoàn.

## 4 Báo cho phòng khám
Khi khách huỷ, phòng khám nhận tin trong vòng 1 phút.

## 5 Bản đồ đường đi
Trang xác nhận có bản đồ tới phòng khám.
""")
(p / "docs/specs/kho-thuoc.md").write_text("# Kho thuốc\n\n## Nhập kho\nDược sĩ nhập thuốc theo lô và hạn dùng.\n\n## Cảnh báo hạn\nCòn 30 ngày thì báo.\n")
# Lịch sử của plan, dựng trên một nhánh phụ rồi ghép vào phía trước: commit thật của dự án nháp vẫn giữ nguyên.
extra = [f"- [ ] V{n} {t}" for n, t in enumerate(["Chọn chi nhánh", "Tìm bác sĩ theo khoa", "Lịch theo tuần", "Đổi giờ hẹn", "Huỷ lịch", "Gửi thư xác nhận", "Mã QR tại quầy", "Đánh giá sau khám"], 1)]
head = git("rev-parse", "HEAD"); real = (p / "docs/ROADMAP.md").read_text(); work = root / "su"; git("worktree", "add", "-q", "--detach", str(work), head)
def past(day, done, count):
    global parent
    (work / "docs/ROADMAP.md").write_text(real.replace("[x]", "[ ]") + "\n## Khách hàng\n\n" + "\n".join(l.replace("[ ]", "[x]") if n < done else l for n, l in enumerate(extra[:count])) + "\n")
    when = f"{int(time.time()) - day * 86400} +0700"; e = {**env, "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when}
    subprocess.run(["git", "add", "-A"], cwd=work, env=e, check=True); tree = subprocess.run(["git", "write-tree"], cwd=work, env=e, capture_output=True, text=True, check=True).stdout.strip()
    parent = subprocess.run(["git", "commit-tree", tree, *(["-p", parent] if parent else []), "-m", f"plan {day}"], cwd=work, env=e, capture_output=True, text=True, check=True).stdout.strip()
parent = ""
for day, done, count in ((21, 0, 5), (17, 1, 5), (14, 2, 6), (11, 3, 6), (8, 4, 8), (5, 5, 8), (2, 6, 8)): past(day, done, count)
git("worktree", "remove", "--force", str(work))
first = git("rev-list", "--max-parents=0", head); git("replace", "--graft", first, parent)
(p / "docs/ROADMAP.md").write_text(real + "\n## Khách hàng\n\n" + "\n".join(l.replace("[ ]", "[x]") if n < 6 else l for n, l in enumerate(extra)) + "\n"); git("add", "docs"); git("commit", "-qm", "spec")
(home / "turns").write_text(json.dumps([["true", """ITEM: Phòng khám biết ngay khi khách huỷ
FROM: #4-bao-cho-phong-kham
QUOTE: Khi khách huỷ, phòng khám nhận tin trong vòng 1 phút.
MUST: tin tới trong 1 phút kể cả khi khách huỷ lúc nửa đêm
CHECK: `npm test -- cancel-notice`
MUST: huỷ hai lần chỉ báo một lần
ASK: Báo qua Zalo hay email?
ITEM: Khách thấy đường tới phòng khám
FROM: #5-ban-do-duong-di
QUOTE: Trang xác nhận có bản đồ tới phòng khám.
MUST: bản đồ mở đúng chi nhánh đã đặt
ITEM: Khách đánh giá bác sĩ bằng sao
FROM: #5-ban-do-duong-di
QUOTE: Sau khi khám, khách chấm từ 1 đến 5 sao
MUST: chỉ người đã khám mới chấm được
GAP: Spec không nói phí hoàn tiền do ai chịu"""]]))
run = lambda *a: subprocess.run([str(root / "idev"), "plan", "dat-lich", *a], env=env, check=True, capture_output=True, text=True)
run("draft", "docs/specs/dat-lich.md", "claude"); print(root / "idev")
