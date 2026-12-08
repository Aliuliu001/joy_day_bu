# Ca xếp nhập tự do và công cụ cập nhật Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Bỏ dropdown Ca xếp trong BAO_BU để nhập ca tùy chỉnh không còn cảnh báo danh sách; đồng bộ mô tả ca cài đặt và sửa launcher cập nhật Windows.

**Architecture:** Giữ parser một cột hiện có làm nguồn kiểm tra nghiệp vụ. Xóa validation danh sách của riêng BAO_BU!H bằng nâng cấp hẹp, không đổi giá trị ô hay lịch đã chốt. Danh mục ca vẫn phục vụ tự xếp ô trống; mô tả ca được dựng từ mã/thứ/giờ/GV. Hai launcher dùng chung một đường chạy có kiểm lỗi.

**Tech Stack:** Google Apps Script, Node mock tests, Windows batch/clasp.

---

## Trạng thái / phạm vi duyệt
- Bản lập lại theo yêu cầu anh ngày 08/12/2026; thay thế toàn bộ hướng cũ giữ dropdown với setAllowInvalid(true).
- Chỉ sửa file kế hoạch này. Chưa sửa Code.gs, launcher, dữ liệu Sheet; chưa commit/push/deploy hoặc gửi Telegram.
- Chờ anh duyệt thực hiện bản kế hoạch mới.
- Phạm vi bỏ dropdown: cột Ca xếp H trong BAO_BU. Không tự bỏ dropdown ở LICH_BU, trạng thái ON/OFF, học sinh, giáo viên hoặc các cột khác.

## Bằng chứng và điều chưa xác minh
- Ảnh thứ nhất: giá trị T6-5 | Thứ 6 | 15h00 - 16h30 | Ms. Vi bị cảnh báo không thuộc danh sách. Đây là lỗi validation hiển thị; chưa đọc trực tiếp rule/scriptId trên Sheet thật nên chưa khẳng định nguyên nhân duy nhất là code cũ.
- Ảnh thứ hai: T6-5, Ms. Vi, ON; cột giờ riêng là 16h30–18h00 nhưng mô tả ghép vẫn 15h00–16h30. Chỉ xác nhận hai ô lệch nhau, không đoán vì sao onEdit chưa chạy.
- Code.gs:126 capNhatNhanCaDayBu đã có helper dựng lại mô tả từ A/B/C/E. layDanhSachCa tự dựng nhãn thay vì tin cột D. Phải tái hiện qua onEdit thật trước khi kết luận cần sửa helper.
- Code.gs:2482 datDropdownCaBaoBu đang xóa rồi tạo lại dropdown gợi ý với allowInvalid=true. Cách này vẫn có thể hiện cảnh báo ngoài danh sách; kế hoạch mới bỏ hẳn rule thay vì nới lỏng rule.
- Code.gs:2506 lamMoiDanhSachCaXep còn cập nhật cả LICH_BU. Không được dùng nguyên hàm này cho nâng cấp hẹp lúc mở Sheet.
- onOpen hiện tạo menu; cần bổ sung nâng cấp hẹp độc lập, không gọi nâng cấp tổng thể/đồng bộ học sinh.
- .bat hiện giấu output vào log Desktop, mở Notepad và không kiểm lỗi; .cmd kiểm lỗi nhưng chưa dùng chung đường chạy.
- Số 315 PASS/0 FAIL là kết quả đã ghi ở lượt trước, không phải lần chạy mới trong lượt lập kế hoạch này.

## Quy tắc cần giữ
1. Ca xếp nhận text bốn phần: Mã ca | Thứ | Giờ | GV. Không bắt mã hoặc GV phải thuộc danh mục.
2. Cùng mã danh mục nhưng khác giờ/GV: dùng chính thông tin đã nhập, không tra mã rồi thay ngược.
3. Danh mục CÀI ĐẶT CA DẠY BÙ vẫn dùng cho tự xếp; chỉ ca ON là ứng viên. Tự xếp chỉ điền ô Ca xếp đang trống.
4. Ca tay hợp lệ không bị đánh lỗi chỉ vì ngoài danh mục. Giữ các kiểm tra nghiệp vụ hiện có, không mở rộng/viết lại quy tắc sức chứa hoặc trùng giờ trong lần sửa này.
5. Ca thiếu phần, sai thứ, sai giờ hoặc kết thúc trước/bằng bắt đầu: báo tại Ca xếp/Trạng thái và dừng gom/chốt theo gate hiện có. Không ghi lỗi vào Ghi chú do GV nhập.
6. Xóa dropdown không đồng nghĩa bỏ kiểm tra đầu vào. Không tự xóa hay sửa ca đang có, kể cả ca đang sai.
7. Mô tả cột D của danh mục được sinh từ A/B/C/E; sửa danh mục không được tự đổi các lịch đã lưu/chốt/gửi.

## Task 1 — Kiểm kê đường tạo validation và viết test đỏ
**Files:** Code.gs, test_sotw.js.
- Tìm mọi nơi gọi datDropdownCaBaoBu, setDataValidation/requireValueInList cho BAO_BU H; kiểm tra khai báo hàm trùng.
- Theo dõi onOpen, onEdit, tạo Sheet, nâng cấp, làm mới, gom/chốt: mọi đường phải không tái tạo dropdown H.
- Seed rule strict và allowInvalid trên H14, đồng thời một rule tại dòng xa sau dữ liệu hiện có; test đường xóa loại bỏ thật, không chỉ ghi nhận lệnh mock.
- Snapshot giá trị H, Ghi chú, note cá nhân, LICH_BU, marker đã gửi và danh sách fetch trước/sau; yêu cầu không đổi dữ liệu, zero Telegram fetch.
- Test bảo toàn dropdown ở các cột khác. Chạy node test_sotw.js để chứng minh test mới phát hiện code cũ.

## Task 2 — Bỏ dropdown và nâng cấp an toàn
**Files:** Code.gs:datDropdownCaBaoBu/onOpen/lamMoiDanhSachCaXep và các caller; test_sotw.js.
- Chuyển helper hiện có thành wrapper tương thích gọi helper xóa rule H; tên cũ có thể giữ làm delegate để không bỏ sót caller.
- Xóa validation H2:H tới getMaxRows(), không chỉ 100 dòng hoặc lastRow+20. Giữ nguyên nội dung/công thức/note/protection; không chạm cột khác.
- onOpen gọi nâng cấp hẹp có try/catch riêng: chỉ bỏ validation H, không đổi mô tả/giá trị/lịch hoặc gửi tin; menu vẫn hiện nếu thao tác thất bại. Không đánh dấu nâng cấp thành công khi lỗi/quyền không đủ.
- Rà đường thêm dòng/tạo mới/nâng cấp để dropdown không xuất hiện lại.
- Thay tên menu làm mới bằng tên hành động rõ, ví dụ “🔄 Cập nhật mô tả ca và ô nhập Ca xếp”; giữ tên hàm cũ làm delegate nếu có caller/trigger phụ thuộc.
- Tách rõ thao tác thủ công: dựng lại mô tả danh mục + xóa validation BAO_BU H, không tự xếp/chốt/gửi; thông báo số ca ON và đã chuyển Ca xếp sang nhập tự do. Không làm mới rule LICH_BU ngoài phạm vi chỉ để xóa H.
- Chạy regression; kiểm lặp lần hai không thay dữ liệu.

## Task 3 — Mô tả danh mục luôn theo dữ liệu riêng
**Files:** Code.gs:capNhatNhanCaDayBu/onEdit; test_sotw.js.
- Test đỏ đường onEdit thật: T6-5, Thứ 6, 16h30 - 18h00, Ms. Vi, ON nhưng D còn 15h00 - 16h30; sau edit D phải khớp A/B/C/E.
- Bao phủ sửa đơn ô A/B/C/E và dán nhiều dòng/nhiều cột; xử lý range giao vùng liên quan, không chỉ nhìn ô đầu của vùng dán.
- Dùng helper nhãn hiện có; sửa tối thiểu đường trigger nếu thiếu. Thao tác thủ công của Task 2 sửa được nhãn cũ đã lệch trước khi nâng cấp.
- Dữ liệu riêng A/B/C/E là nguồn; không ghi giờ ngược từ D. Không sửa LICH_BU hoặc H đã nhập vì danh mục đổi.
- Chạy test, xác nhận trạng thái ON/OFF và cấu hình sức chứa được giữ nguyên.

## Task 4 — Hai công cụ Windows chung một cách chạy
**Files:** CAP_NHAT_DAY_BU.cmd, CAP_NHAT_DAY_BU.bat; Create: test_launcher.js.
- .cmd là bản chính; .bat chỉ call cùng bản chính, chuyển tham số; tránh vòng lặp, hai lần push hoặc hai lần pause.
- Kiểm thư mục dự án, Git, clasp và .clasp.json; không tự sửa .clasp.json. Xác minh scriptId với dự án gắn Sheet trước lần chạy thật nếu chưa có bằng chứng đối chiếu; không tự nhận đúng Sheet chỉ vì file cấu hình tồn tại.
- Hiện từng bước: kiểm môi trường → git pull origin main → call clasp push → kết quả. Kiểm errorlevel ngay sau từng lệnh, lỗi dừng và báo CHƯA XONG đúng bước.
- Hiện output và lưu log cạnh launcher; không bắt anh mở Notepad mới biết kết quả, không ghi token/nội dung credential vào log.
- Chỉ báo XONG khi các bước thành công; giữ cửa sổ ở cả lỗi lẫn thành công. Đưa exit code lỗi về caller, không để pause biến lỗi thành thành công.
- Đây là Apps Script gắn Sheet, không phải web app: không clasp deploy, không yêu cầu Phiên bản mới.
- Test Node: call clasp, kiểm lỗi, delegate, log, không nhánh XONG sau lỗi. Run: node test_launcher.js.
- Kiểm Windows thật: sai thư mục/thiếu cấu hình phải dừng trước Git/clasp; Git lỗi không push; clasp lỗi không báo XONG; thành công hiện đủ bước và có log. Linux không chứng minh cửa sổ Windows đã đúng.

## Task 5 — Hồi quy đầy đủ và hướng dẫn
**Files:** test_sotw.js, test_launcher.js, bug.md, README.md, task.md, plan.md khi triển khai được duyệt.
- Ca danh mục, cùng mã khác GV, cùng mã khác giờ và mã mới đều giữ đúng ngày/giờ/GV xuyên suốt nhập → làm mới → mở lại → gom → chốt → xem trước.
- Hai ca mẫu nghiệm thu:
  - T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi (đúng giờ cột riêng trong ảnh).
  - T6-4 | Thứ 6 | 15h00 - 16h30 | Uyên Vi (cùng mã nhưng khác GV).
- Chạy node test_sotw.js và node test_launcher.js, ghi số đạt/lỗi thực tế; không giữ số cũ làm chứng nhận.
- Test ca sai/thiếu, ô trống tự xếp, danh mục rỗng/OFF, paste nhiều dòng, nâng cấp lặp, tài khoản không đủ quyền; xác nhận Ghi chú/note cá nhân/trạng thái gửi không mất.
- Cập nhật hướng dẫn: nhập hoặc copy dòng mô tả từ Cài đặt, không còn chọn dropdown H; lỗi nội dung do chương trình báo khác với cảnh báo danh sách Google đã bỏ.
- Kiểm tra mã trước khi commit/push sau khi được duyệt; không đổi dữ liệu Sheet/Gửi Telegram trong kiểm thử cục bộ.

## Nghiệm thu thật và bàn giao
1. Sau duyệt triển khai và kiểm tra đạt, mới push GitHub. Nêu rõ GitHub không đồng nghĩa Apps Script đã nhận code.
2. Nhắc anh chạy D:\CLASP\day_bu\CAP_NHAT_DAY_BU.bat; cần log clasp push thành công và xác minh đúng dự án.
3. Tải lại Sheet Ctrl+Shift+R. Nếu tài khoản mở Sheet không có quyền sửa validation, quản lý chạy thao tác cập nhật hẹp từ menu.
4. Trên bản sao hoặc dòng thử được anh cho phép: H14 không còn dropdown/cảnh báo thuộc danh sách; nhập hai mẫu, làm mới và mở lại không đổi ca. Ca sai giờ vẫn bị báo khi gom/chốt.
5. Sửa giờ T6-5 trong bản sao để kiểm mô tả tự đổi; không tự thay giờ thật vì ảnh đã cho thấy cột riêng là 16h30–18h00.
6. Kiểm gom/chốt và xem trước đúng thông tin, không gửi Telegram thật để thử. Chỉ kiểm lịch production khi anh cho phép rõ.
7. Báo trạng thái riêng: test cục bộ / GitHub / clasp push / Sheet thật / Windows thật. Chỉ xác nhận xong live khi có bằng chứng Sheet và Windows, không suy từ mock.

## Rủi ro / đánh đổi
- Bỏ dropdown nghĩa là không bấm chọn ngay trong H; bù lại nhập hoặc sao chép ca tự do, không có cảnh báo ngoài danh mục.
- Nhập tay dễ sai cấu trúc nên giữ parser và mẫu hướng dẫn; không thêm popup mỗi ô hay cột phụ mới.
- onOpen giới hạn quyền/thời gian; phải hẹp và có menu phục hồi, không làm mất menu khi lỗi.
- Chưa truy cập trực tiếp Windows và Sheet thật; mọi tuyên bố hoàn tất hai phần đó phải chờ chứng cứ thực tế.
- Không mở rộng sang thuật toán xếp lịch, sức chứa, trùng giờ, lịch sử đã gửi hoặc dữ liệu nguồn học sinh.
