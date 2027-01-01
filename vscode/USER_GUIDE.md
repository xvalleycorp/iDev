# Hướng dẫn sử dụng iDev Extension

Tài liệu hướng dẫn chi tiết cách cài đặt và khai thác toàn bộ tính năng của **iDev Extension** trong VS Code.

---

## 1. Kiến trúc & Yêu cầu trước khi dùng

iDev gồm 2 thành phần phối hợp nhau:
1. **`idev` CLI & `idev-hub` (chạy nền trên từng máy macOS, Linux hoặc WSL2):** quản lý dự án, chạy phiên AI bền (qua ACP), đo tài nguyên máy, đọc lịch sử chi phí và kiểm tra bảo mật.
2. **iDev Extension (giao diện trong VS Code):** kết nối tới `idev-hub` trên máy hiện tại và các máy từ xa qua SSH/Tailscale để điều phối tập trung trên một màn hình.

### Yêu cầu
- VS Code `>= 1.100.0` trên macOS, Linux, hoặc Windows có WSL2.
- Đã cài `idev` trên máy điều phối và chạy `idev deploy` tới các máy tham gia.
- Đã cài ít nhất một agent CLI trên máy chạy việc: **Claude Code** (`claude`), **Antigravity** (`agy`), hoặc **Codex** (`codex`).
- Khuyến nghị cài thêm extension **Remote - SSH** của Microsoft nếu muốn mở & sửa mã trực tiếp trên máy từ xa.

### Cài đặt lần đầu
```sh
idev setup       # khởi tạo cấu hình trên máy đang ngồi
idev deploy      # triển khai CLI & idev-hub sang tất cả các máy trong hosts.conf
idev doctor      # kiểm tra kết nối SSH, tmux, agent, quyền đăng nhập
```
Sau đó cài extension từ Marketplace (hoặc cài bản `.vsix` nội bộ bằng `code --install-extension idev.vsix`).

---

## 2. Giao diện chính (Sidebar iDev)

Bấm biểu tượng **iDev** ở thanh Activity Bar bên trái. Có 3 khung chính:

### 2.1. Projects
Sắp xếp từ việc cần bạn nhất xuống từng máy:
- **Needs You:** gom mọi thứ đang chờ bạn quyết định (phiên chat chờ bấm duyệt quyền, task có câu hỏi, task làm xong chờ review/merge).
- **Favorites:** các phiên chat bạn đã bấm ngôi sao ★ (giữ nguyên thứ tự để mở nhanh).
- **Từng máy (ví dụ `laptop`, `build-server`):**
  - **Nhóm dự án (Groups):** tự tạo nhóm theo sản phẩm/khách hàng rồi kéo thả dự án vào (nhóm thuộc về đúng máy giữ dự án đó).
  - **Trong mỗi dự án** (tối đa 4 mục, mục rỗng tự ẩn):
    - **Plan:** mở trang quản lý kế hoạch, Spec và Delivery.
    - **Sessions:** các phiên chat đang mở (hiện trạng thái `working`, `needs approval`, `new reply`).
    - **Tasks:** các việc chạy nền trên nhánh Git riêng (`idev/<id>`) cùng Review/Challenge đi kèm.
    - **Localhost:** các web server đang chạy trên máy đó, tự động forward về `http://localhost:<CỔNG>` trên máy bạn đang ngồi.
  - **Others:** các git repo có sẵn trên máy nhưng chưa Attach vào danh bạ iDev.

**Mẹo thao tác nhanh trên cây Projects:**
- **Tìm kiếm không cần gõ dấu:** bấm kính lúp trên đầu bảng, nhấn `Cmd+F` khi đang ở cây, hoặc `Ctrl+Option+F` ở bất kỳ đâu (ví dụ gõ `dat coc` ra "Đặt cọc", `shop claude` ra các phiên Claude của dự án `shop`). Chọn **Show These in the Tree** để thu gọn cây, nhấn `Esc` để hiện lại hết.
- **Nhãn màu (Color Labels):** chuột phải vào dự án, nhóm, session hoặc task → **Color** (7 màu giống Finder + **No Color**). Chọn nhiều dòng để gắn một lượt.
- **Đổi tên nhanh:** chọn dòng rồi nhấn `F2`.

### 2.2. Files
Hiển thị cây tệp của dự án vừa chọn ở bảng **Projects** (kể cả dự án ở máy khác):
- Có trạng thái Git (`M`, `U`, `I`), tự làm mới khi agent sửa tệp.
- Bấm biểu tượng diff cạnh tệp để xem thay đổi từ commit cuối.
- Bấm kính lúp để tìm nhanh tệp theo tên.

### 2.3. Hosts
- **AI Quotas (ở ngay đầu bảng Hosts):** phân cấp theo nhà cung cấp:
  - **Claude Code:** hiện gói (ví dụ Max 5x), hạn mức tuần (`Weekly`), hạn mức theo nhóm model (nếu có) và cửa sổ 5 giờ (`5-hour`), kèm thanh mức dùng, tốc độ dùng (`pace`) và thời gian reset.
  - **Antigravity:** chia theo từng pool model (Gemini, Claude/GPT…) với `%` còn lại và giờ reset.
  - Bấm nút **Refresh** trên dòng AI Quotas để làm mới ngay; bấm vào từng dòng để mở trang **Cost** chi tiết.
- **Sức khỏe từng máy:** Memory, Swap (`moving` mới là dấu hiệu nghẽn, `not moving` là bình thường), CPU, GPU, Disk, ổ đĩa ngoài.
  - **Free Up Memory (biểu tượng tên lửa):** dừng an toàn các phiên rảnh/cache nặng (không bao giờ đụng dịch vụ nền hệ thống).
  - **Free Up Disk:** dọn bộ đệm tải lại được, không đụng dữ liệu hay model.
- **Tài khoản Agent trên từng máy:** bấm vào dòng `Claude Code` hoặc `Antigravity` dưới tên máy để **Sign In** hoặc **Switch Account** (tự đăng xuất trước, mở trình duyệt ở máy bạn và tự chuyển tiếp OAuth callback về máy từ xa). Chuột phải chọn **Sign Out** để đăng xuất.

---

## 3. Khung Chat Đa Agent, Hybrid & Context/AutoCompact

Bấm dấu **`+`** cạnh dự án (hoặc `Ctrl+Option+N`) để mở một phiên chat mới. Mỗi phiên là một tab độc lập, chạy bền trên máy giữ dự án.

### 3.1. Chuyển đổi Agent & Chế độ Hybrid
- **Đổi agent ngay trong phiên:** dùng menu chọn agent trên thanh tiêu đề (`Claude Code` / `Antigravity` / `Codex`). Có thể đổi kể cả khi agent đang chạy dở — iDev giữ nguyên lịch sử và tự gửi bản tóm tắt ngữ cảnh cho agent mới.
- **Định tuyến riêng 1 lượt:** gõ đầu câu `/claude ...`, `/agy ...`, hoặc `/codex ...`.
- **Hybrid: ON:** bấm nút `Hybrid` trên thanh tiêu đề. Khi agent hiện tại chạm giới hạn 5h/tuần hoặc lỗi đăng nhập, iDev tự chuyển sang agent khác đã cài và tiếp tục lượt đó.

### 3.2. Thanh công cụ dưới ô nhập
- **Chọn Model / Effort / Fast:** ngay góc trái dưới.
- **Vòng tròn Context (`%`) & Cấu hình AutoCompact:**
  - Bấm vào vòng tròn `%` để mở bảng **Context Usage** (kiểu `/context` của Claude Code):
    - **Lưới 50 ô màu (25×2):** nhìn ngay tỷ lệ chiếm chỗ của **System & tools**, **Memory & rules** (kèm danh sách từng file `CLAUDE.md`/`AGENTS.md` và số token), **Messages**, **Tool calls & outputs**, **Thinking**, **Autocompact buffer** và **Free space**.
    - **AutoCompact:** bật/tắt, chọn cỡ phiên theo token với Claude Code (`150k` đến `1M`, ban đầu `200k`), theo phần trăm với Antigravity và Codex, rồi chọn phạm vi:
      - **Host default:** áp dụng cho mọi phiên trên máy, với Claude Code thì đồng bộ với `~/.claude/settings.json`.
      - **This session:** ghi đè riêng cho phiên đang mở.
    - **Compact Now:** có thể gõ thêm ghi chú trọng tâm (ví dụ `giữ lại quyết định về API`) trước khi bấm **Compact Now** để gửi `/compact`.
- **Chế độ kiểm soát (biểu tượng Khiên):** đổi bằng chuột hoặc `Shift+Tab` (Manual/Default, Accept edits, Plan, Auto, Bypass permissions — chế độ Bypass luôn đòi xác nhận riêng).
- **Hàng đợi tin nhắn:** gửi tin lúc agent đang chạy sẽ vào hàng chờ; có thể bấm sửa tại chỗ, xóa, hoặc **Send Now** (mũi tên lên `↑` khi ô nhập trống để sửa tin cuối trong hàng).
- **Phím tắt soạn thảo:** `@` chèn tệp, `/` gọi lệnh của agent, `Cmd+V` dán ảnh chụp màn hình, `Shift+Enter` xuống dòng, `Esc` dừng lượt đang chạy.

---

## 4. Quản lý Plan, Specs & Delivery

Mở **Plan** dưới mỗi dự án (hoặc chuột phải dự án → **Open Plan**). Trang Plan có 4 tab:

1. **For You (mặc định):** chỉ hiện những việc cần bạn duyệt:
   - **Read the Next 5 Plans / Read All:** Claude rà các mục còn mở với mã hiện tại, Antigravity phản biện lại; những mục cả hai đồng ý có thể đóng hàng loạt bằng một nút bấm (**Close X Items**).
   - **Answer:** câu hỏi từ AI; câu trả lời của bạn được ghi thành quyết định vào plan.
   - **Intended, or a mistake?:** xác nhận hành vi đọc từ mã nguồn là cố ý hay lỗi.
   - **Judge finished work:** duyệt các task đã làm xong.
2. **All Items:** toàn bộ kế hoạch kèm thanh tiến độ nhiều trạng thái, chip lọc nhanh (`Needs you`, `Working`, `Holds`, `Out of date`, `Open goals`, `No evidence`, `To do`), 4 vạch kiểm chứng (Check, Review, Challenge, Owner), và khối **Independent challenge**.
3. **Spec (Quản lý Specs):**
   - **What the app does today (Built Specs):** bấm **Write Specs from Code…** để AI chia vùng ứng dụng và tự viết spec hiện trạng vào `docs/specs/built/` (được AI thứ hai phản biện). Bật **Keep up with the code by itself** để tự cập nhật khi mã thay đổi.
   - **From the spec to the plan:** hiển thị KPI & thanh tỷ lệ độ phủ giữa spec (`docs/specs/`, tệp PRD/requirements hoặc dòng `từ:`/`from:`) với Plan. Bấm **Propose Items…** để AI trích nguyên văn từ spec và đề xuất mục mới, hoặc **Leave Out** nếu cố ý không làm.
4. **Delivery:**
   - Dải KPI sức khỏe bàn giao (`% ticked`, `% holds today`, `% first-try pass`, thời gian chờ vs thời gian agent làm, số việc đang chờ bạn).
   - Biểu đồ đường bậc thang theo thời gian (di chuột xem số liệu từng ngày).
   - Xuất báo cáo **Today / This Week / Client / Handover** (mở ra dạng tài liệu để bạn chỉnh sửa trước khi gửi, iDev không tự gửi đi đâu).

---

## 5. Tasks, Challenge & Visual Report Viewer

- **New Task (chạy nền trên nhánh riêng):** chuột phải dự án → **New Task**. Agent sửa mã trên worktree `idev/<id>`, chạy lệnh `--check` trong sandbox, bạn có thể bấm **View Diff**, **Review** (bằng agent còn lại), **Reply**, **Check**, hoặc **Merge**.
- **Trang quyết định Challenge / Sweep / Task:**
  - Hiển thị KPI tổng quan, thanh phân bổ và bộ lọc theo trạng thái.
  - Các mục bị bác (**Refuted**) đẩy lên đầu kèm nút **Untick in Plan** và **Open in Plan** ngay trên thẻ.
  - Các lỗ hổng (**Gaps**) có nút **Add to Plan** một bấm.
  - Đường dẫn `file:line` và `` `path/to/file` `` trong giải thích đều bấm mở thẳng trong VS Code.
- **Visual Report Viewer:** mọi báo cáo AI (`Ask`, `Review`, `Cost Analysis`, `Security/Ops Review`, `Dependencies`) hiển thị kèm KPI tóm tắt, chip mục lục và từng mục `##` dạng card gập/mở được, có nút **Copy Markdown** và **Raw Markdown** dự phòng.

---

## 6. iDev Overview, Cost & Security/Ops Audit

- **iDev Overview** (nút bảng điều khiển trên đầu khung Projects/Hosts): gom trên 1 màn hình duy nhất:
  - KPI tổng (Hosts online, Claude weekly, Gemini weekly, Needs decision, Active agents, Plan completion).
  - Khối **Needs Your Decision** mở nhanh từng việc đang chờ.
  - **AI Quotas** & **Hosts Health**.
  - **AI Usage This Week** (biểu đồ cột 7 ngày + top dự án tốn token nhất).
  - Tiến độ **Project Plans** và **Recent Tasks & Challenges**.
- **Cost Report** (biểu tượng đồ thị): tách rõ 3 đơn vị thanh toán (`%` gói tuần, USD API key, token), biểu đồ theo ngày, tỷ trọng nạp mới / đọc cache / trả lời, và danh sách **Where to use less** (có nút **Add to Plan**).
- **Tối ưu token:** ba cách giảm. Phiên gọn và mở phiên nhẹ giảm vài phần trăm mỗi cách; chọn model thì tuỳ việc:
  - **Việc nào model nấy:** iDev tự chọn model theo loại việc, kiểm hỏng mới chuyển lên model lớn. Xem và đổi bằng `idev models DỰ_ÁN`.
  - **Phiên gọn:** phiên Claude Code được tóm tắt trước mốc 200k token; **Continue in New Session** mở phiên mới kèm bản tóm tắt ngắn.
  - **Mở phiên nhẹ:** trong trang Cost của một dự án, **What sessions open with** liệt kê skill, plugin, MCP server nạp sẵn; **Turn Off What Is Not Used** tắt những món không dùng, chỉ trong dự án đó.
  - Chi tiết: [Tối ưu token](https://idev.dxa.io.vn/vi/guide#token-optimisation).
- **Security and Operations** (biểu tượng khiên): quét chỉ đọc trên mọi máy và mọi dự án, biểu đồ phân bổ mức độ nghiêm trọng theo dự án, kiểm tra phụ thuộc (**Check Dependencies**), đưa vào Plan hoặc **Accept** 90 ngày kèm lý do.

---

## 7. Phím tắt tổng hợp

| Thao tác | Phím tắt (macOS) |
|---|---|
| Tạo phiên chat mới | `Ctrl+Option+N` |
| Nhảy tới phiên chat | `Ctrl+Option+O` |
| Chuyển cửa sổ sang dự án khác | `Ctrl+Option+P` |
| Tìm kiếm dự án / session / task | `Cmd+F` (trong cây) hoặc `Ctrl+Option+F` |
| Bỏ lọc cây | `Esc` (trong cây) |
| Đổi tên dự án / nhóm / session | `F2` (trong cây) |
| Đổi chế độ kiểm soát agent | `Shift+Tab` (trong ô chat) |
| Sửa tin cuối đang xếp hàng | `↑` (khi ô chat trống) |
| Dừng agent / đóng popup Context | `Esc` (trong khung chat) |
