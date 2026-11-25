# Lỗi đã xử lý

## Tin Telegram GV khác bản đã kiểm tra

**Nguyên nhân:** Mã liên kết BAO_BU chứa Link Canva. Khi GV đổi link sau khi lịch đã tạo, hệ thống tạo Mã buổi mới, nên LICH_BU vẫn đọc tài liệu cũ. Nội dung kiểm tra và nội dung Telegram không có dấu phiên bản chung để chặn sửa sau khi chốt.

**Cách chặn tái diễn:**
- Mã liên kết chỉ dùng ngày báo + lớp + tên bé, không dùng Link Canva; dữ liệu cũ có khóa cũ vẫn tự nhận và nâng cấp an toàn.
- Khi bấm **5️⃣ Chốt LICH_BU → tạo tin GV**, hệ thống lấy lại Link Canva/Ghi chú mới nhất từ BAO_BU theo Mã buổi, không làm mất xác nhận PH.
- Hệ thống lưu dấu nội dung đã chốt ở tab kỹ thuật ẩn. Nếu sửa nội dung sau khi chốt, nút gửi dừng và yêu cầu chốt lại.
- Chốt lại không đổi nội dung không xoá mốc gửi, tránh gửi lặp.

**Regression test:** `node test_sotw.js`, mục T50.
