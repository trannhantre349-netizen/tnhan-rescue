(function () {
  const EXT_OK = [".tib", ".iso", ".exe", ".zip"];
  const FOLDER_MIME = "application/vnd.google-apps.folder";
  const MAX_PAGES_PER_BATCH = 20;

  const state = {
    mode: "idle",
    entries: [],
    folderCache: Object.create(null)
  };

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
      return Array.isArray(list) ? list.filter((f) => f && isValidFolderId(f.id)) : [];
    } catch (e) {
      return [];
    }
  }

  function allFolders() {
    const base = (window.GDRIVE_CONFIG.folders || []).filter((f) => f && isValidFolderId(f.id));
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
    return (storageGet("tnhan-rclone-remote").trim() || window.GDRIVE_CONFIG.remoteName || "drive5tb").replace(/:$/, "");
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

  const FOLDER_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;
  const SHELL_META_RE = /[&|;<>^`$\r\n]/;

  function isValidFolderId(id) {
    return FOLDER_ID_RE.test(String(id || "").trim());
  }

  function safeHref(url) {
    const s = String(url || "").trim();
    return /^https?:\/\//i.test(s) ? s : "#";
  }

  function stripNewlines(s) {
    return String(s == null ? "" : s).replace(/[\r\n]+/g, " ");
  }

  function psSingleQuote(s) {
    return "'" + stripNewlines(s).replace(/'/g, "''") + "'";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function normText(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }

  function safeQuoteArg(s) {
    return stripNewlines(s).replace(/"/g, '\\"');
  }

  function downloadUrl(id) {
    return "https://drive.google.com/uc?export=download&id=" + encodeURIComponent(String(id || "").trim());
  }

  function folderUrl(id) {
    if (!isValidFolderId(id)) return "#";
    return "https://drive.google.com/drive/folders/" + encodeURIComponent(String(id).trim());
  }

  function currentRclonePath(entry) {
    const base = (entry.root.rclonePath || entry.root.name || "").replace(/^\/+|\/+$/g, "");
    const subs = entry.path.slice(1).map((p) => p.name.replace(/^\/+|\/+$/g, "")).filter(Boolean);
    return subs.length ? (base ? base + "/" + subs.join("/") : subs.join("/")) : base;
  }

  function buildRcloneCommand(remote, rcloneDir, fileName) {
    const remotePath = rcloneDir ? (rcloneDir + "/" + fileName) : fileName;
    return "rclone copy " + psSingleQuote(remote + ":" + remotePath) + " . --progress --drive-acknowledge-abuse -P";
  }

  function buildMd5Command(fileName) {
    return "Get-FileHash " + psSingleQuote(fileName) + " -Algorithm MD5";
  }

  function renderQuickLinks() {
    const mount = $("drive-quick-links");
    if (!mount) return;
    const folders = allFolders();
    if (!folders.length) {
      mount.innerHTML = "";
      return;
    }
    mount.innerHTML = folders.map((f) => {
      const cls = f.kind === "tib" ? "btn-amber" : "btn-ghost";
      return "<a class='" + cls + "' href='" + esc(safeHref(folderUrl(f.id))) + "' target='_blank' rel='noopener noreferrer'>Mở " + esc(f.name) + "</a>";
    }).join("");
  }

  async function loadFallback() {
    const res = await fetch("./data/fallback-drive.json", { cache: "no-cache" });
    if (!res.ok) throw new Error("Không đọc được fallback JSON (" + res.status + ")");
    return res.json();
  }

  async function listFolder(folderId, folderName, key, startToken) {
    const files = [];
    let pageToken = startToken || "";
    const pageSize = window.GDRIVE_CONFIG.pageSize || 100;
    if (!isValidFolderId(folderId)) {
      throw new Error(folderName + ": Folder ID không hợp lệ.");
    }
    for (let page = 0; page < MAX_PAGES_PER_BATCH; page += 1) {
      const q = "'" + String(folderId).replace(/\\/g, "\\\\").replace(/'/g, "\\'") + "' in parents and trashed = false";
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
        throw new Error(folderName + ": " + msg);
      }
      (body.files || []).forEach((f) => files.push(f));
      pageToken = body.nextPageToken || "";
      if (!pageToken) break;
    }
    return { files: files, nextPageToken: pageToken };
  }

  function isFolder(item) {
    return item && item.mimeType === FOLDER_MIME;
  }

  function matchesSearch(name, queryNorm) {
    if (!queryNorm) return true;
    return normText(name).indexOf(queryNorm) !== -1;
  }

  function wantedFile(file, showAll) {
    if (isFolder(file)) return false;
    if (showAll || file.sample) return true;
    return EXT_OK.indexOf(extOf(file.name)) !== -1;
  }

  function updateStatusText(shownCount, totalCount, query) {
    const status = $("drive-status");
    if (!status) return;
    if (state.mode === "fallback") {
      if (query) {
        status.textContent = "Danh sách mẫu: đang hiện " + shownCount + " / " + totalCount + " mục khớp “" + query + "”. Nhập API key trong Cài đặt để đọc Drive thật.";
      } else {
        status.textContent = "Đang hiện danh sách mẫu. Nhập API key trong Cài đặt để đọc thư mục Drive thật. File mẫu không có nút tải vì chưa có FILE_ID.";
      }
      status.className = "status";
      return;
    }
    if (state.mode === "live") {
      const errCount = state.entries.filter((e) => e.error).length;
      const okCount = state.entries.length - errCount;
      const parts = [
        "Đã đọc " + totalCount + " mục từ Google Drive API v3 (" + okCount + "/" + state.entries.length + " thư mục)."
      ];
      if (query || shownCount !== totalCount) {
        parts.push("Đang hiện " + shownCount + " mục" + (query ? " khớp “" + query + "”" : "") + ".");
      }
      if (errCount > 0) {
        parts.push(errCount + " thư mục gặp lỗi (xem chi tiết bên dưới).");
      }
      status.textContent = parts.join(" ");
      status.className = errCount > 0 ? "status err" : "status ok";
    }
  }

  function renderCurrent() {
    const mount = $("drive-list");
    if (!mount) return;
    renderQuickLinks();

    const showAll = $("show-all-files") && $("show-all-files").checked;
    const rawQuery = ($("drive-search") && $("drive-search").value || "").trim();
    const queryNorm = normText(rawQuery);
    const remote = remoteName();

    if (!state.entries.length) {
      mount.innerHTML = "<p class='status'>Chưa có thư mục nào có Folder ID.</p>";
      mount.dataset.mode = state.mode;
      return;
    }

    let totalItems = 0;
    let shownItems = 0;

    mount.innerHTML = state.entries.map((entry, idx) => {
      const cur = entry.path[entry.path.length - 1];
      const rcloneDir = currentRclonePath(entry);
      const allItems = entry.files || [];
      totalItems += allItems.length;

      const subfolders = allItems.filter((f) => isFolder(f) && matchesSearch(f.name, queryNorm));
      const files = allItems.filter((f) => wantedFile(f, showAll) && matchesSearch(f.name, queryNorm));
      shownItems += subfolders.length + files.length;

      const open = isValidFolderId(cur.id)
        ? "<a class='btn-ghost' href='" + esc(safeHref(folderUrl(cur.id))) + "' target='_blank' rel='noopener noreferrer'>Mở thư mục</a>"
        : "<span class='badge'>Chưa có Folder ID</span>";

      const breadcrumb = entry.path.length > 1
        ? "<nav class='breadcrumb' aria-label='Đường dẫn thư mục con'>" +
            "<button type='button' class='crumb-back' data-nav-root='" + idx + "' data-nav-depth='" + (entry.path.length - 2) + "'>← Quay lại</button>" +
            entry.path.map((seg, depth) => {
              const isLast = depth === entry.path.length - 1;
              const sep = depth > 0 ? "<span class='crumb-sep'>/</span>" : "";
              if (isLast) return sep + "<span class='crumb-cur'>" + esc(seg.name) + "</span>";
              return sep + "<button type='button' class='crumb-link' data-nav-root='" + idx + "' data-nav-depth='" + depth + "'>" + esc(seg.name) + "</button>";
            }).join("") +
          "</nav>"
        : "";

      let bodyHtml = "";
      if (entry.loading) {
        bodyHtml = "<p class='status'>Đang tải nội dung thư mục…</p>";
      } else if (entry.error) {
        bodyHtml = "<div class='callout'><strong>Không đọc được thư mục này</strong>" +
          esc(entry.error) + "<br>Kiểm tra Folder ID và quyền chia sẻ 'Bất kỳ ai có đường liên kết'.</div>";
      } else {
        const subRows = subfolders.map((sf) => {
          const when = formatDate(sf.modifiedTime);
          return "<article class='file subfolder-row'>" +
            "<div><div class='name'>📁 " + esc(sf.name) + "</div>" +
            "<div class='meta'>Thư mục con · Cập nhật " + esc(when) + "</div></div>" +
            "<div class='meta'>folder</div>" +
            "<div class='btn-row'>" +
              "<button type='button' class='btn' data-open-sub-root='" + idx + "' data-open-sub-id='" + esc(sf.id) + "' data-open-sub-name='" + esc(sf.name) + "'>Mở thư mục con</button>" +
              "<a class='btn-ghost' href='" + esc(safeHref(folderUrl(sf.id))) + "' target='_blank' rel='noopener noreferrer'>Drive</a>" +
            "</div></article>";
        }).join("");

        const fileRows = files.map((file, fIdx) => {
          const sample = !!file.sample || !file.id;
          const size = formatSize(file.size);
          const when = formatDate(file.modifiedTime);
          const href = file.id ? downloadUrl(file.id) : "";
          const curl = file.id ? "curl -L --fail -o \"" + safeQuoteArg(file.name) + "\" \"" + href + "\"" : "";
          const wget = file.id ? "wget -O \"" + safeQuoteArg(file.name) + "\" \"" + href + "\"" : "";
          const rclone = buildRcloneCommand(remote, rcloneDir, file.name);
          const md5Cmd = file.md5Checksum ? buildMd5Command(file.name) : "";
          const md5PanelId = "md5-box-" + idx + "-" + fIdx;

          const hasRiskyName = SHELL_META_RE.test(file.name || "") || SHELL_META_RE.test(rcloneDir || "");
          const links = sample
            ? "<span class='badge'>MẪU</span>"
            : "<div class='btn-row'>" +
                "<a class='btn' href='" + esc(safeHref(href)) + "' target='_blank' rel='noopener noreferrer'>Tải trực tiếp</a>" +
                "<button type='button' class='btn-ghost' data-qr='" + esc(safeHref(href)) + "'>QR</button>" +
                "<button type='button' class='btn-ghost' data-copy='" + esc(curl) + "'>curl</button>" +
                "<button type='button' class='btn-ghost' data-copy='" + esc(wget) + "'>wget</button>" +
                "<button type='button' class='btn-ghost' data-copy='" + esc(rclone) + "'>rclone</button>" +
                (file.md5Checksum
                  ? "<button type='button' class='btn-ghost' data-md5-toggle='" + esc(md5PanelId) + "' data-copy='" + esc(md5Cmd) + "'>Check MD5</button>"
                  : "") +
              "</div>" +
              (hasRiskyName ? "<div class='meta' style='margin-top:4px'><span class='badge'>Cảnh báo: tên chứa ký tự shell nhạy cảm — kiểm tra kỹ lệnh trước khi chạy</span></div>" : "");

          const md5Box = (!sample && file.md5Checksum)
            ? "<div class='md5-panel' id='" + esc(md5PanelId) + "' hidden>" +
                "<div class='md5-row'>" +
                  "<span class='meta'>MD5 trên Drive: <code>" + esc(file.md5Checksum) + "</code></span>" +
                  "<button type='button' class='btn-ghost md5-copy-cmd' data-copy='" + esc(md5Cmd) + "'>Copy lệnh Get-FileHash</button>" +
                "</div>" +
                "<div class='md5-compare'>" +
                  "<input type='text' class='md5-input' data-expected-md5='" + esc(file.md5Checksum.toLowerCase()) + "' placeholder='Dán mã MD5 hoặc toàn bộ output Get-FileHash để đối chiếu…' autocomplete='off'>" +
                  "<span class='md5-result status'>Dán kết quả PowerShell vào đây để kiểm tra khớp/lệch.</span>" +
                "</div>" +
              "</div>"
            : "";

          return "<article class='file'>" +
            "<div><div class='name'>" + esc(file.name) + "</div>" +
            "<div class='meta'>" + esc(size) + " · " + esc(when) +
            (file.md5Checksum ? " · MD5 <code>" + esc(file.md5Checksum) + "</code>" : "") +
            (file.note ? "<br>" + esc(file.note) : "") + "</div></div>" +
            "<div class='meta'>" + esc(extOf(file.name) || "file") + "</div>" +
            "<div>" + links + "</div>" +
            md5Box +
          "</article>";
        }).join("");

        const loadMore = entry.nextPageToken
          ? "<div class='btn-row' style='margin-top:10px'><button type='button' class='btn-ghost' data-load-more='" + idx + "'>Tải thêm file…</button></div>"
          : "";

        if (subRows || fileRows) {
          bodyHtml = subRows + fileRows + loadMore;
        } else if (rawQuery) {
          bodyHtml = "<p class='status'>Không có file hoặc thư mục con nào khớp “" + esc(rawQuery) + "”.</p>" + loadMore;
        } else {
          bodyHtml = "<p class='status'>Không có file .tib / .iso / .exe / .zip trong thư mục này" +
            (allItems.length > 0 && !showAll ? " (đang ẩn " + allItems.length + " mục khác — bật “Hiện mọi loại file” để xem)." : ".") + "</p>" + loadMore;
        }
      }

      const subMeta = "Folder ID: <code>" + esc(cur.id || "—") + "</code>" +
        (rcloneDir ? " · rclone: <code>" + esc(remote + ":" + rcloneDir) + "</code>" : "");

      return "<section class='card'><div class='folder-head'><div><h3>" + esc(entry.root.name) +
        (entry.path.length > 1 ? " / " + esc(cur.name) : "") +
        "</h3><p class='sub' style='margin:0'>" + subMeta + "</p></div>" +
        open + "</div>" + breadcrumb + bodyHtml + "</section>";
    }).join("");

    mount.dataset.mode = state.mode;
    updateStatusText(shownItems, totalItems, rawQuery);
  }

  async function openSubfolder(rootIdx, subId, subName) {
    const entry = state.entries[rootIdx];
    const key = apiKey();
    if (!entry || !subId || !key) return;
    entry.path = entry.path.concat([{ id: subId, name: subName }]);
    entry.error = "";
    const cached = state.folderCache[subId];
    if (cached) {
      entry.files = cached.files.slice();
      entry.nextPageToken = cached.nextPageToken || "";
      entry.loading = false;
      renderCurrent();
      return;
    }
    entry.loading = true;
    entry.files = [];
    entry.nextPageToken = "";
    renderCurrent();
    try {
      const res = await listFolder(subId, subName, key, "");
      state.folderCache[subId] = { files: res.files.slice(), nextPageToken: res.nextPageToken };
      entry.files = res.files;
      entry.nextPageToken = res.nextPageToken;
    } catch (err) {
      entry.error = err.message;
    } finally {
      entry.loading = false;
      renderCurrent();
    }
  }

  async function navigateBreadcrumb(rootIdx, depth) {
    const entry = state.entries[rootIdx];
    const key = apiKey();
    if (!entry || depth < 0 || depth >= entry.path.length) return;
    entry.path = entry.path.slice(0, depth + 1);
    entry.error = "";
    const cur = entry.path[entry.path.length - 1];
    const cached = state.folderCache[cur.id];
    if (cached) {
      entry.files = cached.files.slice();
      entry.nextPageToken = cached.nextPageToken || "";
      entry.loading = false;
      renderCurrent();
      return;
    }
    if (!key) return;
    entry.loading = true;
    renderCurrent();
    try {
      const res = await listFolder(cur.id, cur.name, key, "");
      state.folderCache[cur.id] = { files: res.files.slice(), nextPageToken: res.nextPageToken };
      entry.files = res.files;
      entry.nextPageToken = res.nextPageToken;
    } catch (err) {
      entry.error = err.message;
    } finally {
      entry.loading = false;
      renderCurrent();
    }
  }

  async function loadMore(rootIdx) {
    const entry = state.entries[rootIdx];
    const key = apiKey();
    if (!entry || !entry.nextPageToken || !key) return;
    const cur = entry.path[entry.path.length - 1];
    const token = entry.nextPageToken;
    entry.loading = true;
    renderCurrent();
    try {
      const res = await listFolder(cur.id, cur.name, key, token);
      entry.files = (entry.files || []).concat(res.files);
      entry.nextPageToken = res.nextPageToken;
      state.folderCache[cur.id] = { files: entry.files.slice(), nextPageToken: entry.nextPageToken };
    } catch (err) {
      entry.error = err.message;
    } finally {
      entry.loading = false;
      renderCurrent();
    }
  }

  function applyFallback(fallback) {
    state.mode = "fallback";
    state.entries = (fallback.folders || []).map((f) => ({
      root: f,
      path: [{ id: f.id || "", name: f.name }],
      files: f.files || [],
      nextPageToken: "",
      error: "",
      loading: false
    }));
    renderCurrent();
  }

  async function refreshDrive() {
    const mount = $("drive-list");
    const status = $("drive-status");
    if (!mount) return;
    renderQuickLinks();
    status.textContent = "Đang tải danh sách…";
    status.className = "status";
    state.folderCache = Object.create(null);

    const key = apiKey();
    const folders = allFolders();
    if (!key) {
      try {
        const fallback = await loadFallback();
        applyFallback(fallback);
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

    const entries = [];
    let okCount = 0;
    let lastError = "";
    for (let i = 0; i < folders.length; i += 1) {
      const f = folders[i];
      const entry = {
        root: f,
        path: [{ id: f.id, name: f.name }],
        files: [],
        nextPageToken: "",
        error: "",
        loading: false
      };
      try {
        const res = await listFolder(f.id, f.name, key, "");
        entry.files = res.files;
        entry.nextPageToken = res.nextPageToken;
        state.folderCache[f.id] = { files: res.files.slice(), nextPageToken: res.nextPageToken };
        okCount += 1;
      } catch (err) {
        entry.error = err.message;
        lastError = err.message;
      }
      entries.push(entry);
    }

    if (okCount === 0) {
      try {
        const fallback = await loadFallback();
        applyFallback(fallback);
      } catch (e2) { /* giữ trống */ }
      status.textContent = "Drive API lỗi, đã giữ danh sách mẫu. " + lastError +
        " Thư mục phải chia sẻ 'Bất kỳ ai có đường liên kết'. Key chỉ lưu trên máy này.";
      status.className = "status err";
      return;
    }

    state.mode = "live";
    state.entries = entries;
    renderCurrent();
  }

  function handleMd5Input(input) {
    const expected = (input.dataset.expectedMd5 || "").toLowerCase();
    const box = input.closest(".md5-compare");
    const out = box && box.querySelector(".md5-result");
    if (!out) return;
    const raw = input.value.trim();
    if (!raw) {
      out.textContent = "Dán kết quả PowerShell vào đây để kiểm tra khớp/lệch.";
      out.className = "md5-result status";
      return;
    }
    const match = raw.match(/\b[a-fA-F0-9]{32}\b/);
    if (!match) {
      out.textContent = "Chưa thấy chuỗi MD5 32 ký tự hex hợp lệ.";
      out.className = "md5-result status";
      return;
    }
    const actual = match[0].toLowerCase();
    if (actual === expected) {
      out.textContent = "✓ Khớp MD5 (" + actual + ") — file toàn vẹn.";
      out.className = "md5-result status ok";
    } else {
      out.textContent = "✗ Lệch MD5 (" + actual + ") — file có thể hỏng khi tải!";
      out.className = "md5-result status err";
    }
  }

  function bindDriveEvents() {
    const mount = $("drive-list");
    if (!mount) return;
    mount.addEventListener("click", (ev) => {
      const openSub = ev.target.closest("[data-open-sub-id]");
      if (openSub) {
        openSubfolder(
          Number(openSub.dataset.openSubRoot),
          openSub.dataset.openSubId,
          openSub.dataset.openSubName
        );
        return;
      }
      const nav = ev.target.closest("[data-nav-root]");
      if (nav) {
        navigateBreadcrumb(Number(nav.dataset.navRoot), Number(nav.dataset.navDepth));
        return;
      }
      const more = ev.target.closest("[data-load-more]");
      if (more) {
        loadMore(Number(more.dataset.loadMore));
        return;
      }
      const md5Btn = ev.target.closest("[data-md5-toggle]");
      if (md5Btn) {
        const panel = $(md5Btn.dataset.md5Toggle);
        if (panel) {
          panel.hidden = !panel.hidden;
          if (!panel.hidden) {
            const inp = panel.querySelector(".md5-input");
            if (inp) inp.focus();
          }
        }
      }
    });
    mount.addEventListener("input", (ev) => {
      if (ev.target && ev.target.classList && ev.target.classList.contains("md5-input")) {
        handleMd5Input(ev.target);
      }
    });
  }

  bindDriveEvents();

  function getItems() {
    const remote = remoteName();
    const out = [];
    state.entries.forEach((entry) => {
      const rcloneDir = currentRclonePath(entry);
      const curName = entry.path.map((p) => p.name).join(" / ");
      (entry.files || []).forEach((item) => {
        if (!item || !item.name) return;
        const folderFlag = isFolder(item);
        const sample = !!item.sample || !item.id;
        out.push({
          name: item.name,
          folderName: curName,
          isFolder: folderFlag,
          sample: sample,
          size: formatSize(item.size),
          md5Checksum: item.md5Checksum || "",
          rcloneCmd: (!folderFlag && !sample) ? buildRcloneCommand(remote, rcloneDir, item.name) : ""
        });
      });
    });
    return out;
  }

  window.TNhanDrive = {
    refresh: refreshDrive,
    render: renderCurrent,
    apiKey: apiKey,
    remoteName: remoteName,
    allFolders: allFolders,
    downloadUrl: downloadUrl,
    getItems: getItems
  };
})();
