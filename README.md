# 📚 JOY DẠY BÙ — Hướng dẫn đầy đủ

Hệ thống xếp lịch học bù + SOTW (Student of the Week) chạy trên **Google Sheet + Apps Script**.
File này là hướng dẫn DUY NHẤT cần đọc — mọi bản plan/audit cũ đã chuyển vào thư mục [`docs/`](docs/).

---

## 🏗️ CẤU TRÚC

**Các tab làm việc (4 tab):**
| Tab | Ai dùng | Việc gì |
|-----|---------|---------|
| **BAO_BU** | GV (báo bé nghỉ) + quản lý | Nơi báo bù và **lịch tạm**. Cột **Ca xếp** là ô nhập tự do theo mẫu `Mã ca | Thứ | Giờ | GV`, không có dropdown. Các ca ON chỉ dùng để máy tự xếp khi ô còn trống. Sau khi gửi GV thành công, dòng này tự hiện lại **ca cuối** và trạng thái `Đã báo GV`. |
| **LICH_BU** | quản lý | Lịch dùng để hỏi PH và chốt lịch cuối. Cột **Ca xếp (chọn)** tự cập nhật mã, thứ, giờ, GV, ngày học; đổi ca sau khi hỏi PH sẽ bắt xác nhận lại. Khi PH `✅ Đi được`, lịch được chốt rồi mới gửi GV. |
| **CÀI ĐẶT CA DẠY BÙ** | quản lý | Danh mục ca dùng chung: mã, thứ, giờ, GV, trạng thái và sức chứa. Cột **Ca hiển thị** chỉ để xem; sửa ca chung ở đây, không sửa theo từng bé. |
| **DS HỌC SINH** | GV + quản lý | Danh sách HS + **tick SOTW** ☑; ô **"GV đang chọn" → ẨN hết lớp khác**, chọn thêm **"Lớp cần chọn" → lọc tới bé lớp đó**; xóa 2 ô → hiện lại toàn bộ (dropdown GV/Lớp lấy từ dữ liệu thật, tự chạy lại sau mỗi lần Đồng bộ) |
| **Backup tháng MM-YYYY** | tự động | Lưu lịch sử (không ai sửa tay) |

*Ẩn đi cho gọn:* tab **LOP** (tham khảo — hiện lại: 🗜️ trong Cài đặt). Tab **THỐNG KÊ** tự tạo khi bấm báo cáo.

**Menu ⚙️ Quản lý Dạy Bù: (chỉ dành quản lý — GV không cần vào)**
```
├─ 1️⃣ Cập nhật danh sách HS đầu tuần
├─ 2️⃣ Gom nhóm tạm + gửi SOTW (T2 chiều)
├─ 3️⃣ Chốt BAO_BU → tạo LICH_BU + Tin PH
├─ 4️⃣ Xử lý PH xin đổi / quá hạn (khi có)
├─ 5️⃣ Chốt LICH_BU → tạo tin GV
├─ 6️⃣ Gửi lịch đã chốt cho GV (T5-T6)
├─ 7️⃣ Kết tuần mới — tự backup trước (T7-CN)
├─ 📨 Gửi tin / Nhắc việc               ▸ Nhắc GV · Gửi lại lịch/SOTW · Gửi thử bot
├─ 📦 Backup / Thống kê / Chốt tháng     ▸ Backup · Thống kê · Việc cần làm
├─ 🗂️ Cập nhật dữ liệu phụ               ▸ Ảnh SOTW · Sửa cột · Bảng lớp
└─ 🛠️ Cài đặt kỹ thuật                   ▸ Hướng dẫn quy trình/chốt tháng · test SOTW
                                        ▸ Nâng cấp sheet · Tạo lại sheet trống (⚠️ xoá data)
```

**6 ca cố định mỗi tuần:**

| Ca | Giờ | GV |
|----|-----|-----|
| T4-1 | T4 17h30-19h00 | Mr. Đức Anh (ưu tiên mầm non) |
| T5-1 | T5 17h30-19h00 | Ms. Vân |
| T6-1 | T6 13h30-15h00 | Ms. Vân |
| T6-2 | T6 15h00-16h30 | Ms. Vân |
| T6-3 | T6 13h30-15h00 | Mr. Đức Anh |
| T6-4 | T6 15h00-16h30 | Mr. Đức Anh |

*Luật: mỗi ca tối đa 4 bé, ≤2 trình độ/ca (ghép 3 trình độ máy tô đỏ). Quá 24 bé → "Tuần sau". Bé "Nghỉ" không chiếm chỗ.*

---

## 📅 QUY TRÌNH MỖI TUẦN

### 1. T2 SÁNG — Nhắc GV báo bù
Menu **📨 Gửi tin / Nhắc việc** → **🔔 Nhắc GV báo Dạy Bù** → tin vào Topic Dạy Bù.

### 2. ĐẦU TUẦN — bấm **1️⃣ Cập nhật danh sách HS đầu tuần**
Hệ thống chỉ đọc danh sách gốc, cập nhật HS mới/lớp mới vào DS HỌC SINH và giữ nguyên link ảnh/tick SOTW cũ.

**Nếu có đổi GV dạy thay:** mở tab **LOP** (🗂️ Cập nhật dữ liệu phụ → 🗜️ Hiện bảng lớp tham khảo), sửa cột **GV chính** của lớp đó. Khi nhập ở BAO_BU, chọn GV mới thì dropdown sẽ hiện đúng lớp và học sinh của lớp đó; không cần sửa từng bé.

### 3. CẢ TUẦN — GV nhập liệu (chỉ click & gõ theo mẫu)
- **Báo bù:** vào BAO_BU → **chọn GV** (ô B) → **chọn Lớp** (ô C) → **chọn Tên bé** (ô D) → gõ trình độ + link Canva. Chọn TÊN BÉ trước cũng được: hệ thống tự điền Lớp + GV báo. **Lớp đi đủ:** khuyến nghị ghi đúng `Không bù` tại cột **Ghi chú** (I); không cần nhập tên bé, lớp hay link Canva. Cách cũ ghi `Không bù` tại cột Tên bé vẫn dùng được. Chỉ ghi đúng cụm này, không ghi câu dài như “không bù được ca này”.
- **Ca đặc biệt (cột K):** chỉ dùng khi một bé phải học ca phát sinh một lần, không thêm vào Cài đặt ca chung. Nhập đúng mẫu: `ĐB-01 | Thứ 4 | 14h00 - 15h30 | Ms. Vân`. Mã luôn là `ĐB-01`; chỉ đổi Thứ, Giờ, GV. Có thể chọn bất kỳ GV đang hoạt động, ví dụ `Mr. Ngọc`. Khi Gom nhóm, ca này được ưu tiên trước ca thường. Nếu nhập sai, máy **giữ nguyên nội dung anh vừa gõ** để sửa; cột Trạng thái hiện `Cần sửa ca đặc biệt`, còn ô K có ghi chú nhỏ nêu đúng lỗi và mẫu đúng. Cột **Ghi chú (I) chỉ dành cho nội dung dạy học của GV**, hệ thống không ghi lỗi/hết chỗ vào đây. Sửa K đúng thì Ca xếp tự cập nhật; xóa K thì dòng trở về `Chờ` để chọn ca thường. Trước khi gom/chốt, nếu còn ca K sai, máy dừng toàn bộ và nêu đúng dòng/bé/lỗi; lịch và Ghi chú vẫn giữ nguyên.
- **GV dạy bù ưu tiên (cột L):** chỉ chọn khi muốn đổi RIÊNG một bé sang Ms. Vân hoặc Mr. Đức Anh. Để trống = dùng ưu tiên của cả lớp trong sheet CÀI ĐẶT CA DẠY BÙ, nên không cần nhập lặp cho từng bé.
- **SOTW:** vào **DS HỌC SINH** → chọn tên mình ở ô "GV đang chọn" → **tick ☑** bé SOTW.

### 4. Khi đổi giờ/GV chung — sửa một chỗ
Vào tab **CÀI ĐẶT CA DẠY BÙ**:
- Bên trái: các ca Dạy Bù. Muốn thêm ca, đổi giờ hoặc đổi GV, sửa trực tiếp dòng ca đó; chỉ Ms. Vân và Mr. Đức Anh nhận xếp tự động.
- Cột **Trạng thái** chỉ có: **ON** = ca mở, dùng để máy tự xếp cho ô BAO_BU còn trống; **OFF** = tạm đóng, không được máy tự xếp.
- Cột **Ca hiển thị** tự ghép `Mã ca | Thứ | Giờ | GV`; không cần tự gõ. Khi sửa mã, thứ, giờ hoặc GV, mô tả tự đổi theo dữ liệu vừa sửa.
- Ở **BAO_BU**, cột **Ca xếp** không có dropdown: anh gõ hoặc dán trực tiếp theo mẫu `T6-5 | Thứ 6 | 16h30 - 18h00 | Ms. Vi`. Dù trùng mã với Cài đặt nhưng khác giờ/GV, hệ thống vẫn giữ đúng thông tin anh nhập. Chỉ ca thiếu phần, sai thứ/giờ, hoặc giờ kết thúc không sau giờ bắt đầu mới bị báo.
- Nếu cần, bấm **⚙️ Quản lý Dạy Bù → 🗂️ Cập nhật dữ liệu phụ → 🔄 Cập nhật mô tả ca và ô nhập Ca xếp**. Nút này chỉ sửa mô tả cũ bị lệch và bỏ rule dropdown cũ ở BAO_BU; **không đổi lịch, không xếp lại bé, không gửi tin**.
- Bên phải: mỗi lớp có một ô **GV dạy bù ưu tiên**. Chỉ chọn Ms. Vân/Mr. Đức Anh cho lớp cần gom về đúng giáo viên dạy thay; để trống nếu không có yêu cầu.
- Đây là cài đặt dùng lâu dài. **Ca đặc biệt** ở BAO_BU chỉ dành cho ngoại lệ một lần.

### 5. T2 CHIỀU — bấm **2️⃣ Gom nhóm tạm + gửi SOTW**
Máy chỉ gán **Ca xếp tạm** trong BAO_BU từ các ca **Dùng** ở tab **CÀI ĐẶT CA DẠY BÙ**. Quản lý có thể chọn lại ca; chưa tạo LICH_BU, tin PH hay tin GV.

### 6. Hỏi PH — bấm **3️⃣ Chốt BAO_BU → tạo LICH_BU + Tin PH**
Hệ thống tạo lịch hỏi PH. Khi chốt, ca bị tắt, quá chỗ, quá số trình độ hoặc trùng giờ GV sẽ bị chặn và nêu rõ để sửa trước. PH trả lời tại cột **PH xác nhận** trong LICH_BU.

### 7. Có đổi lịch — chỉ khi PH xin đổi/quá hạn
Bấm **4️⃣ Xử lý PH xin đổi / quá hạn**, rồi bấm **2️⃣ Gom nhóm tạm** lại cho các bé đó và hỏi PH lại. Nếu đổi trực tiếp **Ca xếp (chọn)** ở LICH_BU, hệ thống tự đổi mã/thứ/giờ/GV/ngày học, xoá xác nhận cũ và yêu cầu PH xác nhận lại.

### 8. PH xác nhận ✅ — bấm **5️⃣ Chốt LICH_BU → tạo tin GV**, rồi **6️⃣ Gửi lịch đã chốt cho GV**
Chỉ bé `✅ Đi được` mới được tạo/gửi tin GV. Telegram gửi thành công thì BAO_BU tự cập nhật **ca cuối** và trạng thái `Đã báo GV`. Nếu gửi lỗi, chưa được xem là đã báo GV; không bấm Gửi lại chỉ để đồng bộ.

**Tin gửi GV:** mỗi bé luôn có tên riêng. Trong cùng ca, máy chỉ ghi “Dùng chung Slide + Ghi chú” khi **cùng lớp, cùng Slide và cùng Ghi chú** (máy bỏ khoảng trắng thừa khi so). Nếu khác Slide/Ghi chú, phần của bé nằm ngay dưới tên bé đó; thiếu một phần vẫn gửi lịch và báo rõ cho GV liên hệ Văn phòng. Một GV có nhiều ca nhận một tin, chia khối từng ca rõ ràng; gửi lại cũng gửi đủ các ca của GV.

**Sửa tài liệu trước khi gửi:** BAO_BU là nơi GV cập nhật Slide/Ghi chú. Khi anh bấm **5️⃣ Chốt LICH_BU → tạo tin GV**, hệ thống lấy lại bản mới nhất theo từng Mã buổi, giữ nguyên xác nhận PH. Anh kiểm tra cột **Tin nhắn GV** rồi mới bấm gửi. Nếu tài liệu bị sửa sau khi đã chốt, nút gửi sẽ dừng và yêu cầu chốt lại; không gửi bản chưa kiểm tra.

**Nếu hai bên cùng sửa:** nếu GV đổi tài liệu ở BAO_BU và quản lý cũng đổi riêng tài liệu của cùng bé ở LICH_BU, hệ thống hiện cả hai bản. Bấm **CÓ** để dùng bản BAO_BU, hoặc **KHÔNG** để giữ bản LICH_BU; máy không tự ghi đè.

**Tin cập nhật:** nếu ca đó đã từng gửi GV rồi mà nội dung mới được chốt lại, trước khi gửi Telegram máy hiện rõ GV, ca và các bé bị cập nhật. Chỉ bấm **CÓ** mới gửi tin cập nhật; bấm **KHÔNG** thì không gửi gì. Không đổi nội dung thì không gửi lặp.

**Nguồn tài liệu:** hệ thống lưu kín GV đã báo Slide/Ghi chú và dấu bản đã chốt/đã gửi trong tab kỹ thuật ẩn, không thêm cột anh/GV phải nhập. Vì vậy nếu GV báo ban đầu là B nhưng ca cuối giao A, A vẫn nhận đúng tài liệu của bé đó. Dấu nguồn này chỉ để hệ thống kiểm tra nội bộ, không hiện trong tin Telegram.

### 8A. Gửi SOTW — bảng gọn, kiểm đủ phần

1. Trong tab **DS HỌC SINH**, tick các bé SOTW như bình thường. Ô **GV đang chọn** chỉ để lọc cho dễ nhìn; tick bé đang thấy là hợp lệ, không có cảnh báo chọn nhầm GV.
2. Bot gom thành **một khối cho mỗi giáo viên**, xếp giáo viên và lớp theo ABC. Trong khối của giáo viên, lớp nào xuất hiện thì chèn tên lớp đó để phân biệt; tiêu đề **Tên bé | Giới tính | Ảnh** chỉ hiện một lần. Mỗi bé chỉ hiện tên, giới tính và `🖼️ Mở ảnh`; bấm ảnh để mở Drive.
3. Danh sách dài sẽ tự thành `📩 Phần 1/Y`, `Phần 2/Y`… Người làm SOTW chỉ cần kiểm đủ từ **Phần 1/Y** đến **Phần Y/Y** là đủ danh sách.
4. Bé chưa có link vẫn được gửi, cột ảnh hiện `Chưa có ảnh`. Cuối phần cuối có một dòng liệt kê tên các bé thiếu link ảnh để bổ sung.
5. Nếu Telegram lỗi giữa chừng, hệ thống **không** đánh dấu “đã gửi”; popup ghi rõ đã gửi được bao nhiêu phần. Sau khi xử lý, bấm gửi lại SOTW để gửi trọn bộ.

### 9. CUỐI TUẦN — bấm **7️⃣ Kết tuần mới** (1 nút làm 4 việc)
1. **TỰ backup** (đã backup rồi tự bỏ qua — không trùng; chống trùng theo từng dòng nên chạy bao nhiêu lần cũng an toàn)
2. Chuyển bé **chưa chốt** (Chờ/Xin đổi) về BAO_BU → **giữ lại** tuần sau
3. Xoá BAO_BU + LICH_BU (giữ dòng mẫu + bé chưa xếp)
4. Xoá tick SOTW + mốc

**Backup chỉ lưu hồ sơ cuối:** bé `✅ Đi được`, `❌ Nghỉ`, hoặc đã có kết quả `✅ Đã học` / `❌ Vắng`. Bé đang `Chờ`, `🔄 Xin đổi` hoặc `Tuần sau (quá hạn)` **không** vào backup tháng.

**Hai cột mới ở cuối Backup:** từ lần backup sau khi cập nhật, mỗi dòng mới có thêm `Link Canva` và `Ghi chú` đúng của bé đó. Các dòng backup cũ được giữ nguyên, không tự điền đoán lại.

*(Cùng có backup tự động tối T7 22h — chỉ LƯU, không xoá — được cài lúc "Nâng cấp sheet".)*

---

## 📦 CUỐI THÁNG — CHỐT VÀ LƯU GÌ?

1. Vào **📦 Backup / Thống kê / Chốt tháng → 📅 Chọn tháng để xem thống kê** → nhập `MM-yyyy` (ví dụ `11-2026`).
2. Đọc tab **THỐNG KÊ**: chỉ ca có kết quả **Đã học** mới tính giờ; **Vắng/Nghỉ** được tách riêng để đối chiếu.
3. **Giữ nguyên tab `Backup tháng MM-yyyy`**. Đây là hồ sơ gốc của tháng; không xóa, không sửa tay, không cần nhân bản BAO_BU hoặc LICH_BU.
4. Tab **THỐNG KÊ** là màn hình xem lại: khi xem tháng khác, nội dung tab này thay đổi; dữ liệu lịch sử vẫn nằm an toàn ở từng tab **Backup tháng**.
5. Nếu cần một bản lưu ngoài hệ thống: Google Sheet → **Tệp → Tạo bản sao** → đặt tên `Dạy Bù - chốt MM-yyyy`. Không cần tạo bản sao mỗi tuần.

---

## 🚀 LẮP ĐẶT / CẬP NHẬT (chạy 1 lần)

1. Mở Sheet → **Tiện ích mở rộng → Apps Script** → xoá hết code cũ → dán toàn bộ [Code.gs](Code.gs) → **Lưu** (Ctrl+S)
2. Về Sheet → **⚙️ Quản lý Dạy Bù → 🛠️ Cài đặt kỹ thuật → 🔧 Nâng cấp sheet sau khi copy code mới**
   - Tự tạo DS HỌC SINH, cột SOTW, 2 dòng mẫu (không mất data), ẩn tab LOP
   - Hỏi 1 lần: cài backup tự động tối T7 → trả lời **Có**
3. **Nhập danh sách học sinh** vào DS HỌC SINH từ ô **A3**: copy từ Excel **Tên | Lớp | GV** → paste
   - Giới tính + Link ảnh: **để trống cũng được** (tin SOTW tự bỏ phần thiếu)
4. Bấm lại **🔧 Nâng cấp sheet sau khi copy code mới** (điền GV chính cho danh sách mới)

> ⚠️ **KHÔNG** bấm "🔨 Tạo sheet mới" khi sheet đã có dữ liệu — nó xoá hết.

**Tin Dạy Bù không gửi?** Apps Script → Cài đặt dự án → Thuộc tính tập lệnh → kiểm tra `DAY_BU_BOT_TOKEN`. Thử: **📨 Gửi tin / Nhắc việc → 🧪 Gửi thử Topic Dạy Bù**.

---

## 📸 KHO ẢNH CHO SOTW (làm 1 lần — Mr. Khôi khỏi tìm ảnh)

1. Tạo folder Drive **`ẢNH HỌC SINH SOTW`** → thả ảnh vô — đặt tên theo **`MSHS-Họ tên.png`** (VD: `HV152-Phạm Gia Khải.png`). Hệ thống ưu tiên khớp MSHS nên không lẫn bé trùng tên; ảnh cũ chỉ có họ tên (vd `Nguyen Van A.jpg`) vẫn ghép được nhờ tự bỏ dấu khi so.
2. Chuột phải folder → **Chia sẻ** → "Bất kỳ ai có đường liên kết" → Người xem → Xong *(share 1 lần)*
3. Copy **link folder** (dạng `https://drive.google.com/drive/folders/xxxx`) → dán vào **ô H1 tab DS HỌC SINH**
4. Bấm **⚙️ Quản lý Dạy Bù → 🗂️ Cập nhật dữ liệu phụ → 🖼️ Gắn ảnh SOTW từ folder** → cột Link ảnh tự điền hết (tin SOTW kèm sẵn link 🔗 cho Mr. Khôi)
   - Ưu tiên khớp **MSHS**; nếu file ảnh cũ không có MSHS thì khớp theo **họ tên**.
   - Nếu MSHS khớp nhưng tên trong file khác tên danh sách, ảnh vẫn được gắn theo MSHS và popup sẽ báo rõ từng trường hợp để anh kiểm tra lại tên file.
   - Bé chưa có file ảnh → báo tên bé thiếu, thêm ảnh vào folder rồi bấm lại.
   - Thêm/đổi ảnh sau này → bấm lại nút 🖼️ là cập nhật.
   - *Cách cũ (copy từng link dán tay) vẫn dùng được*

---

## 🔁 ĐỒNG BỘ TỪ FILE CHÍNH (chỉ đọc — KHÔNG bao giờ ghi vào file gốc)

Danh sách HS trong **DS HỌC SINH** lấy tự động từ file chính của anh:
- **Nút:** ⚙️ Quản lý Dạy Bù → **1️⃣ Cập nhật danh sách HS đầu tuần**
- **Tự chạy** khi bấm **2️⃣ Gom nhóm tạm** và khi **🔧 Nâng cấp sheet sau khi copy code mới**
- **Lần đầu Google xin quyền đọc** → hiện trang cảnh báo → bấm *Advanced → Go to ... → Allow (Cho phép)* → chạy lại
- Cách lấy: A:B:C (Tên/Lớp/GV) ← file chính; **D:E:F (Giới tính/Link ảnh/Tick SOTW) giữ nguyên theo tên bé**
- Bé có trong DS nhưng **không có trong file chính** → giữ lại cuối bảng + báo anh quyết (không tự xoá)
- File chính **chỉ bị ĐỌC** (test tự kiểm: 0 lượt ghi)

---

## 🔍 KIỂM TRA THỨ TỰ CỘT BAO_BU (khi nghi dữ liệu bị ngược)

Nếu anh thấy cột Lớp/Tên bé có dòng bị ngược (vd 2 dòng mẫu trước đây): **⚙️ Cài đặt → 🔍 Kiểm tra / sửa thứ tự cột BAO_BU** → nó dò TỪNG DÒNG (C chứa lớp? D chứa tên?), dòng nào ngược tự sửa, dòng nào mơ hồ (2 cột đều giống tên) báo để anh xem tay. Chạy bao nhiêu lần cũng an toàn.

## 📊 THỐNG KÊ (menu 📊 → Làm mới thống kê)

- **Cần data gì?** Tab `Backup tháng MM-YYYY` — tự tạo khi anh bấm **💾 Lưu backup ngay** hoặc **7️⃣ Kết tuần mới** (tự backup trước khi xoá). Tháng nào chưa backup lần nào → báo "Chưa có sheet Backup tháng …".
- Nội dung: số ca dạy + tổng giờ (1.5h/ca) từng GV (**lấy GV từ data backup thật** — GV mới tự có dòng), tổng bé, tổng ca, tổng giờ cả tháng.
- Bấm lại Làm mới thống kê bất cứ lúc nào — công thức tự cập nhật khi backup thêm dòng.

## ❗ LỖI THƯỜNG GẶP

| Tình trạng | Cách xử lý |
|------------|-----------|
| Không hiện menu 📚 Dạy Bù | F5 / Ctrl+Shift+R refresh Sheet |
| Gom nhóm báo "Chưa có sheet" | Bấm 🔧 Nâng cấp sheet SOTW |
| SOTW báo "chưa bé nào tick" | Bình thường nếu GV chưa tick |
| Tin Dạy Bù không gửi | Kiểm tra `DAY_BU_BOT_TOKEN`; vào 📨 Gửi tin / Nhắc việc → 🧪 Gửi thử Topic Dạy Bù |
| SOTW không gửi | Kiểm tra `SOTW_BOT_TOKEN`, `SOTW_CHAT_ID`, `SOTW_THREAD_ID`; thử trong 🛠️ Cài đặt kỹ thuật |
| Gửi lại SOTW | 📨 Gửi tin / Nhắc việc → 🏆 Gửi lại SOTW (hỏi trước) |
| Xem bảng lớp LOP | 🗂️ Cập nhật dữ liệu phụ → 🗜️ Ẩn / hiện bảng lớp tham khảo |
| Cột Lớp/Tên bé bị ngược | 🗂️ Cập nhật dữ liệu phụ → 🔍 Kiểm tra và sửa cột Lớp / Tên bé |
| Không nhớ lệnh nào dùng lúc nào | 🛠️ Cài đặt kỹ thuật → 📖 Hướng dẫn quy trình tuần + chốt tháng |
| Thống kê báo "Chưa có sheet Backup" | 📦 Backup / Thống kê / Chốt tháng → 💾 Lưu backup ngay (hoặc Kết tuần mới sẽ tự backup) |

---

## 📊 THỐNG KÊ VÀ KIỂM SOÁT GỬI TIN

- **Gửi tin cho GV** chỉ gửi ca chốt `✅` chưa có mốc **Đã gửi GV lúc**. Telegram gửi lỗi thì không ghi mốc. Cần gửi lại: **⚙️ Quản lý Dạy Bù → 📨 Gửi tin / Nhắc việc → 📨 Gửi lại lịch đã chốt cho GV**, rồi xác nhận.
- **📌 Hôm nay cần làm gì?** trong menu Báo cáo cho biết bé chờ, xin đổi, ca chưa gửi GV và bé chưa chấm kết quả.
- Khi **Gom nhóm**, hệ thống cảnh báo thiếu tên/lớp/trình độ hoặc link Canva trước khi ghi lịch; quản lý có thể dừng để sửa hoặc xác nhận tiếp tục. Cảnh báo ca quá 4 bé, quá 2 trình độ và cùng GV trùng giờ được hỗ trợ bởi kiểm tra nghiệp vụ.
- **Báo cáo**: chọn “Làm mới thống kê tháng này” hoặc “Chọn tháng để xem thống kê” (dạng `MM-yyyy`, ví dụ `11-2026`). Chỉ **Đã học** được tính ca/giờ; **Vắng** và **Nghỉ** được liệt kê riêng, không tính giờ dạy.

## 🧪 KIỂM THỬ CODE
`node test_sotw.js` — kiểm thử đầy đủ (gồm workflow BAO_BU tạm → LICH_BU/Tin PH → LICH_BU chốt/Tin GV) (gom nhóm, SOTW, cascade BAO_BU, gửi GV chống trùng/gửi lại, dashboard, validation, báo cáo tháng, Vắng/Nghỉ không tính giờ, backup chống trùng, làm mới tuần dừng an toàn khi backup lỗi, menu, ca đặc biệt T2–CN và cảnh báo trùng giờ/quá tải). Phải PASS toàn bộ trước khi push.
