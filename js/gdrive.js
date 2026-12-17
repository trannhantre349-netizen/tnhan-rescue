(function () {
  const EXT_OK = [".tib", ".iso", ".exe", ".zip"];

  function $(id) { return document.getElementById(id); }

  function storageGet(key) {
    try { return localStorage.getItem(key) || ""; } catch (e) { return ""; }
  }

  function apiKey() {
    return storageGet("tnhan-gdrive-api-key").trim() || (window.GDRIVE_CONFIG.apiKey || "").trim();
  }

  function extraFolders() {
    try {
      const raw = localStorage.getItem("tnhan-gdrive-folders");
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((f) => f && f.id) : [];
    } catch (e) {
      return [];
    }
  }

  function allFolders() {
    const base = (window.GDRIVE_CONFIG.folders || []).filter((f) => f && f.id);
    const extras = extraFolders();
    const seen = new Set();
    const out = [];
    base.concat(extras).forEach((f) => {
      if (!f.id || seen.has(f.id)) return;
      seen.add(f.id);
      out.push(f);
    });
    return out;
  }

  function remoteName() {
    return storageGet("tnhan-rclone-remote").trim() || window.GDRIVE_CONFIG.remoteName || "drive5tb";
  }

  function formatSize(n) {
    const v = Number(n);
    if (!Number.isFinite(v) || v < 0) return "—";
    const units = ["B", "KB", "MB", "GB", "TB"];
    let i = 0;
    let x = v;
    while (x >= 1024 && i < units.length - 1) { x /= 1024; i += 1; }
    return (x >= 10 || i === 0 ? x.toFixed(0) : x.toFixed(1)) + " " + units[i];
  }

  function formatDate(iso) {
    if (!iso) return "—";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "—";
    return d.toLocaleString("vi-VN", { hour12: false });
  }

  function extOf(name) {
    const i = String(name).lastIndexOf(".");
    return i >= 0 ? String(name).slice(i).toLowerCase() : "";
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function downloadUrl(id) {
    return "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(id);
  }

  function folderUrl(id) {
    return "https://drive.google.com/drive/folders/" + encodeURIComponent(id);
  }

  async function loadFallback() {
    const res = await fetch("./data/fallback-drive.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("Không đọc được fallback JSON (" + res.status + ")");
    return res.json();
  }

  async function listFolder(folder, key) {
    const files = [];
    let pageToken = "";
    const pageSize = window.GDRIVE_CONFIG.pageSize || 100;
    for (let page = 0; page < 5; page += 1) {
      const q = "'" + folder.id.replace(/'/g, "\\'") + "' in parents and trashed = false";
      const params = new URLSearchParams({
        q: q,
        fields: "nextPageToken,files(id,name,mimeType,size,modifiedTime,md5Checksum)",
        pageSize: String(pageSize),
        orderBy: "folder,name",
        key: key
      });
      if (pageToken) params.set("pageToken", pageToken);
      const res = await fetch("https://www.googleapis.com/drive/v3/files?" + params.toString());
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = (body && body.error && body.error.message) || ("HTTP " + res.status);
        throw new Error(folder.name + ": " + msg);
      }
      (body.files || []).forEach((f) => files.push(f));
      pageToken = body.nextPageToken || "";
      if (!pageToken) break;
    }
    return files;
  }

  function wanted(file, showAll) {
    if (file.mimeType === "application/vnd.google-apps.folder") return false;
    if (showAll || file.sample) return true;
    return EXT_OK.indexOf(extOf(file.name)) !== -1;
  }

  function renderFiles(mount, payload, mode) {
    const showAll = $("show-all-files") && $("show-all-files").checked;
    const remote = remoteName();
    const folders = payload.folders || [];
    if (!folders.length) {
      mount.innerHTML = "<p class='status'>Chưa có thư mục nào có Folder ID.</p>";
      return;
    }
    mount.innerHTML = folders.map((folder) => {
      const files = (folder.files || []).filter((f) => wanted(f, showAll));
      const open = folder.id
        ? "<a class='btn-ghost' style='display:inline-flex;align-items:center;text-decoration:none' href='" + esc(folderUrl(folder.id)) + "' target='_blank' rel='noopener'>Mở thư mục</a>"
        : "<span class='badge'>Chưa có Folder ID</span>";
      const rows = files.length ? files.map((file) => {
        const sample = !!file.sample || !file.id;
        const size = formatSize(file.size);
        const when = formatDate(file.modifiedTime);
        const href = file.id ? downloadUrl(file.id) : "";
        const curl = file.id ? "curl -L --fail -o \"" + file.name + "\" \"" + href + "\"" : "";
        const wget = file.id ? "wget -O \"" + file.name + "\" \"" + href + "\"" : "";
        const rclone = "rclone copy \"" + remote + ":" + folder.name + "/" + file.name + "\" . --progress --drive-acknowledge-abuse -P";
        const links = sample
          ? "<span class='badge'>MẪU</span>"
          : "<div class='btn-row'>" +
              "<a class='btn' href='" + esc(href) + "' target='_blank' rel='noopener'>Tải trực tiếp</a>" +
              "<button type='button' class='btn-ghost' data-copy='" + esc(curl) + "'>curl</button>" +
              "<button type='button' class='btn-ghost' data-copy='" + esc(wget) + "'>wget</button>" +
              "<button type='button' class='btn-ghost' data-copy='" + esc(rclone) + "'>rclone</button>" +
            "</div>";
        return "<article class='file'>" +
          "<div><div class='name'>" + esc(file.name) + "</div>" +
          "<div class='meta'>" + esc(size) + " · " + esc(when) +
          (file.md5Checksum ? " · MD5 " + esc(file.md5Checksum) : "") +
          (file.note ? "<br>" + esc(file.note) : "") + "</div></div>" +
          "<div class='meta'>" + esc(extOf(file.name) || "file") + "</div>" +
          "<div>" + links + "</div></article>";
      }).join("") : "<p class='status'>Không có file .tib / .iso / .exe / .zip trong thư mục này.</p>";
      return "<section class='card'><div class='folder-head'><div><h3>" + esc(folder.name) +
        "</h3><p class='sub' style='margin:0'>Folder ID: <code>" + esc(folder.id || "—") + "</code></p></div>" +
        open + "</div>" + rows + "</section>";
    }).join("");
    mount.dataset.mode = mode;
  }

  async function refreshDrive() {
    const mount = $("drive-list");
    const status = $("drive-status");
    if (!mount) return;
    status.textContent = "Đang tải danh sách…";
    status.className = "status";
    const key = apiKey();
    const folders = allFolders();
    if (!key) {
      try {
        const fallback = await loadFallback();
        renderFiles(mount, fallback, "fallback");
        status.textContent = "Đang hiện danh sách mẫu. Nhập API key trong Cài đặt để đọc thư mục Drive thật. File mẫu không có nút tải vì chưa có FILE_ID.";
      } catch (err) {
        status.textContent = err.message;
        status.className = "status err";
      }
      return;
    }
    if (!folders.length) {
      status.textContent = "Chưa có Folder ID. Điền trong js/gdrive-config.js hoặc Cài đặt.";
      status.className = "status err";
      return;
    }
    try {
      const live = [];
      for (let i = 0; i < folders.length; i += 1) {
        const files = await listFolder(folders[i], key);
        live.push({ id: folders[i].id, name: folders[i].name, kind: folders[i].kind, files: files });
      }
      renderFiles(mount, { folders: live }, "live");
      const count = live.reduce((n, f) => n + (f.files || []).length, 0);
      status.textContent = "Đã đọc " + count + " mục từ Google Drive API v3 (" + live.length + " thư mục).";
      status.className = "status ok";
    } catch (err) {
      try {
        const fallback = await loadFallback();
        renderFiles(mount, fallback, "fallback");
      } catch (e2) { /* giữ trống */ }
      status.textContent = "Drive API lỗi, đã giữ danh sách mẫu. " + err.message +
        " Thư mục phải chia sẻ 'Bất kỳ ai có đường liên kết'. Key chỉ lưu trên máy này.";
      status.className = "status err";
    }
  }

  window.TNhanDrive = { refresh: refreshDrive, apiKey: apiKey, remoteName: remoteName, downloadUrl: downloadUrl };
})();
