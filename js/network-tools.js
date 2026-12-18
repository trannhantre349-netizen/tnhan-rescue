(function () {
  const LOG_KEY = "tnhan-rescue-logs";
  const HANDOVER_KEY = "tnhan-handover-draft";
  const CHECK_KEY = "tnhan-checks";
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

  function ipToInt(ipStr) {
    const octets = String(ipStr || "").trim().split(".");
    if (octets.length !== 4) return null;
    let ipInt = 0;
    for (let i = 0; i < 4; i += 1) {
      if (!/^\d{1,3}$/.test(octets[i])) return null;
      const v = Number(octets[i]);
      if (v < 0 || v > 255) return null;
      ipInt = ((ipInt << 8) | v) >>> 0;
    }
    return ipInt;
  }

  function parseVlsmRequests(rawText) {
    const tokens = String(rawText || "").split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    if (!tokens.length) return { error: "Nhập ít nhất 1 nhóm host (vd: VLAN10:60, VLAN20:30, P2P:2)." };
    const list = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const tok = tokens[i];
      let label = "";
      let countStr = tok;
      const colonIdx = tok.indexOf(":");
      if (colonIdx !== -1) {
        label = tok.slice(0, colonIdx).trim().slice(0, 40);
        countStr = tok.slice(colonIdx + 1).trim();
      }
      if (!/^\d+$/.test(countStr)) {
        return { error: "Số host không hợp lệ ở mục: " + tok };
      }
      const hosts = Number(countStr);
      if (!Number.isInteger(hosts) || hosts < 1 || hosts > 16777214) {
        return { error: "Số host phải từ 1 đến 16,777,214 ở mục: " + tok };
      }
      list.push({
        label: label || ("Nhóm " + (i + 1)),
        hosts: hosts,
        order: i
      });
    }
    return { items: list };
  }

  function calcVlsm(baseCidr, hostsRaw, useP2p31) {
    const base = calcSubnet(baseCidr);
    if (base.error) return { error: "Mạng gốc không hợp lệ: " + base.error };

    const parsed = parseVlsmRequests(hostsRaw);
    if (parsed.error) return { error: parsed.error };

    const baseNetInt = ipToInt(base.network);
    const baseBcastInt = ipToInt(base.broadcastRaw);
    const sorted = parsed.items.slice().sort((a, b) => (b.hosts - a.hosts) || (a.order - b.order));

    const rows = [];
    let cursor = baseNetInt;

    for (let i = 0; i < sorted.length; i += 1) {
      const req = sorted[i];
      let prefix;
      if (req.hosts === 1) {
        prefix = 32;
      } else if (req.hosts === 2 && useP2p31 !== false) {
        prefix = 31;
      } else {
        let bits = 2;
        while (Math.pow(2, bits) - 2 < req.hosts && bits < 32) bits += 1;
        prefix = 32 - bits;
      }

      const blockSize = Math.pow(2, 32 - prefix);
      if (cursor % blockSize !== 0) {
        cursor = Math.ceil(cursor / blockSize) * blockSize;
      }
      const endInt = cursor + blockSize - 1;
      if (endInt > baseBcastInt) {
        return {
          error: "Không đủ IP trong mạng gốc " + base.network + "/" + base.prefix +
            " để cấp thêm cho “" + req.label + "” (" + req.hosts + " host, cần /" + prefix + ")."
        };
      }

      const maskInt = prefix === 0 ? 0 : ((0xFFFFFFFF << (32 - prefix)) >>> 0);
      let usable;
      let range;
      let bcastText;
      if (prefix === 32) {
        usable = 1;
        range = intToIp(cursor);
        bcastText = intToIp(cursor);
      } else if (prefix === 31) {
        usable = 2;
        range = intToIp(cursor) + " – " + intToIp(endInt);
        bcastText = intToIp(endInt) + " (P2P)";
      } else {
        usable = blockSize - 2;
        range = intToIp((cursor + 1) >>> 0) + " – " + intToIp((endInt - 1) >>> 0);
        bcastText = intToIp(endInt);
      }

      rows.push({
        label: req.label,
        hostsNeeded: req.hosts,
        cidr: intToIp(cursor) + "/" + prefix,
        prefix: prefix,
        mask: intToIp(maskInt),
        network: intToIp(cursor),
        range: range,
        broadcast: bcastText,
        usable: usable,
        spare: Math.max(0, usable - req.hosts)
      });

      cursor = endInt + 1;
    }

    return {
      base: base.network + "/" + base.prefix,
      rows: rows
    };
  }

  function csvSafeCell(val) {
    let s = String(val == null ? "" : val);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return "\"" + s.replace(/"/g, "\"\"") + "\"";
  }

  function vlsmToMarkdown(res) {
    if (!res || !res.rows || !res.rows.length) return "";
    const lines = [
      "Mạng gốc: " + res.base,
      "",
      "| Nhóm | Host cần | CIDR | Subnet Mask | Network | Dải IP khả dụng | Broadcast | Còn dư |",
      "| --- | ---: | --- | --- | --- | --- | --- | ---: |"
    ];
    res.rows.forEach((r) => {
      lines.push("| " + [
        r.label.replace(/\|/g, "\\|"),
        r.hostsNeeded,
        r.cidr,
        r.mask,
        r.network,
        r.range,
        r.broadcast,
        r.spare
      ].join(" | ") + " |");
    });
    return lines.join("\n");
  }

  function vlsmToCsv(res) {
    if (!res || !res.rows || !res.rows.length) return "";
    const header = ["Nhom", "Host can", "CIDR", "Subnet Mask", "Network", "Dai IP kha dung", "Broadcast", "Con du"]
      .map(csvSafeCell).join(",");
    const body = res.rows.map((r) => [
      r.label,
      String(r.hostsNeeded),
      r.cidr,
      r.mask,
      r.network,
      r.range,
      r.broadcast,
      String(r.spare)
    ].map(csvSafeCell).join(","));
    return [header].concat(body).join("\r\n");
  }

  function renderVlsm() {
    const baseEl = $("vlsm-base");
    const hostsEl = $("vlsm-hosts");
    const p2pEl = $("vlsm-p2p31");
    const errEl = $("vlsm-err");
    const outEl = $("vlsm-out");
    const mdBtn = $("vlsm-copy-md");
    const csvBtn = $("vlsm-copy-csv");
    if (!baseEl || !hostsEl || !outEl) return;

    const res = calcVlsm(baseEl.value, hostsEl.value, p2pEl ? p2pEl.checked : true);
    if (res.error) {
      outEl.innerHTML = "";
      if (errEl) { errEl.textContent = res.error; errEl.hidden = false; }
      if (mdBtn) { mdBtn.disabled = true; mdBtn.dataset.copy = ""; }
      if (csvBtn) { csvBtn.disabled = true; csvBtn.dataset.copy = ""; }
      return;
    }

    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }
    const rowsHtml = res.rows.map((r) =>
      "<tr>" +
        "<td><strong>" + esc(r.label) + "</strong></td>" +
        "<td>" + r.hostsNeeded + "</td>" +
        "<td><code>" + esc(r.cidr) + "</code></td>" +
        "<td><code>" + esc(r.mask) + "</code></td>" +
        "<td><code>" + esc(r.network) + "</code></td>" +
        "<td><code>" + esc(r.range) + "</code></td>" +
        "<td><code>" + esc(r.broadcast) + "</code></td>" +
        "<td>" + r.spare + "</td>" +
      "</tr>"
    ).join("");

    outEl.innerHTML = "<div class='table-wrap'><table class='port-table'>" +
      "<thead><tr><th>Nhóm</th><th>Host</th><th>CIDR</th><th>Mask</th><th>Network</th><th>Dải khả dụng</th><th>Broadcast</th><th>Dư</th></tr></thead>" +
      "<tbody>" + rowsHtml + "</tbody></table></div>";

    if (mdBtn) { mdBtn.disabled = false; mdBtn.dataset.copy = vlsmToMarkdown(res); }
    if (csvBtn) { csvBtn.disabled = false; csvBtn.dataset.copy = vlsmToCsv(res); }
  }

  // --- Mẫu phiếu bàn giao xử lý máy (localStorage + In PDF + Xuất .md) ---
  function loadHandoverDraft() {
    try {
      const parsed = JSON.parse(localStorage.getItem(HANDOVER_KEY) || "{}");
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return {};
    }
  }

  function saveHandoverDraft(draft) {
    try { localStorage.setItem(HANDOVER_KEY, JSON.stringify(draft)); } catch (e) { /* ignore */ }
  }

  function readHandoverForm() {
    return {
      title: ($("ho-title") && $("ho-title").value || "").trim().slice(0, 120) || "Phiếu bàn giao xử lý máy",
      device: ($("ho-device") && $("ho-device").value || "").trim().slice(0, 120),
      symptom: ($("ho-symptom") && $("ho-symptom").value || "").trim().slice(0, 500),
      action: ($("ho-action") && $("ho-action").value || "").trim().slice(0, 2000),
      result: ($("ho-result") && $("ho-result").value || "").trim().slice(0, 120) || "Hoạt động ổn định",
      tech: ($("ho-tech") && $("ho-tech").value || "").trim().slice(0, 80)
    };
  }

  function fillHandoverForm(d) {
    const data = d || {};
    if ($("ho-title")) $("ho-title").value = data.title || "Phiếu bàn giao xử lý máy";
    if ($("ho-device")) $("ho-device").value = data.device || "";
    if ($("ho-symptom")) $("ho-symptom").value = data.symptom || "";
    if ($("ho-action")) $("ho-action").value = data.action || "";
    if ($("ho-result")) $("ho-result").value = data.result || "Hoạt động ổn định";
    if ($("ho-tech")) $("ho-tech").value = data.tech || "";
  }

  function buildHandoverMarkdown(d) {
    const data = d || readHandoverForm();
    const now = new Date().toLocaleString("vi-VN", { hour12: false });
    return [
      "# " + (data.title || "Phiếu bàn giao xử lý máy"),
      "",
      "- **Thời gian bàn giao:** " + now,
      "- **Dòng máy / Serial:** " + (data.device || "—"),
      "- **Trạng thái / Kết quả:** " + (data.result || "—"),
      "- **Người kiểm tra:** " + (data.tech || "—"),
      "",
      "## Mô tả lỗi",
      data.symptom || "—",
      "",
      "## Cách đã xử lý & Kiểm tra",
      data.action || "—"
    ].join("\n") + "\n";
  }

  function renderHandoverPreview() {
    const preview = $("ho-preview");
    if (!preview) return;
    const d = readHandoverForm();
    saveHandoverDraft(d);

    while (preview.firstChild) preview.removeChild(preview.firstChild);

    const h = document.createElement("h4");
    h.className = "ho-doc-title";
    h.textContent = d.title;

    const meta = document.createElement("div");
    meta.className = "ho-doc-meta";
    meta.textContent = "Ngày: " + new Date().toLocaleString("vi-VN", { hour12: false }) +
      " | Thiết bị: " + (d.device || "—") +
      " | Kết quả: " + (d.result || "—") +
      " | Người kiểm tra: " + (d.tech || "—");

    const sec1 = document.createElement("div");
    sec1.className = "ho-doc-sec";
    const s1Title = document.createElement("strong");
    s1Title.textContent = "Mô tả lỗi:";
    const s1Body = document.createElement("p");
    s1Body.textContent = d.symptom || "—";
    sec1.appendChild(s1Title);
    sec1.appendChild(s1Body);

    const sec2 = document.createElement("div");
    sec2.className = "ho-doc-sec";
    const s2Title = document.createElement("strong");
    s2Title.textContent = "Cách đã xử lý & Checklist:";
    const s2Body = document.createElement("p");
    s2Body.className = "ho-pre";
    s2Body.textContent = d.action || "—";
    sec2.appendChild(s2Title);
    sec2.appendChild(s2Body);

    preview.appendChild(h);
    preview.appendChild(meta);
    preview.appendChild(sec1);
    preview.appendChild(sec2);
  }

  function pullExistingDataToHandover() {
    const parts = [];
    try {
      const checks = JSON.parse(localStorage.getItem(CHECK_KEY) || "{}");
      const checkedIds = Object.keys(checks).filter((k) => checks[k] && /^(boot-|tib-|hw-)/.test(k));
      if (checkedIds.length) {
        const labels = [];
        checkedIds.forEach((id) => {
          const box = document.querySelector("input[data-check='" + id + "']");
          const span = box && box.closest("li") && box.closest("li").querySelector("span");
          labels.push(span ? span.textContent.trim() : id);
        });
        parts.push("Checklist đã hoàn thành (Tab 1-3):\n- " + labels.join("\n- "));
      }
    } catch (e) { /* ignore */ }

    const logs = loadLogs();
    if (logs.length) {
      const logLines = logs.slice(0, 5).map((l) =>
        (l.host || "Máy") + " [" + (l.status || "") + "]: " + (l.action || l.symptom || "—")
      );
      parts.push("Nhật ký cứu hộ gần đây:\n- " + logLines.join("\n- "));
    }

    if (!parts.length) {
      if (window.TNhanApp) window.TNhanApp.toast("Chưa có checklist Tab 1–3 hoặc nhật ký nào được lưu");
      return;
    }

    const cur = ($("ho-action") && $("ho-action").value || "").trim();
    const merged = (cur ? cur + "\n\n" : "") + parts.join("\n\n");
    if ($("ho-action")) $("ho-action").value = merged.slice(0, 2000);
    renderHandoverPreview();
    if (window.TNhanApp) window.TNhanApp.toast("Đã kéo dữ liệu từ checklist & nhật ký");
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

    // VLSM
    ["vlsm-base", "vlsm-hosts", "vlsm-p2p31"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", renderVlsm);
      el.addEventListener("change", renderVlsm);
    });
    renderVlsm();

    // Phiếu bàn giao
    const draft = loadHandoverDraft();
    if (Object.keys(draft).length) fillHandoverForm(draft);
    ["ho-title", "ho-device", "ho-symptom", "ho-action", "ho-result", "ho-tech"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", renderHandoverPreview);
      el.addEventListener("change", renderHandoverPreview);
    });
    if ($("ho-pull")) $("ho-pull").addEventListener("click", pullExistingDataToHandover);
    if ($("ho-clear")) {
      $("ho-clear").addEventListener("click", () => {
        try { localStorage.removeItem(HANDOVER_KEY); } catch (e) { /* ignore */ }
        fillHandoverForm({});
        renderHandoverPreview();
        if (window.TNhanApp) window.TNhanApp.toast("Đã xóa nháp phiếu bàn giao");
      });
    }
    if ($("ho-export-md")) {
      $("ho-export-md").addEventListener("click", () => {
        downloadBlob(buildHandoverMarkdown(), "tnhan-phieu-ban-giao.md", "text/markdown;charset=utf-8");
        if (window.TNhanApp) window.TNhanApp.toast("Đã xuất phiếu bàn giao (.md)");
      });
    }
    if ($("ho-print")) {
      $("ho-print").addEventListener("click", () => {
        document.body.classList.add("print-handover");
        const cleanup = () => document.body.classList.remove("print-handover");
        window.addEventListener("afterprint", cleanup, { once: true });
        window.print();
        setTimeout(cleanup, 1500);
      });
    }
    renderHandoverPreview();
  }

  bindEvents();

  window.TNhanNet = {
    calcSubnet: calcSubnet,
    calcVlsm: calcVlsm,
    vlsmToMarkdown: vlsmToMarkdown,
    vlsmToCsv: vlsmToCsv,
    csvSafeCell: csvSafeCell,
    buildHandoverMarkdown: buildHandoverMarkdown,
    fillHandoverForm: fillHandoverForm,
    renderHandoverPreview: renderHandoverPreview,
    buildMarkdown: buildMarkdown,
    buildText: buildText,
    renderLogs: renderLogs
  };
})();
