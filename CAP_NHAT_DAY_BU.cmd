@echo off
setlocal EnableExtensions
chcp 65001 >nul

REM Luôn chạy trong cửa sổ riêng để thấy kết quả đến khi tự bấm đóng.
if /I not "%~1"=="CHAY" (
  start "CAP NHAT DAY BU" cmd.exe /k call "%~f0" CHAY
  exit /b
)

title CAP NHAT DAY BU - DANG CHAY
cd /d "%~dp0"
set "LOG=%~dp0NHAT_KY_CAP_NHAT_DAY_BU.txt"
> "%LOG%" echo [%date% %time%] BAT DAU CAP NHAT DAY BU

echo.
echo =================================================
echo              CAP NHAT DAY BU
echo =================================================
echo Thu muc: %CD%
echo Nhat ky: %LOG%
echo.

if not exist ".clasp.json" goto LOI_CAU_HINH
where git >nul 2>&1
if errorlevel 1 goto LOI_GIT_CHUA_CO
where clasp >nul 2>&1
if errorlevel 1 goto LOI_CLASP_CHUA_CO

echo [1/3] Da kiem tra thu muc, Git va clasp.
>> "%LOG%" echo [1/3] Da kiem tra thu muc, Git va clasp.
echo.
echo [2/3] Dang tai Code moi nhat tu GitHub...
>> "%LOG%" echo [2/3] Dang tai Code moi nhat tu GitHub...
call git pull origin main >> "%LOG%" 2>&1
if errorlevel 1 goto LOI_GIT
type "%LOG%"
echo.
echo [3/3] Dang day Code vao Google Sheet...
>> "%LOG%" echo [3/3] Dang day Code vao Google Sheet...
call clasp push >> "%LOG%" 2>&1
if errorlevel 1 goto LOI_CLASP
type "%LOG%"
echo.
echo =================================================
echo XONG: Code da vao Google Sheet.
echo Quay lai Google Sheet, tai lai trang Ctrl + Shift + R.
echo =================================================
>> "%LOG%" echo XONG: Code da vao Google Sheet.
goto XONG

:LOI_CAU_HINH
echo.
echo =================================================
echo CHUA XONG: Khong tim thay file .clasp.json trong thu muc nay.
echo Khong chay Git hoac clasp. Chup man hinh nay gui em.
echo =================================================
>> "%LOG%" echo CHUA XONG: Thieu .clasp.json. Da dung truoc Git/clasp.
goto LOI

:LOI_GIT_CHUA_CO
echo.
echo =================================================
echo CHUA XONG: May chua tim thay Git.
echo Khong chay clasp. Chup man hinh nay gui em.
echo =================================================
>> "%LOG%" echo CHUA XONG: Khong tim thay Git.
goto LOI

:LOI_CLASP_CHUA_CO
echo.
echo =================================================
echo CHUA XONG: May chua tim thay clasp.
echo Khong day Code. Chup man hinh nay gui em.
echo =================================================
>> "%LOG%" echo CHUA XONG: Khong tim thay clasp.
goto LOI

:LOI_GIT
echo.
echo =================================================
echo CHUA XONG: Khong tai duoc Code tu GitHub.
echo Khong chay clasp. Xem Nhat ky hoac chup man hinh gui em.
echo =================================================
>> "%LOG%" echo CHUA XONG: Git pull loi; clasp khong chay.
goto LOI

:LOI_CLASP
echo.
echo =================================================
echo CHUA XONG: Chua day duoc Code vao Google Sheet.
echo Xem Nhat ky hoac chup man hinh gui em.
echo =================================================
>> "%LOG%" echo CHUA XONG: clasp push loi.
goto LOI

:XONG
echo.
echo Nhan phim bat ky de dong cua so nay.
pause >nul
exit /b 0

:LOI
echo.
echo Nhan phim bat ky de dong cua so nay.
pause >nul
exit /b 1
