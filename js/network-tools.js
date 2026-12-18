(function () {
  const LOG_KEY = "tnhan-rescue-logs";
  let editingId = "";

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function intToIp(n) {
    return [
      (n >>> 24) & 255,
      (n >>> 16) & 255,
      (n >>> 8) & 255,
      n & 255
    ].join(".");
  }

  function calcSubnet(input) {
    const raw = String(input || "").trim();
    const parts = raw.split("/");
    if (parts.length !== 2) return { error: "Nhập đúng định dạng IP/prefix, ví dụ 192.168.1.10/24." };

    const octets = parts[0].trim().split(".");
    if (octets.length !== 4) return { error: "Địa chỉ IPv4 phải gồm đủ 4 octet (0–255)." };
    let ipInt = 0;
    for (let i = 0; i < 4; i += 1) {
      if (!/^\d{1,3}$/.test(octets[i])) return { error: "Octet không hợp lệ: " + octets[i] };
      const v = Number(octets[i]);
      if (v < 0 || v > 255) return { error: "Mỗi octet IPv4 phải nằm trong 0–255." };
      ipInt = ((ipInt << 8) | v) >>> 0;
    }

    const prefixStr = parts[1].trim();
    if (!/^\d{1,2}$/.test(prefixStr)) return { error: "Prefix phải là số nguyên từ 0 đến 32." };
    const prefix = Number(prefixStr);
    if (prefix < 0 || prefix > 32) return { error: "Prefix phải nằm trong 0–32." };

    const maskInt = prefix === 0 ? 0 : ((0xFFFFFFFF << (32 - prefix)) >>> 0);
    const wildcardInt = (~maskInt) >>> 0;
    const networkInt = (ipInt & maskInt) >>> 0;
    const broadcastInt = (networkInt | wildcardInt) >>> 0;
    const totalIps = Math.pow(2, 32 - prefix);

    let usableHosts = 0;
    let hostRange = "";
    let note = "";

    if (prefix === 32) {
      usableHosts = 1;
      hostRange = intToIp(networkInt) + " (host đơn lẻ)";
      note = "/32 là địa chỉ host đơn (host route).";
    } else if (prefix === 31) {
      usableHosts = 2;
      hostRange = intToIp(networkInt) + " – " + intToIp(broadcastInt);
      note = "/31 là liên kết điểm-điểm (RFC 3021), dùng cả 2 IP cho 2 đầu nối.";
    } else {
      usableHosts = Math.max(0, totalIps - 2);
      hostRange = intToIp((networkInt + 1) >>> 0) + " – " + intToIp((broadcastInt - 1) >>> 0);
    }

    return {
      input: intToIp(ipInt) + "/" + prefix,
      prefix: prefix,
      network: intToIp(networkInt),
      broadcast: prefix === 31 ? intToIp(broadcastInt) + " (P2P)" : intToIp(broadcastInt),
      broadcastRaw: intToIp(broadcastInt),
      mask: intToIp(maskInt),
      wildcard: intToIp(wildcardInt),
      hostRange: hostRange,
      totalIps: totalIps,
      usableHosts: usableHosts,
      note: note
    };
  }

  function formatSubnetText(r) {
    return [
      "CIDR:          " + r.input,
      "Network:       " + r.network + "/" + r.prefix,
      "Broadcast:     " + r.broadcast,
      "Subnet Mask:   " + r.mask,
      "Wildcard Mask: " + r.wildcard,
      "Dải host:      " + r.hostRange,
      "Tổng IP:       " + r.totalIps.toLocaleString("en-US"),
      "Host khả dụng: " + r.usableHosts.toLocaleString("en-US")
    ].concat(r.note ? ["Ghi chú:       " + r.note] : []).join("\n");
  }

  function renderSubnet() {
    const inputEl = $("subnet-input");
    const outEl = $("subnet-out");
    const errEl = $("subnet-err");
    const copyBtn = $("subnet-copy");
    if (!inputEl || !outEl) return;

    const res = calcSubnet(inputEl.value);
    if (res.error) {
      outEl.innerHTML = "";
      if (errEl) { errEl.textContent = res.error; errEl.hidden = false; }
      if (copyBtn) { copyBtn.disabled = true; copyBtn.dataset.copy = ""; }
      return;
    }

    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }
    const cells = [
      ["Network", res.network + "/" + res.prefix],
      ["Broadcast", res.broadcast],
      ["Subnet Mask", res.mask],
      ["Wildcard Mask", res.wildcard],
      ["Dải host dùng được", res.hostRange],
      ["Tổng IP / Host khả dụng", res.totalIps.toLocaleString("en-US") + " / " + res.usableHosts.toLocaleString("en-US")]
    ];
    outEl.innerHTML = cells.map((c) =>
      "<div class='subnet-cell'><span>" + esc(c[0]) + "</span><code>" + esc(c[1]) + "</code></div>"
    ).join("") + (res.note ? "<p class='note' style='grid-column:1/-1;margin:2px 0 0'>" + esc(res.note) + "</p>" : "");

    if (copyBtn) {
      copyBtn.disabled = false;
      copyBtn.dataset.copy = formatSubnetText(res);
    }
  }

  // --- Nhật ký cứu hộ cá nhân (chỉ lưu localStorage) ---
  function loadLogs() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveLogs(list) {
    try { localStorage.setItem(LOG_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function buildMarkdown(list) {
    const lines = [
      "# Nhật ký cứu hộ cá nhân — TNhan Rescue Hub",
      "",
      "Xuất lúc: " + new Date().toLocaleString("vi-VN", { hour12: false }),
      ""
    ];
    if (!list.length) {
      lines.push("_Chưa có bản ghi nào._");
      return lines.join("\n") + "\n";
    }
    list.forEach((item, idx) => {
      lines.push("## " + (idx + 1) + ". " + (item.host || "Máy chưa đặt tên") + " [" + (item.status || "Đang xử lý") + "]");
      lines.push("- **Thời gian:** " + (item.time || "—"));
      lines.push("- **Triệu chứng:** " + (item.symptom || "—"));
      lines.push("- **File backup / MD5:** " + (item.backup || "—"));
      lines.push("- **Cách đã xử lý:** " + (item.action || "—"));
      lines.push("");
    });
    return lines.join("\n");
  }

  function buildText(list) {
    const lines = [
      "NHAT KY CUU HO CA NHAN - TNHAN RESCUE HUB",
      "Xuat luc: " + new Date().toLocaleString("vi-VN", { hour12: false }),
      "============================================================",
      ""
    ];
    if (!list.length) {
      lines.push("(Chua co ban ghi nao)");
      return lines.join("\r\n") + "\r\n";
    }
    list.forEach((item, idx) => {
      lines.push((idx + 1) + ". " + (item.host || "May chua dat ten") + " [" + (item.status || "Dang xu ly") + "]");
      lines.push("   Thoi gian:    " + (item.time || "-"));
      lines.push("   Trieu chung:  " + (item.symptom || "-"));
      lines.push("   Backup / MD5: " + (item.backup || "-"));
      lines.push("   Da xu ly:     " + (item.action || "-"));
      lines.push("");
    });
    return lines.join("\r\n");
  }

  function downloadBlob(content, fileName, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resetLogForm() {
    editingId = "";
    if ($("log-host")) $("log-host").value = "";
    if ($("log-symptom")) $("log-symptom").value = "";
    if ($("log-backup")) $("log-backup").value = "";
    if ($("log-action")) $("log-action").value = "";
    if ($("log-status")) $("log-status").value = "Đã xong";
    if ($("log-submit")) $("log-submit").textContent = "Lưu bản ghi";
    if ($("log-cancel-edit")) $("log-cancel-edit").hidden = true;
  }

  function renderLogs() {
    const mount = $("log-list");
    if (!mount) return;
    const list = loadLogs();
    if (!list.length) {
      mount.innerHTML = "<p class='status'>Chưa có nhật ký nào trên trình duyệt này.</p>";
      return;
    }
    mount.innerHTML = list.map((item) => {
      const cls = item.status === "Đã xong" ? "wp-yes" : (item.status === "Theo dõi" ? "wp-part" : "wp-no");
      return "<article class='log-item'>" +
        "<div class='log-head'>" +
          "<div><strong>" + esc(item.host || "Máy chưa đặt tên") + "</strong> <span class='meta'>· " + esc(item.time || "") + "</span></div>" +
          "<span class='badge " + cls + "'>" + esc(item.status || "Đang xử lý") + "</span>" +
        "</div>" +
        (item.symptom ? "<p class='log-line'><b>Triệu chứng:</b> " + esc(item.symptom) + "</p>" : "") +
        (item.backup ? "<p class='log-line'><b>Backup / MD5:</b> <code>" + esc(item.backup) + "</code></p>" : "") +
        (item.action ? "<p class='log-line'><b>Đã xử lý:</b> " + esc(item.action) + "</p>" : "") +
        "<div class='btn-row'>" +
          "<button type='button' class='btn-ghost log-btn' data-log-edit='" + esc(item.id) + "'>Sửa</button>" +
          "<button type='button' class='btn-ghost log-btn' data-log-del='" + esc(item.id) + "'>Xóa</button>" +
        "</div>" +
      "</article>";
    }).join("");
  }

  function bindEvents() {
    const subnetIn = $("subnet-input");
    if (subnetIn) {
      subnetIn.addEventListener("input", renderSubnet);
      renderSubnet();
    }

    document.querySelectorAll("[data-subnet-sample]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if ($("subnet-input")) {
          $("subnet-input").value = btn.dataset.subnetSample;
          renderSubnet();
        }
      });
    });

    const logForm = $("log-form");
    if (logForm) {
      logForm.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const host = ($("log-host").value || "").trim();
        const symptom = ($("log-symptom").value || "").trim();
        const backup = ($("log-backup").value || "").trim();
        const action = ($("log-action").value || "").trim();
        const status = ($("log-status").value || "Đã xong").trim();
        if (!host && !symptom && !action) {
          if (window.TNhanApp) window.TNhanApp.toast("Nhập ít nhất tên máy hoặc nội dung xử lý");
          return;
        }
        const list = loadLogs();
        const now = new Date().toLocaleString("vi-VN", { hour12: false });
        if (editingId) {
          const idx = list.findIndex((x) => x.id === editingId);
          if (idx >= 0) {
            list[idx] = { id: editingId, time: list[idx].time, host, symptom, backup, action, status };
          }
          saveLogs(list);
          resetLogForm();
          renderLogs();
          if (window.TNhanApp) window.TNhanApp.toast("Đã cập nhật bản ghi");
          return;
        }
        list.unshift({
          id: "log-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          time: now,
          host: host || "Máy cứu hộ",
          symptom,
          backup,
          action,
          status
        });
        saveLogs(list);
        resetLogForm();
        renderLogs();
        if (window.TNhanApp) window.TNhanApp.toast("Đã lưu nhật ký trên máy này");
      });
    }

    if ($("log-cancel-edit")) {
      $("log-cancel-edit").addEventListener("click", resetLogForm);
    }

    const logList = $("log-list");
    if (logList) {
      logList.addEventListener("click", (ev) => {
        const editBtn = ev.target.closest("[data-log-edit]");
        if (editBtn) {
          const item = loadLogs().find((x) => x.id === editBtn.dataset.logEdit);
          if (!item) return;
          editingId = item.id;
          $("log-host").value = item.host || "";
          $("log-symptom").value = item.symptom || "";
          $("log-backup").value = item.backup || "";
          $("log-action").value = item.action || "";
          $("log-status").value = item.status || "Đã xong";
          $("log-submit").textContent = "Cập nhật bản ghi";
          $("log-cancel-edit").hidden = false;
          $("log-host").focus();
          return;
        }
        const delBtn = ev.target.closest("[data-log-del]");
        if (delBtn) {
          const next = loadLogs().filter((x) => x.id !== delBtn.dataset.logDel);
          saveLogs(next);
          if (editingId === delBtn.dataset.logDel) resetLogForm();
          renderLogs();
          if (window.TNhanApp) window.TNhanApp.toast("Đã xóa bản ghi");
        }
      });
    }

    if ($("log-export-md")) {
      $("log-export-md").addEventListener("click", () => {
        const list = loadLogs();
        downloadBlob(buildMarkdown(list), "tnhan-rescue-log.md", "text/markdown;charset=utf-8");
        if (window.TNhanApp) window.TNhanApp.toast("Đã xuất nhật ký (.md)");
      });
    }
    if ($("log-export-txt")) {
      $("log-export-txt").addEventListener("click", () => {
        const list = loadLogs();
        downloadBlob(buildText(list), "tnhan-rescue-log.txt", "text/plain;charset=utf-8");
        if (window.TNhanApp) window.TNhanApp.toast("Đã xuất nhật ký (.txt)");
      });
    }

    renderLogs();
  }

  bindEvents();

  window.TNhanNet = {
    calcSubnet: calcSubnet,
    buildMarkdown: buildMarkdown,
    buildText: buildText,
    renderLogs: renderLogs
  };
})();
