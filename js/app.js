(function () {
  const CHECK_KEY = "tnhan-checks";

  function $(id) { return document.getElementById(id); }

  function toast(message) {
    const el = $("toast");
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.hidden = true; }, 1600);
  }

  function markCopied(btn) {
    if (!btn) return;
    if (!btn.dataset.origLabel) btn.dataset.origLabel = btn.textContent;
    btn.textContent = "Đã copy ✓";
    btn.classList.add("copied");
    clearTimeout(btn._copyTimer);
    btn._copyTimer = setTimeout(() => {
      btn.textContent = btn.dataset.origLabel || btn.textContent;
      btn.classList.remove("copied");
    }, 1500);
  }

  async function copyText(text, triggerBtn) {
    let ok = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
        ok = true;
      }
    } catch (e) { /* fallback bên dưới */ }
    if (!ok) {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.top = "-9999px";
      area.style.left = "-9999px";
      area.style.opacity = "0";
      area.style.fontSize = "16px";
      document.body.appendChild(area);
      try {
        area.focus({ preventScroll: true });
      } catch (e) {
        area.focus();
      }
      area.select();
      area.setSelectionRange(0, text.length);
      try {
        ok = document.execCommand("copy");
      } catch (e) {
        ok = false;
      }
      area.remove();
    }
    if (ok) {
      markCopied(triggerBtn);
      toast("Đã copy lệnh");
    } else {
      toast("Không thể tự copy — hãy bôi đen lệnh thủ công");
    }
  }

  function loadChecks() {
    try { return JSON.parse(localStorage.getItem(CHECK_KEY) || "{}"); } catch (e) { return {}; }
  }

  function saveCheck(id, on) {
    const all = loadChecks();
    all[id] = !!on;
    localStorage.setItem(CHECK_KEY, JSON.stringify(all));
  }

  function applyTheme(theme) {
    if (theme === "light") document.documentElement.dataset.theme = "light";
    else delete document.documentElement.dataset.theme;
    $("theme-toggle").setAttribute("aria-pressed", theme === "light" ? "true" : "false");
    $("theme-toggle").textContent = theme === "light" ? "Tối" : "Sáng";
  }

  const FOLDER_ID_RE = /^[a-zA-Z0-9_-]{10,}$/;
  const REMOTE_NAME_RE = /^[a-zA-Z0-9_-]{1,40}$/;
  const SHELL_META_RE = /[&|;<>^`$\r\n]/;

  function stripNewlines(s) {
    return String(s == null ? "" : s).replace(/[\r\n]+/g, " ");
  }

  function quote(path) {
    return "\"" + stripNewlines(path).replace(/"/g, "") + "\"";
  }

  function psSingleQuote(path) {
    return "'" + stripNewlines(path).replace(/'/g, "''") + "'";
  }

  function quoteForShell(path, shell) {
    return shell === "cmd" ? quote(path) : psSingleQuote(path);
  }

  function needsUtf8Cmd(text) {
    return /[^\x00-\x7F]|\s/.test(String(text || ""));
  }

  function toggleFlagVisible(id, show) {
    const el = $(id);
    if (!el) return;
    const label = el.closest("label");
    if (label) label.hidden = !show;
  }

  function buildRclone() {
    const op = $("rc-op").value;
    const shell = ($("rc-shell") && $("rc-shell").value) || "ps";
    const src = $("rc-src").value.trim() || "E:\\Can-cuu";
    const remote = ($("rc-remote").value.trim() || "drive5tb").replace(/:$/, "");
    const destPath = $("rc-dest").value.trim() || "AllMyFiles-Tnhan/CNTT/Window-di-động-bak";
    const dest = remote + ":" + destPath;

    const isTransfer = op === "copy" || op === "copy-down" || op === "sync";
    const isCheck = op === "check";
    const isMd5 = op === "md5sum";
    const isLsf = op === "lsf";

    // Tự ẩn/hiện cờ phù hợp từng tác vụ
    toggleFlagVisible("rc-progress", isTransfer || isCheck);
    toggleFlagVisible("rc-checksum", isTransfer || isCheck);
    toggleFlagVisible("rc-abuse", isTransfer || isCheck || isMd5);
    toggleFlagVisible("rc-dry", isTransfer);
    toggleFlagVisible("rc-bw-preset", isTransfer);
    toggleFlagVisible("rc-missing-dst", isCheck);
    toggleFlagVisible("rc-lsf-dirs", isLsf);

    const syncWarn = $("rc-sync-warn");
    if (syncWarn) syncWarn.hidden = op !== "sync";

    const shellBadge = $("rc-shell-badge");
    if (shellBadge) shellBadge.textContent = shell === "cmd" ? "cmd" : "powershell";

    const shellWarn = $("rc-shell-warn");
    if (shellWarn) {
      shellWarn.hidden = !(shell === "cmd" && (SHELL_META_RE.test(src) || SHELL_META_RE.test(dest)));
    }

    const bwCustom = ($("rc-bw") && $("rc-bw").value || "").trim();
    const bwPreset = $("rc-bw-preset") && $("rc-bw-preset").checked;
    const bw = bwCustom || (bwPreset ? "8.5M" : "");
    const chunk = ($("rc-chunk") && $("rc-chunk").value || "").trim();

    const flags = [];
    if (isTransfer) {
      if (bw) flags.push("--bwlimit " + bw);
      if ($("rc-progress").checked) flags.push("--progress");
      if ($("rc-checksum").checked) flags.push("--checksum");
      if ($("rc-abuse").checked) flags.push("--drive-acknowledge-abuse");
      if ($("rc-dry").checked) flags.push("--dry-run");
      flags.push("--retries 8", "--low-level-retries 20");
      if (chunk) flags.push("--drive-chunk-size " + chunk);
    } else if (isCheck) {
      if ($("rc-checksum").checked) flags.push("--checksum");
      if ($("rc-progress").checked) flags.push("--progress");
      if ($("rc-abuse").checked) flags.push("--drive-acknowledge-abuse");
      if ($("rc-missing-dst") && $("rc-missing-dst").checked) flags.push("--missing-on-dst -");
      else flags.push("--one-way");
    } else if (isMd5) {
      if ($("rc-abuse").checked) flags.push("--drive-acknowledge-abuse");
    } else if (isLsf) {
      if ($("rc-lsf-dirs") && $("rc-lsf-dirs").checked) flags.push("--dirs-only --format \"pi\"");
    }

    const flagStr = flags.length ? (" " + flags.join(" ")) : "";
    let cmd = "";
    let checkPaths = src + " " + dest;
    if (op === "copy") {
      cmd = "rclone copy " + quoteForShell(src, shell) + " " + quoteForShell(dest, shell) + flagStr;
    } else if (op === "copy-down") {
      cmd = "rclone copy " + quoteForShell(dest, shell) + " " + quoteForShell(src, shell) + flagStr;
    } else if (op === "sync") {
      cmd = "rclone sync " + quoteForShell(src, shell) + " " + quoteForShell(dest, shell) + flagStr;
    } else if (op === "check") {
      cmd = "rclone check " + quoteForShell(src, shell) + " " + quoteForShell(dest, shell) + flagStr;
    } else if (op === "md5sum") {
      cmd = "rclone md5sum " + quoteForShell(dest, shell) + flagStr;
      checkPaths = dest;
    } else if (op === "lsf") {
      cmd = "rclone lsf " + quoteForShell(dest, shell) + flagStr;
      checkPaths = dest;
    }

    if (shell === "cmd" && needsUtf8Cmd(checkPaths)) {
      cmd = "chcp 65001 && " + cmd;
    }

    const verify = isTransfer
      ? "\n\n" + (shell === "cmd" ? "REM Kiem tra lai checksum sau khi chuyen:\n" : "# Kiem tra lai checksum sau khi chuyen:\n") +
        "rclone check " + quoteForShell(op === "copy-down" ? dest : src, shell) + " " + quoteForShell(op === "copy-down" ? src : dest, shell) + " --checksum --one-way"
      : "";
    $("rc-out").textContent = cmd + verify;
    return cmd + verify;
  }

  function switchTab(id) {
    document.querySelectorAll(".tab").forEach((btn) => {
      const on = btn.dataset.tab === id;
      btn.setAttribute("aria-selected", on ? "true" : "false");
    });
    document.querySelectorAll(".panel").forEach((panel) => {
      panel.classList.toggle("active", panel.id === "panel-" + id);
    });
    history.replaceState(null, "", "#" + id);
  }

  function openSettings() {
    $("set-key").value = "";
    $("set-key").placeholder = localStorage.getItem("tnhan-gdrive-api-key")
      ? "Đã lưu key trên máy này — nhập key mới để thay"
      : "AIza...";
    $("set-remote").value = localStorage.getItem("tnhan-rclone-remote") || "drive5tb";
    try {
      const extra = JSON.parse(localStorage.getItem("tnhan-gdrive-folders") || "[]");
      $("set-folders").value = extra.map((f) => f.name + "|" + f.id).join("\n");
    } catch (e) {
      $("set-folders").value = "";
    }
    if ($("export-include-key")) $("export-include-key").checked = false;
    pendingImportData = null;
    if ($("import-preview")) $("import-preview").hidden = true;
    $("settings").hidden = false;
    $("set-key").focus();
  }

  let pendingImportData = null;

  function readJsonStorage(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function exportConfig() {
    const includeKey = $("export-include-key") && $("export-include-key").checked;
    const rawFolders = readJsonStorage("tnhan-gdrive-folders", []);
    const extra = Array.isArray(rawFolders)
      ? rawFolders.filter((f) => f && FOLDER_ID_RE.test(String(f.id || "")) && !String(f.id).startsWith("AIza"))
      : [];

    const payload = {
      app: "tnhan-rescue",
      version: 2,
      exportedAt: new Date().toISOString(),
      driveConfig: {
        remoteName: localStorage.getItem("tnhan-rclone-remote") || window.GDRIVE_CONFIG.remoteName || "drive5tb",
        folders: extra
      },
      checklists: loadChecks(),
      rescueLogs: Array.isArray(readJsonStorage("tnhan-rescue-logs", [])) ? readJsonStorage("tnhan-rescue-logs", []) : [],
      customHolidays: Array.isArray(readJsonStorage("tnhan-custom-holidays", [])) ? readJsonStorage("tnhan-custom-holidays", []) : [],
      handoverDraft: isPlainObject(readJsonStorage("tnhan-handover-draft", {})) ? readJsonStorage("tnhan-handover-draft", {}) : {},
      uiPrefs: {
        theme: localStorage.getItem("tnhan-theme") === "light" ? "light" : "dark",
        holidayBarCollapsed: localStorage.getItem("tnhan-holiday-bar-collapsed") === "1"
      }
    };

    const savedKey = (localStorage.getItem("tnhan-gdrive-api-key") || "").trim();
    let fileName = "tnhan-rescue-backup.json";
    if (includeKey && savedKey) {
      payload.driveConfig.apiKey = savedKey;
      fileName = "tnhan-rescue-backup-WITH-KEY.json";
    }

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast(includeKey && savedKey
      ? "Đã xuất sao lưu v2 (CÓ KÈM API KEY — giữ bảo mật!)"
      : "Đã xuất sao lưu toàn bộ (không kèm API key)");
  }

  function isPlainObject(v) {
    return !!v && Object.prototype.toString.call(v) === "[object Object]" &&
      !Object.prototype.hasOwnProperty.call(v, "__proto__") &&
      !Object.prototype.hasOwnProperty.call(v, "constructor") &&
      !Object.prototype.hasOwnProperty.call(v, "prototype");
  }

  function parseSafeJson(rawText) {
    const forbidden = new Set(["__proto__", "constructor", "prototype"]);
    return JSON.parse(String(rawText || "{}"), (k, v) => {
      if (forbidden.has(k)) return undefined;
      return v;
    });
  }

  function validateBackupPayload(data) {
    if (!isPlainObject(data)) throw new Error("JSON không hợp lệ");
    const out = { parts: [] };

    // Hỗ trợ cả v2 (driveConfig) và v1 cũ (remoteName/folders/apiKey ở root)
    const driveSrc = isPlainObject(data.driveConfig) ? data.driveConfig : data;
    if (typeof driveSrc.remoteName === "string" && driveSrc.remoteName.trim()) {
      const r = driveSrc.remoteName.trim().replace(/:$/, "");
      if (!REMOTE_NAME_RE.test(r)) {
        throw new Error("remoteName chỉ được chứa [a-zA-Z0-9_-] (tối đa 40 ký tự)");
      }
      out.remoteName = r;
      out.parts.push("remote: " + r);
    }
    if (Array.isArray(driveSrc.folders)) {
      out.folders = driveSrc.folders
        .slice(0, 30)
        .filter((f) => isPlainObject(f) && typeof f.id === "string" && FOLDER_ID_RE.test(f.id.trim()) && !f.id.trim().startsWith("AIza"))
        .map((f) => ({
          name: String(f.name || "Folder thêm").trim().slice(0, 60) || "Folder thêm",
          id: f.id.trim(),
          kind: f.kind === "tib" || f.kind === "tools" ? f.kind : "extra",
          rclonePath: typeof f.rclonePath === "string" ? f.rclonePath.trim().slice(0, 160) : undefined
        }));
      out.parts.push(out.folders.length + " folder Drive");
    }
    if (typeof driveSrc.apiKey === "string" && driveSrc.apiKey.trim()) {
      out.apiKey = driveSrc.apiKey.trim().slice(0, 128);
      out.parts.push("API key");
    }

    if (isPlainObject(data.checklists)) {
      const cleanChecks = {};
      let count = 0;
      Object.keys(data.checklists).slice(0, 200).forEach((k) => {
        if (/^[a-zA-Z0-9_-]{1,64}$/.test(k)) {
          cleanChecks[k] = !!data.checklists[k];
          count += 1;
        }
      });
      out.checklists = cleanChecks;
      out.parts.push(count + " checklist");
    }

    if (Array.isArray(data.rescueLogs)) {
      const validStatuses = new Set(["Đã xong", "Đang xử lý", "Theo dõi"]);
      out.rescueLogs = data.rescueLogs
        .slice(0, 200)
        .filter((x) => isPlainObject(x))
        .map((x, idx) => ({
          id: typeof x.id === "string" && x.id.trim() ? x.id.trim().slice(0, 40) : ("log-imp-" + idx),
          time: String(x.time || "").trim().slice(0, 40),
          host: String(x.host || "Máy cứu hộ").trim().slice(0, 80) || "Máy cứu hộ",
          symptom: String(x.symptom || "").trim().slice(0, 200),
          backup: String(x.backup || "").trim().slice(0, 200),
          action: String(x.action || "").trim().slice(0, 1000),
          status: validStatuses.has(x.status) ? x.status : "Đã xong"
        }));
      out.parts.push(out.rescueLogs.length + " nhật ký");
    }

    if (Array.isArray(data.customHolidays)) {
      out.customHolidays = data.customHolidays
        .slice(0, 200)
        .filter((c) => {
          if (!isPlainObject(c)) return false;
          const cal = c.calendar === "lunar" ? "lunar" : "solar";
          const maxD = cal === "lunar" ? 30 : 31;
          const d = Number(c.day);
          const m = Number(c.month);
          return typeof c.name === "string" && c.name.trim().length > 0 &&
            Number.isInteger(d) && d >= 1 && d <= maxD &&
            Number.isInteger(m) && m >= 1 && m <= 12;
        })
        .map((c, idx) => ({
          id: typeof c.id === "string" && c.id.trim() ? c.id.trim().slice(0, 40) : ("ch-imp-" + idx),
          name: c.name.trim().slice(0, 80),
          day: Number(c.day),
          month: Number(c.month),
          calendar: c.calendar === "lunar" ? "lunar" : "solar",
          note: String(c.note || "").trim().slice(0, 160)
        }));
      out.parts.push(out.customHolidays.length + " lễ riêng");
    }

    if (isPlainObject(data.handoverDraft)) {
      const hd = data.handoverDraft;
      out.handoverDraft = {
        title: String(hd.title || "Phiếu bàn giao xử lý máy").trim().slice(0, 120),
        device: String(hd.device || "").trim().slice(0, 120),
        symptom: String(hd.symptom || "").trim().slice(0, 500),
        action: String(hd.action || "").trim().slice(0, 2000),
        result: String(hd.result || "Hoạt động ổn định").trim().slice(0, 120),
        tech: String(hd.tech || "").trim().slice(0, 80)
      };
      out.parts.push("phiếu bàn giao");
    }

    if (isPlainObject(data.uiPrefs)) {
      out.uiPrefs = {
        theme: data.uiPrefs.theme === "light" ? "light" : "dark",
        holidayBarCollapsed: !!data.uiPrefs.holidayBarCollapsed
      };
      out.parts.push("giao diện");
    }

    return out;
  }

  function importConfigData(data) {
    const validated = validateBackupPayload(data);
    if (validated.remoteName) {
      localStorage.setItem("tnhan-rclone-remote", validated.remoteName);
      if ($("set-remote")) $("set-remote").value = validated.remoteName;
      if ($("rc-remote")) $("rc-remote").value = validated.remoteName;
      buildRclone();
    }
    if (validated.folders) {
      localStorage.setItem("tnhan-gdrive-folders", JSON.stringify(validated.folders));
      if ($("set-folders")) $("set-folders").value = validated.folders.map((f) => f.name + "|" + f.id).join("\n");
    }
    if (validated.apiKey) {
      localStorage.setItem("tnhan-gdrive-api-key", validated.apiKey);
      if ($("set-key")) {
        $("set-key").value = "";
        $("set-key").placeholder = "Đã nhập API key từ file JSON";
      }
    }
    if (validated.checklists) {
      localStorage.setItem(CHECK_KEY, JSON.stringify(validated.checklists));
      bindChecks();
    }
    if (validated.rescueLogs) {
      localStorage.setItem("tnhan-rescue-logs", JSON.stringify(validated.rescueLogs));
      if (window.TNhanNet && window.TNhanNet.renderLogs) window.TNhanNet.renderLogs();
    }
    if (validated.customHolidays) {
      localStorage.setItem("tnhan-custom-holidays", JSON.stringify(validated.customHolidays));
      if (window.TNhanHolidays) {
        if (window.TNhanHolidays.renderCustomList) window.TNhanHolidays.renderCustomList();
        if (window.TNhanHolidays.renderNoticeBar) window.TNhanHolidays.renderNoticeBar();
        if (window.TNhanHolidays.renderHolidaysTab) window.TNhanHolidays.renderHolidaysTab();
      }
    }
    if (validated.handoverDraft) {
      localStorage.setItem("tnhan-handover-draft", JSON.stringify(validated.handoverDraft));
      if (window.TNhanNet && window.TNhanNet.fillHandoverForm) {
        window.TNhanNet.fillHandoverForm(validated.handoverDraft);
        if (window.TNhanNet.renderHandoverPreview) window.TNhanNet.renderHandoverPreview();
      }
    }
    if (validated.uiPrefs) {
      localStorage.setItem("tnhan-theme", validated.uiPrefs.theme);
      applyTheme(validated.uiPrefs.theme);
      localStorage.setItem("tnhan-holiday-bar-collapsed", validated.uiPrefs.holidayBarCollapsed ? "1" : "0");
      if (window.TNhanHolidays && window.TNhanHolidays.renderNoticeBar) {
        window.TNhanHolidays.renderNoticeBar();
      }
    }
    return validated.parts;
  }

  function importConfigFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = parseSafeJson(reader.result);
        const validated = validateBackupPayload(data);
        if (!validated.parts.length) {
          toast("File JSON không có trường cấu hình phù hợp");
          return;
        }
        pendingImportData = data;
        const preview = $("import-preview");
        const summary = $("import-summary");
        if (preview && summary) {
          summary.textContent = "Sẽ nhập: " + validated.parts.join(" · ") + ".";
          preview.hidden = false;
        } else {
          importConfigData(data);
          if (window.TNhanDrive && window.TNhanDrive.refresh) window.TNhanDrive.refresh();
          toast("Đã khôi phục: " + validated.parts.join(", "));
        }
      } catch (err) {
        pendingImportData = null;
        if ($("import-preview")) $("import-preview").hidden = true;
        toast("Lỗi nhập JSON: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  function saveSettings(ev) {
    ev.preventDefault();
    const key = $("set-key").value.trim();
    if (key) localStorage.setItem("tnhan-gdrive-api-key", key.slice(0, 128));
    const remote = $("set-remote").value.trim().replace(/:$/, "");
    if (remote && REMOTE_NAME_RE.test(remote)) {
      localStorage.setItem("tnhan-rclone-remote", remote);
    }
    const lines = $("set-folders").value.split(/\n+/).map((l) => l.trim()).filter(Boolean).slice(0, 30);
    const folders = lines.map((line) => {
      const parts = line.split("|");
      const id = (parts.length > 1 ? parts[1] : parts[0]).trim();
      const name = (parts.length > 1 ? parts[0] : "Folder thêm").trim().slice(0, 60) || "Folder thêm";
      return { name: name, id: id, kind: "extra" };
    }).filter((f) => FOLDER_ID_RE.test(f.id) && !f.id.startsWith("AIza"));
    localStorage.setItem("tnhan-gdrive-folders", JSON.stringify(folders));
    $("settings").hidden = true;
    $("rc-remote").value = (remote && REMOTE_NAME_RE.test(remote)) ? remote : "drive5tb";
    toast("Đã lưu cài đặt trên máy này");
    window.TNhanDrive.refresh();
  }

  function clearKey() {
    localStorage.removeItem("tnhan-gdrive-api-key");
    $("set-key").value = "";
    $("set-key").placeholder = "AIza...";
    toast("Đã xóa API key khỏi trình duyệt");
    window.TNhanDrive.refresh();
  }

  function bindChecks() {
    const saved = loadChecks();
    document.querySelectorAll("input[data-check]").forEach((box) => {
      const id = box.dataset.check;
      box.checked = !!saved[id];
      box.closest("li").classList.toggle("done", box.checked);
      if (!box.dataset.bound) {
        box.dataset.bound = "1";
        box.addEventListener("change", () => {
          saveCheck(id, box.checked);
          box.closest("li").classList.toggle("done", box.checked);
        });
      }
    });
  }

  function setOfflineBadge() {
    const el = $("net-badge");
    const on = navigator.onLine;
    el.textContent = on ? "Online" : "Offline";
    el.classList.toggle("warn", !on);
  }

  let swReg = null;

  function showSwReady() {
    const status = $("sw-update-status");
    const btn = $("reload-app");
    if (status) {
      status.textContent = "Đã có phiên bản mới! Bấm Tải lại ngay để áp dụng.";
      status.className = "status ok";
    }
    if (btn) btn.hidden = false;
  }

  function registerSw() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./service-worker.js").then((reg) => {
      swReg = reg;
      if (reg.waiting) showSwReady();
      reg.addEventListener("updatefound", () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener("statechange", () => {
          if (nw.state === "installed" && navigator.serviceWorker.controller) {
            showSwReady();
          }
        });
      });
    }).catch((err) => {
      console.warn("Service worker không đăng ký được:", err);
    });
  }

  async function checkSwUpdate() {
    const status = $("sw-update-status");
    if (!("serviceWorker" in navigator)) {
      if (status) status.textContent = "Trình duyệt này không hỗ trợ Service Worker.";
      return;
    }
    if (status) {
      status.textContent = "Đang kiểm tra bản cập nhật…";
      status.className = "status";
    }
    try {
      const reg = swReg || await navigator.serviceWorker.getRegistration();
      if (!reg) {
        if (status) status.textContent = "Service Worker chưa được đăng ký (chạy qua HTTPS hoặc localhost).";
        return;
      }
      swReg = reg;
      await reg.update();
      if (reg.waiting || reg.installing) {
        showSwReady();
      } else if (status) {
        status.textContent = "Bạn đang dùng phiên bản mới nhất.";
        status.className = "status ok";
      }
    } catch (err) {
      if (status) {
        status.textContent = "Không kiểm tra được (có thể đang offline): " + err.message;
        status.className = "status err";
      }
    }
  }

  // Screen Wake Lock API (tự ẩn nếu không hỗ trợ)
  let wakeLock = null;
  let wakeWanted = false;

  async function requestWakeLock() {
    try {
      wakeLock = await navigator.wakeLock.request("screen");
      wakeLock.addEventListener("release", () => {
        wakeLock = null;
        if (!wakeWanted) updateWakeBtn(false);
      });
      updateWakeBtn(true);
    } catch (err) {
      wakeWanted = false;
      updateWakeBtn(false);
      toast("Không bật được giữ sáng màn hình");
    }
  }

  function updateWakeBtn(active) {
    const btn = $("wake-toggle");
    if (!btn) return;
    btn.setAttribute("aria-pressed", active ? "true" : "false");
    btn.classList.toggle("wake-on", active);
    btn.textContent = active ? "Đang giữ sáng" : "Giữ sáng";
  }

  function initWakeLock() {
    const btn = $("wake-toggle");
    if (!btn || !("wakeLock" in navigator)) return;
    btn.hidden = false;
    btn.addEventListener("click", async () => {
      if (wakeWanted) {
        wakeWanted = false;
        if (wakeLock) {
          try { await wakeLock.release(); } catch (e) { /* ignore */ }
          wakeLock = null;
        }
        updateWakeBtn(false);
        toast("Đã tắt giữ sáng màn hình");
      } else {
        wakeWanted = true;
        await requestWakeLock();
        if (wakeWanted) toast("Đã bật giữ sáng màn hình");
      }
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && wakeWanted && !wakeLock) {
        requestWakeLock();
      }
    });
  }

  document.addEventListener("click", (ev) => {
    const tab = ev.target.closest(".tab");
    if (tab) { switchTab(tab.dataset.tab); return; }
    if (ev.target.id === "rc-copy") {
      copyText($("rc-out").textContent, ev.target);
      return;
    }
    if (ev.target.id === "rc-qr") {
      if (window.TNhanQR && window.TNhanQR.openModal) {
        window.TNhanQR.openModal($("rc-out") ? $("rc-out").textContent : "");
      }
      return;
    }
    const copyBtn = ev.target.closest("[data-copy]");
    if (copyBtn) { copyText(copyBtn.dataset.copy, copyBtn); return; }
    if (ev.target.id === "theme-toggle") {
      const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
      localStorage.setItem("tnhan-theme", next);
      applyTheme(next);
      return;
    }
    if (ev.target.id === "open-settings") { openSettings(); return; }
    if (ev.target.id === "close-settings" || ev.target.id === "settings") {
      $("settings").hidden = true;
      return;
    }
    if (ev.target.id === "clear-key") { clearKey(); return; }
    if (ev.target.id === "export-config") { exportConfig(); return; }
    if (ev.target.id === "check-update") { checkSwUpdate(); return; }
    if (ev.target.id === "reload-app") { location.reload(); return; }
    if (ev.target.id === "import-config-btn") {
      const input = $("import-config-file");
      if (input) { input.value = ""; input.click(); }
      return;
    }
    if (ev.target.id === "import-confirm-btn") {
      if (pendingImportData) {
        try {
          const parts = importConfigData(pendingImportData);
          pendingImportData = null;
          if ($("import-preview")) $("import-preview").hidden = true;
          if (window.TNhanDrive && window.TNhanDrive.refresh) window.TNhanDrive.refresh();
          toast("Đã khôi phục: " + parts.join(", "));
        } catch (err) {
          toast("Lỗi khôi phục: " + err.message);
        }
      }
      return;
    }
    if (ev.target.id === "import-cancel-btn") {
      pendingImportData = null;
      if ($("import-preview")) $("import-preview").hidden = true;
      return;
    }
  });

  if ($("import-config-file")) {
    $("import-config-file").addEventListener("change", (ev) => {
      const file = ev.target.files && ev.target.files[0];
      if (file) importConfigFile(file);
    });
  }

  $("settings-form").addEventListener("submit", saveSettings);
  $("rc-form").addEventListener("submit", (ev) => ev.preventDefault());
  $("drive-refresh").addEventListener("click", () => window.TNhanDrive.refresh());
  $("show-all-files").addEventListener("change", () => window.TNhanDrive.render());
  if ($("drive-search")) {
    $("drive-search").addEventListener("input", () => window.TNhanDrive.render());
  }
  ["rc-op", "rc-shell", "rc-src", "rc-remote", "rc-dest", "rc-bw", "rc-bw-preset", "rc-chunk", "rc-progress", "rc-checksum", "rc-abuse", "rc-dry", "rc-missing-dst", "rc-lsf-dirs"]
    .forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", buildRclone);
      el.addEventListener("change", buildRclone);
    });
  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.preset;
      if (p === "up") { $("rc-op").value = "copy"; $("rc-dest").value = "AllMyFiles-Tnhan/CNTT/Window-di-động-bak"; }
      if (p === "down") { $("rc-op").value = "copy-down"; $("rc-src").value = "D:\\Restore"; $("rc-dest").value = "Rescue-Tools"; }
      if (p === "md5") { $("rc-op").value = "md5sum"; }
      if (p === "lsf") { $("rc-op").value = "lsf"; if ($("rc-lsf-dirs")) $("rc-lsf-dirs").checked = true; }
      buildRclone();
    });
  });

  window.addEventListener("online", setOfflineBadge);
  window.addEventListener("offline", setOfflineBadge);
  window.addEventListener("hashchange", () => {
    const id = location.hash.replace("#", "");
    if (document.getElementById("panel-" + id)) switchTab(id);
  });

  function openGuide() {
    const m = $("guide-modal");
    if (m) m.hidden = false;
  }
  function closeGuide() {
    const m = $("guide-modal");
    if (m) m.hidden = true;
  }
  window.TNhanGuide = { open: openGuide, close: closeGuide };

  const guideOpenBtn = $("open-guide");
  if (guideOpenBtn) guideOpenBtn.addEventListener("click", openGuide);
  const guideModal = $("guide-modal");
  if (guideModal) {
    guideModal.addEventListener("click", (ev) => {
      if (ev.target === guideModal) closeGuide();
    });
  }
  const guideCloseBtn = $("guide-close");
  if (guideCloseBtn) guideCloseBtn.addEventListener("click", closeGuide);
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && guideModal && !guideModal.hidden) closeGuide();
  });

  window.TNhanApp = {
    copyText: copyText,
    toast: toast,
    switchTab: switchTab,
    buildRclone: buildRclone,
    parseSafeJson: parseSafeJson,
    importConfigData: importConfigData
  };

  applyTheme(localStorage.getItem("tnhan-theme") || "dark");
  bindChecks();
  const savedRemote = localStorage.getItem("tnhan-rclone-remote");
  if (savedRemote && $("rc-remote")) $("rc-remote").value = savedRemote;
  buildRclone();
  setOfflineBadge();
  initWakeLock();
  const hash = location.hash.replace("#", "");
  if (document.getElementById("panel-" + hash)) switchTab(hash);
  window.TNhanDrive.refresh();
  registerSw();
})();
