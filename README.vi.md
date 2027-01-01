<img src="vscode/design/logo.svg" width="96" alt="iDev">

# iDev: AI agent làm việc trên mọi máy, bạn quyết định ở một nơi

[English](README.md) · [Hướng dẫn sử dụng](docs/guide.vi.md)

Claude Code, Antigravity (Gemini) và Codex chạy trên laptop, máy chủ Linux, máy Mac hay PC Windows có WSL2. iDev giữ chúng làm việc ở đó và gom về VS Code những gì cần bạn: duyệt, trả lời, gộp, xem lại việc tưởng đã xong. Có đủ dự án của mọi máy, plan kèm bằng chứng, quota, chi phí và tình trạng từng máy.

![iDev trong VS Code, với các dự án mẫu](docs/images/shot-overview.webp)

Gồm lệnh `idev`, dịch vụ `idev-hub` chạy trên từng máy, và extension VS Code. Tác giả: Steve VU. Giới thiệu cho người dùng: [vscode/README.md](vscode/README.md), hướng dẫn chi tiết: [docs/guide.vi.md](docs/guide.vi.md).

| Việc | Dùng gì |
|---|---|
| Đường mạng giữa các máy | Tailscale |
| Sửa mã, terminal, debug | VS Code Remote-SSH |
| Phiên không mất khi rớt mạng | tmux |
| Giao việc cho Claude từ điện thoại | Claude Code Remote Control |
| Session chat của mọi agent, giữ ở máy chứa dự án | `idev-hub` ([bin/idev-hub](bin/idev-hub)), qua Agent Client Protocol |
| Chọn máy, chạy lệnh, phối hợp Claude Code với Antigravity | `idev` ([bin/idev](bin/idev), [bin/idev-agent](bin/idev-agent)) |
| Đã dùng bao nhiêu gói, bao nhiêu tiền API, chỗ nào giảm được | `idev cost` ([bin/idev-cost](bin/idev-cost)) và trang Cost |
| Đo và giải phóng bộ nhớ, swap, đĩa của từng máy | `idev usage` ([bin/idev-usage](bin/idev-usage)) và bảng Hosts |
| Giao diện quản lý tập trung trong VS Code | extension iDev ([vscode/](vscode/)) |

Hướng dẫn cho agent ở mọi dự án: [AGENTS.md](AGENTS.md). `idev deploy` chép nó tới từng máy và ghi một đoạn trỏ tới nó vào `~/.claude/CLAUDE.md` và `~/.gemini/GEMINI.md`. Muốn dùng lời riêng thì đặt `local/AGENTS.md` và `local/pointer.md`; thư mục `local/` không vào Git.

## Tối ưu token

Agent đọc lại cả phiên ở mỗi bước, nên phần lớn token nằm ở những gì phiên mang theo, không nằm ở câu hỏi của bạn. iDev có ba cách giảm, và cho bạn xem con số:

| | |
|---|---|
| **Việc nào model nấy** | Đọc, tóm tắt và task có lệnh kiểm bắt đầu bằng Sonnet; soát chéo và việc khó hơn dùng Opus. Kiểm hỏng thì task mới chuyển lên model lớn |
| **Phiên gọn** | Phiên Claude Code được tóm tắt trước mốc 200k token, cỡ này đổi được. **Continue in New Session** mang theo một bản tóm tắt ngắn mà không hỏi AI |
| **Mở phiên nhẹ** | Xem phiên nào cũng nạp sẵn skill, plugin, MCP server gì, rồi tắt những món không dùng trong dự án đó. Thử với cấu hình của một dự án của chúng tôi, phiên mới mở ra với 24,9 nghìn token thay vì 32,9 nghìn |
| **Số liệu để tự kiểm** | `idev cost` cho biết token đi đâu, chỗ nào dùng mà không được thêm gì. `idev models` cho biết giá mỗi việc đã xong |

Phiên gọn và mở phiên nhẹ, mỗi cách giảm được vài phần trăm, không phải một nửa. Chọn model giảm được bao nhiêu thì tuỳ việc của bạn. [Cách hoạt động và mức giảm được](docs/guide.vi.md#tối-ưu-token).

![Phiên của một dự án nạp sẵn những gì, xem trong iDev](docs/images/shot-tokens.webp)

## Quy tắc

- Mỗi dự án chỉ nằm ở **một** máy. `idev` tự tìm máy đó và báo lỗi nếu thấy ở cả hai.
- Một dự án là một git repo. Worktree của nó nằm dưới nó, không thành dự án riêng.
- Danh sách máy: `hosts.conf`, chép từ [hosts.conf.example](hosts.conf.example). Dòng đầu là máy mặc định.
- Danh bạ dự án: `projects.conf` (iDev tự tạo), gồm tên gọi ngắn, máy và đường dẫn. Dự án nằm ngoài thư mục gốc của máy (khai trong `hosts.conf`) phải có trong này. Sửa trong iDev hoặc bằng `idev project`, các máy tự nhận.
- Sửa bất cứ tệp nào ở đây xong thì chạy `idev deploy`.

## Cài một lần

Chép [hosts.conf.example](hosts.conf.example) thành `hosts.conf`, khai các máy của bạn trong đó, rồi trên máy ngồi làm việc (Windows thì làm trong WSL2):

```sh
git clone https://github.com/xvalleycorp/idev.git ~/idev && cd ~/idev
cp hosts.conf.example hosts.conf
PATH=$PWD/bin:$PATH
idev setup
ssh-copy-id -i ~/.ssh/id_ed25519.pub TÊN_MÁY    # mỗi máy từ xa một lần
idev deploy
idev doctor
code --install-extension SteveVU.idev
```

`idev doctor` báo máy nào còn thiếu gì. Máy cần có `tmux`, không tự ngủ, và ít nhất một agent: `claude`, `agy` hoặc `codex`. Build app Apple thì cần thêm Xcode trên một máy macOS.

Muốn điều phối từ máy khác thì chép thư mục này sang đó, đưa `bin/idev` vào PATH rồi làm như trên. Máy nào trùng với máy đang ngồi thì `idev` chạy thẳng, không qua SSH.

## Một cửa sổ cho mọi dự án

```sh
idev open
```

Mở một cửa sổ VS Code nối tới máy mặc định, có sẵn mọi dự án trong danh bạ. Danh sách thư mục tự cập nhật sau mỗi lần `idev deploy`; cài đặt bạn tự thêm vào workspace được giữ lại.

- Một cửa sổ VS Code chỉ nối được một máy. Dự án ở máy khác vẫn giao việc, hỏi agent, mở terminal được từ bảng iDev trong cửa sổ này. Muốn sửa tệp ở đó thì bấm Ctrl-Alt-P để chuyển chính cửa sổ đó sang.
- Mở nhiều dự án cùng lúc tốn bộ nhớ của máy đó. Dự án nào không dùng thì Detach, nó vẫn nằm trong "Others" nếu ở thư mục gốc của máy.

## Làm việc trong iDev

Bảng iDev ở thanh bên trái có ba phần:

- **Projects**: **Needs You** gom những việc đang chờ bạn, rồi **Máy → Nhóm → Dự án**. Dưới mỗi dự án: Plan, Sessions, Tasks, Localhost. Repo chưa thêm vào iDev nằm ở **Others** của máy đó.
- **Files**: cây tệp của dự án vừa bấm ở trên, ở máy nào cũng xem được, có màu và chữ M/U như git. Tự cập nhật khi agent sửa tệp.
- **Hosts**: bộ nhớ, đĩa, đăng nhập của từng máy.

| Muốn | Bấm |
|---|---|
| Chat mới với Claude Code hoặc Antigravity | dấu **+** cạnh dự án, hoặc Ctrl-Alt-N |
| Nhảy giữa các session | bấm trên cây, hoặc Ctrl-Alt-O |
| Giữ session hay dùng ở chỗ dễ tìm | nút ngôi sao **Favorite** trên đầu khung chat; chúng nằm ở nhóm **Favorites**, ngang hàng với các máy |
| Tìm dự án, session, task, theo tên hay theo màu | kính lúp trên bảng Projects, Cmd-F (Ctrl-F trên Windows, Linux) khi đang ở cây, hoặc Ctrl-Alt-F ở bất kỳ đâu. Không cần gõ dấu. **Show These in the Tree** thu gọn cây, Esc để hiện lại hết |
| Gắn màu cho dự án, nhóm, session, task | chuột phải → **Color**; chọn nhiều dòng thì gắn một lượt |
| Mở lại session cũ, kể cả session tạo ngoài iDev | chuột phải dự án → **Earlier Sessions** |
| Đổi chế độ kiểm soát: hỏi từng việc, tự nhận sửa tệp, tự động, chỉ lập kế hoạch | nút tên chế độ ở góc trái dưới khung soạn, hoặc Shift-Tab |
| Đổi model, effort | các ô chọn cạnh nút chế độ |
| Sửa, xoá, gửi ngay một tin đang xếp hàng | các nút trên dòng của tin đó; ô soạn đang trống thì mũi tên lên để sửa tin cuối |
| Xem đã dùng bao nhiêu gói, bao nhiêu tiền API | biểu tượng đồ thị ở đầu bảng, hoặc chuột phải dự án → **Cost** |
| Tóm tắt cho gọn context | **Compact** ở đầu tab; cạnh đó là phần trăm context đã dùng |
| Dừng agent | **Stop** hoặc Esc |
| Đăng nhập Claude hay Antigravity cho một máy | bảng **Hosts** → bấm tên agent, hoặc nút **Sign In** hiện trong chat. Trang đăng nhập mở ở máy này |
| Thêm dự án: tạo mới, clone, thư mục có sẵn, chép từ máy này | biểu tượng thư mục có dấu + ở đầu bảng |
| Lập nhóm dự án | chuột phải máy hay dự án → **New Group**, rồi kéo thả. Nhóm chỉ chứa dự án của đúng máy đó |
| Đổi tên dự án, nhóm, session | F2 |
| Tìm tệp theo tên | biểu tượng kính lúp ở **Files** |
| Xem phần đã sửa của một tệp | biểu tượng diff cạnh tệp trong **Files** |
| Detach, Rename, Remove dự án | chuột phải dự án. Detach giữ nguyên tệp; Remove chuyển vào Thùng rác của máy đó |

- Mỗi session là một tab, mở bao nhiêu cũng được và chạy cùng lúc. Session sống ở máy chứa dự án: đóng tab, tắt VS Code hay rớt mạng thì lượt đang chạy ở máy khác vẫn tiếp tục.
- Trong khung soạn: `/` để gọi lệnh của agent, `@` để chèn tên tệp, dán được ảnh, Shift-Enter để xuống dòng.
- Gửi khi agent đang làm thì tin vào hàng chờ. **Send Now**: Claude Code đọc tin ở bước kế tiếp mà không dừng việc; Antigravity không nhận tin giữa lượt nên bước đang chạy bị dừng rồi nó làm tin đó. Đang mở một tin ra sửa thì cả hàng chờ. **Stop** giữ nguyên hàng; tin gửi sau đó làm hàng chạy tiếp.
- Tên và số chế độ do chính agent đưa ra. Claude Code: Manual, Accept edits, Plan, Auto, Bypass permissions. Antigravity: Default, Accept edits, Auto, Plan. Session mới dùng lại chế độ chọn gần nhất, trừ Bypass: chế độ đó phải tự chọn trong danh sách và xác nhận.
- Hai session cùng một dự án sửa chung một bản mã. Việc cần tách riêng thì dùng **New Task**: agent làm ở nhánh của nó rồi bạn Merge.
- Web server do agent, terminal của iDev hay terminal VS Code trên máy từ xa mở ra sẽ có ở `http://localhost:CỔNG` trên máy này, cùng số cổng. Nếu cổng đó đang bận ở đây, cây ghi "not forwarded". Tắt bằng cài đặt `idev.forwardPorts`.
- Để sửa tệp, debug và dùng terminal như làm tại chỗ, hãy dùng cửa sổ nối tới máy đó (`idev open`). Cửa sổ thường vẫn chat được nhưng tệp chỉ xem được, không sửa.
- Hai extension chính thức của Claude và Antigravity báo chưa đăng nhập trong cửa sổ nối tới máy macOS, vì phiên SSH không mở được keychain. Session của iDev không bị vậy.

## Plan và bằng chứng

iDev đọc plan nằm sẵn trong repo (`docs/ROADMAP.md`, `docs/plans/`, `backlogs/`…): dòng `- [ ]` và bảng có ✅/🟡/⬜. Không có kho riêng; mọi trạng thái tính lại từ mã hôm nay mỗi lần mở.

```md
- [ ] G3 Đặt cọc khi giữ lịch
  - từ: docs/specs/dat-lich.md#3-1-dat-coc
  - dựa vào: G2
  - tin: cổng thanh toán báo đúng số tiền
  - phải đúng: chưa trả sau 15 phút thì nhả khung giờ
    - kiểm: `npm test -- timeout`
  - phải đúng: không bao giờ thu cọc hai lần
    - kiểm: `npm test -- double-charge`
```

- `kiểm` thụt dưới một dòng `phải đúng` là bằng chứng của riêng điều đó. Để ngang hàng thì là của cả mục, và nếu mục có nhiều điều phải đúng thì nó không tự chứng minh cho điều nào.
- **Holds**: mọi điều phải đúng đang có bằng chứng trên mã hôm nay. **Open goals**: lệnh kiểm đạt nhưng có điều chưa ai kiểm. **Out of date**: đã từng đạt, mã đã đổi. **No evidence**: chỉ có dấu tích.
- Mục ở dưới không còn đứng vững thì mục `dựa vào` nó cũng vậy.
- **Taken on trust** liệt kê những gì các kết luận đang dựa vào mà không có lệnh kiểm: dòng `tin`, điều mới chỉ có AI đọc mã, lần gộp bất chấp cảnh báo, sandbox tắt.
- Sau khi kiểm đạt, `idev` bỏ phần sửa đi rồi kiểm lại (nếu lệnh chạy dưới 5 phút). Vẫn đạt thì lệnh kiểm đó không cho thấy phần sửa có tác dụng, và iDev nói ra.

### Bằng chứng có đáng tin không?

Lệnh kiểm đạt vẫn có thể bỏ sót lỗi. iDev hỏi thêm ba câu về các mục trong plan:

| | |
|---|---|
| **Trước khi làm:** kết quả sai nào vẫn lọt qua được? | **Find Loopholes** nhờ một AI tìm những kết quả sai mà điều kiện hoặc lệnh kiểm vẫn cho qua, rồi đề xuất câu chữ chặt hơn. Bạn nhận, sửa hay bỏ từng cái |
| **Khi đã đạt:** có lỗi thì lệnh kiểm có nhận ra không? | **Check Again** ở một mục cài thử tối đa 10 lỗi nhỏ vào bản nháp của mã, từng lỗi một, rồi liệt kê lỗi nào bị lọt, ở tệp nào, dòng nào. Việc này không dùng AI |
| **Nó đã thực sự thử được bao nhiêu?** | **Weigh the Evidence** nhờ một AI đọc các test rồi cho biết đã thử hết mọi trường hợp, thử nhiều, hay chỉ vài ví dụ. Chỗ nào còn mỏng, nó có thể đề xuất một bài test đi qua mọi trường hợp trong một giới hạn nhỏ |

Đây là nhận xét để bạn xem, không phải cửa chặn: không chặn việc nào, không đổi trạng thái của mục. Lỗi cài thử là những lỗi đơn giản, còn mức mạnh yếu là nhận định của một AI, không phải chứng minh toán học. Không phải cài thêm gì. [Cách hoạt động](docs/guide.vi.md#kiểm-chính-lệnh-kiểm).

![Trang Plan trong iDev: đang ở bước nào, việc gì cần bạn, bằng chứng mạnh tới đâu](docs/images/shot-plan.webp)

### For You: AI dọn plan, bạn duyệt

Trang Plan mở ra ở tab **For You**, chỉ có những chỗ cần bạn. Danh sách đầy đủ nằm ở tab **All Items**.

1. Bấm **Read the Next 5 Plans**, hoặc **Read All** để đọc hết (iDev báo trước số lượt và thời gian). Claude đối chiếu từng mục còn mở với mã hôm nay: đã có trong mã, không còn cần, vẫn cần, cần bạn quyết, hay chưa rõ. Antigravity tìm cách bác bỏ những kết luận sẽ đóng mục. Cả hai chỉ đọc. Mỗi lượt tối đa 40 mục, plan dài thì chia nhiều lượt.
2. **Close what is over**: đóng một lần các mục hai AI cùng ý. Mục hai bên bất đồng hoặc chưa rõ thì nằm riêng để bạn quyết từng cái. Đóng nghĩa là tích hoặc gạch trong tệp plan kèm lý do và chỗ trong mã; không xoá, không commit.
3. **Answer**: câu trả lời được ghi thành quyết định trong plan, lần đọc sau AI dựa vào đó.
4. **Ready for an agent**: phần còn cần làm, đã gộp thành vài mục tiêu có điều phải đúng và lệnh kiểm. **Give to Agent** đưa vào plan rồi giao luôn.
5. **Judge finished work**: việc agent làm xong, chờ bạn quyết.

Kết luận phải nêu tệp có thật trong repo mới được tính, và hết hạn khi tệp đó đổi. Có lượt hỏng, ví dụ hết hạn mức, thì cả hàng dừng lại.

### Spec dựng từ mã

Dành cho dự án viết mã trước, chưa có spec. Ở tab **Spec**, bấm **Write Specs from Code…**:

1. Claude chia app thành các vùng, vùng nào sai thì thiệt nhất đứng trước, rồi viết ra từng điều app đang làm, kèm chỗ trong mã. Antigravity tìm cách bác bỏ và nêu điều bị sót. Claude sửa lại một lượt. Chỉ điều cả hai cùng thấy trong mã mới được ghi.
2. Kết quả nằm trong `docs/specs/built/`, mỗi vùng một tệp, chưa commit. Mỗi điều có số cố định (`B1`, `B2`…), số của điều đã bỏ không được dùng lại.
3. Đọc được từ mã chưa có nghĩa là đúng ý. Chỗ trông như lỗi hiện ở **For You**: **Intended** thì thành ý muốn của bạn; **It Is a Mistake** thì spec ghi điều đúng và plan có thêm một mục để sửa mã.
4. Mã đổi thì chỉ những điều có mã bị đụng mới được đọc lại. Commit nói rõ là cố ý thì spec đi theo mã. Không nói, hoặc bạn đã xác nhận điều cũ, thì iDev hỏi: mã đúng hay spec đúng?

Bật **Keep up with the code by itself** để iDev tự làm bước 4: mười phút sau commit cuối, tối đa 6 vùng mỗi ngày, và chỉ khi có cửa sổ VS Code đang mở iDev. Mỗi vùng tốn hai hay ba lượt AI.

### Spec, Delivery và bàn giao

- **Tab Spec** cho biết phần nào của spec đã có mục trong plan. iDev đọc `docs/specs/` và các tệp mà mục plan ghi ở dòng `từ:`. AI có thể đề xuất mục cho phần còn thiếu, kèm câu trích từ spec. Chỉ mục bạn nhận mới vào plan. Phần cố ý không làm thì chọn **Leave Out**.
- **Tab Delivery** cho biết tiến độ, việc mới phát sinh và việc đang chờ bạn.
- **Báo cáo** hôm nay, tuần này hoặc cho khách hàng mở thành tệp chưa lưu để bạn sửa. Nhờ AI viết tóm tắt thì iDev đối chiếu từng câu với dữ kiện. **Bàn giao** nêu giới hạn đã biết trước tiên. iDev không tự gửi đi đâu.

## Bộ nhớ, swap, CPU, GPU và ổ đĩa của từng máy

Bảng **Hosts** hiện Memory, Swap, CPU, GPU, Disk, ổ cắm ngoài và thư mục mạng của mỗi máy. Mở dòng Memory, Swap, CPU hay GPU để thấy ai đang chiếm; trong Terminal thì `idev usage`.

- **Swap** cao không có nghĩa là máy chậm. "not moving" là phần của chương trình đang nằm không; chỉ khi ghi "moving … MB/s" thì mới chậm. Hệ điều hành thường chỉ trả swap khi chương trình giữ nó thoát, nên iDev chỉ ra chương trình đó.
- **GPU** của máy Apple silicon không có bộ nhớ riêng: số "in use" là một phần của Memory.
- **Free Up Memory** (hình tên lửa) liệt kê những thứ dừng được. Đã đánh dấu sẵn: session rảnh, Antigravity còn sót của cửa sổ đã đóng, Gradle/Kotlin đang rảnh. Không đánh dấu sẵn: VS Code mở trên chính máy đó, web server, model LLM đang rảnh.
- Dịch vụ của hệ thống, app khác và tiến trình lạ chỉ được hiện ra, không bao giờ dừng được từ iDev.
- **Free Up Disk** (dòng Disk) chỉ xoá bộ đệm tự tải lại được, không đụng model. Xoá hẳn, không qua Thùng rác.

iDev tự làm: session không dùng được đóng sau 30 phút, hoặc 10 phút khi máy thiếu bộ nhớ, 2 phút khi đang swap nặng; tin nhắn sau tự mở lại, đủ ngữ cảnh. Agent và build do nó gọi chạy ở ưu tiên CPU thấp hơn để không giành với dịch vụ của máy. Khi máy thật sự nghẽn thì có thông báo, tối đa nửa giờ một lần.

Máy khởi động lại, ngủ dậy hay mất mạng: tab session và trang Plan tự nối lại, hoặc bấm **Reconnect** ở đầu trang. Cost và Security ghi rõ máy nào đang thiếu số, rồi tự đọc thêm khi nối được. Tin gõ lúc chưa nối được giữ lại và gửi khi nối xong, mỗi tin chỉ chạy một lần. Lượt đang chạy mà bị cắt ngang thì có nút **Resume** để agent làm tiếp.

Trong bảng **Hosts** và khung chat (từ 0.10.0):
- **AI Quotas** hiển thị hạn mức 5 giờ và hạn mức tuần của **Claude**, **Antigravity** (Gemini, Claude/GPT) và **Codex** theo cùng một cách, kèm nút **Refresh**; bấm vào mở trang Cost.
- **Đổi tài khoản / Đăng xuất**: bấm vào dòng tài khoản Claude Code hoặc Antigravity ở từng máy (local hoặc remote) để **Switch Account** (tự đăng xuất trước, mở trình duyệt, forward OAuth callback về máy đang ngồi) hoặc chuột phải chọn **Sign Out**.
- **Chế độ Hybrid trong session**: nút **`⇄ Antigravity` / `⇄ Claude Code`** chuyển agent giữ nguyên mạch hội thoại và tự tóm tắt ngữ cảnh; gõ `/claude ...` hoặc `/agy ...` để định tuyến riêng một lượt; bật **`Hybrid: ON`** để tự chuyển sang agent còn lại khi chạm limit/quota hoặc lỗi đăng nhập.
- **iDev Overview** (nút bảng điều khiển trên tiêu đề Hosts/Projects) gom KPI, AI Quotas, sức khỏe máy, tiến độ Plan và các Task/Challenge gần đây vào một màn hình. Kết quả **Task / Challenge** và các báo cáo AI (`ask`, `review`, Cost AI, Audit AI, Dependencies) đều mở bằng giao diện trực quan có link `file:line` và nút xem Markdown thô dự phòng.

## Chi phí

Trang **Cost** và `idev cost [DỰ_ÁN] [week|SỐ_NGÀY]` tính bằng đúng thứ bạn trả, luôn kèm token:

![Trang Cost trong iDev: hạn mức của từng gói AI và mỗi gói đã dùng bao nhiêu](docs/images/shot-cost.webp)

| Trả bằng | Hiện |
|---|---|
| Gói Claude, Antigravity, Codex | % giới hạn tuần của từng gói, và khi nào làm mới. Con số chung là do hãng đo; phần của từng dự án là ước tính |
| API key | USD theo giá niêm yết |
| Phiên dùng cả hai | tách riêng, ghi "up to": Claude Code không ghi lượt nào trả bằng gì |
| Model tự chạy | token |

- Anthropic không công bố một token chiếm bao nhiêu % gói, nên iDev chia con số đo được theo giá API của token từng dự án. Đối chiếu ba lần đo trong ngày 30/12/2026, tỉ lệ này lệch khoảng 4%. Chat trong app Claude cũng dùng chung giới hạn và bị tính lẫn vào.
- Claude Code chỉ giữ con số mới nhất. iDev ghi lại mỗi 10 phút khi hub đang chạy, vào `~/.idev/cost.db`; những tuần trước khi có bản ghi được quy đổi theo tuần này nên chỉ là ước chừng.
- **Where to use less** chỉ ra chỗ dùng thêm mà không được gì: phiên quá dài, quay lại sau khi cache hết hạn, nén nhiều lần, đổi model giữa phiên, mở đầu quá nặng. Các khoản chồng lên nhau, đừng cộng. **Add to Plan** đưa một mục vào `docs/plans/cost.md` của dự án; **Have an AI Find the Causes** nhờ một agent đọc dự án và đề xuất chỗ sửa (tốn một lượt).
- Mỗi máy tự đọc lịch sử của nó, chỉ lấy con số và tên phiên. Không gửi gì ra ngoài. Bảng giá nằm trong [bin/idev-cost](bin/idev-cost), có ghi ngày.

## Security và vận hành

```sh
idev audit                 # mọi máy và mọi dự án
idev audit my-app             # một dự án
idev audit deps my-app        # lỗ hổng đã công bố của các gói. Gửi tên và phiên bản gói cho npm hoặc PyPI
```

Trong iDev: nút hình khiên ở đầu cây Projects, hoặc bấm chuột phải vào dự án rồi chọn Security and Operations.

- **Security** xem khoá nằm trong mã, tệp chứa bí mật đã commit hay chưa được git bỏ qua, quyền của agent, gói chưa khoá phiên bản, chương trình mở ra cả mạng, tường lửa, FileVault, SSH.
- **Operations** xem repo chưa có remote, commit chưa push, thay đổi để lâu chưa commit, thiếu bài thử, README hay hướng dẫn cho agent, sao lưu, đĩa, nguồn điện, số lần máy sập.
- Chỉ đọc. Thấy khoá thì chỉ nói loại và chỗ, không in giá trị, không gửi đi đâu.
- Mỗi điều tìm thấy có thể đưa vào plan của dự án (`docs/plans/security.md`, `docs/plans/operations.md`), hoặc chấp nhận 90 ngày kèm lý do. Có chỗ mới thì nó hiện lại dù đã chấp nhận.
- Lỗi trong chính mã, ví dụ thiếu kiểm quyền, thì cần người đọc: chọn một dự án rồi bấm Have an AI Review Security. Lời đánh giá được giữ kèm commit lúc đó, và trang báo đã có thêm bao nhiêu commit từ khi ấy.
- "Không tìm thấy gì" không phải là an toàn. Cuối trang ghi rõ những gì chưa kiểm.

## Claude Code và Antigravity phối hợp

```sh
idev ask my-app agy "Cấu hình cổng nằm ở đâu?"
id=$(idev task my-app claude --check "npm test" "Mục tiêu… Xong khi…")
idev show my-app $id
idev review my-app agy $id
idev check my-app $id
idev merge my-app $id && idev drop my-app $id
```

Agent sửa mã trong worktree riêng ở `~/.idev/work`, nhánh `idev/<mã>`, không đụng bản đang mở. Trong task chạy ngầm, Antigravity chỉ sửa tệp, không chạy lệnh; trong session chat thì nó chạy được và hỏi bạn duyệt. Chi tiết và quy tắc: [AGENTS.md](AGENTS.md).

`idev merge` và nút Merge từ chối khi lệnh kiểm hỏng, chưa chạy, không có, hoặc đã cũ (nhánh hay dự án có commit mới sau khi kiểm). Khi đó chạy `idev check` (hoặc **Check Again**): nó đưa commit mới nhất của dự án vào nhánh của task rồi kiểm lại, không đụng bản đang mở; có xung đột thì huỷ và chỉ ra tệp. Task chưa có lệnh kiểm thì thêm vào cuối: `idev check my-app $id "npm test"`. Vẫn muốn gộp thì thêm `--force`, hoặc bấm **Merge Anyway**; `idev show` ghi lại lý do đã bỏ qua.

Kiểm hỏng thì `idev` gửi phần lỗi lại đúng phiên của agent để sửa, tối đa hai lần, rồi dừng và báo. Nó dừng sớm khi lỗi không nằm ở mã (thiếu lệnh, đĩa đầy), khi agent hỏng, hoặc khi agent không sửa gì. Mỗi lần sửa tốn thêm một lượt của gói; tắt cho một task bằng `--fix 0`. 

Agent sửa hay xoá test hoặc tệp build có sẵn, ở bất kỳ lượt nào, thì merge bị chặn và nêu tên tệp để bạn xem trước. Test do task thêm mới thì không tính.

**Soát.** `idev review` lưu lại commit đã soát, bên soát và kết luận: đạt, có lỗi, hoặc không rõ. `idev show` và hộp Merge hiện điều đó, kèm nhắc khi mã đã đổi sau khi soát hoặc khi agent tự soát bài của chính nó. Thêm `--must "điều phải đúng"` (nhiều lần được) khi giao việc thì bên viết nhận danh sách đó và bên soát phải trả lời từng dòng.

**Mức rủi ro.** Khai đường dẫn quan trọng trong `checks.conf` (mẫu: [checks.conf.example](checks.conf.example)), ví dụ `risk:src/auth`. Task đụng tới đó là rủi ro cao: merge bị chặn tới khi agent kia soát đạt trên đúng commit sắp gộp, và iDev hỏi bạn "nếu sai thì hỏng gì" trước khi cho xem lời soát. Chạy `idev check` trước rồi mới `idev review`, vì `check` có thể đưa thêm commit vào nhánh. Chưa khai gì thì không có gì thay đổi.

**Thử khâu kiểm.** `idev drill my-app $id` cài một lỗi nhỏ vào bản nháp của task, chạy lệnh kiểm và một lượt soát, rồi cho biết khâu nào bắt được. Bản nháp không có nhánh nên không gộp được, và được xoá khi xong. `idev drill my-app` cho tổng cộng dồn. Mỗi lần tốn một lượt soát của gói. Có lỗi cài vào nhưng không làm chương trình sai, nên khi không khâu nào bắt được, hãy nhìn qua trước; nếu nó vô hại thì `idev drill my-app MÃ_DRILL` để bỏ khỏi tổng.

Lệnh kiểm chạy trong sandbox vì nó chạy mã agent vừa viết: không đọc được khoá, `.env` hay phần còn lại của Home, không ghi ra ngoài worktree, không ra mạng, không chạm được dịch vụ đang chạy ở `localhost`. Bị chặn gì thì `idev show` ghi ra. Dự án cần thêm quyền thì ghi vào `checks.conf`, ví dụ `my-app network` để `npm ci` chạy được, rồi `idev deploy`. Trên macOS hàng rào này dùng `sandbox-exec`, không phải máy ảo. **Trên Linux và WSL2 nó yếu hơn:** `bubblewrap` chặn ghi ra ngoài worktree và chặn mạng, nhưng lệnh kiểm vẫn đọc được Home, kể cả khoá và `.env`; chưa cài `bubblewrap` thì không có hàng rào nào. Apple đã ngừng khuyến khích `sandbox-exec` nhưng macOS 27 vẫn có.

Trên macOS, agent chạy trong phiên desktop nên máy đó phải đang đăng nhập (khoá màn hình cũng được). Sau khi khởi động lại, đăng nhập một lần.

## Hằng ngày

```sh
idev open my-app                         # VS Code tại đây, mã ở máy chứa dự án
idev sh my-app                           # terminal bền; thoát tạm bằng Ctrl-B rồi D
idev run my-app -- make test             # chạy nặng ở máy đó
idev port my-app 3000                    # mở http://localhost:3000 tại đây
idev app my-app build/App.app -- make app    # build ở máy macOS đó, chạy app tại đây
```

- App lấy về nằm ở `~/Library/Caches/idev`, xoá lúc nào cũng được.
- App build ở máy khác có thể mang chữ ký khác, nên macOS có thể hỏi lại quyền micro, màn hình, trợ năng ở lần đầu.
- Ký app iOS qua SSH mà gặp `errSecInternalComponent` thì keychain trên máy build đang khoá: chạy `security unlock-keychain` trong chính phiên đó.

## Từ điện thoại

Trên máy chứa dự án, `idev sh my-app` rồi `claude remote-control --spawn worktree`. Mở ứng dụng Claude, mục Code, để giao việc. Cần đăng nhập bằng gói thuê bao, không dùng được API key.

## Chuyển dự án sang máy khác

Bấm chuột phải vào dự án, chọn **Chuyển hẳn sang máy khác…**, hoặc:

```sh
idev move my-app m5
```

Tệp, lịch sử Git, session, task và bằng chứng đi theo, kể cả `.env`. iDev đối chiếu checksum xong mới đổi máy cho dự án, rồi mới đưa thư mục cũ vào Thùng rác. Còn chương trình đang đứng trong thư mục, hay còn git worktree khác, thì iDev nêu tên và chưa chuyển gì.

Chỉ muốn chép lên một máy và giữ bản gốc:

```sh
idev push -H TÊN_MÁY ~/đường/dẫn/dự-án
```

Lệnh bỏ qua `.venv`, `node_modules`, `.build`, đối chiếu checksum và không xoá bản gốc.

## Tạm làm ở máy khác

Máy đang giữ dự án quá tải mà máy khác lại rảnh? Bấm chuột phải vào dự án, chọn **Tạm làm ở máy khác…**, hoặc:

```sh
idev lend my-app m5      # từ giờ chạy trên m5, dự án vẫn thuộc máy cũ
idev back my-app         # đưa về, đối chiếu checksum, rồi xoá bản chép trên m5
idev back my-app --keep  # chỉ lưu tệp và lịch sử Git về nhà, vẫn làm tiếp trên m5
```

Tệp, lịch sử Git, session, task và bằng chứng đi theo, kể cả `.env`. `node_modules`, `.venv`, `.build` thì cài lại ở đó. Trong lúc cho mượn, bản ở nhà bị khoá với agent và phần mới chỉ có ở máy kia. Hãy đóng cửa sổ soạn thảo của dự án trước khi chuyển. Cùng một tệp bị sửa ở cả hai nơi thì iDev nêu tên và chưa chuyển gì. Cache của trình quản lý gói và phần mềm cài ngoài thư mục dự án không bị xoá khỏi máy kia.

## Góp mã và giấy phép

Cách chạy bài thử: [CONTRIBUTING.md](CONTRIBUTING.md). Báo lỗ hổng bảo mật: [SECURITY.md](SECURITY.md). Giấy phép [MIT](LICENSE). iDev là dự án độc lập, không thuộc và không được bảo trợ bởi Anthropic, Google, OpenAI hay Microsoft.
