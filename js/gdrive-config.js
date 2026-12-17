/**
 * Cấu hình kho Google Drive 5TB.
 * Để trống apiKey trong file này. Nhập key trên nút Cài đặt - key chỉ nằm trong localStorage của trình duyệt.
 */
window.GDRIVE_CONFIG = {
  apiKey: "",
  remoteName: "drive5tb",
  pageSize: 100,
  folders: [
    {
      id: "1L2mSdkbeMJ3dkmVvUZpiR3WP7cIzLlYd",
      name: "Window-di-động-bak",
      kind: "tib",
      rclonePath: "AllMyFiles-Tnhan/CNTT/Window-di-động-bak"
    },
    {
      id: "1ld-JkJ9Bl4SZaRGcLAyK9o9blhb-3hT1",
      name: "Tools Cứu Hộ",
      kind: "tools",
      rclonePath: "Rescue-Tools"
    }
  ]
};
