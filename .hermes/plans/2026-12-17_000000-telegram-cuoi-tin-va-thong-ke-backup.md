# Telegram cuối tin và thống kê Backup — Implementation Plan

> **For Hermes:** Use subagent-driven-development skill to implement this plan task-by-task.

**Goal:** Báo cáo Telegram đủ trạng thái ở cuối lượt gửi; thống kê tính theo PH xác nhận Đi được, không yêu cầu chốt Đã học; một GV cùng ngày/khung giờ chỉ tính thời lượng một lần dù nhiều bé.

**Architecture:** Giữ Google Sheets/Apps Script, đọc theo tiêu đề đã xác minh; hợp nhất Backup và LICH_BU không đếm đôi, không thay đổi dữ liệu gốc để ép ra số. Tách trạng thái PH khỏi kết quả ghi nhận, nhưng không lấy cột Đã dạy làm điều kiện bắt buộc cộng giờ.

**Tech Stack:** Google Apps Script, JavaScript, Node tests hiện có.

## Trạng thái và bằng chứng
- Planning only: chưa sửa Code.gs, chưa commit/push/deploy, chưa gửi Telegram.
- Checkout /home/ubuntu/joy_day_bu, origin Aliuliu001/joy_day_bu, HEAD bce12d6 tại lần kiểm tra trước. Cần kiểm tra lại trước triển khai.
- Ảnh tháng 12-2026: Backup 16, lịch 12; 26 chưa chốt, 2 Nghỉ, 0 ca/giờ; 16 dòng dùng Ngày backup thay Ngày học.
- Ảnh lịch có 12 dòng: 10 Đi được, 2 Nghỉ; có dấu hiệu ngày và Thứ không khớp, chưa kết luận nguyên nhân.
- Anh cho biết đã gửi file; công cụ chưa tìm thấy .xlsx trong thư mục đính kèm ở lượt cập nhật này. Chưa được tuyên bố đã đọc workbook hay biết tổng thật tháng 12. Cần nhận lại file nếu chưa xuất hiện.

## Quy tắc anh đã chốt — thay thế đề xuất cũ
1. Cứ PH xác nhận Đi được là được tính, không cần xác nhận Đã học riêng; không thêm bước chốt thủ công hay điều kiện chờ ngày qua. Lọc theo tháng của ngày dạy.
2. Cùng GV + cùng ngày + cùng giờ bắt đầu/kết thúc chỉ tính 1 ca và 1 lần thời lượng, không dùng mã ca khác nhau để cộng đôi. Ba bé Đi được, cùng GV, 15h–16h30 = 3 lượt bé, 1 ca, 1,5 giờ.
3. Khác GV hoặc khác ngày là ca riêng dù cùng khung giờ. Không tự gộp hai khung giờ chỉ giao nhau một phần.
4. Báo cáo Telegram có cả Nghỉ, ghi nguyên trạng thái để GV chuẩn bị; không lọc mất bé Nghỉ khi dựng báo cáo hoặc ngữ cảnh ca gửi GV.
5. Cuối lượt gửi có báo cáo mỗi bé một dòng, đúng thứ tự Ngày Dạy → Thứ → Giờ → GV dạy → Tên bé → Lớp → PH xác nhận. Giữ cảnh báo thiếu Canva/ghi chú trên chính dòng bé nếu có, không suy đoán thiếu tài liệu từ ảnh lịch.
6. Nghỉ không tạo lượt đi học/giờ; ca còn ít nhất 1 bé Đi được vẫn tính trọn thời lượng một lần. Ca chỉ có Nghỉ không tạo giờ.

## Đề xuất an toàn, chưa coi là quyết định của anh
- Đổi nhãn Tổng giờ thực/Tổng bé đã học thành Giờ theo lịch xác nhận/Lượt bé đi được (hoặc nhãn dễ hiểu tương đương) để không ngụ ý đã đối chiếu điểm danh thực tế.
- Nếu PH vẫn Đi được nhưng cột kết quả ghi Vắng/Nghỉ, đưa ra đối soát. Khuyến nghị trạng thái Vắng/Nghỉ thực tế được ưu tiên loại bé đó khỏi lượt/giờ; phải xin anh chốt trước khi áp dụng nếu dữ liệu có xung đột này. Không âm thầm giữ điều kiện Đã học cũ.
- Dữ liệu thiếu ngày được cảnh báo riêng; không đoán Ngày backup là ngày dạy để làm đẹp tổng.

## Đã đọc đường xử lý
- Code.gs:1938-1946 tạo tổng hợp thiếu ngày/PH, có Tài liệu.
- Code.gs:1965-1988 lọc chỉ Đi được, gửi tổng hợp trước chi tiết; cần thay cách gom dữ liệu và thứ tự gửi, mang cả ngày/PH vào báo cáo.
- Code.gs:2286-2300 chỉ nhận Ngày học chính xác và fallback vị trí/Ngày backup; phải đối chiếu header workbook thật.
- Code.gs:2325-2337 chỉ cộng giờ khi Đã dạy chứa Đã học: đây là quy tắc cũ cần thay theo quyết định mới.
- Số đọc 28 chưa chứng minh không trùng; thiếu ngày, khác định dạng giờ hoặc mã buổi có thể làm lệch khóa.

## Task 1 — Nhận workbook và lập đối soát chỉ đọc
**Files:** Code.gs:2286-2337; các test thống kê Node hiện có (xác định tên khi kiểm kê).
1. Nhận workbook đủ Backup tháng 12 và LICH_BU; kiểm kê header và giá trị thật, không sửa file nguồn.
2. Đối chiếu ngày học/ngày lưu, PH, kết quả, GV, giờ, mã buổi; phân loại dòng thiếu ngày, nghi trùng, xung đột trạng thái.
3. Tính bảng kỳ vọng theo quy tắc đã chốt: lượt bé, nhóm GV/ngày/giờ, số ca và thời lượng. Không đoán tổng từ ảnh.
4. Viết fixture ẩn danh và test tái hiện lỗi hiện tại, chạy xác nhận FAIL trước sửa.

## Task 2 — Báo cáo Telegram và tin GV
**Files:** Code.gs:1938-2005; test Telegram hiện có.
1. Viết test FAIL: đủ bảy cột, cả Đi được/Nghỉ, đúng ngày và trạng thái, cảnh báo cùng dòng, báo cáo cuối lượt.
2. Tách dữ liệu báo cáo khỏi bộ lọc chỉ Đi được. Bé Nghỉ được thấy trong ngữ cảnh ca GV nhưng không bị mô tả là sẽ tham dự hoặc được cộng giờ.
3. Giữ tin chi tiết/tài liệu và chống gửi trùng. Gửi chi tiết trước, báo cáo copy Zalo sau; không thêm tin khác phía dưới.
4. Chia tin theo dòng khi dài; mỗi phần có tiêu đề, không cắt giữa tên/trạng thái. Xem trước dùng chung hàm tạo báo cáo.
5. Phạm vi bản cập nhật rõ ràng; cập nhật lịch đã gửi phải liệt kê bé thay đổi và xin xác nhận, chốt lại không thay đổi là no-op.
6. Nếu chi tiết gửi lỗi, không thông báo hoàn tất giả. Lỗi báo cáo không xóa trạng thái chi tiết thành công, không khiến gửi lại toàn bộ chi tiết.
7. Chạy test PASS và kiểm tra copy Telegram → Zalo khi được phép gửi thử; không tự gửi tin thật.

## Task 3 — Đọc đúng dữ liệu và tính đúng giờ
**Files:** Code.gs:2261-2360; test thống kê hiện có.
1. Test FAIL cho schema thật, Ngày Dạy/Ngày học theo header xác minh, định dạng giờ h/:, nhóm nhiều bé.
2. Dùng ngày dạy thật lọc tháng; dòng không xác minh được ngày hiển thị riêng, không tự sửa Backup.
3. Chuẩn hóa GV, ngày và giờ để nhóm ca theo GV + ngày + bắt đầu/kết thúc, không dùng tên bé/lớp/mã ca làm tăng số giờ nhóm.
4. Đi được đủ điều kiện tính dù cột Đã dạy trống; không chờ xác nhận hay chờ ngày qua. Giải quyết xung đột với kết quả Vắng/Nghỉ theo quyết định riêng nếu gặp.
5. Hợp nhất lượt bé Backup/LICH_BU theo định danh đủ chứng cứ, ưu tiên bản hiện hành của đúng buổi; cảnh báo khác biệt không chắc chắn. Không gộp mù theo tên bé.
6. Tách số dòng nguồn, số lượt sau gộp và số trùng loại; không ghi chắc không trùng nếu chưa đối chiếu.
7. Nhãn thống kê phản ánh cách tính được duyệt; không thay giao diện khác ngoài phạm vi.
8. Chạy test PASS và toàn bộ hồi quy.

## Task 4 — Dữ liệu cũ, kiểm tra, cập nhật
- Không sửa/xóa hàng loạt Backup. Trước sửa lịch sử cần bản sao đầy đủ và danh sách giá trị cũ/mới được duyệt.
- Kiểm thử: 3 bé Đi được cùng GV 15h–16h30 → 3 lượt, 1 ca, 1,5 giờ; mã ca khác nhau nhưng cùng GV/ngày/giờ không cộng đôi.
- Kiểm thử: 2 Đi được + 1 Nghỉ cùng ca → báo cáo đủ 3 bé, thống kê 2 lượt và 1,5 giờ; cả ca Nghỉ → 0 giờ.
- Kiểm thử: khác GV/ngày, tháng trống/vắt tháng, ngày backup khác tháng học, thiếu ngày, trùng Backup/lịch, giờ h/:, gửi dài/lỗi/bản cập nhật.
- Kiểm thử: Đi được và cột Đã dạy trống vẫn tính; ngày tương lai trong tháng vẫn tính theo xác nhận; xung đột kết quả kiểm theo quy tắc được duyệt riêng.
- Chạy cú pháp, toàn bộ test hiện có và review độc lập; báo số thật, không dùng số PASS cũ làm bằng chứng cho bản mới.
- Chỉ triển khai sau khi anh duyệt thực hiện; cập nhật plan không phải cho phép sửa code/deploy.
- Sau push nhắc anh chạy D:\CLASP\day_bu\CAP_NHAT_DAY_BU.cmd, chờ thành công rồi tải lại Google Sheet. GitHub push không có nghĩa Sheet đã cập nhật.

## Cập nhật đã duyệt trước thực hiện — 17/12/2026
- Anh đã duyệt thực hiện, commit/push nếu có quyền; không gửi Telegram thật, không sửa Sheet hay workbook nguồn. Không thể delegate; audit riêng bằng CRG và lượt đọc diff độc lập, không tuyên bố review bởi người/agent thứ hai.
- Workbook đã có tại native-inputs/.../doc_289569263674_Dạy Bù.xlsx. Backup: 16 dòng, 14 Đi được + 2 Nghỉ, toàn bộ Đã dạy trống. Ngày học KHÔNG thiếu: là chuỗi JavaScript `Thu Dec 03 2026 00:00:00 GMT+0700 (Giờ Đông Dương)`. Parser cũ không đọc nên fallback sai; phải đọc đúng chuỗi này.
- LICH_BU: 12 dòng, 7 Đi được + 3 Xin đổi + 2 Chờ. Không có overlap định danh buổi chính xác giữa Backup và lịch sống. Sẽ tính tổng bằng code và lưu kết quả kiểm chứng.
- Đổi nhãn thành `Tổng giờ theo lịch xác nhận`, `Lượt bé đi được`, `Số ca theo lịch xác nhận`.
- Xung đột PH Đi được nhưng kết quả Vắng/Nghỉ: đưa danh sách cần đối soát, không âm thầm chọn ưu tiên thực tế. Theo quy tắc PH đã duyệt, vẫn tính theo Đi được và cảnh báo đầy đủ; số Vắng/Nghỉ ghi nhận là thông tin riêng.
- Thiếu Ngày học thật: loại khỏi tổng, cảnh báo, không dùng Ngày backup thay ngày dạy. Ms. Vi giữ nguyên, không tự ánh xạ Ms. Uyên Vi.
- Vân có hai ca 10/12 17:30–19:00 và 18:00–19:30 giao nhau một phần: giữ hai ca theo quyết định, hiện cảnh báo không tự gộp.
- Phạm vi sửa: Code.gs (parser/đọc/tổng hợp/thống kê; dựng/gửi/xem trước tin GV), test_sotw.js và tài liệu này. Giữ reviewed-payload guard, no-op chốt lại, xác nhận cập nhật và marker gửi an toàn.

## Bước tiếp theo
Đã thực hiện TDD với log RED/GREEN trong scratch; kết quả cuối `node test_sotw.js`: 352 PASS / 0 FAIL; `node test_launcher.js`: 13 PASS / 0 FAIL. Cú pháp Code.gs (copy .js scratch), test_sotw.js và git diff --check sạch.

## Đối soát workbook bằng code production (chỉ đọc)
- SHA256 workbook trước/đọc: 43a45e52e6372ccec3639b388c01c9ff731a67d39f59fa5274a88e70868fe23c. XML đọc bằng stdlib, ngày Excel số ở LICH_BU chuyển theo epoch Excel; chạy chính hàm production trong Node VM.
- Tháng 12: Backup 16 + LICH_BU 12 = 28 lượt sau hợp nhất, 0 trùng định danh; 21 Đi được, 2 Nghỉ, 5 chờ/xin đổi. Tổng 12 ca, 18,5 giờ theo lịch xác nhận.
- Ms. Vân: 5 ca / 7,5 giờ; Mr. Đức Anh: 4 ca / 6 giờ; Ms. Vi: 1 ca / 1,5 giờ; Mr. Ngọc: 2 ca / 3,5 giờ.
- Có cảnh báo ca giao giờ của Vân 10/12; giữ riêng. Có 7 dòng lịch sử ở Backup tháng 10/11 thiếu ngày học, cảnh báo ngoài tổng (không suy ngày từ tên tab hoặc Ngày Backup). Không có xung đột PH/Đã dạy trong 28 dòng tháng 12.

## Audit và ranh giới triển khai
- CRG đã rebuild và detect_changes; hạn chế: graph chỉ parse 2 file và không nhận diện được thay đổi hàm .gs, nên score 0 không được coi là chứng nhận độc lập.
- Lượt đọc diff riêng rà các entry/caller, fingerprint, marker, no-op, cập nhật sau gửi và path preview. Sửa nguy cơ Nghỉ bị tính vào capacity/overlap validation; kiểm thử riêng Nghỉ không tạo nghĩa vụ tham dự. Không bỏ fingerprint hoặc guard duyệt.
- Không delegate được: đây là self-audit + công cụ graph, KHÔNG phải review độc lập bởi agent khác.
- Không gửi Telegram thật, không sửa Google Sheet, không clasp push. Sau GitHub push, anh cần chạy CAP_NHAT_DAY_BU.cmd rồi tải lại Sheet; chưa xác nhận runtime Google thật.
- Rủi ro còn lại: dữ liệu lịch sử không có mã buổi chỉ khử trùng khi đủ ngày/GV/giờ/bé/lớp; thay đổi các trường này không có mã không được tự đoán là cùng buổi. Tin chi tiết một ca quá 4000 ký tự vẫn chịu giới hạn cũ; bản copy cuối chia theo bé.
- Các mục planning-only và quy tắc cũ ở phần trên là lịch sử đã được cập nhật này thay thế.
