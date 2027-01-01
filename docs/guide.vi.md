# Hướng dẫn sử dụng iDev

Đủ những gì bạn cần để cài iDev, cho AI agent chạy trên các máy của mình và quyết định thứ gì được vào mã nguồn. Tên nút và menu in **đậm** là tên trong giao diện tiếng Anh. Muốn iDev hiện tiếng Việt thì mở **iDev Settings** và chọn **Display Language**.

## iDev hoạt động ra sao

iDev có ba phần:

| Phần | Chạy ở đâu | Làm gì |
|---|---|---|
| Extension VS Code | Máy bạn đang ngồi | Hiện dự án, chat, plan, chi phí, tình trạng máy, và hỏi bạn những việc cần quyết |
| `idev-hub` | Mỗi máy giữ dự án | Giữ các phiên chat và khởi động agent. Chỉ nghe trên một socket riêng, không mở ra mạng |
| `idev` | Mọi máy | Dòng lệnh: tìm máy giữ dự án, chạy lệnh và giao việc ở đó |

Bốn từ gặp ở khắp nơi:

- **Host**: máy giữ dự án. Có thể là chính laptop của bạn, một máy chủ Linux, một máy Mac, hoặc WSL2 trên Windows.
- **Project** (dự án): một kho Git. Mỗi dự án chỉ nằm ở một máy.
- **Session** (phiên): một cuộc chat với agent, làm thẳng trong thư mục dự án.
- **Task**: việc agent làm ngầm trên nhánh Git riêng, tới khi bạn gộp vào.

Extension nối tới các máy khác bằng chính kết nối SSH của bạn. Không có máy chủ iDev ở giữa, cũng không có tài khoản iDev.

Bạn lo agent tốn kém? Đọc ngay [Tối ưu token](#tối-ưu-token).

## Chuẩn bị

Trên máy bạn đang ngồi:

- VS Code 1.100 trở lên, trên macOS, Linux, hoặc Windows có WSL2.
- `git`, `python3` từ 3.9, `rsync` và SSH.

Trên mỗi máy giữ dự án:

- `git`, `python3` từ 3.9, và Node.js kèm `npm`.
- `tmux`, để terminal không mất khi rớt mạng.
- Ít nhất một agent: Claude Code (`claude`), Antigravity (`agy`) hoặc Codex (`codex`).
- Trên Linux và WSL2: `bubblewrap`, nếu thiếu thì lệnh kiểm chạy không có sandbox.

Hiện nay mỗi agent làm được gì trong iDev:

| | Chat | Task chạy ngầm, soát, plan | Hiện quota |
|---|---|---|---|
| Claude Code | Có | Có | Có |
| Antigravity | Có | Có | Có |
| Codex | Có, cần `codex-acp` | Chưa | Có |

iDev được dùng hằng ngày trên macOS. Phần hỗ trợ Linux và WSL2 còn mới, ít được thử. Gặp chỗ hỏng thì xin [báo cho chúng tôi](https://github.com/xvalleycorp/idev/issues).

## Cài đặt

Trên Windows, làm bước 1 đến 4 trong WSL2, bước 5 ở Windows.

### 1. Tải iDev

```sh
git clone https://github.com/xvalleycorp/idev.git ~/idev
cd ~/idev
```

### 2. Khai các máy

```sh
cp hosts.conf.example hosts.conf
```

Mở `hosts.conf`, ghi mỗi máy một dòng. Dòng đầu là máy mặc định cho dự án mới.

```text
# tên           địa chỉ          user    thư-mục-dự-án         tên-khoá-máy
build-server    192.0.2.10       dev     /home/dev/projects    192.0.2.10
laptop          local            me      /Users/me/projects    My-Laptop
```

- Chỉ có một máy? Một dòng là đủ: dòng có chữ `local`.
- Khai cả máy bạn đang ngồi. Địa chỉ của nó là chữ `local`, cột cuối là tên máy: `scutil --get LocalHostName` trên macOS, `hostname -s` trên Linux và WSL2.
- Địa chỉ máy từ xa có thể là IP hoặc tên. Dùng [Tailscale](https://tailscale.com) thì ở đâu cũng vào được.

### 3. Nối các máy

```sh
bin/idev setup
ssh-copy-id -i ~/.ssh/id_ed25519.pub build-server
```

`setup` ghi `~/.ssh/idev.conf` và nạp nó từ `~/.ssh/config`, có sao lưu trước. Chạy `ssh-copy-id` một lần cho mỗi máy từ xa. Chưa có khoá thì tạo bằng `ssh-keygen -t ed25519`. Chỉ có dòng `local` thì bỏ qua bước này.

### 4. Cài lên mọi máy

```sh
bin/idev deploy
bin/idev doctor
```

`deploy` đặt iDev vào `~/.idev` trên từng máy, thêm lệnh `idev` và cài phần nối với Claude. Nó cũng thêm một đoạn ngắn có đánh dấu vào `~/.claude/CLAUDE.md` và `~/.gemini/GEMINI.md`, để agent biết dùng `idev`. Phần còn lại của hai tệp đó giữ nguyên.

`doctor` cho biết từng máy còn thiếu gì. Bổ sung rồi chạy lại.

### 5. Cài extension

```sh
code --install-extension SteveVU.idev
```

Hoặc tìm **iDev** trong mục Extensions. Trên Windows, extension tự tìm `idev` trong bản WSL2 mặc định; dùng bản khác thì đặt `idev.wslDistro`. Muốn sửa tệp ở máy từ xa như tại chỗ thì cài thêm **Remote - SSH** của Microsoft.

## Mười phút đầu tiên

1. Bấm biểu tượng **iDev** ở thanh bên trái. Bảng **Hosts** phải hiện đủ các máy với dấu xanh.
2. Dưới tên máy trong **Hosts**, bấm tên agent (Claude Code, Antigravity hoặc Codex) để đăng nhập. Trang của nhà cung cấp mở trong trình duyệt của bạn, kể cả khi agent ở máy khác.
3. Trong **Projects**, bấm **+** ở đầu bảng để thêm dự án: tạo mới, clone từ Git, gắn thư mục đã có trên máy, hoặc chép một thư mục từ máy này.
4. Bấm **+** cạnh dự án (hoặc `Ctrl+Alt+N`) rồi giao cho agent một việc.
5. Đóng tab đó, rồi mở lại phiên từ cây: cuộc trò chuyện vẫn còn, và nếu ở máy khác thì agent vẫn làm tiếp.
6. Bấm biểu tượng bảng điều khiển để mở **iDev Overview**, nơi gom mọi việc đang chờ bạn.

![iDev Overview: việc cần quyết, quota và tình trạng máy](images/shot-overview.webp)

## Thanh bên

### Projects

Xếp từ trên xuống, việc cần bạn nhất nằm trước:

- **Needs You**: agent xin quyền, agent hỏi, và việc đã xong chờ bạn đánh giá.
- **Favorites**: các phiên bạn đã gắn sao.
- **Từng máy**, gồm nhóm và dự án của bạn. Dưới mỗi dự án có **Plan**, **Sessions**, **Tasks** và **Localhost** (web server đang chạy ở đó). Dòng rỗng tự ẩn.
- **Others**: kho Git có trên máy nhưng chưa đưa vào iDev. Chuột phải, chọn **Add to iDev**.

Nên biết:

- **Search**: `Ctrl+Alt+F`. Không cần gõ dấu, gõ nhiều chữ để thu hẹp: `shop claude` ra các phiên Claude của dự án `shop`. **Show These … in the Tree** thu gọn cây, `Esc` để hiện lại hết.
- **Color**: chuột phải vào dự án, nhóm, phiên hay task. Tìm kiếm cũng nhận tên màu.
- **Nhóm**: chuột phải vào máy, chọn **New Group**, rồi kéo dự án vào.
- **Take Out of iDev** giữ nguyên tệp. **Remove Project** chuyển thư mục vào Thùng rác của máy đó sau khi bạn xác nhận.

### Files

Tệp của dự án bạn vừa bấm, ở máy nào cũng xem được, có dấu trạng thái Git. Bấm biểu tượng so sánh cạnh tệp để xem khác gì so với commit cuối. Danh sách tự cập nhật khi agent sửa.

Trong cửa sổ thường, tệp ở máy khác chỉ xem được. Muốn sửa, debug và dùng terminal ở đó thì mở cửa sổ nối tới máy ấy: **Open All Projects in One Window**, hoặc `Ctrl+Alt+P` để chuyển cửa sổ này sang dự án khác.

### Hosts

Quota của các gói AI, rồi tới bộ nhớ, swap, CPU, GPU, đĩa và tài khoản của từng máy. Xem phần [Chăm sóc các máy](#chăm-sóc-các-máy).

## Chat với agent

Mỗi phiên là một tab. Mở bao nhiêu cũng được, chúng chạy cùng lúc. Phiên sống ở máy giữ dự án: đóng tab, tắt VS Code hay rớt mạng thì việc ở máy khác vẫn chạy.

![Một phiên với Claude Code, đang mở bảng context](images/shot-chat.webp)

### Soạn và gửi

| Muốn | Làm |
|---|---|
| Nhắc tới một tệp | Gõ `@` |
| Dùng lệnh của agent | Gõ `/` |
| Gửi ảnh | Dán vào ô soạn |
| Xuống dòng | `Shift+Enter` |
| Dừng agent | `Esc` hoặc **Stop** |
| Lấy câu gợi ý đang hiện mờ | `Tab` hoặc `→` khi ô soạn trống. Sửa được trước khi gửi |
| Đổi model, effort | Các ô chọn dưới khung soạn |

**Khi agent đang làm**, tin mới vào hàng chờ. Sửa, xoá hoặc gửi ngay bằng các nút trên dòng của tin; ô soạn đang trống thì `↑` để sửa tin cuối. **Send Now** tuỳ agent: Claude Code đọc tin ở bước kế tiếp, Antigravity thì dừng bước đang chạy trước.

### Cho agent làm tới đâu

Nút hình khiên, hoặc `Shift+Tab`, đổi chế độ quyền. Tên chế độ do chính agent đặt: Claude Code có Manual, Accept edits, Plan, Auto và Bypass permissions. Bypass phải tự chọn trong danh sách và xác nhận, và không bao giờ được mang sang phiên mới.

Hai phiên trong cùng dự án sửa chung một bản mã. Việc cần tách riêng thì dùng task.

### Đổi agent

- Chọn agent khác ở đầu phiên, kể cả khi đang chạy giữa lượt. Cuộc trò chuyện giữ nguyên, agent mới nhận bản tóm tắt: các tin gần đây, tệp đã sửa và yêu cầu hiện tại. Đó là tóm tắt, không phải bản sao đầy đủ, nên điều gì không được sót thì hãy nhắc lại.
- Mở đầu tin bằng `/claude`, `/agy` hoặc `/codex` để gửi riêng tin đó cho agent khác.
- Bật **Hybrid: ON** thì iDev tự chuyển sang agent khác đã cài khi agent hiện tại hết hạn mức hoặc bị đăng xuất.

### Theo dõi context

Vòng tròn cho biết context đã đầy bao nhiêu. Bấm vào để xem thứ gì chiếm chỗ: hệ thống, tệp ghi nhớ, tin nhắn, công cụ. Ở đó bạn nén ngay được, kèm ghi chú cần giữ lại gì, chọn lúc nào AutoCompact chạy, cho cả máy hoặc riêng phiên này, hay làm tiếp bằng **Continue in New Session**. Phiên gọn thì đỡ tốn: xem [Giữ phiên gọn](#giữ-phiên-gọn).

### Sau khi khởi động lại hoặc rớt mạng

Các tab tự nối lại, hoặc bấm **Reconnect**. Tin bạn viết lúc mất kết nối được gửi khi nối xong, và chỉ gửi một lần. Lượt nào bị cắt ngang thì bấm **Resume** để agent làm tiếp.

Phiên không dùng tới sẽ đóng sau 30 phút để nhường bộ nhớ, sớm hơn khi máy thiếu bộ nhớ. Tin nhắn sau của bạn mở lại nó cùng toàn bộ lịch sử. Phiên tạo ngoài iDev nằm trong **Earlier Sessions**.

## Task chạy ngầm

Task cho agent một bản mã riêng trên nhánh `idev/<id>`. Bản bạn đang làm không bị đụng tới cho đến khi gộp.

1. Chuột phải vào dự án, chọn **New Task**. Nói bạn muốn gì và thế nào là xong. Agent chỉ thấy đoạn này, không thấy các cuộc chat của bạn.
2. Thêm **lệnh kiểm**, ví dụ `npm test`. Lệnh chạy khi agent làm xong. Hỏng thì agent nhận lỗi và sửa lại, tối đa hai lần.
3. Xem **Show Diff**, và chọn **Review with Other Agent** để có ý kiến thứ hai.
4. **Reply** để yêu cầu sửa, hoặc **Merge Branch** để gộp. **Clean Up Task** dọn phần còn lại.

Task có lệnh kiểm được bắt đầu bằng model rẻ hơn, kiểm hỏng mới chuyển lên model lớn: xem [Việc nào dùng model nào](#việc-nào-dùng-model-nào).

Làm bằng dòng lệnh:

```sh
id=$(idev task my-app claude --check "npm test" \
     --must "không bao giờ hoàn nhiều hơn số đã trả" \
     "Thêm hoàn tiền một phần. Xong khi đơn tách được hoàn theo từng món.")
idev show my-app $id
idev review my-app agy $id
idev merge my-app $id && idev drop my-app $id
```

### Khi nào không gộp được

- Lệnh kiểm hỏng, chưa chạy, hoặc chạy trên mã cũ. **Check Again on Newest Code** đưa commit mới nhất của dự án vào trước rồi kiểm lại.
- Agent sửa hoặc xoá bài test hay tệp build có sẵn. Bạn thấy đó là tệp nào và tự quyết.
- Task đụng đường dẫn bạn khai là rủi ro cao mà agent kia chưa soát đạt trên đúng bản này.

Vẫn có thể bấm **Merge Anyway**; lý do được ghi lại.

### Lệnh kiểm không chứng minh được gì

Sau khi kiểm đạt, iDev bỏ phần sửa đi rồi kiểm lại. Vẫn đạt nghĩa là lệnh kiểm không nói lên điều gì về phần sửa, và iDev báo cho bạn. Muốn thử cả khâu kiểm, `idev drill` cài một lỗi nhỏ vào bản nháp rồi xem lệnh kiểm hay lời soát có bắt được không.

Task bắt đầu từ commit cuối. Việc nào cần phần bạn vừa sửa thì commit trước.

## Tối ưu token

Agent đọc lại cả phiên ở mỗi bước. Vì vậy một việc tốn bao nhiêu phụ thuộc vào câu hỏi của bạn thì ít, mà vào ba thứ sau thì nhiều: model nào làm, phiên đã dài tới đâu, và phiên nào cũng nạp sẵn những gì trước khi bạn gõ chữ đầu tiên. iDev lo cả ba, rồi cho bạn xem kết quả theo đúng thứ bạn trả tiền.

| Token đi đâu | iDev làm gì | Bạn làm gì |
|---|---|---|
| Model lớn làm việc đơn giản | Bắt đầu mỗi việc bằng model vừa sức, kiểm hỏng mới chuyển lên model lớn | Cho task một [lệnh kiểm](#task-chạy-ngầm) có ý nghĩa |
| Phiên dài, bước nào cũng đọc lại từ đầu | Cho Claude Code tóm tắt phiên trước mốc 200k token, và gợi ý mở phiên mới khi như vậy rẻ hơn | Sang việc khác thì mở phiên mới |
| Skill, plugin, MCP server không ai dùng | Liệt kê theo từng dự án, kèm độ nặng và lần dùng cuối | Bấm một nút để tắt chúng trong dự án đó |
| Không biết token đi đâu | Cho xem mức dùng theo dự án, model, phiên, và chỗ dùng mà không được thêm gì | Mỗi tuần xem **Where to use less** trong [Cost](#chi-phí-và-quota) một lần |

Việc chọn model, cỡ phiên theo token và danh sách skill, plugin chỉ áp dụng cho Claude Code. Antigravity và Codex có AutoCompact và Continue in New Session.

### Việc nào dùng model nào

iDev tự chọn model và mức effort khi giao việc cho Claude Code:

| Việc | Bắt đầu với |
|---|---|
| Câu hỏi, viết spec từ mã, bản nháp, rà plan, báo cáo | Sonnet, medium |
| Task có lệnh kiểm | Sonnet, medium |
| Task không có lệnh kiểm | Opus, medium |
| Soát chéo và phản biện | Opus, high |
| Xét lại kết quả rà plan hay spec, tìm kẽ hở trong điều kiện, xem test thử tới đâu | Opus, medium |

Kiểm hỏng thì task làm tiếp với effort cao hơn trong cùng phiên. Vẫn hỏng thì Opus nhận việc ở một phiên mới, kèm lời giao, phần đã sửa và lỗi. Lệnh kiểm có ý nghĩa là thứ giúp bắt đầu bằng model rẻ mà vẫn yên tâm.

`idev models my-app` cho xem các lựa chọn này và chi phí các việc trong dự án. Muốn đổi: `idev models my-app use review opus medium`. `auto` để iDev chọn lại, `off` để dùng model mặc định của tài khoản, thêm `--all` thì áp cho mọi dự án trên máy đó. Ghi `--model` hay `--effort` trong một lệnh thì lệnh đó luôn thắng. Antigravity giữ model đặt trong `agy`.

Trong khung chat, iDev có thể gợi ý model trước tin đầu tiên. Sau đó thì không, vì đổi model là phải đọc lại cả cuộc trò chuyện.

### Giữ phiên gọn

- **Claude Code** đọc lại cả phiên ở mỗi bước, nên phiên càng dài thì mỗi bước càng tốn. iDev đặt sẵn một cỡ, ban đầu là 200k token, và Claude Code tự tóm tắt phiên khi gần tới cỡ đó, kể cả giữa lượt. Nhỏ thì đỡ tốn, lớn thì giữ được nhiều chi tiết hơn. Vòng tròn tính theo cỡ này. Cỡ bạn chọn cho cả máy cũng được ghi vào cấu hình của Claude Code trên máy đó, nên phiên trong terminal cũng theo. Khi bạn chưa chọn, iDev chỉ áp cỡ của nó cho phiên mở trong iDev.
- **Antigravity và Codex** bắt đầu nén ở một tỉ lệ phần trăm context của model. Bấm vòng tròn để đổi.
- **Continue in New Session** mở một phiên cùng agent, model và chế độ. Một bản tóm tắt ngắn đi kèm tin đầu tiên của bạn: phiên cũ bắt đầu từ việc gì, vài lượt trao đổi cuối và các tệp đã sửa. iDev lấy từ lịch sử, không hỏi AI. Phiên cũ giữ nguyên.
- Khi bạn quay lại một phiên Claude Code từ 100k token trở lên sau hơn một giờ, iDev gợi ý mở phiên mới, vì Claude phải nạp lại tất cả. Tắt bằng `idev.suggestModel`.

Muốn đổi cho mọi máy, đặt `idev.compactSize` trong Settings; cho một máy hoặc một phiên thì bấm vòng tròn. Trên mỗi máy, lựa chọn sau cùng có hiệu lực, còn phiên đã có cỡ riêng thì giữ cỡ đó. Máy đang tắt sẽ nhận cỡ mới khi bật lại.

| Cỡ | Hợp với |
|---|---|
| 100k đến 150k | Việc ngắn, tách rời nhau. Nhỏ quá lại tốn hơn, vì tóm tắt cũng tốn |
| 200k | Phần lớn công việc. Khi mô phỏng trên 485 phiên của chúng tôi, cỡ này rẻ nhất hoặc gần rẻ nhất |
| 300k đến 400k | Việc dài, không được mất chi tiết |
| tới 1M | Một việc cần rất nhiều tệp cùng lúc. Mỗi bước tốn hơn |

### Phiên mới nạp sẵn những gì

Claude Code nạp tên và mô tả của mọi skill, plugin, MCP server vào từng phiên, rồi đọc lại ở mỗi bước. Mở **Cost** rồi chọn một dự án: **What sessions open with** cho biết mỗi món nặng bao nhiêu và được dùng ở đây lần cuối khi nào.

![Phiên mới nạp sẵn những gì: skill, plugin, MCP server, độ nặng và lần dùng cuối](images/shot-tokens.webp)

**Turn Off What Is Not Used** tắt những món không ai dùng trong dự án này suốt 30 ngày, hoặc bạn bỏ tích từng món. iDev ghi vào `.claude/settings.local.json` của dự án, tệp này không vào Git: dự án khác vẫn còn đủ, và không có gì bị gỡ. Skill đã tắt vẫn chạy khi bạn gõ `/` và tên của nó; plugin hay MCP server đã tắt thì không dùng được ở đây cho đến khi bạn tích lại. Với connector bị tắt kiểu này, Claude Code ghi "blocked by enterprise policy"; đó chỉ là cấu hình này, không phải ai chặn bạn. Đồ đi kèm Claude Code và đồ của chính dự án có trong danh sách nhưng iDev không đề nghị tắt. Dùng dòng lệnh: `idev extras my-app`.

### Giảm được bao nhiêu

Giữ phiên gọn và mở phiên nhẹ, mỗi cách giảm được vài phần trăm, không phải một nửa. Dưới đây là số liệu từ dự án của chúng tôi, của bạn sẽ khác:

- **Skill và plugin:** thử với cấu hình của một dự án, phiên mới mở ra với 24,9 nghìn token thay vì 32,9 nghìn, ít hơn 24%. Tính trên toàn bộ mức dùng của một dự án, chúng tôi ước tính giảm 2 đến 4%.
- **Cỡ phiên:** tóm tắt trước mốc 200k token giảm ước tính 1 đến 5% mức dùng của một dự án.
- **Model:** chúng tôi chưa có số đo. Theo giá niêm yết tháng 12/2026, một token của Sonnet rẻ bằng nửa Opus. Cả việc có rẻ hơn hay không còn tuỳ lần đầu làm đúng nhiều hay ít. `idev models my-app` cho biết giá mỗi việc đã xong, để bạn thấy con số của chính mình.

Phần còn lại tuỳ ở bạn: lời giao rõ ràng và lệnh kiểm tốt thì nhiều việc đúng ngay lần đầu hơn, khỏi trả tiền hai lần.

## Plan có bằng chứng

iDev đọc plan đang có sẵn trong kho: `docs/ROADMAP.md`, `docs/plans/`, `backlogs/` và các tệp Markdown tương tự, có mục `- [ ]` hoặc bảng trạng thái. Không có cơ sở dữ liệu riêng. Mở **Plan** dưới dự án.

![Một plan có bốn mục đã tích, một mục đứng vững trên mã hôm nay](images/shot-plan.webp)

### Viết một mục mà iDev kiểm được

```md
- [ ] P8 Hoàn tiền một phần cho đơn tách
  - từ: docs/specs/thanh-toan.md#3-1-hoan-tien
  - dựa vào: P4
  - tin: cổng thanh toán báo đúng số tiền
  - phải đúng: không bao giờ hoàn nhiều hơn số đã trả
    - kiểm: `npm test -- refund-limit`
  - phải đúng: mỗi lần hoàn khách nhận một email
    - kiểm: `npm test -- refund-mail`
```

| Dòng | Nghĩa |
|---|---|
| `từ:` (`from:`) | Phần của spec mà mục này dựa theo |
| `dựa vào:` (`needs:`) | Mục khác phải đứng vững trước |
| `tin:` (`trust:`) | Điều bạn tin mà không kiểm |
| `phải đúng:` (`must:`) | Một điều phải đúng. Mỗi điều nên có `kiểm:` (`check:`) riêng, thụt ngay dưới |

### Ý nghĩa các trạng thái

| Trạng thái | Nghĩa |
|---|---|
| **Holds** | Mọi điều phải đúng đều có bằng chứng trên mã hôm nay |
| **Open goals** | Lệnh kiểm đạt, nhưng có điều phải đúng chưa có bằng chứng |
| **Out of date** | Đã từng đúng, sau đó mã đã đổi |
| **No evidence** | Chỉ có dấu tích |

**Check Again** chạy lại các lệnh kiểm. **Taken on trust** liệt kê những gì kết quả đang dựa vào mà không ai kiểm.

Bằng chứng chỉ đúng cho câu chữ lúc nó được kiểm. Bạn viết lại một điều kiện thì bằng chứng của nó hết hạn dù mã không đổi, và iDev cho thấy lúc đó nó được kiểm với câu nào. Mỗi mục cũng liệt kê cả những điều các mục bên dưới nó đang tin, và bạn được báo khi agent tự đổi điều kiện, lệnh kiểm hay dấu tích trong plan.

### Bạn đang ở bước nào

Tab nào của trang Plan cũng mở đầu bằng cùng một dải. Dải này có năm bước, đánh dấu bước đang chờ bạn và bước AI đang làm. Bấm vào bước nào thì tới chỗ đó.

| Bước | Ai làm | Việc gì |
|---|---|---|
| 1. Describe | AI | Viết ra app hôm nay đang làm gì. Không bắt buộc, dành cho dự án có mã mà chưa có tài liệu |
| 2. Decide | Bạn | Chọn chỗ trông lạ là cố ý hay lỗi, và trả lời câu hỏi |
| 3. Plan | Bạn | Các mục nói điều gì phải đúng. Lỗi tìm ra ở bước 2 được thêm vào đây |
| 4. Agents work | AI | Mỗi mục bạn giao được làm trên nhánh riêng và được kiểm |
| 5. Judge | Bạn | Nhận kết quả hoặc trả lại |

Dòng **You** nói bạn nên làm gì lúc này. Dòng **Waiting for** nói việc gì đang chạy, còn chừng bao lâu và sau đó là gì. Không cần đợi hết một lượt dài: vùng nào xong thì câu hỏi của vùng đó hiện ngay.

### For You

Tab đầu tiên chỉ hiện thứ cần bạn: việc đã xong chờ đánh giá, câu hỏi chờ trả lời, và những mục hai AI cho là đã qua. **Read the Next 5 Plans** cho một AI đối chiếu các mục còn mở với mã hôm nay, AI kia tìm cách bác bỏ. Mục cả hai cùng ý thì đóng được một lần; còn lại bạn quyết. iDev sửa tệp plan nhưng không bao giờ commit. Mỗi lượt đều tốn hạn mức gói AI của bạn, và iDev báo trước số lượt.

### Tìm kẽ hở trước khi giao việc

Agent chỉ được chấm theo các điều kiện của mục, không theo gì khác. Mà một hàm rỗng cũng đã đạt điều “tổng số dư không đổi”. **Find Loopholes** nhờ một AI nghĩ ra những kết quả sai mà câu chữ hoặc lệnh kiểm của bạn vẫn cho qua. Mỗi kẽ hở nêu rõ thứ được làm ra và người dùng sẽ thấy gì.

- **Use These Words** viết lại điều kiện trong tệp plan. Trong ô có sẵn câu đề xuất, bạn sửa trước khi nhận cũng được.
- **Add Condition** thêm một điều kiện còn thiếu. **Leave As It Is** giữ câu của bạn, và kẽ hở đó không bị nêu lại.
- Chỗ bạn chưa quyết được chuyển cho agent nhận việc, để nó tránh và viết thêm test.

Mỗi lần dùng tốn một lượt trong gói AI của bạn, không chặn việc gì và không bao giờ tự sửa plan. Không tìm thấy kẽ hở không có nghĩa là không có.

### Kiểm chính lệnh kiểm

Lệnh kiểm đạt vẫn có thể bỏ lọt lỗi. Khi bạn bấm **Check Again** ở một mục và nó đạt, iDev cài thử tối đa 10 lỗi nhỏ vào bản nháp của mã, từng lỗi một, rồi chạy lệnh kiểm với mỗi lỗi: lệch giới hạn đi một, đổi `and` thành `or`, bỏ sót một bước. Phần **Planted flaws** trong mục cho biết lệnh kiểm phát hiện bao nhiêu, và lỗi nào bị lọt ở tệp nào, dòng nào.

- **Have an Agent Add Tests** giao các lỗi bị lọt cho một agent viết test.
- **It Does No Harm** bỏ một lỗi khỏi số đếm, và iDev không cài lại nó nữa. Có những lỗi không làm thay đổi điều gì người dùng thấy được.

Việc này không dùng AI và dừng sau khoảng 5 phút. Trạng thái của mục giữ nguyên: đây là nhận xét, không phải cửa chặn. Lỗi chỉ được cài vào những dòng do các task đã gộp của mục đó viết, nên mục không có task như vậy thì không cài. **Check Again** cho mọi mục cùng lúc không cài lỗi. Đây là những lỗi đơn giản: lệnh kiểm phát hiện hết vẫn có thể bỏ lọt một ý tưởng sai.

### Xem bằng chứng mạnh tới đâu

Hai lệnh kiểm cùng đạt, nhưng một lệnh chỉ thử ba ví dụ, lệnh kia đã thử hết mọi trường hợp. **Weigh the Evidence** nhờ một AI không viết phần đó đọc các test sau mỗi lệnh kiểm đang đạt, rồi nói chúng thử tới đâu:

| Mức | Nghĩa là |
|---|---|
| Mã không chừa chỗ cho kết quả sai | Sai thì không build được, hoặc dữ liệu không có chỗ chứa |
| Đã thử hết mọi trường hợp, trong giới hạn ghi rõ | Ví dụ mọi giỏ hàng từ 0 tới 3 món. Ngoài giới hạn thì không hứa gì |
| Đã thử nhiều trường hợp, chưa hết | Sinh ngẫu nhiên hoặc lấy từ một bảng lớn |
| Đã thử vài ví dụ | Người viết tự chọn. Phần lớn test là loại này |
| Lệnh kiểm đạt mà không hề thử điều này | Chỉ build, hoặc nhìn vào thứ khác |

AI phải chỉ ra tệp và dòng có thật thì mức mới được tính. Nó có thể nêu thêm một trường hợp chưa có gì thử, và đề xuất một bài test đi qua mọi trường hợp trong một giới hạn nhỏ, bằng công cụ test dự án đã có.

- **Have an Agent Add Tests** giao đề xuất đó cho một agent. **Not Worth It** bỏ nó đi, và nó không được đề xuất lại.
- **How strong is the evidence** ở tab Plan đếm mọi điều kiện của việc đã xong, kể cả những điều không có lệnh kiểm. Bấm một dòng để xem các mục.

Mỗi lần dùng tốn một lượt trong gói AI của bạn cho khoảng 20 điều kiện, và chỉ chạy khi bạn bấm. Không trạng thái nào đổi. Câu chữ, lệnh kiểm hay mã liên quan đổi thì mức đó hết hiệu lực. Đây là nhận định của một AI, không phải chứng minh: nếu lệnh kiểm được cho là đã thử hết mà vẫn bỏ lọt lỗi cài thử, mục **Worth a look** sẽ nêu ra.

### Bác thử việc đã xong

**Challenge Now** nhờ một AI không viết đoạn mã đó tìm cách bác bỏ những gì đã tích. Mục bị bác nằm trên cùng, kèm tệp và dòng, có sẵn nút **Untick in Plan** hoặc **Add to Plan**.

![Một lượt bác thử: hai mục bị bác, một chưa chứng minh được, bốn đứng vững](images/shot-challenge.webp)

## Spec, tiến độ và báo cáo

Tab **Spec** trả lời hai câu hỏi:

- *App hôm nay đang làm gì?* **Write Specs from Code…** cho một AI viết lại từng vùng của app vào `docs/specs/built/`, AI kia tìm cách bác bỏ. Chỗ nào trông như lỗi thì bạn chọn **Intended** (cố ý) hoặc **It Is a Mistake** (lỗi). Bật **Keep up with the code by itself** thì vùng nào đổi sẽ được đọc lại sau commit mới.
- *Mọi thứ trong spec đã có trong plan chưa?* Xem phần nào của `docs/specs/` chưa có mục. Để AI đề xuất mục còn thiếu, hoặc đánh dấu **Leave Out** cho phần cố ý không làm.

Tab **Delivery** cho biết tiến độ theo thời gian và việc đang chờ bạn. Báo cáo hôm nay, tuần này, cho khách hàng hay bàn giao mở ra dạng tài liệu chưa lưu để bạn sửa. iDev không tự gửi đi đâu.

## Chi phí và quota

Mở **Cost** bằng biểu tượng đồ thị, hoặc chạy `idev cost`. iDev tính theo đúng thứ bạn trả:

| Bạn trả bằng | Bạn thấy |
|---|---|
| Gói Claude, Antigravity hoặc Codex | Hạn mức 5 giờ và hạn mức tuần, đã dùng bao nhiêu, khi nào làm mới, và phần của từng dự án. Con số tổng do hãng đo; phần của từng dự án là ước tính |
| API key | Đô la Mỹ theo giá niêm yết |
| Model tự chạy | Token |

Mọi hãng hiện theo cùng một cách, cả ở **AI Quotas** trong Hosts và trong iDev Overview. Antigravity có một hạn mức cho Gemini và một cho Claude và GPT. Mỗi gói có tuần riêng nên iDev không bao giờ cộng phần trăm của chúng với nhau.

![Trang Cost: hạn mức 5 giờ và hạn mức tuần của Claude Code, Antigravity và Codex, và mỗi gói đã dùng bao nhiêu](images/shot-cost.webp)

**Where to use less** chỉ ra chỗ dùng mà không được thêm gì: phiên kéo quá dài, phiên mở lại sau khi cache hết hạn, tệp quy tắc quá nặng. Các con số là mức cao nhất có thể và chồng lên nhau, nên đừng cộng lại.

Muốn giảm các con số này, xem [Tối ưu token](#tối-ưu-token).

Mỗi máy tự đọc lịch sử của nó. Chỉ con số và tên phiên được dùng, không có gì rời khỏi máy bạn.

## Kiểm tra bảo mật và vận hành

Mở bằng biểu tượng khiên, hoặc chạy `idev audit`. Nó đọc mọi dự án và mọi máy, không sửa gì. Máy nào xong thì hiện trước; máy có nhiều dự án có thể mất cả phút. Kết quả được lưu lại: mở lại trang thì không quét, iDev chỉ nhắc quét khi có commit mới, dự án mới, bộ kiểm mới hoặc đã quá một tuần.

- **Security**: khoá nằm trong mã hay lịch sử Git, quyền đã cho agent, gói chưa khoá phiên bản, chương trình mở ra mạng, tường lửa, mã hoá đĩa, SSH.
- **Operations**: kho chưa có remote, commit chưa push hoặc thay đổi để lâu chưa commit, thiếu bài test, sao lưu, đĩa, số lần máy sập.

Khoá bị lộ chỉ được báo loại và chỗ, không bao giờ hiện giá trị. Mỗi điều tìm thấy có thể đưa vào plan của dự án, hoặc **Accept** trong 90 ngày kèm lý do. Điều đã vào plan nằm ở **In your plans** cho đến khi hết lỗi. **Check Dependencies** gửi tên và phiên bản gói tới npm hoặc PyPI để tra lỗ hổng đã biết; ngoài ra phần kiểm tra này không gửi gì lên mạng.

Không tìm thấy gì không có nghĩa là an toàn. Trang có ghi rõ những gì chưa kiểm.

## Chăm sóc các máy

- **Swap** đầy chưa phải là vấn đề. Chỉ khi ghi `moving … MB/s` thì máy mới chậm.
- **Free Up Memory** (biểu tượng tên lửa) liệt kê thứ dừng được an toàn, phiên rảnh đã tích sẵn. Dịch vụ hệ thống và app khác không bao giờ có trong danh sách.
- **Free Up Disk** chỉ xoá bộ đệm mà công cụ tự tải lại được. Xoá hẳn, không qua Thùng rác.
- **Tài khoản**: bấm tên agent dưới máy để đăng nhập hoặc đổi tài khoản, chuột phải để đăng xuất.
- **Web server** do agent hay terminal của iDev mở ở máy khác sẽ có ở `http://localhost:CỔNG` trên máy này. Cổng đang bận thì cây ghi "not forwarded". Tắt bằng `idev.forwardPorts`.

Máy Mac dùng làm host phải có người đăng nhập sẵn, khoá màn hình cũng được. Đừng để máy tự ngủ.

### Làm tạm ở máy khác

Máy giữ dự án đang quá tải, trong khi máy khác rảnh? Chuột phải vào dự án, chọn **Work on Another Host for a While…** rồi chọn máy. Dự án vẫn thuộc máy của nó và vẫn nằm ở đó trong danh sách, có ghi **on m5 for now**. Agent, terminal, lệnh và cổng chạy ở máy kia, các phiên đang mở cũng tiếp tục ở đó.

**Bring Back** đưa tệp, lịch sử Git, phiên, task và bằng chứng về nhà, đối chiếu bằng checksum, xong mới xoá bản chép ở máy kia.

- **Những gì đi theo**: mọi thứ trong thư mục, kể cả tệp ngoài Git như `.env`, trừ những thứ cài hoặc build lại được (`node_modules`, `.venv`, `.build` và tương tự). Sang đó bạn cài lại. Phiên Claude Code tiếp tục nguyên vẹn; các agent khác bắt đầu từ một bản tóm tắt.
- **Trong lúc dự án đi vắng**, bản ở nhà bị khoá với agent, và phần việc mới chỉ có ở máy kia. **Only Save Files** đưa tệp và lịch sử Git về nhà giữa chừng.
- **Đóng các cửa sổ editor đang mở dự án trước đã.** iDev không ngăn được editor lưu vào bản ở nhà.
- **Cả hai nơi đều có thay đổi?** iDev nêu tên các tệp và không chuyển gì. Nếu bạn chọn bản của máy kia, bản ở nhà được cất vào `~/.idev/lent`.
- **Máy kia không còn nữa?** Làm tiếp với bản ở nhà, từ lúc cho mượn hoặc lần lưu gần nhất. iDev không đụng tới những gì ở máy kia, và cho bạn biết chúng nằm ở đâu.
- **Không được dọn ở máy kia**: bộ đệm của các trình quản lý gói, và phần mềm bạn hay agent đã cài ngoài thư mục dự án.

Task hoặc phiên đang chạy phải xong hoặc được dừng trước. Dùng dòng lệnh: `idev lend my-app m5` và `idev back my-app`.

### Chuyển hẳn dự án sang máy khác

Chuột phải vào dự án, chọn **Move to Another Host…** rồi chọn máy. Từ đó dự án nằm trong thư mục dự án của máy ấy, cùng tệp, lịch sử Git, phiên, task và bằng chứng, kể cả tệp ngoài Git như `.env`. iDev đối chiếu tất cả bằng checksum rồi mới đổi máy cho dự án, sau đó mới đưa thư mục cũ và các phiên của nó vào Thùng rác của máy cũ. Hỏng ở bước nào trước đó thì mọi thứ vẫn nguyên chỗ cũ.

- **Đóng các cửa sổ editor đang mở dự án trước đã**, và để task, phiên đang chạy làm xong.
- **Vẫn đang được dùng?** iDev nêu tên các chương trình đang đứng trong thư mục và các dịch vụ máy đó tự chạy từ đấy. Hãy dừng chúng trước. **Move Anyway** (`--force`) không dừng chúng, nhưng thư mục chúng đang dùng sẽ không còn.
- **Các git worktree khác** của dự án phải được gỡ trước: commit những gì trong đó rồi `git worktree remove`. Nhánh của chúng vẫn đi theo. Worktree của task iDev thì tự chuyển.
- **Cài lại các gói** ở máy mới (`node_modules`, `.venv`, `.build` và tương tự). Nhóm của dự án ở lại với máy cũ.
- **Chưa dọn được máy cũ?** Dự án vẫn đã chuyển xong. Bấm vào cảnh báo ở thanh bên, hoặc chạy `idev back my-app`, để dọn nốt.

Dùng dòng lệnh: `idev move my-app m5`, hoặc `idev move my-app m5 /Users/me/code/my-app` nếu muốn thư mục khác. Thư mục mà chính iDev đang chạy từ đó thì không chuyển được.

## Dòng lệnh

`idev help` liệt kê đầy đủ. Đặt `-H TÊN_MÁY` ngay sau tên lệnh để chọn máy.

| Lệnh | Làm gì |
|---|---|
| `idev ls` | Dự án theo từng máy |
| `idev where my-app` | Dự án ở máy nào, thư mục nào |
| `idev open my-app` | Mở trong VS Code. Không ghi tên thì mở mọi dự án của máy mặc định |
| `idev run my-app -- make test` | Chạy lệnh ở máy giữ dự án, xem kết quả tại đây |
| `idev sh my-app` | Terminal không mất khi rớt mạng. Thoát tạm bằng `Ctrl+B` rồi `D` |
| `idev port my-app 3000` | Đưa cổng về `localhost` |
| `idev app my-app build/App.app -- make app` | Build ở một máy Mac, chạy app tại đây (macOS) |
| `idev push -H build-server ~/code/my-app` | Chép dự án lên máy khác, đối chiếu checksum, giữ bản gốc |
| `idev lend my-app m5` | Cho dự án làm tạm ở máy khác. Dự án vẫn thuộc máy của nó |
| `idev back my-app` | Đưa về nhà và xoá bản chép ở máy kia. `--keep` chỉ lưu tệp và lịch sử Git về nhà, `--force` lấy bản của máy kia ở chỗ cả hai cùng đổi, `--abandon` làm tiếp khi máy kia không còn |
| `idev move my-app m5` | Chuyển hẳn dự án sang máy khác, thư mục cũ vào Thùng rác ở máy cũ. Thêm đường dẫn ở cuối để đặt vào chỗ khác, `--force` để chuyển cả khi còn thứ đang dùng nó |
| `idev project new my-app` | Còn có `clone`, `attach`, `detach`, `rename`, `info`, `remove`, `group` |
| `idev ask my-app agy "…"` | Hỏi một agent. Nó chỉ được đọc |
| `idev task`, `show`, `diff`, `review`, `reply`, `check`, `merge`, `drop` | Task chạy ngầm |
| `idev models my-app` | Model bắt đầu mỗi loại việc, và chi phí các việc |
| `idev plan my-app` | Trạng thái từng mục plan. `prove` chạy lệnh kiểm, kèm tên mục thì còn thử nó trên mã có lỗi, `weigh` nhờ AI xem nó thử tới đâu, `challenge` nhờ AI bác thử |
| `idev extras my-app` | Skill, plugin và MCP server mà phiên Claude Code ở đó nạp sẵn, món nào không dùng. `off unused`, `off TÊN`, `on TÊN` để đổi cho riêng dự án này |
| `idev usage`, `cost`, `audit` | Tài nguyên, chi phí, bảo mật |
| `idev setup`, `deploy`, `doctor` | Cài, cập nhật, tìm chỗ hỏng |

## Cài đặt và các tệp cấu hình

### Cài đặt trong VS Code

| Cài đặt | Mặc định | Nghĩa |
|---|---|---|
| `idev.path` | trống | Lệnh `idev` nằm ở đâu. Để trống thì tự tìm |
| `idev.wslDistro` | trống | Windows: bản WSL2 có cài `idev` |
| `idev.displayLanguage` | `auto` | Ngôn ngữ của chính iDev: bảng, trang và thông báo. `auto` theo VS Code; hoặc chọn `en`, `vi`, `zh-cn`, `zh-tw`, `ja`, `ko`, `th`, `id`, `es`, `pt-br`, `fr`, `de`. Có tác dụng ngay. Tên lệnh trong menu và trang Settings theo ngôn ngữ hiển thị của VS Code |
| `idev.language` | `auto` | Ngôn ngữ của những gì AI viết cho bạn đọc: Challenge, Sweep, Review, báo cáo, câu trả lời, phân tích chi phí và bảo mật. `auto` theo tài liệu của từng dự án; hoặc chọn một trong các ngôn ngữ ở trên. Có tác dụng từ lần chạy sau. Plan, spec, mã nguồn và chat giữ ngôn ngữ của chúng. Trên dòng lệnh: `IDEV_LANGUAGE=vi idev …` |
| `idev.suggestModel` | `true` | Gợi ý model trước tin đầu tiên của phiên Claude Code, và gợi ý phiên mới khi quay lại một phiên dài sau hơn một giờ |
| `idev.compactSize` | `200000` | Cỡ phiên, tính bằng token, mà tới đó Claude Code tự tóm tắt, từ 100000 đến 1000000, cho mọi máy của bạn. Xem [Giữ phiên gọn](#giữ-phiên-gọn) |
| `idev.refreshSeconds` | `30` | Số giây giữa hai lần cập nhật |
| `idev.forwardPorts` | `true` | Đưa web server ở máy khác về `localhost` |

### Các tệp cạnh `idev`

Đây là tệp riêng của bạn, không vào Git. Sửa xong thì chạy `idev deploy`.

- `hosts.conf`: các máy của bạn.
- `projects.conf`: tên, máy và thư mục của dự án. iDev tự ghi và giữ giống nhau trên mọi máy.
- `checks.conf`: ngoại lệ của sandbox và đường dẫn rủi ro cao. Bắt đầu từ `checks.conf.example`.
- `local/AGENTS.md` và `local/pointer.md`: lời dặn riêng của bạn cho agent, dùng thay bản đi kèm iDev.

```text
# checks.conf
my-app    network  port:5432  risk:src/auth  "risk:*/migrations"
```

| Từ | Cho phép hoặc đánh dấu |
|---|---|
| `network` | Ra Internet, ví dụ để `npm ci` |
| `port:5432` | Dịch vụ đang chạy sẵn ở cổng này |
| `read:~/X`, `write:~/X` | Đọc hoặc ghi một thư mục |
| `off` | Bỏ sandbox. Lệnh kiểm khi đó có toàn quyền của bạn |
| `risk:src/auth` | Rủi ro cao: agent kia phải soát đạt mới gộp được |

## Bảo mật và riêng tư

- **Agent hành động với tư cách của bạn.** Chúng sửa tệp và chạy lệnh bằng quyền của bạn trên máy đó, trong giới hạn chế độ quyền bạn chọn.
- **Lệnh kiểm chạy trong sandbox, và mức chặn tuỳ hệ điều hành.** Trên macOS, lệnh kiểm không đọc được khoá, tệp `.env` hay phần còn lại của thư mục nhà, không ghi ra ngoài bản mã của task và không ra mạng. Trên Linux và WSL2, việc ghi và ra mạng bị chặn nhưng **việc đọc thì không**, kể cả khoá. Thiếu `bubblewrap` thì không có sandbox nào.
- **Dữ liệu ở lại máy bạn.** Phiên chat, chi phí và kết quả kiểm tra nằm trên máy của bạn. iDev không có máy chủ và không thu thập gì. Agent vẫn gửi những gì nó cần tới nhà cung cấp của nó.
- **Đăng nhập là việc của agent.** iDev gọi phần đăng nhập của Claude Code hay Antigravity, không đọc và không lưu token. Điều khoản của nhà cung cấp áp dụng cho bạn, gồm cả việc được dùng kiểu đăng nhập nào với giao diện khác: [Claude Code](https://code.claude.com/docs/en/legal-and-compliance), [Antigravity](https://antigravity.google/terms).
- **Việc không quay lại được thì phải có bạn.** iDev không tự gộp, push, xoá việc đang dở hay gửi báo cáo.

Thấy lỗ hổng thì dùng **Report a vulnerability** ở [tab Security](https://github.com/xvalleycorp/idev/security) trên GitHub, đừng mở issue công khai.

## Phím tắt

Trên Mac, `Alt` là phím `Option`.

| Việc | Phím |
|---|---|
| Phiên mới | `Ctrl+Alt+N` |
| Tới một phiên | `Ctrl+Alt+O` |
| Chuyển dự án trong cửa sổ này | `Ctrl+Alt+P` |
| Tìm dự án, phiên và task | `Ctrl+Alt+F`, hoặc `Cmd+F` / `Ctrl+F` khi ở trên cây |
| Hiện lại tất cả | `Esc` khi ở trên cây |
| Đổi tên | `F2` khi ở trên cây |
| Đổi chế độ quyền | `Shift+Tab` trong ô soạn |
| Sửa tin cuối đang chờ | `↑` khi ô soạn trống |
| Dừng agent, đóng bảng đang mở | `Esc` trong phiên |

## Khi gặp trục trặc

| Bạn thấy | Cách xử lý |
|---|---|
| Không vào được một máy | Xem máy có thức và có mạng không, rồi chạy `idev doctor` |
| `no list of computers yet` | Chép `hosts.conf.example` thành `hosts.conf` rồi điền vào |
| `not installed on this host` | Chạy `idev deploy` |
| `project not found` hoặc `exists on several hosts` | Chạy `idev ls`, rồi chỉ rõ máy bằng `-H TÊN_MÁY` |
| `could not reach this host's desktop session` | Máy Mac đó vừa khởi động lại: cần đăng nhập một lần |
| Agent báo chưa đăng nhập | **Hosts** → bấm tên agent dưới máy đó |
| Phiên Claude không chạy | Máy đó phải có Node.js và `npm`. Cài xong chạy lại `idev deploy` |
| Trên Linux không thấy agent hay công cụ | Nó phải nằm trong PATH của login shell, ví dụ khai trong `~/.profile` |
| Cổng ghi "not forwarded" | Chương trình khác đang dùng cổng đó trên máy này |
| Lệnh kiểm chỉ hỏng khi chạy trong iDev | Xem **Show Result**: trên macOS có ghi sandbox đã chặn gì. Lệnh thật sự cần thì mở trong `checks.conf` |
| Đã có bản mới mà giao diện vẫn cũ | Bấm **Reload for iDev** ở thanh trạng thái. Phiên trên các máy vẫn chạy |
| Task ghi `lost` | Máy đã khởi động lại. Phần đã làm còn trong bản mã của task |

## Cập nhật và gỡ cài đặt

### Cập nhật

```sh
cd ~/idev && git pull && bin/idev deploy
```

Extension do VS Code tự cập nhật.

### Gỡ cài đặt

1. Gộp hoặc bỏ các task đang mở: bản mã của chúng nằm trong `~/.idev/work`.
2. Gỡ **iDev** trong mục Extensions.
3. Trên mỗi máy, dừng hub. macOS: `launchctl bootout gui/$(id -u)/vn.idev.hub`. Linux và WSL2: `pkill -f 'idev-hub serve'`.
4. Xoá đoạn nằm giữa `idev:begin` và `idev:end` trong `~/.claude/CLAUDE.md` và `~/.gemini/GEMINI.md`.
5. Xoá `~/.idev`, liên kết `idev` (`/opt/homebrew/bin/idev` hoặc `~/.local/bin/idev`), và `~/.ssh/idev.conf` cùng dòng `Include` của nó trong `~/.ssh/config`.

Dự án của bạn không bị đụng tới.

## Hỏi đáp và đóng góp

- Câu hỏi và báo lỗi: [GitHub Issues](https://github.com/xvalleycorp/idev/issues), tiếng Việt hay tiếng Anh đều được.
- Mã nguồn, giấy phép MIT: [github.com/xvalleycorp/idev](https://github.com/xvalleycorp/idev).
- Trước khi gửi thay đổi: [CONTRIBUTING.md](https://github.com/xvalleycorp/idev/blob/main/CONTRIBUTING.md).

iDev là dự án độc lập, không thuộc và không được bảo trợ bởi Anthropic, Google, OpenAI hay Microsoft.
