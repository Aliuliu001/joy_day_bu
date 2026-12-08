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
