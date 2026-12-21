(function () {
  let activeIndex = 0;
  let lastMatches = [];

  function $(id) { return document.getElementById(id); }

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

  function tabLabelMap() {
    const map = Object.create(null);
    document.querySelectorAll(".tab[data-tab]").forEach((btn) => {
      map[btn.dataset.tab] = btn.textContent.trim();
    });
    return map;
  }

  function buildIndex() {
    const labels = tabLabelMap();
    const items = [];

    // 1. Tiêu đề card, lệnh & checklist trên mọi tab
    document.querySelectorAll(".panel[id^='panel-']").forEach((panel) => {
      const tabId = panel.id.replace("panel-", "");
      const tabName = labels[tabId] || tabId;

      panel.querySelectorAll("article.card").forEach((card) => {
        const h3 = card.querySelector("h3");
        const sub = card.querySelector(".sub");
        if (h3) {
          const title = h3.textContent.trim();
          const desc = sub ? sub.textContent.trim() : "";
          items.push({
            kind: "Mục",
            tabId: tabId,
            tabName: tabName,
            title: title,
            snippet: desc.slice(0, 110),
            searchText: normText(title + " " + desc + " " + tabName),
            targetEl: card,
            copy: ""
          });
        }

        card.querySelectorAll(".cmd").forEach((cmdBox) => {
          const titleEl = cmdBox.querySelector("header b");
          const preEl = cmdBox.querySelector("pre");
          const copyBtn = cmdBox.querySelector("[data-copy]");
          const title = titleEl ? titleEl.textContent.trim() : "Lệnh";
          const code = (copyBtn && copyBtn.dataset.copy) || (preEl ? preEl.textContent.trim() : "");
          if (!code) return;
          items.push({
            kind: "Lệnh",
            tabId: tabId,
            tabName: tabName,
            title: title,
            snippet: code.replace(/\s+/g, " ").slice(0, 100),
            searchText: normText(title + " " + code + " " + tabName),
            targetEl: cmdBox,
            copy: code
          });
        });

        card.querySelectorAll(".check-list li").forEach((li) => {
          const txt = li.textContent.trim();
          if (!txt) return;
          items.push({
            kind: "Checklist",
            tabId: tabId,
            tabName: tabName,
            title: txt.slice(0, 90),
            snippet: h3 ? h3.textContent.trim() : "",
            searchText: normText(txt + " " + (h3 ? h3.textContent : "")),
            targetEl: li,
            copy: ""
          });
        });
      });
    });

    // 2. Danh sách app ở Tab 6
    if (window.TNhanApps && Array.isArray(window.TNhanApps.apps)) {
      window.TNhanApps.apps.forEach((app) => {
        const wingetCmd = app.winget ? ("winget install --id " + app.winget + " -e") : "";
        items.push({
          kind: "App",
          tabId: "apps",
          tabName: labels.apps || "6 · Kho App (GitHub)",
          title: app.name,
          snippet: app.desc.slice(0, 110),
          searchText: normText(app.name + " " + app.desc + " " + app.note + " " + (app.winget || "")),
          appName: app.name,
          copy: wingetCmd
        });
      });
    }

    // 3. Dữ liệu Drive đang có trong cache RAM (Tab 5)
    if (window.TNhanDrive && typeof window.TNhanDrive.getItems === "function") {
      window.TNhanDrive.getItems().forEach((d) => {
        items.push({
          kind: d.isFolder ? "Thư mục Drive" : "File Drive",
          tabId: "drive",
          tabName: labels.drive || "5 · Drive 5TB",
          title: d.name,
          snippet: d.folderName + (d.isFolder ? "" : " · " + d.size),
          searchText: normText(d.name + " " + d.folderName + " " + (d.md5Checksum || "")),
          driveQuery: d.name,
          copy: d.rcloneCmd || ""
        });
      });
    }

    // 4. Lịch Lễ VN & Công giáo (Tab 8)
    if (window.TNhanHolidays && typeof window.TNhanHolidays.getSearchableHolidays === "function") {
      window.TNhanHolidays.getSearchableHolidays().forEach((h) => {
        items.push({
          kind: "Lịch lễ",
          tabId: "holidays",
          tabName: labels.holidays || "8 · Lịch Lễ",
          title: h.name,
          snippet: h.dateText + " · " + h.badge,
          searchText: normText(h.name + " " + h.dateText + " " + h.badge + " " + (h.note || "") + " noel"),
          holidayKey: h.key,
          copy: ""
        });
      });
    }

    // 5. Kho tra cứu mã lỗi BSOD / Windows Update / Bíp BIOS (Tab 3)
    if (window.TNhanErrors && typeof window.TNhanErrors.getCodes === "function") {
      window.TNhanErrors.getCodes().forEach((err) => {
        items.push({
          kind: "Mã lỗi",
          tabId: "hw",
          tabName: labels.hw || "3 · Phần cứng",
          title: err.code + " — " + err.name,
          snippet: (err.vendor ? err.vendor + " · " : "") + err.summary.slice(0, 95),
          searchText: window.TNhanErrors.buildSearchText(err),
          errId: err.id,
          copy: err.code + " — " + err.name
        });
      });
    }

    // 5b. Mục Hướng dẫn sử dụng (mở hộp thoại hướng dẫn)
    items.push({
      kind: "Hướng dẫn",
      tabId: "",
      tabName: "Tiện ích",
      title: "Hướng dẫn sử dụng — cả 3 ứng dụng",
      snippet: "Cách dùng offline như app, nguyên tắc an toàn, chọn đúng TNhan Rescue / Office / PDF",
      searchText: normText("huong dan su dung cach dung huong dan cach su dung dung tool luu y canh bao quyen admin administrator offline cai app ung dung pwa ctrl k tim kiem nhanh sao luu ban goc chu ky so"),
      guide: true,
      copy: ""
    });

    // 6. Liên kết nhanh ngoài site: TNhan PDF Offline (chip ở thanh lối tắt)
    const pdfLink = $("link-tnhan-pdf");
    if (pdfLink) {
      const pdfDesc = "17 công cụ PDF cục bộ, không upload, dùng offline";
      const pdfKeys = "pdf gộp tách xoay nén watermark đóng dấu che thông tin metadata trộn 2 mặt cắt lề n-up trích xuất so sánh mật khẩu khóa mã hóa đặt mật khẩu gỡ mật khẩu password chia sẻ mở nhanh chu ky so metadata xmp javascript openaction kiem toan pdf tron kho a4 a3 loc trang trang trong chuan hoa kho in watermark danh so trang";
      items.push({
        kind: "Liên kết",
        tabId: "",
        tabName: "Tiện ích ngoài",
        title: "TNhan PDF Offline",
        snippet: pdfDesc,
        searchText: normText("TNhan PDF Offline " + pdfDesc + " " + pdfKeys),
        url: pdfLink.href,
        copy: ""
      });
    }

    const officeLink = $("link-tnhan-office");
    if (officeLink) {
      const officeDesc = "11 công cụ Office cục bộ, không upload, dùng offline";
      const officeKeys = "office word excel powerpoint xlsx xlsm docx docm pptx pptm go khoa khoa sua protect sheet workbook restrict editing read only modifyverifier sheet an sieu an veryhidden hidden hang loat zip mat khau password giai ma khoi phuc hash soi dung luong inspector trich xuat anh media xoa metadata docprops nen anh chuyen ma vni tcvn3 unicode font loi offline cuc bo chia se mo nhanh don phinh dong trong calcchain in an a4 fit trang sua loi repair cap cuu zip go macro xoa macro xlsm external link mark as final track changes comments speaker notes font nhung so sanh diff gop excel merge xuat csv json bom khu trung style styles.xml qua nhieu dinh dang hien hang cot an unhide bo loc ket loi cong thuc #ref #div/0 chu ky so watermark hyperlink lien ket ngoai tach sheet split excel trich chu markdown md txt unicode nfd nfc ky tu an nbsp zero width doi font vni-times tcvn3 conditional formatting data validation chot gia tri freeze values cuu csv loi font pii an danh cccd cmnd mst ip noi bo dong dau watermark slide an layout thua hang loat batch thay the hang loat kiem toan audit kiem dinh xml preflight unc duong dan mang rels hyperlink url trich binh luan comments track changes lich su sua xoa sheet an xoa dong an bao cao html in pdf json sang excel excel sang json power query ket noi ngoai workbook ngoai trich anh media zip tach docx heading ngat trang";
      items.push({
        kind: "Liên kết",
        tabId: "",
        tabName: "Tiện ích ngoài",
        title: "TNhan Office",
        snippet: officeDesc,
        searchText: normText("TNhan Office " + officeDesc + " " + officeKeys),
        url: officeLink.href,
        copy: ""
      });
    }

    return items;
  }

  function filterItems(query, index) {
    const q = normText(String(query || "").trim());
    if (!q) return index.slice(0, 14);
    const tokens = q.split(/\s+/).filter(Boolean);
    const matches = index.filter((item) => tokens.every((t) => item.searchText.indexOf(t) !== -1));
    const exactPhrase = matches.filter((item) => item.searchText.indexOf(q) !== -1);
    const otherMatches = matches.filter((item) => item.searchText.indexOf(q) === -1);
    return exactPhrase.concat(otherMatches).slice(0, 24);
  }

  function highlightEl(el) {
    if (!el) return;
    try { el.scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { /* ignore */ }
    el.classList.remove("search-hit");
    void el.offsetWidth;
    el.classList.add("search-hit");
    setTimeout(() => el.classList.remove("search-hit"), 1800);
  }

  function jumpToItem(item) {
    if (!item) return;
    if (item.guide) {
      closeModal();
      if (window.TNhanGuide && window.TNhanGuide.open) window.TNhanGuide.open();
      return;
    }
    if (item.url) {
      closeModal();
      const a = document.createElement("a");
      a.href = item.url;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.click();
      return;
    }
    closeModal();
    if (window.TNhanApp && window.TNhanApp.switchTab) {
      window.TNhanApp.switchTab(item.tabId);
    }
    if (item.tabId === "apps" && item.appName) {
      if (window.TNhanApps && window.TNhanApps.render) window.TNhanApps.render("all");
      const card = document.querySelector(".app-card[data-app-name='" + CSS.escape(item.appName) + "']");
      highlightEl(card);
      return;
    }
    if (item.tabId === "drive" && item.driveQuery) {
      const searchEl = $("drive-search");
      if (searchEl) {
        searchEl.value = item.driveQuery;
        if (window.TNhanDrive && window.TNhanDrive.render) window.TNhanDrive.render();
      }
      highlightEl($("drive-list"));
      return;
    }
    if (item.tabId === "holidays" && item.holidayKey) {
      if (window.TNhanHolidays && window.TNhanHolidays.focusDate) {
        window.TNhanHolidays.focusDate(item.holidayKey);
      }
      highlightEl($("holiday-mount"));
      return;
    }
    if (item.tabId === "hw" && item.errId) {
      if (window.TNhanErrors && window.TNhanErrors.focusError) {
        window.TNhanErrors.focusError(item.errId);
      }
      return;
    }
    if (item.targetEl) {
      highlightEl(item.targetEl);
    }
  }

  function renderResults() {
    const input = $("search-input");
    const mount = $("search-results");
    if (!input || !mount) return;
    const index = buildIndex();
    lastMatches = filterItems(input.value, index);
    if (activeIndex >= lastMatches.length) activeIndex = 0;

    if (!lastMatches.length) {
      mount.innerHTML = "<p class='status' style='padding:10px'>Không tìm thấy kết quả phù hợp.</p>";
      return;
    }

    mount.innerHTML = lastMatches.map((item, idx) => {
      const activeCls = idx === activeIndex ? " active" : "";
      const copyBtn = item.copy
        ? "<button type='button' class='btn-ghost search-copy-btn' data-search-copy='" + idx + "'>Copy</button>"
        : "";
      return "<div class='search-row" + activeCls + "' role='option' aria-selected='" + (idx === activeIndex ? "true" : "false") + "' data-search-idx='" + idx + "'>" +
        "<div class='search-main'>" +
          "<div class='search-title'><span class='badge'>" + esc(item.kind) + "</span> " + esc(item.title) + "</div>" +
          "<div class='meta'>" + esc(item.tabName) + (item.snippet ? " · " + esc(item.snippet) : "") + "</div>" +
        "</div>" +
        copyBtn +
      "</div>";
    }).join("");
  }

  function openModal() {
    const modal = $("search-modal");
    const input = $("search-input");
    if (!modal || !input) return;
    modal.hidden = false;
    activeIndex = 0;
    renderResults();
    if (window.TNhanErrors && typeof window.TNhanErrors.loadCodes === "function") {
      window.TNhanErrors.loadCodes().then(() => {
        if (!modal.hidden) renderResults();
      });
    }
    input.focus();
    input.select();
  }

  function closeModal() {
    const modal = $("search-modal");
    if (modal) modal.hidden = true;
  }

  function bindEvents() {
    const openBtn = $("open-search");
    if (openBtn) openBtn.addEventListener("click", openModal);

    const closeBtn = $("search-close");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    const modal = $("search-modal");
    if (modal) {
      modal.addEventListener("click", (ev) => {
        if (ev.target === modal) closeModal();
      });
    }

    const input = $("search-input");
    if (input) {
      input.addEventListener("input", () => {
        activeIndex = 0;
        renderResults();
      });
      input.addEventListener("keydown", (ev) => {
        if (ev.key === "Escape") {
          ev.preventDefault();
          closeModal();
        } else if (ev.key === "ArrowDown") {
          ev.preventDefault();
          if (lastMatches.length) {
            activeIndex = (activeIndex + 1) % lastMatches.length;
            renderResults();
          }
        } else if (ev.key === "ArrowUp") {
          ev.preventDefault();
          if (lastMatches.length) {
            activeIndex = (activeIndex - 1 + lastMatches.length) % lastMatches.length;
            renderResults();
          }
        } else if (ev.key === "Enter") {
          ev.preventDefault();
          if (lastMatches[activeIndex]) jumpToItem(lastMatches[activeIndex]);
        }
      });
    }

    const results = $("search-results");
    if (results) {
      results.addEventListener("click", (ev) => {
        const copyBtn = ev.target.closest("[data-search-copy]");
        if (copyBtn) {
          ev.stopPropagation();
          const item = lastMatches[Number(copyBtn.dataset.searchCopy)];
          if (item && item.copy && window.TNhanApp && window.TNhanApp.copyText) {
            window.TNhanApp.copyText(item.copy, copyBtn);
          }
          return;
        }
        const row = ev.target.closest("[data-search-idx]");
        if (row) {
          jumpToItem(lastMatches[Number(row.dataset.searchIdx)]);
        }
      });
    }

    document.addEventListener("keydown", (ev) => {
      if ((ev.ctrlKey || ev.metaKey) && String(ev.key).toLowerCase() === "k") {
        ev.preventDefault();
        const m = $("search-modal");
        if (m && !m.hidden) closeModal();
        else openModal();
      } else if (ev.key === "Escape") {
        const m = $("search-modal");
        if (m && !m.hidden) closeModal();
      }
    });
  }

  bindEvents();

  window.TNhanSearch = {
    open: openModal,
    close: closeModal,
    normText: normText,
    filterItems: filterItems,
    buildIndex: buildIndex
  };
})();
