(function () {
  const ENDPOINT = "https://tnhan-rescue-stats.trannhantre349.workers.dev/stats";
  const SID_KEY = "tnhan-stats-sid";
  const HIT_DAY_KEY = "tnhan-stats-hit-day";
  const INTERVAL_MS = 60000;

  let timerId = null;
  let lastData = null;

  function $(id) { return document.getElementById(id); }

  function vnTodayStr() {
    const now = new Date();
    const vn = new Date(now.getTime() + 7 * 3600 * 1000);
    return vn.toISOString().slice(0, 10);
  }

  function randomSid() {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-";
    const len = 18;
    const arr = new Uint8Array(len);
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(arr);
    } else {
      for (let i = 0; i < len; i += 1) arr[i] = Math.floor(Math.random() * 256);
    }
    let out = "";
    for (let i = 0; i < len; i += 1) out += chars[arr[i] % chars.length];
    return out;
  }

  function getSid() {
    try {
      let sid = sessionStorage.getItem(SID_KEY) || "";
      if (!/^[a-zA-Z0-9_-]{8,64}$/.test(sid)) {
        sid = randomSid();
        sessionStorage.setItem(SID_KEY, sid);
      }
      return sid;
    } catch (e) {
      return randomSid();
    }
  }

  function shouldSendHit(today) {
    try {
      return sessionStorage.getItem(HIT_DAY_KEY) !== today;
    } catch (e) {
      return false;
    }
  }

  function markHitSent(today) {
    try { sessionStorage.setItem(HIT_DAY_KEY, today); } catch (e) { /* ignore */ }
  }

  function fmtNum(v) {
    const n = Number(v);
    return Number.isFinite(n) && n >= 0 ? n.toLocaleString("vi-VN") : "—";
  }

  function sanitizeWeek(week) {
    if (!Array.isArray(week)) return [];
    return week
      .filter((item) => item && typeof item === "object" &&
        typeof item.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(item.day) &&
        Number.isInteger(item.visits) && Number.isFinite(item.visits) && item.visits >= 0)
      .slice(-7);
  }

  function renderWeekChart(week, todayDay) {
    const wrap = $("stats-week-wrap");
    const barsEl = $("stats-week-bars");
    if (!wrap || !barsEl) return;

    while (barsEl.firstChild) barsEl.removeChild(barsEl.firstChild);

    const list = sanitizeWeek(week);
    if (!list.length) {
      wrap.hidden = true;
      return;
    }

    let maxVisits = 1;
    list.forEach((d) => {
      if (d.visits > maxVisits) maxVisits = d.visits;
    });

    list.forEach((d) => {
      const ddmm = d.day.slice(8, 10) + "/" + d.day.slice(5, 7);
      const fullDate = ddmm + "/" + d.day.slice(0, 4);

      const col = document.createElement("div");
      col.className = "stats-bar-col" + (d.day === todayDay ? " is-today" : "");
      col.setAttribute("role", "listitem");
      col.title = fullDate + ": " + fmtNum(d.visits) + " lượt";

      const val = document.createElement("span");
      val.className = "stats-bar-val";
      val.textContent = fmtNum(d.visits);

      const track = document.createElement("div");
      track.className = "stats-bar-track";

      const fill = document.createElement("div");
      fill.className = "stats-bar-fill" + (d.visits === 0 ? " is-zero" : "");
      const pct = d.visits === 0 ? 6 : Math.max(12, Math.round((d.visits / maxVisits) * 100));
      fill.style.height = pct + "%";

      const dayLbl = document.createElement("span");
      dayLbl.className = "stats-bar-day";
      dayLbl.textContent = ddmm;

      track.appendChild(fill);
      col.appendChild(val);
      col.appendChild(track);
      col.appendChild(dayLbl);
      barsEl.appendChild(col);
    });

    wrap.hidden = false;
  }

  function renderStats(data) {
    const onEl = $("stats-online-num");
    const todayInline = $("stats-today-inline");
    const popOn = $("stats-pop-online");
    const popToday = $("stats-pop-today");
    const popTotal = $("stats-pop-total");
    const popDay = $("stats-pop-day");
    const weekWrap = $("stats-week-wrap");

    if (!data) {
      if (onEl && !lastData) onEl.textContent = "—";
      if (todayInline && !lastData) todayInline.textContent = "Hôm nay: —";
      if (popOn && !lastData) popOn.textContent = "—";
      if (popToday && !lastData) popToday.textContent = "—";
      if (popTotal && !lastData) popTotal.textContent = "—";
      if (popDay && !lastData) popDay.textContent = "—";
      if (weekWrap && !lastData) weekWrap.hidden = true;
      return;
    }

    lastData = data;
    const dayStr = String(data.day || vnTodayStr());
    if (onEl) onEl.textContent = fmtNum(data.online);
    if (todayInline) todayInline.textContent = "Hôm nay: " + fmtNum(data.today);
    if (popOn) popOn.textContent = fmtNum(data.online);
    if (popToday) popToday.textContent = fmtNum(data.today);
    if (popTotal) popTotal.textContent = fmtNum(data.total);
    if (popDay) popDay.textContent = dayStr;
    renderWeekChart(data.week, dayStr);
  }

  async function pingStats() {
    if (!navigator.onLine || document.visibilityState !== "visible") return;
    const today = vnTodayStr();
    const hit = shouldSendHit(today);
    const sid = getSid();

    try {
      const res = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sid: sid, hit: hit }),
        cache: "no-store",
        mode: "cors"
      });
      if (!res.ok) return;
      const body = await res.json();
      if (!body || typeof body !== "object") return;
      if (hit) markHitSent(today);
      renderStats({
        online: body.online,
        today: body.today,
        total: body.total,
        day: typeof body.day === "string" ? body.day : today,
        week: body.week
      });
    } catch (e) {
      // Im lặng khi offline, CORS (localhost) hoặc bị chặn quảng cáo
      renderStats(lastData);
    }
  }

  function startHeartbeat() {
    if (timerId) return;
    timerId = setInterval(pingStats, INTERVAL_MS);
  }

  function stopHeartbeat() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function bindPopover() {
    const btn = $("stats-pill");
    const pop = $("stats-popover");
    if (!btn || !pop) return;

    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const next = pop.hidden;
      pop.hidden = !next;
      btn.setAttribute("aria-expanded", next ? "true" : "false");
    });

    document.addEventListener("click", (ev) => {
      if (!pop.hidden && !pop.contains(ev.target) && ev.target !== btn && !btn.contains(ev.target)) {
        pop.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && !pop.hidden) {
        pop.hidden = true;
        btn.setAttribute("aria-expanded", "false");
      }
    });
  }

  function init() {
    bindPopover();
    renderStats(null);
    pingStats();
    if (document.visibilityState === "visible" && navigator.onLine) startHeartbeat();

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        pingStats();
        startHeartbeat();
      } else {
        stopHeartbeat();
      }
    });
    window.addEventListener("online", () => {
      if (document.visibilityState === "visible") {
        pingStats();
        startHeartbeat();
      }
    });
    window.addEventListener("offline", stopHeartbeat);
  }

  init();

  window.TNhanStats = {
    ping: pingStats,
    vnTodayStr: vnTodayStr,
    renderStats: renderStats,
    sanitizeWeek: sanitizeWeek
  };
})();
