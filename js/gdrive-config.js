/**
 * Cấu hình kho Google Drive 5TB.
 * Để trống apiKey trong file này. Nhập key trên nút Cài đặt — key chỉ nằm trong localStorage của trình duyệt.
 * Folder ID mặc định: thư mục công khai "Window-di-động-bak".
 * Thêm folder khác ngay trong mảng folders (để id rỗng nếu chưa có).
 */
window.GDRIVE_CONFIG = {
  apiKey: "",
  remoteName: "drive5tb",
  pageSize: 100,
  folders: [
    {
      id: "1L2mSdkbeMJ3dkmVvUZpiR3WP7cIzLlYd",
      name: "Window-di-động-bak",
      kind: "tib"
    },
    {
      id: "",
      name: "ISO Boot",
      kind: "iso"
    },
    {
      id: "",
      name: "Tools Cứu Hộ",
      kind: "tools"
    },
    {
      id: "",
      name: "Driver",
      kind: "driver"
    }
  ]
};
