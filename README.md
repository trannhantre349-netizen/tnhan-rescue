# TNhan Rescue Hub

Sổ tay & kho công cụ cứu hộ máy tính (Windows/WinPE/mạng/máy in), chạy hoàn toàn offline sau lần truy cập đầu tiên. Zero-CDN, PWA có Service Worker cache toàn bộ tài nguyên.

## Kịch bản cứu hộ (8 tab)

| # | Tab | Nội dung |
|---|-----|----------|
| 1 | USB & Boot | Tạo USB cứu hộ đa năng Ventoy / Rufus; nhận diện EFI/MSR/Windows bằng `diskpart`; nạp lại boot UEFI (`bcdboot`, `bcdedit`) hoặc Legacy/MBR (`bootrec`, `bootsect`) |
| 2 | Restore .TIB | Bung image Acronis `.tib` sang SSD mới; xử lý lỗi sau restore khi chỉ còn phân vùng Windows (tạo EFI/MSR, nạp BCD) |
| 3 | Phần cứng | Quy trình test nhiệt độ (LibreHardwareMonitor), RAM (MemTest64/Memtest86+), bad sector & sức khỏe ổ (CrystalDiskInfo, Victoria, `chkdsk`); tra cứu mã lỗi BSOD/Windows Update/Bíp BIOS (offline) |
| 4 | rclone | Sinh lệnh `rclone copy/sync/check/md5sum/lsf` cho remote `drive5tb:` (Google Drive), hỗ trợ PowerShell/CMD, `--bwlimit`, `--checksum`, `--dry-run` |
| 5 | Drive 5TB | Duyệt file trên Google Drive ngay trong trang (cần API key trong Cài đặt); sao lưu/khôi phục toàn bộ cấu hình JSON |
| 6 | Kho App (GitHub) | Danh sách app cứu hộ/phần mềm, sinh lệnh `winget install` và script `download-rescue.ps1` |
| 7 | Mạng & Helpdesk | Tính subnet CIDR / chia VLSM; sinh lệnh sửa boot, DISM/SFC, máy in & Print Spooler, mạng Windows & USB Token; lệnh mạng/DNS nhanh; bảng tra cổng; nhật ký cứu hộ & phiếu bàn giao |
| 8 | Lịch Lễ | Lịch ngày lễ Việt Nam & Công giáo (offline, Âm lịch UTC+7), thêm lễ riêng cá nhân, xuất `.ics` |

Phím tắt có thật: `Ctrl+K` mở tìm kiếm nhanh (gõ không dấu), `↑`/`↓` chọn, `Enter` đi tới, `Esc` thoát.

## Chạy PWA offline

- **Chrome / Edge (Windows, Android):** mở trang → menu ⋮ → **Cài đặt ứng dụng / Install app**. Lần đầu cần mạng để tải trang + Service Worker; sau đó mở offline được, kể cả khi mất mạng hoàn toàn (kể cả trong WinPE nếu đã mở trang trước).
- **Safari iPhone/iPad:** nút Chia sẻ → **Thêm vào MH chính**. Mở app một lần khi có mạng để Service Worker cache xong; các lần sau dùng offline.
- **Cập nhật bản mới:** `Ctrl+Shift+R` hoặc đóng/mở lại app; có nút **Kiểm tra bản mới** trong Cài đặt.

Deploy: đẩy nguyên thư mục lên nhánh `main`, bật GitHub Pages từ root. Không cần build, không CDN.

## Bộ ứng dụng TNhan

| App | Mô tả | Link |
|-----|-------|------|
| TNhan Garden | Vườn ứng dụng TNhan | https://trannhantre349-netizen.github.io/tnhan-garden/ |
| TNhan Office | 11 công cụ Office cục bộ, không upload, offline | https://trannhantre349-netizen.github.io/tnhan-office/ |
| TNhan PDF Offline | 17 công cụ PDF cục bộ, không upload, offline | https://trannhantre349-netizen.github.io/tnhan-pdf/ |
| TNhan Lịch | Lịch & ngày lễ | https://trannhantre349-netizen.github.io/tnhan-lich/ |
