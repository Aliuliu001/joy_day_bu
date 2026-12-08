#!/usr/bin/env node
// Regression test cho CAP_NHAT_DAY_BU.cmd/.bat: hai file phải chung một cách chạy, không báo XONG khi lỗi.
const fs = require('fs');
let fail = 0, pass = 0;
function ok(cond, msg) { (cond ? pass++ : fail++); console.log((cond ? '✅ ' : '❌ FAIL: ') + msg); }
const cmd = fs.readFileSync('CAP_NHAT_DAY_BU.cmd', 'utf8');
const bat = fs.readFileSync('CAP_NHAT_DAY_BU.bat', 'utf8');

ok(/if\s+not\s+exist\s+"\.clasp\.json"\s+goto\s+LOI_CAU_HINH/i.test(cmd), 'CMD kiểm tra .clasp.json trước khi chạy');
ok(/where\s+git\s*>nul\s+2>&1/i.test(cmd), 'CMD kiểm tra Git trước khi chạy');
ok(/where\s+clasp\s*>nul\s+2>&1/i.test(cmd), 'CMD kiểm tra clasp trước khi chạy');
ok(/call\s+git\s+pull\s+origin\s+main/i.test(cmd), 'CMD gọi git pull có call');
ok(/call\s+clasp\s+push/i.test(cmd), 'CMD gọi clasp push có call');
ok((cmd.match(/if\s+errorlevel\s+1\s+goto\s+LOI_/ig) || []).length >= 2, 'CMD dừng đúng bước khi Git hoặc clasp lỗi');
ok(/set\s+"LOG=%~dp0NHAT_KY_CAP_NHAT_DAY_BU\.txt"/i.test(cmd), 'CMD lưu nhật ký cạnh launcher');
ok(/>>\s*"%LOG%"\s*2>&1/i.test(cmd), 'CMD vừa hiện màn hình vừa ghi nhật ký');
ok(/:LOI_GIT[\s\S]*?exit\s+\/b\s+1/i.test(cmd) && /:LOI_CLASP[\s\S]*?exit\s+\/b\s+1/i.test(cmd), 'Nhánh lỗi trả mã lỗi, không thể báo XONG');
ok(/:XONG[\s\S]*?exit\s+\/b\s+0/i.test(cmd), 'Chỉ nhánh thành công trả mã XONG');
ok(/pause\s*>nul/i.test(cmd), 'CMD giữ cửa sổ ở cuối');
ok(/^@echo off[\s\S]*?call\s+"%~dp0CAP_NHAT_DAY_BU\.cmd"\s+CHAY[\s\S]*?exit\s+\/b\s+%errorlevel%/i.test(bat), 'BAT chỉ gọi CMD chính và trả nguyên mã kết quả');
ok(!/clasp\s+push/i.test(bat) && !/git\s+pull/i.test(bat), 'BAT không chạy Git/clasp lần thứ hai');
console.log(`PASS: ${pass} FAIL: ${fail}`);
process.exit(fail ? 1 : 0);
