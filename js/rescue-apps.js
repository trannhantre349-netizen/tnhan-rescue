(function () {
  /**
   * Kho App Cứu Hộ (GitHub).
   * Dữ liệu lấy trực tiếp từ GitHub API (repos chính chủ) ngày 16/12/2026.
   * Nút "curl" sinh lệnh PowerShell tự truy vấn Releases mới nhất rồi tải asset khớp mẫu.
   */
  /**
   * Cấu hình gắn sẵn công cụ cá nhân (bật khi repo đã public và có Releases + SHA256 thật).
   * Đặt enabled: true, điền releaseUrl (HTTPS thuộc GitHub allowlist) và sha256 (64 ký tự hex).
   */
  const LOCAL_TOOLS = {
    bootcuuhoTNhan: {
      enabled: false,
      repo: "",
      releaseUrl: "",
      sha256: "",
      version: ""
    }
  };

  const LOCAL_ALLOWED_HOSTS = [
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "codeload.github.com"
  ];

  function validateLocalTool(cfg) {
    if (!cfg || cfg.enabled !== true) return false;
    const rel = String(cfg.releaseUrl || "").trim();
    const sha = String(cfg.sha256 || "").trim();
    if (!/^https:\/\//i.test(rel) || !/^[a-fA-F0-9]{64}$/.test(sha)) return false;
    try {
      const host = new URL(rel).hostname.toLowerCase();
      return LOCAL_ALLOWED_HOSTS.indexOf(host) !== -1;
    } catch (e) {
      return false;
    }
  }

  const GROUPS = [
    { id: "all", label: "Tất cả" },
    { id: "boot", label: "USB Boot & WinPE" },
    { id: "hw", label: "Phần cứng & Ổ đĩa" },
    { id: "part", label: "Phân vùng & Cứu dữ liệu" },
    { id: "sync", label: "Đồng bộ dữ liệu" },
    { id: "util", label: "Giải nén & Tiện ích" }
  ];

  const WINPE = {
    yes: { cls: "wp-yes", label: "WinPE: chạy được" },
    no: { cls: "wp-no", label: "WinPE: không" },
    na: { cls: "wp-na", label: "WinPE: không cần" },
    part: { cls: "wp-part", label: "WinPE: một phần" }
  };

  const APPS = [
    {
      name: "Ventoy",
      group: "boot",
      desc: "Tạo USB boot đa năng: copy nhiều ISO/WIM vào phân vùng dữ liệu, chọn ngay trong menu khi khởi động. Không format lại USB mỗi lần thêm đĩa.",
      winpe: "na",
      note: "Không cần WinPE — chạy trên Windows để tạo USB.",
      repo: "https://github.com/ventoy/Ventoy",
      releases: "https://github.com/ventoy/Ventoy/releases/latest",
      winget: "Ventoy.Ventoy",
      ghRepo: "ventoy/Ventoy",
      ghPattern: "windows\\.zip"
    },
    {
      name: "Rufus",
      group: "boot",
      desc: "Ghi ISO cài Windows ra USB, hỗ trợ GPT/UEFI và cả Legacy. Chỉ một file .exe, chạy ngay không cần cài.",
      winpe: "na",
      note: "Không cần WinPE — chạy trên Windows. Bản portable là file có hậu tố p.",
      repo: "https://github.com/pbatard/rufus",
      releases: "https://github.com/pbatard/rufus/releases/latest",
      winget: "Rufus.Rufus",
      ghRepo: "pbatard/rufus",
      ghPattern: "rufus-[0-9.]+p\\.exe"
    },
    {
      name: "CrystalDiskInfo",
      group: "hw",
      desc: "Đọc SMART ổ cứng: Health Status, nhiệt độ, Reallocated / Pending / Uncorrectable sector. Cảnh báo sớm trước khi ổ lỗi.",
      winpe: "yes",
      note: "Có bản portable, chạy được trong WinPE (cần quyền Admin).",
      repo: "https://github.com/hiyohiyo/CrystalDiskInfo",
      releases: "https://crystalmark.info/en/download/",
      releasesLabel: "Trang tải (crystalmark.info)",
      winget: "CrystalDewWorld.CrystalDiskInfo"
    },
    {
      name: "LibreHardwareMonitor",
      group: "hw",
      desc: "Theo dõi cảm biến: nhiệt độ CPU/GPU, tốc độ quạt, điện áp, xung nhịp. Đặt cạnh bộ công cụ cá nhân bootcuuhoTNhan.",
      winpe: "no",
      note: "Không khuyến nghị trong WinPE — app .NET cần .NET Desktop Runtime, WinPE thường không có.",
      repo: "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor",
      releases: "https://github.com/LibreHardwareMonitor/LibreHardwareMonitor/releases/latest",
      winget: "LibreHardwareMonitor.LibreHardwareMonitor",
      ghRepo: "LibreHardwareMonitor/LibreHardwareMonitor",
      ghPattern: "LibreHardwareMonitor\\.zip"
    },
    {
      name: "bootcuuhoTNhan",
      group: "hw",
      desc: "Bộ công cụ cứu hộ cá nhân: .NET 8 WPF, cảm biến qua LibreHardwareMonitor, test RAM bằng MemTest64. Repo chưa public.",
      winpe: "no",
      note: "Chạy trên Windows đầy đủ (cần .NET 8 Desktop Runtime). Khi phát hành đặt bản zip vào thư mục Tools Cứu Hộ trên Drive.",
      repo: "https://github.com/trannhantre349-netizen/bootcuuhoTNhan",
      releases: "https://github.com/trannhantre349-netizen/bootcuuhoTNhan",
      releasesLabel: "Repo dự kiến"
    },
    {
      name: "FreePartition",
      group: "part",
      desc: "Quản lý phân vùng và phục hồi file đã xóa trên Windows, miễn phí, mã nguồn mở MIT, không quảng cáo.",
      winpe: "yes",
      note: "Có sẵn file FreePartition-WinPE.iso để boot trực tiếp khi không vào được Windows.",
      repo: "https://github.com/rfiori/FreePartition",
      releases: "https://github.com/rfiori/FreePartition/releases/latest",
      ghRepo: "rfiori/FreePartition",
      ghPattern: "self-contained\\.zip"
    },
    {
      name: "TestDisk & PhotoRec",
      group: "part",
      desc: "Cứu phân vùng bị mất/bảng phân vùng hỏng và phục hồi ảnh, tài liệu từ ổ hỏng bằng PhotoRec.",
      winpe: "yes",
      note: "Bản Windows 64-bit portable, giải nén rồi chạy trong WinPE được.",
      repo: "https://github.com/cgsecurity/testdisk",
      releases: "https://www.cgsecurity.org/wiki/TestDisk_Download",
      releasesLabel: "Trang tải (cgsecurity.org)",
      winget: "CGSecurity.TestDisk"
    },
    {
      name: "rclone",
      group: "sync",
      desc: "“rsync cho cloud”: Google Drive, S3, OneDrive, Dropbox… Kéo/đẩy dữ liệu khẩn cấp với tiến trình và kiểm tra MD5.",
      winpe: "yes",
      note: "Một file rclone.exe chạy được trong WinPE — nhớ mang theo rclone.conf.",
      repo: "https://github.com/rclone/rclone",
      releases: "https://github.com/rclone/rclone/releases/latest",
      winget: "Rclone.Rclone",
      ghRepo: "rclone/rclone",
      ghPattern: "windows-amd64\\.zip"
    },
    {
      name: "7-Zip",
      group: "util",
      desc: "Giải nén và đóng gói 7z, zip, iso, wim, tar… tỉ lệ nén cao, nhẹ.",
      winpe: "yes",
      note: "Có bản portable/console, chạy được trong WinPE để bung image và archive.",
      repo: "https://github.com/ip7z/7zip",
      releases: "https://github.com/ip7z/7zip/releases/latest",
      winget: "7zip.7zip",
      ghRepo: "ip7z/7zip",
      ghPattern: "x64\\.exe"
    },
    {
      name: "Sysinternals Suite",
      group: "util",
      desc: "Bộ tiện ích hệ thống của Microsoft: Process Explorer, Autoruns, PsTools, TCPView… Dùng để soi tiến trình lạ và phần mềm khởi động cùng máy.",
      winpe: "part",
      note: "Nhiều tool chạy được trong WinPE, nhưng một số cần DLL của Windows đầy đủ.",
      repo: "https://learn.microsoft.com/sysinternals/",
      releases: "https://learn.microsoft.com/sysinternals/downloads/sysinternals-suite",
      releasesLabel: "Trang tải (Microsoft)",
      winget: "Microsoft.Sysinternals.Suite",
      curl: "curl.exe -L -o SysinternalsSuite.zip \"https://download.sysinternals.com/files/SysinternalsSuite.zip\""
    }
  ];

  const selected = new Set();
  let currentFilter = "all";

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function ghCurl(repo, pattern) {
    return "$a=(irm 'https://api.github.com/repos/" + repo + "/releases/latest').assets|?{$_.name -match '" +
      pattern + "'}|select -First 1;curl.exe -L -o $a.name $a.browser_download_url";
  }

  function curlFor(app) {
    if (app.curl) return app.curl;
    if (app.ghRepo && app.ghPattern) return ghCurl(app.ghRepo, app.ghPattern);
    return "";
  }

  function safeHref(url) {
    const s = String(url || "").trim();
    return /^https?:\/\//i.test(s) ? s : "#";
  }

  function psSingleQuote(s) {
    return "'" + String(s == null ? "" : s).replace(/[\r\n]+/g, " ").replace(/'/g, "''") + "'";
  }

  function buildPs1Script(appList) {
    const list = (appList && appList.length) ? appList : [];
    const lines = [
      "# TNhan Rescue Hub - Script tai cong cu cuu ho tu dong (PowerShell)",
      "# Tao luc: " + new Date().toISOString(),
      "# Luu y: GitHub API khong dang nhap gioi han ~60 request/gio theo IP.",
      "#        Neu gap loi 403 rate limit, doi ~1 gio hoac tai tay theo link Releases.",
      "",
      "$ErrorActionPreference = 'Stop'",
      "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12",
      "$OutDir = 'D:\\Rescue-Tools'",
      "New-Item -ItemType Directory -Force -Path $OutDir | Out-Null",
      "Write-Host ('Thu muc dich: ' + $OutDir) -ForegroundColor Cyan",
      "",
      "$AllowedHosts = @('github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'codeload.github.com', 'download.sysinternals.com')",
      "function Assert-SafeUrl([string]$Url) {",
      "  $u = [Uri]$Url",
      "  if ($u.Scheme -ne 'https' -or ($AllowedHosts -notcontains $u.Host.ToLowerInvariant())) {",
      "    throw ('URL khong nam trong allowlist an toan: ' + $Url)",
      "  }",
      "}",
      "function Get-SafeFileName([string]$RawName) {",
      "  $clean = [System.IO.Path]::GetFileName($RawName)",
      "  if ([string]::IsNullOrWhiteSpace($clean) -or $clean.Contains('..')) {",
      "    throw ('Ten file khong hop le: ' + $RawName)",
      "  }",
      "  return $clean",
      "}",
      "function Verify-DownloadedHash([string]$FilePath, [string]$Digest) {",
      "  $actual = (Get-FileHash -Path $FilePath -Algorithm SHA256).Hash.ToLowerInvariant()",
      "  if ($Digest -and $Digest -match '^sha256:([a-fA-F0-9]{64})$') {",
      "    $expected = $Matches[1].ToLowerInvariant()",
      "    if ($actual -ne $expected) {",
      "      Move-Item -Force -Path $FilePath -Destination ($FilePath + '.bad')",
      "      throw ('[FAIL] Lech SHA256! Ky vong ' + $expected + ' nhung nhan ' + $actual)",
      "    }",
      "    Write-Host ('  [OK] SHA256 khop: ' + $actual) -ForegroundColor Green",
      "  } else {",
      "    Write-Host ('  SHA256: ' + $actual) -ForegroundColor DarkGray",
      "  }",
      "}",
      ""
    ];

    list.forEach((app, i) => {
      const idx = "[" + (i + 1) + "/" + list.length + "] " + app.name;
      lines.push("# --- " + app.name + " ---");
      lines.push("Write-Host " + psSingleQuote("==> " + idx) + " -ForegroundColor Yellow");

      if (app.ghRepo && app.ghPattern) {
        lines.push("try {");
        lines.push("  $rel = Invoke-RestMethod -Uri " + psSingleQuote("https://api.github.com/repos/" + app.ghRepo + "/releases/latest") + " -Headers @{ 'User-Agent' = 'TNhan-Rescue-Hub' }");
        lines.push("  $asset = $rel.assets | Where-Object { $_.name -match " + psSingleQuote(app.ghPattern) + " } | Select-Object -First 1");
        lines.push("  if (-not $asset) { throw " + psSingleQuote("Khong tim thay asset khop mau: " + app.ghPattern) + " }");
        lines.push("  Assert-SafeUrl $asset.browser_download_url");
        lines.push("  $safeName = Get-SafeFileName $asset.name");
        lines.push("  $dest = Join-Path $OutDir $safeName");
        lines.push("  curl.exe -L --fail -o $dest $asset.browser_download_url");
        lines.push("  if ($LASTEXITCODE -ne 0) { throw ('curl.exe that bai, exit code ' + $LASTEXITCODE) }");
        lines.push("  Verify-DownloadedHash $dest $asset.digest");
        lines.push("  Write-Host ('  OK: ' + $dest) -ForegroundColor Green");
        lines.push("} catch {");
        lines.push("  Write-Warning ('  Loi tai " + app.name.replace(/'/g, "''") + ": ' + $_.Exception.Message)");
        lines.push("  Write-Host " + psSingleQuote("  Tai tay tai: " + app.releases) + " -ForegroundColor DarkYellow");
        lines.push("}");
      } else if (app.curl) {
        const urlMatch = app.curl.match(/"(https?:\/\/[^"]+)"/);
        const outMatch = app.curl.match(/-o\s+(\S+)/);
        const directUrl = urlMatch ? urlMatch[1] : app.releases;
        const fileName = outMatch ? outMatch[1].replace(/^["']|["']$/g, "") : (app.name.replace(/\s+/g, "-") + ".zip");
        lines.push("try {");
        lines.push("  Assert-SafeUrl " + psSingleQuote(directUrl));
        lines.push("  $safeName = Get-SafeFileName " + psSingleQuote(fileName));
        lines.push("  $dest = Join-Path $OutDir $safeName");
        lines.push("  curl.exe -L --fail -o $dest " + psSingleQuote(directUrl));
        lines.push("  if ($LASTEXITCODE -ne 0) { throw ('curl.exe that bai, exit code ' + $LASTEXITCODE) }");
        lines.push("  Verify-DownloadedHash $dest ''");
        lines.push("  Write-Host ('  OK: ' + $dest) -ForegroundColor Green");
        lines.push("} catch {");
        lines.push("  Write-Warning ('  Loi tai " + app.name.replace(/'/g, "''") + ": ' + $_.Exception.Message)");
        lines.push("  Write-Host " + psSingleQuote("  Tai tay tai: " + app.releases) + " -ForegroundColor DarkYellow");
        lines.push("}");
      } else {
        lines.push("Write-Host " + psSingleQuote("  [Tai thu cong] Khong co asset GitHub API tu dong: " + app.releases) + " -ForegroundColor DarkYellow");
        if (app.winget) {
          lines.push("# Tuy chon cai bang winget (bo dau # neu chay tren Windows day du):");
          lines.push("# winget install --id " + app.winget + " -e");
        }
      }
      lines.push("");
    });

    lines.push("Write-Host 'Hoan tat! Kiem tra file trong: ' -NoNewline -ForegroundColor Cyan");
    lines.push("Write-Host $OutDir -ForegroundColor Green");
    return lines.join("\r\n") + "\r\n";
  }

  function updateScriptBar() {
    const btn = $("apps-download-ps1");
    if (!btn) return;
    const n = selected.size;
    btn.textContent = "Tải script download-rescue.ps1 (" + n + " đã chọn)";
    btn.disabled = n === 0;
  }

  function downloadPs1() {
    const chosen = APPS.filter((a) => selected.has(a.name));
    if (!chosen.length) {
      if (window.TNhanApp && window.TNhanApp.toast) window.TNhanApp.toast("Hãy chọn ít nhất 1 app trước khi xuất .ps1");
      return;
    }
    const content = buildPs1Script(chosen);
    const blob = new Blob(["\uFEFF", content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "download-rescue.ps1";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (window.TNhanApp && window.TNhanApp.toast) {
      window.TNhanApp.toast("Đã xuất download-rescue.ps1 (" + chosen.length + " app)");
    }
  }

  function cardHtml(app) {
    const wp = WINPE[app.winpe] || WINPE.na;
    const curl = curlFor(app);
    const isChecked = selected.has(app.name);
    const buttons = [
      "<a class='btn' href='" + esc(safeHref(app.releases)) + "' target='_blank' rel='noopener noreferrer'>" +
        esc(app.releasesLabel || "GitHub Releases") + "</a>",
      "<button type='button' class='btn-ghost' data-qr='" + esc(safeHref(app.releases)) + "'>QR</button>"
    ];
    if (app.winget) {
      buttons.push("<button type='button' class='btn-ghost' data-copy='" +
        esc("winget install --id " + app.winget + " -e") + "'>winget</button>");
    }
    if (curl) {
      buttons.push("<button type='button' class='btn-ghost' data-copy='" + esc(curl) + "'>curl</button>");
    }
    if (app.repo && app.repo !== app.releases) {
      buttons.push("<a class='btn-ghost' href='" + esc(safeHref(app.repo)) + "' target='_blank' rel='noopener noreferrer'>Repo</a>");
    }
    return "<article class='card app-card" + (isChecked ? " selected" : "") + "' data-group='" + esc(app.group) + "' data-app-name='" + esc(app.name) + "'>" +
      "<div class='app-head'>" +
        "<label class='app-check'><input type='checkbox' data-app-select='" + esc(app.name) + "'" + (isChecked ? " checked" : "") + "><h3>" + esc(app.name) + "</h3></label>" +
        "<span class='badge " + wp.cls + "'>" + esc(wp.label) + "</span>" +
      "</div>" +
      "<p class='sub'>" + esc(app.desc) + "</p>" +
      "<p class='note'><strong>Lưu ý:</strong> " + esc(app.note) + "</p>" +
      "<div class='btn-row'>" + buttons.join("") + "</div>" +
      "</article>";
  }

  function render(filter) {
    currentFilter = filter || "all";
    const mount = $("apps-grid");
    const status = $("apps-status");
    if (!mount) return;
    const list = APPS.filter((a) => currentFilter === "all" || a.group === currentFilter);
    mount.innerHTML = list.length
      ? list.map(cardHtml).join("")
      : "<p class='apps-empty'>Không có app trong nhóm này.</p>";
    if (status) {
      const label = (GROUPS.filter((g) => g.id === currentFilter)[0] || GROUPS[0]).label;
      status.textContent = "Đang hiện " + list.length + " / " + APPS.length + " app — nhóm: " + label + ".";
    }
    Array.prototype.forEach.call(document.querySelectorAll("#apps-filter .chip"), (chip) => {
      chip.setAttribute("aria-pressed", chip.dataset.filter === currentFilter ? "true" : "false");
    });
    updateScriptBar();
  }

  function bindFilter() {
    const bar = $("apps-filter");
    if (bar) {
      bar.innerHTML = GROUPS.map((g) =>
        "<button type='button' class='chip' data-filter='" + esc(g.id) + "' aria-pressed='" +
        (g.id === "all" ? "true" : "false") + "'>" + esc(g.label) + "</button>"
      ).join("");
      bar.addEventListener("click", (ev) => {
        const chip = ev.target.closest(".chip");
        if (chip) render(chip.dataset.filter);
      });
    }

    const grid = $("apps-grid");
    if (grid) {
      grid.addEventListener("change", (ev) => {
        const box = ev.target.closest("input[data-app-select]");
        if (!box) return;
        const name = box.dataset.appSelect;
        if (box.checked) selected.add(name);
        else selected.delete(name);
        const card = box.closest(".app-card");
        if (card) card.classList.toggle("selected", box.checked);
        updateScriptBar();
      });
    }

    const selAll = $("apps-select-all");
    if (selAll) {
      selAll.addEventListener("click", () => {
        APPS.filter((a) => currentFilter === "all" || a.group === currentFilter)
          .forEach((a) => selected.add(a.name));
        render(currentFilter);
      });
    }
    const selNone = $("apps-select-none");
    if (selNone) {
      selNone.addEventListener("click", () => {
        selected.clear();
        render(currentFilter);
      });
    }
    const dlBtn = $("apps-download-ps1");
    if (dlBtn) {
      dlBtn.addEventListener("click", downloadPs1);
    }
  }

  function renderLocalTools() {
    const hwMount = $("hw-local-tool-mount");
    const appsMount = $("apps-local-tool-mount");
    const cfg = LOCAL_TOOLS.bootcuuhoTNhan;
    const ok = validateLocalTool(cfg);

    [hwMount, appsMount].forEach((mount) => {
      if (!mount) return;
      while (mount.firstChild) mount.removeChild(mount.firstChild);
      if (!ok) {
        mount.hidden = true;
        return;
      }
      mount.hidden = false;

      const card = document.createElement("article");
      card.className = "card local-tool-card";

      const head = document.createElement("div");
      head.className = "app-head";
      const title = document.createElement("h3");
      title.textContent = "HardwareDiagnosticApp (bootcuuhoTNhan)" + (cfg.version ? " " + cfg.version : "");
      const badge = document.createElement("span");
      badge.className = "badge wp-no";
      badge.textContent = "Windows (.NET 8)";
      head.appendChild(title);
      head.appendChild(badge);

      const desc = document.createElement("p");
      desc.className = "sub";
      desc.textContent = "Bộ công cụ chẩn đoán phần cứng cá nhân (CPU/RAM/ổ đĩa). Đối chiếu SHA256 trước khi chạy.";

      const shaEl = document.createElement("p");
      shaEl.className = "meta";
      shaEl.textContent = "SHA256: " + cfg.sha256.toLowerCase();

      const row = document.createElement("div");
      row.className = "btn-row";

      const dlLink = document.createElement("a");
      dlLink.className = "btn";
      dlLink.href = safeHref(cfg.releaseUrl);
      dlLink.target = "_blank";
      dlLink.rel = "noopener noreferrer";
      dlLink.textContent = "Tải bản phát hành";

      const copySha = document.createElement("button");
      copySha.type = "button";
      copySha.className = "btn-ghost";
      copySha.dataset.copy = "Get-FileHash -Algorithm SHA256";
      copySha.textContent = "Copy lệnh SHA256";

      const qrBtn = document.createElement("button");
      qrBtn.type = "button";
      qrBtn.className = "btn-ghost";
      qrBtn.dataset.qr = safeHref(cfg.releaseUrl);
      qrBtn.textContent = "QR";

      row.appendChild(dlLink);
      row.appendChild(copySha);
      row.appendChild(qrBtn);

      if (cfg.repo && /^https:\/\//i.test(cfg.repo)) {
        const repoLink = document.createElement("a");
        repoLink.className = "btn-ghost";
        repoLink.href = safeHref(cfg.repo);
        repoLink.target = "_blank";
        repoLink.rel = "noopener noreferrer";
        repoLink.textContent = "Repo";
        row.appendChild(repoLink);
      }

      card.appendChild(head);
      card.appendChild(desc);
      card.appendChild(shaEl);
      card.appendChild(row);
      mount.appendChild(card);
    });
  }

  bindFilter();
  render("all");
  renderLocalTools();

  window.TNhanApps = {
    render: render,
    apps: APPS,
    buildPs1: buildPs1Script,
    selected: selected,
    LOCAL_TOOLS: LOCAL_TOOLS,
    validateLocalTool: validateLocalTool,
    renderLocalTools: renderLocalTools
  };
})();
