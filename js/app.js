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
    $("settings").hidden = false;
    $("set-key").focus();
  }

  function exportConfig() {
    const includeKey = $("export-include-key") && $("export-include-key").checked;
    let extra = [];
    try {
      const parsed = JSON.parse(localStorage.getItem("tnhan-gdrive-folders") || "[]");
      if (Array.isArray(parsed)) extra = parsed.filter((f) => f && f.id && !String(f.id).startsWith("AIza"));
    } catch (e) { extra = []; }

    const payload = {
      app: "tnhan-rescue",
      version: 1,
      exportedAt: new Date().toISOString(),
      remoteName: localStorage.getItem("tnhan-rclone-remote") || window.GDRIVE_CONFIG.remoteName || "drive5tb",
      folders: extra
    };
    const savedKey = (localStorage.getItem("tnhan-gdrive-api-key") || "").trim();
    let fileName = "tnhan-rescue-config.json";
    if (includeKey && savedKey) {
      payload.apiKey = savedKey;
      fileName = "tnhan-rescue-config-WITH-KEY.json";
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
      ? "Đã xuất JSON (CÓ KÈM API KEY — giữ bảo mật!)"
      : "Đã xuất JSON cấu hình (không kèm API key)");
  }

  function parseSafeJson(rawText) {
    const forbidden = new Set(["__proto__", "constructor", "prototype"]);
    return JSON.parse(String(rawText || "{}"), (k, v) => {
      if (forbidden.has(k)) return undefined;
      return v;
    });
  }

  function importConfigData(data) {
    if (!data || Object.prototype.toString.call(data) !== "[object Object]") {
      throw new Error("JSON không hợp lệ");
    }
    if (Object.prototype.hasOwnProperty.call(data, "__proto__") ||
        Object.prototype.hasOwnProperty.call(data, "constructor") ||
        Object.prototype.hasOwnProperty.call(data, "prototype")) {
      throw new Error("JSON chứa khóa không an toàn");
    }
    const parts = [];
    if (typeof data.remoteName === "string" && data.remoteName.trim()) {
      const r = data.remoteName.trim().replace(/:$/, "");
      if (!REMOTE_NAME_RE.test(r)) {
        throw new Error("remoteName chỉ được chứa [a-zA-Z0-9_-] (tối đa 40 ký tự)");
      }
      localStorage.setItem("tnhan-rclone-remote", r);
      if ($("set-remote")) $("set-remote").value = r;
      if ($("rc-remote")) $("rc-remote").value = r;
      buildRclone();
      parts.push("remote");
    }
    if (Array.isArray(data.folders)) {
      const clean = data.folders
        .slice(0, 30)
        .filter((f) => f && typeof f === "object" && typeof f.id === "string" && FOLDER_ID_RE.test(f.id.trim()) && !f.id.trim().startsWith("AIza"))
        .map((f) => ({
          name: String(f.name || "Folder thêm").trim().slice(0, 60) || "Folder thêm",
          id: f.id.trim(),
          kind: f.kind === "tib" || f.kind === "tools" ? f.kind : "extra",
          rclonePath: typeof f.rclonePath === "string" ? f.rclonePath.trim().slice(0, 160) : undefined
        }));
      localStorage.setItem("tnhan-gdrive-folders", JSON.stringify(clean));
      if ($("set-folders")) $("set-folders").value = clean.map((f) => f.name + "|" + f.id).join("\n");
      parts.push(clean.length + " folder");
    }
    if (typeof data.apiKey === "string" && data.apiKey.trim()) {
      localStorage.setItem("tnhan-gdrive-api-key", data.apiKey.trim().slice(0, 128));
      if ($("set-key")) {
        $("set-key").value = "";
        $("set-key").placeholder = "Đã nhập API key từ file JSON";
      }
      parts.push("API key");
    }
    return parts;
  }

  function importConfigFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = parseSafeJson(reader.result);
        const parts = importConfigData(data);
        toast(parts.length ? ("Đã nhập cấu hình: " + parts.join(", ")) : "File JSON không có trường cấu hình phù hợp");
        if (window.TNhanDrive && window.TNhanDrive.refresh) window.TNhanDrive.refresh();
      } catch (err) {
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
      box.addEventListener("change", () => {
        saveCheck(id, box.checked);
        box.closest("li").classList.toggle("done", box.checked);
      });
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
