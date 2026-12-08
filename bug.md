# Lỗi đã xử lý

## Ca đặc biệt ghi đè Ghi chú dạy học

**Nguyên nhân:** Khi cột **Ca đặc biệt** (K) sai, cả lúc vừa nhập và lúc gom lịch, mã cũ ghi thông báo lỗi/hết chỗ vào cột **Ghi chú** (I). Vì I là nội dung dạy học do GV nhập, ghi chú có thể bị mất.

**Cách chặn tái diễn:**
- I chỉ giữ Link/Ghi chú dạy học của GV; lý do hệ thống không được ghi vào I.
- Lỗi K hiện ở **Trạng thái** là `Cần sửa ca đặc biệt` và trong *ghi chú nhỏ của chính ô K*, nêu đúng lỗi (thứ, giờ, GV hoặc cấu trúc) kèm mẫu hợp lệ.
- Nhập sai giữ nguyên nội dung K để sửa; sửa đúng tự cập nhật Ca xếp, bỏ cảnh báo; xóa K đưa dòng nháp về `Chờ` để chọn ca thường.
- Gom nhóm/chốt quét toàn bộ ca đặc biệt trước khi thay đổi lịch hoặc gửi SOTW. Nếu còn lỗi, dừng toàn bộ và nêu dòng, tên bé, lớp, lỗi; không bỏ qua bé sai hoặc dùng ca thường cũ.
- Hết chỗ cũng chỉ đổi Trạng thái `Tuần sau`, không ghi vào I.

**Regression test:** `node test_sotw.js`, mục T54: ghi chú → K sai → gom nhiều lần → chốt bị chặn → sửa đúng → xóa K. Kiểm chứng I và note cá nhân đều còn nguyên.


## Tin Telegram GV khác bản đã kiểm tra

**Nguyên nhân:** Mã liên kết BAO_BU chứa Link Canva. Khi GV đổi link sau khi lịch đã tạo, hệ thống tạo Mã buổi mới, nên LICH_BU vẫn đọc tài liệu cũ. Nội dung kiểm tra và nội dung Telegram không có dấu phiên bản chung để chặn sửa sau khi chốt.

**Cách chặn tái diễn:**
- Mã liên kết chỉ dùng ngày báo + lớp + tên bé, không dùng Link Canva; dữ liệu cũ có khóa cũ vẫn tự nhận và nâng cấp an toàn.
- Khi bấm **5️⃣ Chốt LICH_BU → tạo tin GV**, hệ thống lấy lại Link Canva/Ghi chú mới nhất từ BAO_BU theo Mã buổi, không làm mất xác nhận PH.
- Hệ thống lưu dấu nội dung đã chốt ở tab kỹ thuật ẩn. Nếu sửa nội dung sau khi chốt, nút gửi dừng và yêu cầu chốt lại.
- Chốt lại không đổi nội dung không xoá mốc gửi, tránh gửi lặp.

**Regression test:** `node test_sotw.js`, mục T50.

## Nhắc nhầm giáo viên đã ghi “Không bù”

**Nguyên nhân:** Luồng Nhắc GV báo bù chỉ xem cột **Tên bé**. Giáo viên ghi đúng “Không bù” tại cột **Ghi chú** nhưng để trống tên bé (như Ms. Nhung, Ms. Uyên Vi) vẫn bị tính là chưa báo.

**Cách chặn tái diễn:**
- Bỏ qua dòng mẫu trước khi tổng hợp người đã báo.
- Có giáo viên + tên bé vẫn tính là đã báo như cũ.
- Có giáo viên + Ghi chú chuẩn hóa đúng `Không bù` cũng tính là đã báo; không yêu cầu tên bé, lớp hoặc link Canva.
- Chấp nhận hoa/thường, khoảng trắng thừa, không dấu và dấu chấm cuối; không nhận câu dài như “không bù được ca này”.
- Tin nhắc hướng dẫn cách ghi mới tại Ghi chú, đồng thời giữ cách cũ tại Tên bé.

**Regression test:** `node test_sotw.js`, mục T53 — bao gồm Ms. Nhung/Ms. Uyên Vi, cách cũ, câu không hợp lệ, dòng mẫu và kiểm tra không sửa BAO_BU/LICH_BU.

## BAO_BU Ca xếp hiện cảnh báo ngoài danh sách và mô tả ca bị giờ cũ

**Nguyên nhân:** Rule dropdown của Google Sheets vẫn được tạo lại ở BAO_BU!H sau khi làm mới/gom lịch. Rule này có thể hiện cảnh báo dù cho phép nhập ngoài danh mục. `onEdit` của CÀI ĐẶT CA DẠY BÙ chỉ kiểm tra ô đầu của vùng dán nên dán nhiều cột có thể không dựng lại cột Ca hiển thị.

**Cách chặn tái diễn:**
- BAO_BU!H là ô nhập tự do; mọi đường cũ chỉ gọi hàm xóa validation H2:H đến cuối Sheet, không tạo lại dropdown.
- Khi mở Sheet và khi bấm **Cập nhật mô tả ca và ô nhập Ca xếp**, hệ thống chỉ xóa rule H cũ, dựng lại mô tả danh mục; không đổi lịch, ca đã nhập, Ghi chú hoặc gửi Telegram.
- `onEdit` nhận cả vùng dán giao A–E để mô tả luôn lấy đúng Mã ca/Thứ/Giờ/GV vừa sửa.
- Parser vẫn chặn thiếu phần, sai thứ/giờ và giờ kết thúc không sau giờ bắt đầu; mã/GV mới hoặc trùng mã nhưng khác giờ/GV được giữ nguyên.

**Regression test:** `node test_sotw.js`, mục T46, T55, T56; kiểm rule ở dòng xa 777, hai ca T6-5/Ms. Vi và T6-4/Uyên Vi qua gom → chốt → xem trước, không gửi Telegram.

## Launcher cập nhật báo XONG dù Git/clasp lỗi

**Nguyên nhân:** file `.bat` cũ tự chạy Git/clasp và luôn in XONG; `.cmd` và `.bat` không cùng đường chạy, nhật ký bị giấu trong Notepad.

**Cách chặn tái diễn:** `.cmd` là đường chạy duy nhất, kiểm thư mục/.clasp.json/Git/clasp trước khi làm; mỗi bước `git pull` và `call clasp push` đều dừng ngay khi lỗi. `.bat` chỉ gọi `.cmd`. Kết quả hiện trong cửa sổ đồng thời được ghi vào `NHAT_KY_CAP_NHAT_DAY_BU.txt` cạnh launcher; cửa sổ luôn chờ người dùng xem.

**Regression test:** `node test_launcher.js` — 13 kiểm tra tĩnh về call, dừng lỗi, log, mã trả về và wrapper.
