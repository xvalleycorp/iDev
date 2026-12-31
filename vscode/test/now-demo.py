#!/usr/bin/env python3
"""Thêm một plan cũ đã được hai AI dọn vào dự án nháp do plan-demo.py dựng: python3 now-demo.py THƯ_MỤC"""
import json, os, subprocess, sys
from pathlib import Path
root = Path(sys.argv[1]).resolve(); home = root / "home"; p = home / "Labs/dat-lich"
env = {**os.environ, "HOME": str(home), "GIT_CONFIG_GLOBAL": str(home / ".gitconfig")}; env.pop("IDEV_IN_TASK", None)
def idev(*a):
    r = subprocess.run([sys.executable, str(root / "agent.py"), a[0], str(p), *a[1:]], env=env, capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode: sys.exit(r.stderr)
    return r.stdout
sh = lambda c: subprocess.run(["/bin/sh", "-ec", c], cwd=p, env=env, check=True, capture_output=True)
(p / "backlogs").mkdir()
T = ["Nhắc khách trước giờ khám một ngày", "Lưu lịch sử khám của khách", "Đăng nhập bằng Zalo", "Bản in phiếu khám cho máy in kim", "Khách đổi giờ mà không phải gọi điện", "Thống kê ca huỷ theo tuần", "Khách xem lại đơn thuốc cũ", "Xuất hồ sơ cho bảo hiểm", "Tải danh sách nhanh khi có hàng nghìn lịch", "Hiện số thứ tự khi khách tới"]
(p / "backlogs/dot-2.md").write_text("# Đợt 2: sau khi mở phòng khám\n\n" + "".join(f"- [ ] {t}\n" for t in T))
(p / "backlogs/y-tuong.md").write_text("# Ý tưởng\n\n- [ ] Gọi video với bác sĩ\n- [ ] Nhiều chi nhánh\n")
(p / "src/lich.js").write_text("".join(f"// dòng {n}\n" for n in range(60)))
sh("git add backlogs src/lich.js; git commit -qm 'dot 2'")
(home / "turns").write_text(json.dumps([["true", """ITEM 1: DONE - Việc chạy mỗi tối gửi lời nhắc cho lịch của ngày hôm sau.
AT: src/lich.js:12
ITEM 2: DONE - Mỗi lần khám xong được ghi vào hồ sơ của khách.
AT: src/lich.js:20
AT: src/book.js:1
ITEM 3: DROPPED - Đăng nhập giờ dùng số điện thoại, phần Zalo đã gỡ.
AT: src/lich.js:31
ITEM 4: DROPPED - Phiếu khám đã chuyển sang gửi qua tin nhắn.
AT: src/lich.js:40
ITEM 5: READY - Vẫn cần, khách chỉ huỷ được chứ chưa đổi được giờ.
ITEM 6: READY - Dữ liệu đã có, chưa có trang xem.
ITEM 7: DONE - Trang hồ sơ có mục đơn thuốc.
AT: src/lich.js:44
ITEM 8: OWNER - Cần biết bảo hiểm nào.
ASK: Phòng khám làm việc với hãng bảo hiểm nào? Có tên hãng thì làm theo mẫu của họ, chưa có thì để sau.
ITEM 9: UNSURE - Không có số liệu về số lịch thật.
ITEM 10: READY - Vẫn cần.
GOAL: Khách tự đổi giờ khám và biết mình đứng thứ mấy
ITEMS: 5, 10
MUST: đổi giờ xong thì giờ cũ trống lại ngay
CHECK: `node --test test/doi-gio.test.js`
MUST: số thứ tự không nhảy khi có người đổi giờ
GOAL: Chủ phòng khám xem được số ca huỷ của từng tuần
ITEMS: 6
MUST: ca đổi giờ không bị tính là ca huỷ"""],
    ["true", "ITEM 1: AGREE - src/lich.js:12 gửi cho mọi lịch của hôm sau\nITEM 2: AGREE - có ghi\nITEM 3: AGREE - không còn mã Zalo\nITEM 4: AGREE - không còn mẫu in\nITEM 7: DISAGREE - mục đó chỉ hiện đơn gần nhất, khách chưa xem được các đơn cũ hơn"]]))
print(idev("plan", "sweep", "start", "backlogs/dot-2.md"))
