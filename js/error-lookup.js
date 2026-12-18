(function () {
  const GROUP_LABELS = {
    bsod: "BSOD",
    winupdate: "Windows Update",
    beep: "Bíp BIOS"
  };

  let cachedCodes = null;
  let loadPromise = null;
  let currentFilter = "all";

  function $(id) { return document.getElementById(id); }

  function normText(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/đ/g, "d");
  }

  function expandHexAliases(code) {
    const raw = String(code || "").trim().toLowerCase();
    const m = raw.match(/^0x0*([0-9a-f]+)$/);
    if (!m) return "";
    const shortHex = m[1];
    return " 0x" + shortHex + " " + shortHex;
  }

  function buildSearchText(item) {
    const parts = [
      item.code || "",
      expandHexAliases(item.code),
      item.name || "",
      item.vendor || "",
      item.summary || "",
      GROUP_LABELS[item.group] || item.group || "",
      Array.isArray(item.causes) ? item.causes.join(" ") : "",
      Array.isArray(item.steps) ? item.steps.join(" ") : "",
      Array.isArray(item.keywords) ? item.keywords.join(" ") : ""
    ];
    return normText(parts.join(" "));
  }

  function sanitizeCodes(raw) {
    if (!Array.isArray(raw)) return [];
    const seen = new Set();
    return raw.filter((item) => {
      if (!item || typeof item !== "object") return false;
      if (typeof item.id !== "string" || !item.id.trim() || seen.has(item.id)) return false;
      if (!GROUP_LABELS[item.group]) return false;
      if (typeof item.code !== "string" || typeof item.name !== "string" || typeof item.summary !== "string") return false;
      seen.add(item.id);
      return true;
    }).map((item) => ({
      id: item.id.trim(),
      group: item.group,
      vendor: typeof item.vendor === "string" ? item.vendor : "",
      code: item.code,
      name: item.name,
      summary: item.summary,
      causes: Array.isArray(item.causes) ? item.causes.map(String) : [],
      steps: Array.isArray(item.steps) ? item.steps.map(String) : [],
      keywords: Array.isArray(item.keywords) ? item.keywords.map(String) : []
    }));
  }

  function loadCodes() {
    if (cachedCodes) return Promise.resolve(cachedCodes);
    if (loadPromise) return loadPromise;

    loadPromise = fetch("./data/error-codes.json")
      .then((res) => {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then((data) => {
        cachedCodes = sanitizeCodes(data);
        return cachedCodes;
      })
      .catch(() => {
        cachedCodes = null;
        loadPromise = null;
        const st = $("err-lookup-status");
        if (st) {
          st.textContent = "Chưa tải được dữ liệu mã lỗi offline. Thử mở lại khi có mạng một lần để Service Worker lưu bộ nhớ đệm.";
          st.className = "status";
        }
        return [];
      });

    return loadPromise;
  }

  function getCodes() {
    return cachedCodes || [];
  }

  function copyWithFallback(text, btn) {
    if (window.TNhanApp && typeof window.TNhanApp.copyText === "function") {
      window.TNhanApp.copyText(text, btn);
      return;
    }
    if (btn) {
      const orig = btn.textContent;
      btn.textContent = "Đã copy ✓";
      setTimeout(() => { btn.textContent = orig; }, 1500);
    }
  }

  function formatStepsText(item) {
    const header = item.code + " — " + item.name + (item.vendor ? " (" + item.vendor + ")" : "");
    const steps = item.steps.map((s, i) => (i + 1) + ". " + s).join("\n");
    return header + "\n" + item.summary + (steps ? "\nCách xử lý:\n" + steps : "");
  }

  function createErrCard(item) {
    const card = document.createElement("article");
    card.className = "err-card";
    card.dataset.errId = item.id;
    card.dataset.errGroup = item.group;

    const head = document.createElement("div");
    head.className = "err-head";

    const titleWrap = document.createElement("div");
    const codeEl = document.createElement("code");
    codeEl.className = "err-code";
    codeEl.textContent = item.code;

    const nameEl = document.createElement("strong");
    nameEl.className = "err-name";
    nameEl.textContent = " " + item.name;

    titleWrap.appendChild(codeEl);
    titleWrap.appendChild(nameEl);

    const badges = document.createElement("div");
    badges.className = "err-badges";

    if (item.vendor) {
      const vBadge = document.createElement("span");
      vBadge.className = "badge";
      vBadge.textContent = item.vendor;
      badges.appendChild(vBadge);
    }
    const gBadge = document.createElement("span");
    gBadge.className = "badge err-g-" + item.group;
    gBadge.textContent = GROUP_LABELS[item.group] || item.group;
    badges.appendChild(gBadge);

    head.appendChild(titleWrap);
    head.appendChild(badges);

    const sumEl = document.createElement("p");
    sumEl.className = "sub err-summary";
    sumEl.textContent = item.summary;

    card.appendChild(head);
    card.appendChild(sumEl);

    if (item.causes.length) {
      const cTitle = document.createElement("div");
      cTitle.className = "err-sec-title";
      cTitle.textContent = "Nguyên nhân hay gặp:";
      const ul = document.createElement("ul");
      ul.className = "err-list";
      item.causes.forEach((c) => {
        const li = document.createElement("li");
        li.textContent = c;
        ul.appendChild(li);
      });
      card.appendChild(cTitle);
      card.appendChild(ul);
    }

    if (item.steps.length) {
      const sTitle = document.createElement("div");
      sTitle.className = "err-sec-title";
      sTitle.textContent = "Hướng xử lý:";
      const ol = document.createElement("ol");
      ol.className = "err-list";
      item.steps.forEach((s) => {
        const li = document.createElement("li");
        li.textContent = s;
        ol.appendChild(li);
      });
      card.appendChild(sTitle);
      card.appendChild(ol);
    }

    const actions = document.createElement("div");
    actions.className = "btn-row";
    actions.style.marginTop = "8px";

    const copyCodeBtn = document.createElement("button");
    copyCodeBtn.type = "button";
    copyCodeBtn.className = "btn-ghost err-copy-btn";
    copyCodeBtn.textContent = "Copy mã";
    copyCodeBtn.addEventListener("click", () => {
      copyWithFallback(item.code + " — " + item.name, copyCodeBtn);
    });

    const copyStepsBtn = document.createElement("button");
    copyStepsBtn.type = "button";
    copyStepsBtn.className = "btn-ghost err-copy-btn";
    copyStepsBtn.textContent = "Copy bước xử lý";
    copyStepsBtn.addEventListener("click", () => {
      copyWithFallback(formatStepsText(item), copyStepsBtn);
    });

    actions.appendChild(copyCodeBtn);
    actions.appendChild(copyStepsBtn);
    card.appendChild(actions);

    return card;
  }

  function render(filterOverride, queryOverride) {
    const mount = $("err-lookup-list");
    const status = $("err-lookup-status");
    if (!mount) return;

    const list = getCodes();
    const filter = filterOverride != null ? filterOverride : currentFilter;
    const rawQ = queryOverride != null ? queryOverride : (($("err-lookup-search") && $("err-lookup-search").value) || "");
    const qNorm = normText(rawQ.trim());
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];

    const filtered = list.filter((item) => {
      if (filter !== "all" && item.group !== filter) return false;
      if (!tokens.length) return true;
      const hay = buildSearchText(item);
      return tokens.every((t) => hay.indexOf(t) !== -1);
    });

    while (mount.firstChild) mount.removeChild(mount.firstChild);

    if (!list.length) {
      return;
    }

    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "status";
      empty.textContent = "Không có mã lỗi nào khớp bộ lọc/từ khóa.";
      mount.appendChild(empty);
    } else {
      filtered.forEach((item) => mount.appendChild(createErrCard(item)));
    }

    if (status) {
      status.textContent = "Đang hiện " + filtered.length + " / " + list.length + " mã lỗi (chạy offline).";
      status.className = "status";
    }

    document.querySelectorAll("[data-err-filter]").forEach((btn) => {
      btn.setAttribute("aria-pressed", btn.dataset.errFilter === filter ? "true" : "false");
    });
  }

  function focusError(errId) {
    const details = $("err-lookup-details");
    if (details) details.open = true;

    currentFilter = "all";
    const searchEl = $("err-lookup-search");
    if (searchEl) searchEl.value = "";

    loadCodes().then(() => {
      render("all", "");
      const mount = $("err-lookup-list");
      if (!mount) return;
      const cards = mount.querySelectorAll("[data-err-id]");
      for (let i = 0; i < cards.length; i += 1) {
        if (cards[i].dataset.errId === errId) {
          try { cards[i].scrollIntoView({ behavior: "smooth", block: "center" }); } catch (e) { /* ignore */ }
          cards[i].classList.remove("search-hit");
          void cards[i].offsetWidth;
          cards[i].classList.add("search-hit");
          setTimeout(() => cards[i].classList.remove("search-hit"), 1800);
          break;
        }
      }
    });
  }

  function bindEvents() {
    const searchEl = $("err-lookup-search");
    if (searchEl) {
      searchEl.addEventListener("input", () => render());
    }

    document.querySelectorAll("[data-err-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        currentFilter = btn.dataset.errFilter || "all";
        render();
      });
    });

    const details = $("err-lookup-details");
    if (details) {
      details.addEventListener("toggle", () => {
        if (details.open) loadCodes().then(() => render());
      });
    }
  }

  bindEvents();
  loadCodes().then(() => render());

  window.TNhanErrors = {
    loadCodes: loadCodes,
    getCodes: getCodes,
    sanitizeCodes: sanitizeCodes,
    render: render,
    focusError: focusError,
    buildSearchText: buildSearchText,
    normText: normText
  };
})();
