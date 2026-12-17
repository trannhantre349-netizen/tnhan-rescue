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

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
    } catch (e) {
      const area = document.createElement("textarea");
      area.value = text;
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
    }
    toast("Đã copy lệnh");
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

  function quote(path) {
    return "\"" + String(path || "").replace(/"/g, "") + "\"";
  }

  function buildRclone() {
    const op = $("rc-op").value;
    const src = $("rc-src").value.trim() || "E:\\Can-cuu";
    const remote = ($("rc-remote").value.trim() || "drive5tb").replace(/:$/, "");
    const destPath = $("rc-dest").value.trim() || "Window-di-dong-bak";
    const dest = remote + ":" + destPath;
    const bw = $("rc-bw").value.trim();
    const flags = [];
    if (bw) flags.push("--bwlimit " + bw);
    if ($("rc-progress").checked) flags.push("--progress");
    if ($("rc-checksum").checked && op !== "hashsum") flags.push("--checksum");
    if ($("rc-abuse").checked) flags.push("--drive-acknowledge-abuse");
    if ($("rc-dry").checked && op !== "hashsum") flags.push("--dry-run");
    flags.push("--retries 8", "--low-level-retries 20");
    const chunk = $("rc-chunk").value.trim();
    if (chunk) flags.push("--drive-chunk-size " + chunk);
    let main = "";
    if (op === "copy") main = "rclone copy " + quote(src) + " " + quote(dest) + " " + flags.join(" ");
    else if (op === "copy-down") main = "rclone copy " + quote(dest) + " " + quote(src) + " " + flags.join(" ");
    else if (op === "sync") main = "rclone sync " + quote(src) + " " + quote(dest) + " " + flags.join(" ") + "\n:: CANH BAO: sync xoa file o dich neu nguon khong con";
    else if (op === "check") main = "rclone check " + quote(src) + " " + quote(dest) + " --checksum --one-way";
    else main = "rclone hashsum MD5 " + quote(src);
    const verify = op === "hashsum" || op === "check"
      ? ""
      : "\n\nrclone check " + quote(op === "copy-down" ? dest : src) + " " + quote(op === "copy-down" ? src : dest) + " --checksum --one-way\nrclone hashsum MD5 " + quote(src);
    $("rc-out").textContent = main + verify;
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
    $("settings").hidden = false;
    $("set-key").focus();
  }

  function saveSettings(ev) {
    ev.preventDefault();
    const key = $("set-key").value.trim();
    if (key) localStorage.setItem("tnhan-gdrive-api-key", key);
    const remote = $("set-remote").value.trim();
    if (remote) localStorage.setItem("tnhan-rclone-remote", remote);
    const lines = $("set-folders").value.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    const folders = lines.map((line) => {
      const parts = line.split("|");
      const id = (parts.length > 1 ? parts[1] : parts[0]).trim();
      const name = (parts.length > 1 ? parts[0] : "Folder thêm").trim();
      return { name: name, id: id, kind: "extra" };
    }).filter((f) => f.id && !f.id.startsWith("AIza"));
    localStorage.setItem("tnhan-gdrive-folders", JSON.stringify(folders));
    $("settings").hidden = true;
    $("rc-remote").value = remote || "drive5tb";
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

  function registerSw() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./service-worker.js").catch((err) => {
      console.warn("Service worker không đăng ký được:", err);
    });
  }

  document.addEventListener("click", (ev) => {
    const tab = ev.target.closest(".tab");
    if (tab) { switchTab(tab.dataset.tab); return; }
    if (ev.target.id === "rc-copy") {
      copyText($("rc-out").textContent);
      return;
    }
    const copyBtn = ev.target.closest("[data-copy]");
    if (copyBtn) { copyText(copyBtn.dataset.copy); return; }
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
  });

  $("settings-form").addEventListener("submit", saveSettings);
  $("rc-form").addEventListener("submit", (ev) => ev.preventDefault());
  $("drive-refresh").addEventListener("click", () => window.TNhanDrive.refresh());
  $("show-all-files").addEventListener("change", () => window.TNhanDrive.refresh());
  ["rc-op", "rc-src", "rc-remote", "rc-dest", "rc-bw", "rc-chunk", "rc-progress", "rc-checksum", "rc-abuse", "rc-dry"]
    .forEach((id) => {
      $(id).addEventListener("input", buildRclone);
      $(id).addEventListener("change", buildRclone);
    });
  document.querySelectorAll("[data-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.dataset.preset;
      if (p === "up") { $("rc-op").value = "copy"; $("rc-dest").value = "Window-di-dong-bak"; }
      if (p === "down") { $("rc-op").value = "copy-down"; $("rc-src").value = "D:\\Restore"; }
      if (p === "md5") { $("rc-op").value = "hashsum"; $("rc-checksum").checked = true; }
      buildRclone();
    });
  });

  window.addEventListener("online", setOfflineBadge);
  window.addEventListener("offline", setOfflineBadge);
  window.addEventListener("hashchange", () => {
    const id = location.hash.replace("#", "");
    if (document.getElementById("panel-" + id)) switchTab(id);
  });

  applyTheme(localStorage.getItem("tnhan-theme") || "dark");
  bindChecks();
  buildRclone();
  setOfflineBadge();
  const hash = location.hash.replace("#", "");
  if (document.getElementById("panel-" + hash)) switchTab(hash);
  window.TNhanDrive.refresh();
  registerSw();
})();
