(function () {
  const CUSTOM_KEY = "tnhan-custom-holidays";
  const COLLAPSE_KEY = "tnhan-holiday-bar-collapsed";
  const TZ = 7; // UTC+7 (Việt Nam)
  const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

  const state = {
    year: new Date().getFullYear(),
    month: new Date().getMonth() + 1,
    filter: "all",
    view: "list",
    selectedDayKey: "",
    editingId: ""
  };

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  // =========================================================================
  // 1. Thuật toán Âm lịch Việt Nam (Hồ Ngọc Đức, chuẩn múi giờ UTC+7, 1900-2100)
  // =========================================================================
  function INT(d) { return Math.floor(d); }

  function jdFromDate(dd, mm, yy) {
    const a = INT((14 - mm) / 12);
    const y = yy + 4800 - a;
    const m = mm + 12 * a - 3;
    let jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - INT(y / 100) + INT(y / 400) - 32045;
    if (jd < 2299161) {
      jd = dd + INT((153 * m + 2) / 5) + 365 * y + INT(y / 4) - 32083;
    }
    return jd;
  }

  function jdToDate(jd) {
    let a, b, c;
    if (jd > 2299160) {
      a = jd + 32044;
      b = INT((4 * a + 3) / 146097);
      c = a - INT((b * 146097) / 4);
    } else {
      b = 0;
      c = jd + 32082;
    }
    const d = INT((4 * c + 3) / 1461);
    const e = c - INT((1461 * d) / 4);
    const m = INT((5 * e + 2) / 153);
    const day = e - INT((153 * m + 2) / 5) + 1;
    const month = m + 3 - 12 * INT(m / 10);
    const year = b * 100 + d - 4800 + INT(m / 10);
    return [day, month, year];
  }

  function getNewMoonDay(k, timeZone) {
    const T = k / 1236.85;
    const T2 = T * T;
    const T3 = T2 * T;
    const dr = Math.PI / 180;
    let Jd1 = 2415020.75933 + 29.53058868 * k + 0.0001178 * T2 - 0.000000155 * T3;
    Jd1 = Jd1 + 0.00033 * Math.sin((166.56 + 132.87 * T - 0.009173 * T2) * dr);
    const M = 359.2242 + 29.10535608 * k - 0.0000333 * T2 - 0.00000347 * T3;
    const Mpr = 306.0253 + 385.81691806 * k + 0.0107306 * T2 + 0.00001236 * T3;
    const F = 21.2964 + 390.67050646 * k - 0.0016528 * T2 - 0.00000239 * T3;
    let C1 = (0.1734 - 0.000393 * T) * Math.sin(M * dr) + 0.0021 * Math.sin(2 * dr * M);
    C1 = C1 - 0.4068 * Math.sin(Mpr * dr) + 0.0161 * Math.sin(dr * 2 * Mpr);
    C1 = C1 - 0.0004 * Math.sin(dr * 3 * Mpr);
    C1 = C1 + 0.0104 * Math.sin(dr * 2 * F) - 0.0051 * Math.sin(dr * (M + Mpr));
    C1 = C1 - 0.0074 * Math.sin(dr * (M - Mpr)) + 0.0004 * Math.sin(dr * (2 * F + M));
    C1 = C1 - 0.0004 * Math.sin(dr * (2 * F - M)) - 0.0006 * Math.sin(dr * (2 * F + Mpr));
    C1 = C1 + 0.0010 * Math.sin(dr * (2 * F - Mpr)) + 0.0005 * Math.sin(dr * (2 * Mpr + M));
    const deltat = T < -11
      ? 0.001 + 0.000839 * T + 0.0002261 * T2 - 0.00000845 * T3 - 0.000000081 * T * T3
      : -0.000278 + 0.000265 * T + 0.000262 * T2;
    const JdNew = Jd1 + C1 - deltat;
    return INT(JdNew + 0.5 + timeZone / 24);
  }

  function getSunLongitude(jdn, timeZone) {
    const T = (jdn - 2451545.5 - timeZone / 24) / 36525;
    const T2 = T * T;
    const dr = Math.PI / 180;
    const M = 357.52910 + 35999.05030 * T - 0.0001559 * T2 - 0.00000048 * T * T2;
    const L0 = 280.46645 + 36000.76983 * T + 0.0003032 * T2;
    let DL = (1.914600 - 0.004817 * T - 0.000014 * T2) * Math.sin(dr * M);
    DL = DL + (0.019993 - 0.000101 * T) * Math.sin(dr * 2 * M) + 0.000290 * Math.sin(dr * 3 * M);
    let L = (L0 + DL) * dr;
    L = L - Math.PI * 2 * INT(L / (Math.PI * 2));
    return INT((L / Math.PI) * 6);
  }

  function getLunarMonth11(yy, timeZone) {
    const off = jdFromDate(31, 12, yy) - 2415021;
    const k = INT(off / 29.530588853);
    let nm = getNewMoonDay(k, timeZone);
    const sunLong = getSunLongitude(nm, timeZone);
    if (sunLong >= 9) nm = getNewMoonDay(k - 1, timeZone);
    return nm;
  }

  function getLeapMonthOffset(a11, timeZone) {
    const k = INT((a11 - 2415021.076998695) / 29.530588853 + 0.5);
    let last = 0;
    let i = 1;
    let arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    do {
      last = arc;
      i += 1;
      arc = getSunLongitude(getNewMoonDay(k + i, timeZone), timeZone);
    } while (arc !== last && i < 14);
    return i - 1;
  }

  function convertSolar2Lunar(dd, mm, yy) {
    const dayNumber = jdFromDate(dd, mm, yy);
    const k = INT((dayNumber - 2415021.076998695) / 29.530588853);
    let monthStart = getNewMoonDay(k + 1, TZ);
    if (monthStart > dayNumber) monthStart = getNewMoonDay(k, TZ);
    let a11 = getLunarMonth11(yy, TZ);
    let b11 = a11;
    let lunarYear;
    if (a11 >= monthStart) {
      lunarYear = yy;
      a11 = getLunarMonth11(yy - 1, TZ);
    } else {
      lunarYear = yy + 1;
      b11 = getLunarMonth11(yy + 1, TZ);
    }
    const lunarDay = dayNumber - monthStart + 1;
    const diff = INT((monthStart - a11) / 29);
    let lunarLeap = 0;
    let lunarMonth = diff + 11;
    if (b11 - a11 > 365) {
      const leapMonthDiff = getLeapMonthOffset(a11, TZ);
      if (diff >= leapMonthDiff) {
        lunarMonth = diff + 10;
        if (diff === leapMonthDiff) lunarLeap = 1;
      }
    }
    if (lunarMonth > 12) lunarMonth -= 12;
    if (lunarMonth >= 11 && diff < 4) lunarYear -= 1;
    return [lunarDay, lunarMonth, lunarYear, lunarLeap];
  }

  function convertLunar2Solar(lunarDay, lunarMonth, lunarYear, lunarLeap) {
    let a11, b11;
    if (lunarMonth < 11) {
      a11 = getLunarMonth11(lunarYear - 1, TZ);
      b11 = getLunarMonth11(lunarYear, TZ);
    } else {
      a11 = getLunarMonth11(lunarYear, TZ);
      b11 = getLunarMonth11(lunarYear + 1, TZ);
    }
    const k = INT(0.5 + (a11 - 2415021.076998695) / 29.530588853);
    let off = lunarMonth - 11;
    if (off < 0) off += 12;
    if (b11 - a11 > 365) {
      const leapOff = getLeapMonthOffset(a11, TZ);
      let leapMonth = leapOff - 2;
      if (leapMonth < 0) leapMonth += 12;
      if (lunarLeap !== 0 && lunarMonth !== leapMonth) return [0, 0, 0];
      if (lunarLeap !== 0 || off >= leapOff) off += 1;
    }
    const monthStart = getNewMoonDay(k + off, TZ);
    return jdToDate(monthStart + lunarDay - 1);
  }

  // =========================================================================
  // 2. Thuật toán Phục Sinh (Computus Gregorian) & tiện ích ngày
  // =========================================================================
  function getEasterSunday(year) {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31);
    const day = ((h + l - 7 * m + 114) % 31) + 1;
    return [day, month, year];
  }

  function addDaysJdn(dd, mm, yy, offset) {
    return jdToDate(jdFromDate(dd, mm, yy) + offset);
  }

  function dayOfWeek(dd, mm, yy) {
    return (jdFromDate(dd, mm, yy) + 1) % 7; // 0 = CN, 1 = T2 ... 6 = T7
  }

  function pad2(n) { return n < 10 ? "0" + n : String(n); }
  function dateKey(dd, mm, yy) { return yy + "-" + pad2(mm) + "-" + pad2(dd); }

  function vnTodayTuple() {
    const now = new Date();
    const vn = new Date(now.getTime() + TZ * 3600 * 1000);
    return [vn.getUTCDate(), vn.getUTCMonth() + 1, vn.getUTCFullYear()];
  }

  // =========================================================================
  // 3. Danh sách lễ Việt Nam, Công giáo tại VN & Ghi chú cá nhân
  // =========================================================================
  function loadCustomHolidays() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CUSTOM_KEY) || "[]");
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustomHolidays(list) {
    try { localStorage.setItem(CUSTOM_KEY, JSON.stringify(list)); } catch (e) { /* ignore */ }
  }

  function getHolidaysForYear(year) {
    const list = [];

    function pushItem(dd, mm, yy, name, group, badge, note, isOfficial, isObligation) {
      if (!dd || !mm || yy !== year) return;
      const lunar = convertSolar2Lunar(dd, mm, yy);
      list.push({
        dd: dd,
        mm: mm,
        yy: yy,
        jdn: jdFromDate(dd, mm, yy),
        key: dateKey(dd, mm, yy),
        weekday: WEEKDAYS[dayOfWeek(dd, mm, yy)],
        lunarDay: lunar[0],
        lunarMonth: lunar[1],
        lunarYear: lunar[2],
        lunarLeap: lunar[3],
        name: name,
        group: group, // "vn" | "catholic" | "custom"
        badge: badge,
        note: note || "",
        isOfficial: !!isOfficial,
        isObligation: !!isObligation
      });
    }

    // --- NHÓM 1: NGÀY LỄ VIỆT NAM ---
    // Nghỉ lễ chính thức (BLLĐ 2019)
    pushItem(1, 1, year, "Tết Dương lịch", "vn", "Nghỉ lễ chính thức", "Nghỉ hưởng lương theo BLLĐ 2019 (lịch nghỉ bù hằng năm theo thông báo cơ quan nhà nước).", true, false);
    pushItem(30, 4, year, "Ngày Giải phóng miền Nam, thống nhất đất nước", "vn", "Nghỉ lễ chính thức", "Nghỉ 1 ngày (lịch nghỉ bù/hoán đổi nếu trùng cuối tuần theo thông báo hằng năm).", true, false);
    pushItem(1, 5, year, "Ngày Quốc tế Lao động", "vn", "Nghỉ lễ chính thức", "Nghỉ 1 ngày theo BLLĐ 2019.", true, false);
    pushItem(2, 9, year, "Ngày Quốc khánh Việt Nam", "vn", "Nghỉ lễ chính thức", "Nghỉ 2 ngày (2/9 và 1 ngày liền kề trước hoặc sau theo thông báo hằng năm).", true, false);

    // Tết Nguyên Đán (từ 29/30 tháng Chạp của năm ÂL trước -> Mùng 5 ÂL năm hiện tại)
    const tet1 = convertLunar2Solar(1, 1, year, 0);
    if (tet1[2] === year) {
      const eve = addDaysJdn(tet1[0], tet1[1], tet1[2], -1);
      const eveLunar = convertSolar2Lunar(eve[0], eve[1], eve[2]);
      pushItem(eve[0], eve[1], eve[2], "Giao thừa / " + eveLunar[0] + " tháng Chạp", "vn", "Nghỉ lễ chính thức", "Ngày cuối năm Âm lịch — nghỉ Tết Nguyên Đán (lịch nghỉ chính thức hằng năm theo Chính phủ).", true, false);
      for (let d = 1; d <= 5; d += 1) {
        const s = convertLunar2Solar(d, 1, year, 0);
        pushItem(s[0], s[1], s[2], "Tết Nguyên Đán (Mùng " + d + " Tết)", "vn", "Nghỉ lễ chính thức", "Nghỉ Tết Âm lịch theo Bộ luật Lao động 2019.", true, false);
      }
    }
    const hungVuong = convertLunar2Solar(10, 3, year, 0);
    pushItem(hungVuong[0], hungVuong[1], hungVuong[2], "Giỗ Tổ Hùng Vương (10/3 ÂL)", "vn", "Nghỉ lễ chính thức", "Nghỉ 1 ngày (10/3 Âm lịch).", true, false);

    // Ngày kỷ niệm & truyền thống phổ biến
    pushItem(27, 2, year, "Ngày Thầy thuốc Việt Nam", "vn", "Kỷ niệm", "Truyền thống ngành Y tế Việt Nam.", false, false);
    pushItem(8, 3, year, "Ngày Quốc tế Phụ nữ", "vn", "Kỷ niệm", "", false, false);
    const hanThuc = convertLunar2Solar(3, 3, year, 0);
    pushItem(hanThuc[0], hanThuc[1], hanThuc[2], "Tết Hàn Thực (3/3 ÂL)", "vn", "Truyền thống", "Ngày bánh trôi, bánh chay.", false, false);
    const phatDan = convertLunar2Solar(15, 4, year, 0);
    pushItem(phatDan[0], phatDan[1], phatDan[2], "Lễ Phật Đản (15/4 ÂL)", "vn", "Truyền thống", "", false, false);
    const doanNgo = convertLunar2Solar(5, 5, year, 0);
    pushItem(doanNgo[0], doanNgo[1], doanNgo[2], "Tết Đoan Ngọ (5/5 ÂL)", "vn", "Truyền thống", "", false, false);
    pushItem(1, 6, year, "Ngày Quốc tế Thiếu nhi", "vn", "Kỷ niệm", "", false, false);
    pushItem(27, 7, year, "Ngày Thương binh - Liệt sĩ", "vn", "Kỷ niệm", "", false, false);
    const vuLan = convertLunar2Solar(15, 7, year, 0);
    pushItem(vuLan[0], vuLan[1], vuLan[2], "Lễ Vu Lan / Rằm tháng Bảy (15/7 ÂL)", "vn", "Truyền thống", "", false, false);
    pushItem(19, 8, year, "Ngày Cách mạng Tháng Tám", "vn", "Kỷ niệm", "", false, false);
    const trungThu = convertLunar2Solar(15, 8, year, 0);
    pushItem(trungThu[0], trungThu[1], trungThu[2], "Tết Trung Thu (15/8 ÂL)", "vn", "Truyền thống", "", false, false);
    pushItem(20, 10, year, "Ngày Phụ nữ Việt Nam", "vn", "Kỷ niệm", "", false, false);
    pushItem(20, 11, year, "Ngày Nhà giáo Việt Nam", "vn", "Kỷ niệm", "", false, false);
    pushItem(22, 12, year, "Ngày thành lập QĐND Việt Nam", "vn", "Kỷ niệm", "", false, false);
    const ongTao = convertLunar2Solar(23, 12, year, 0);
    if (ongTao[2] === year) {
      pushItem(ongTao[0], ongTao[1], ongTao[2], "Ông Công Ông Táo (23/12 ÂL)", "vn", "Truyền thống", "", false, false);
    } else {
      const ongTaoPrev = convertLunar2Solar(23, 12, year - 1, 0);
      if (ongTaoPrev[2] === year) {
        pushItem(ongTaoPrev[0], ongTaoPrev[1], ongTaoPrev[2], "Ông Công Ông Táo (23/12 ÂL)", "vn", "Truyền thống", "", false, false);
      }
    }

    // --- NHÓM 2: LỊCH CÔNG GIÁO TẠI VIỆT NAM (HĐGMVN) ---
    const catNote = "Tham khảo Lịch Phụng vụ phổ biến của HĐGMVN; chi tiết có thể điều chỉnh theo thông báo từng giáo phận/giáo xứ.";
    pushItem(1, 1, year, "Đức Maria Mẹ Thiên Chúa", "catholic", "Lễ trọng buộc", "Ngày đầu năm Dương lịch, cầu cho hòa bình thế giới. " + catNote, false, true);

    // Chúa Hiển Linh: dời về Chúa Nhật trong khoảng 2/1 - 8/1 tại VN
    for (let d = 2; d <= 8; d += 1) {
      if (dayOfWeek(d, 1, year) === 0) {
        pushItem(d, 1, year, "Lễ Chúa Hiển Linh (Ba Vua)", "catholic", "Lễ trọng", "Dời về Chúa Nhật (2/1–8/1) tại Việt Nam. " + catNote, false, true);
        break;
      }
    }

    pushItem(19, 3, year, "Thánh Giuse, Bạn Trăm Năm Đức Maria", "catholic", "Lễ trọng", catNote, false, false);
    pushItem(25, 3, year, "Lễ Truyền Tin", "catholic", "Lễ trọng", "Nếu trùng Tuần Thánh/Bát Nhật Phục Sinh sẽ dời theo lịch Phụng vụ giáo phận.", false, false);
    pushItem(24, 6, year, "Sinh Nhật Thánh Gioan Tẩy Giả", "catholic", "Lễ trọng", catNote, false, false);
    pushItem(29, 6, year, "Hai Thánh Phêrô và Phaolô Tông Đồ", "catholic", "Lễ trọng", catNote, false, false);
    pushItem(15, 8, year, "Đức Mẹ Hồn Xác Lên Trời", "catholic", "Lễ trọng buộc", catNote, false, true);
    pushItem(8, 9, year, "Sinh Nhật Đức Trinh Nữ Maria", "catholic", "Lễ kính", catNote, false, false);
    pushItem(14, 9, year, "Suy Tôn Thánh Giá", "catholic", "Lễ kính", catNote, false, false);
    pushItem(1, 11, year, "Lễ Các Thánh (Nam Nữ)", "catholic", "Lễ trọng buộc", catNote, false, true);
    pushItem(2, 11, year, "Cầu Cho Các Tín Hữu Đã Qua Đời", "catholic", "Lễ nhớ đặc biệt", "Lễ Các Đẳng Linh Hồn.", false, false);
    pushItem(24, 11, year, "Các Thánh Tử Đạo Việt Nam", "catholic", "Lễ trọng", "Lễ trọng kính Các Thánh Tử Đạo Việt Nam. " + catNote, false, false);
    pushItem(8, 12, year, "Đức Mẹ Vô Nhiễm Nguyên Tội", "catholic", "Lễ trọng", catNote, false, false);
    pushItem(24, 12, year, "Đêm Vọng Chúa Giáng Sinh (tối 24/12)", "catholic", "Vọng lễ trọng", "Thánh lễ Đêm Vọng Giáng Sinh tối 24/12.", false, false);
    pushItem(25, 12, year, "Đại Lễ Chúa Giáng Sinh (Noel)", "catholic", "Lễ trọng buộc", catNote, false, true);

    // Thánh Gia Thất: CN trong tuần Bát Nhật Giáng Sinh (26/12 - 31/12), hoặc 30/12 nếu 25/12 là CN
    if (dayOfWeek(25, 12, year) === 0) {
      pushItem(30, 12, year, "Lễ Thánh Gia Thất (Giêsu, Maria, Giuse)", "catholic", "Lễ kính", "25/12 là Chúa Nhật nên Lễ Thánh Gia cử hành ngày 30/12.", false, false);
    } else {
      for (let d = 26; d <= 31; d += 1) {
        if (dayOfWeek(d, 12, year) === 0) {
          pushItem(d, 12, year, "Lễ Thánh Gia Thất (Giêsu, Maria, Giuse)", "catholic", "Lễ kính", "Chúa Nhật trong tuần Bát Nhật Giáng Sinh.", false, false);
          break;
        }
      }
    }

    // Mùng 1, 2, 3 Tết Âm lịch theo Lịch Phụng vụ Việt Nam
    const m1 = convertLunar2Solar(1, 1, year, 0);
    const m2 = convertLunar2Solar(2, 1, year, 0);
    const m3 = convertLunar2Solar(3, 1, year, 0);
    pushItem(m1[0], m1[1], m1[2], "Mùng 1 Tết: Cầu Bình An Năm Mới", "catholic", "Phụng vụ VN", "Thánh lễ Minh Niên cầu bình an cho năm mới theo Lịch Phụng vụ VN.", false, false);
    pushItem(m2[0], m2[1], m2[2], "Mùng 2 Tết: Kính Nhớ Tổ Tiên & Ông Bà Cha Mẹ", "catholic", "Phụng vụ VN", "Ngày cầu nguyện và bày tỏ lòng hiếu thảo với tổ tiên, ông bà cha mẹ.", false, false);
    pushItem(m3[0], m3[1], m3[2], "Mùng 3 Tết: Thánh Hóa Công Ăn Việc Làm", "catholic", "Phụng vụ VN", "Cầu xin Chúa chúc lành cho công việc lao động đầu năm.", false, false);

    // Lễ di động tính từ Đại lễ Phục Sinh (E)
    const E = getEasterSunday(year);
    const movable = [
      [-46, "Thứ Tư Lễ Tro", "Ăn chay kiêng thịt", "Mở đầu Mùa Chay (giữ chay & kiêng thịt)."],
      [-7, "Chúa Nhật Lễ Lá", "Tuần Thánh", "Tưởng niệm Chúa Giêsu vào thành Giêrusalem, mở đầu Tuần Thánh."],
      [-3, "Thứ Năm Tuần Thánh", "Tam Nhật Thánh", "Thánh lễ Tiệc Ly, lập Bí tích Thánh Thể & Truyền Chức Thánh."],
      [-2, "Thứ Sáu Tuần Thánh", "Ăn chay kiêng thịt", "Tưởng niệm Cuộc Thương Khó của Chúa (giữ chay & kiêng thịt)."],
      [-1, "Thứ Bảy Tuần Thánh / Vọng Phục Sinh", "Tam Nhật Thánh", "Canh thức Vọng Phục Sinh (tối Thứ Bảy)."],
      [0, "Đại Lễ Chúa Phục Sinh", "Lễ trọng buộc", "Trung tâm năm Phụng vụ Kitô giáo."],
      [7, "Chúa Nhật Lòng Chúa Thương Xót", "Chúa Nhật II PS", "Chúa Nhật thứ II Phục Sinh."],
      [42, "Lễ Chúa Thăng Thiên (Lễ Lên Trời)", "Lễ trọng buộc", "Dời về Chúa Nhật VII Phục Sinh (E + 42) tại Việt Nam. " + catNote],
      [49, "Lễ Chúa Thánh Thần Hiện Xuống", "Lễ trọng", "Kết thúc Mùa Phục Sinh."],
      [56, "Lễ Chúa Ba Ngôi", "Lễ trọng", "Chúa Nhật sau Lễ Hiện Xuống."],
      [63, "Lễ Mình và Máu Thánh Chúa Kitô", "Lễ trọng", "Dời về Chúa Nhật (E + 63) tại Việt Nam. " + catNote],
      [68, "Lễ Thánh Tâm Chúa Giêsu", "Lễ trọng", "Thứ Sáu sau Chúa Nhật Mình Máu Thánh Chúa."]
    ];
    movable.forEach((item) => {
      const dt = addDaysJdn(E[0], E[1], E[2], item[0]);
      pushItem(dt[0], dt[1], dt[2], item[1], "catholic", item[2], item[3], false, item[0] === 0 || item[0] === 42);
    });

    // Chúa Nhật I Mùa Vọng (CN gần 30/11 nhất: trong khoảng 27/11 - 3/12) & Chúa Kitô Vua (Advent1 - 7)
    let advent1 = null;
    for (let offset = -3; offset <= 3; offset += 1) {
      const cand = addDaysJdn(30, 11, year, offset);
      if (dayOfWeek(cand[0], cand[1], cand[2]) === 0) {
        advent1 = cand;
        break;
      }
    }
    if (advent1) {
      const christKing = addDaysJdn(advent1[0], advent1[1], advent1[2], -7);
      pushItem(christKing[0], christKing[1], christKing[2], "Lễ Chúa Giêsu Kitô Vua Vũ Trụ", "catholic", "Lễ trọng", "Chúa Nhật cuối cùng của năm Phụng vụ.", false, false);
      pushItem(advent1[0], advent1[1], advent1[2], "Chúa Nhật I Mùa Vọng", "catholic", "Mùa Vọng", "Bắt đầu Năm Phụng Vụ mới.", false, false);
    }

    // --- NHÓM 3: GHI CHÚ CÁ NHÂN (localStorage) ---
    loadCustomHolidays().forEach((c) => {
      const d = Number(c.day);
      const m = Number(c.month);
      if (!d || !m) return;
      if (c.calendar === "lunar") {
        const s = convertLunar2Solar(d, m, year, 0);
        if (s[2] === year) {
          pushItem(s[0], s[1], s[2], c.name + " (" + d + "/" + m + " ÂL)", "custom", "Cá nhân", c.note || "Ngày lễ/kỷ niệm riêng (chỉ lưu trên máy này).", false, false);
        }
      } else {
        pushItem(d, m, year, c.name, "custom", "Cá nhân", c.note || "Ngày lễ/kỷ niệm riêng (chỉ lưu trên máy này).", false, false);
      }
    });

    list.sort((a, b) => a.jdn - b.jdn || (a.group === "vn" ? -1 : 1));
    return list;
  }

  function countdownLabel(itemJdn, todayJdn) {
    const diff = itemJdn - todayJdn;
    if (diff === 0) return "Hôm nay";
    if (diff === 1) return "Ngày mai (1 ngày)";
    if (diff > 1) return "Còn " + diff + " ngày";
    return "Đã qua " + Math.abs(diff) + " ngày";
  }

  // =========================================================================
  // 4. Thanh thông báo lễ gọn dưới Tabbar + Tab 8 (Danh sách & Lịch tháng)
  // =========================================================================
  function buildNoticeData(todayOverride) {
    const today = todayOverride || vnTodayTuple();
    const todayJdn = jdFromDate(today[0], today[1], today[2]);
    const todayLunar = convertSolar2Lunar(today[0], today[1], today[2]);

    const pool = getHolidaysForYear(today[2]).concat(getHolidaysForYear(today[2] + 1));
    const todayItems = pool.filter((x) => x.jdn === todayJdn);
    const upcoming = pool.filter((x) => x.jdn > todayJdn).slice(0, todayItems.length ? 2 : 3);

    const todayLabel = "Hôm nay: " + WEEKDAYS[dayOfWeek(today[0], today[1], today[2])] + ", " +
      pad2(today[0]) + "/" + pad2(today[1]) + "/" + today[2] +
      " (" + todayLunar[0] + "/" + todayLunar[1] + (todayLunar[3] ? " nhuận" : "") + " ÂL)";

    const upcomingText = upcoming.map((x) => {
      const diff = x.jdn - todayJdn;
      const cd = diff === 1 ? "ngày mai" : ("còn " + diff + " ngày");
      const ddMm = pad2(x.dd) + "/" + pad2(x.mm);
      const trailingRe = new RegExp("\\(([^)]*" + ddMm.replace("/", "\\/") + "[^)]*)\\)\\s*$");
      if (trailingRe.test(x.name)) {
        return x.name.replace(trailingRe, "($1, " + cd + ")");
      }
      if (x.name.indexOf(ddMm) !== -1) {
        return x.name + " (" + cd + ")";
      }
      return x.name + " (" + ddMm + ", " + cd + ")";
    }).join(" • ");

    let tickerText = "";
    let hasHoliday = false;
    let isMajor = false;
    let jumpKey = dateKey(today[0], today[1], today[2]);

    if (todayItems.length > 0) {
      hasHoliday = true;
      isMajor = todayItems.some((x) => x.isOfficial || x.isObligation);
      const todayText = todayItems.map((x) => "★ " + x.name + " (" + x.badge + ")").join(" • ");
      tickerText = "🎉 Hôm nay có lễ: " + todayText + (upcomingText ? " • Sắp tới: " + upcomingText : "");
    } else {
      if (upcoming[0]) jumpKey = upcoming[0].key;
      tickerText = "Hôm nay không có ngày lễ nào — bào việc thôi :V" +
        (upcomingText ? " • Sắp tới: " + upcomingText : "");
    }

    return {
      todayLabel: todayLabel,
      tickerText: tickerText,
      hasHoliday: hasHoliday,
      isMajor: isMajor,
      jumpKey: jumpKey
    };
  }

  function renderNoticeBar(todayOverride) {
    const bar = $("holiday-notice");
    const todayEl = $("holiday-notice-today");
    const marqueeEl = $("holiday-notice-marquee");
    const itemsEl = $("holiday-notice-items");
    const toggleBtn = $("holiday-notice-toggle");
    if (!bar || !itemsEl) return;

    const info = buildNoticeData(todayOverride);
    const collapsed = localStorage.getItem(COLLAPSE_KEY) === "1";

    bar.classList.toggle("collapsed", collapsed);
    bar.classList.toggle("has-holiday", info.hasHoliday);
    bar.classList.toggle("is-major", info.isMajor);
    bar.dataset.jumpKey = info.jumpKey;

    if (todayEl) todayEl.textContent = info.todayLabel;
    if (marqueeEl) marqueeEl.hidden = collapsed;
    if (toggleBtn) {
      toggleBtn.textContent = collapsed ? "Mở lịch lễ" : "Thu gọn";
      toggleBtn.setAttribute("aria-expanded", collapsed ? "false" : "true");
    }

    if (collapsed) {
      itemsEl.textContent = "";
      return;
    }

    // Tạo 2 bản sao bằng textContent (chống XSS tuyệt đối, nối vòng mượt -50%)
    while (itemsEl.firstChild) itemsEl.removeChild(itemsEl.firstChild);
    const seg1 = document.createElement("span");
    seg1.className = "hn-seg";
    seg1.textContent = info.tickerText + "   •   ";

    const seg2 = document.createElement("span");
    seg2.className = "hn-seg";
    seg2.setAttribute("aria-hidden", "true");
    seg2.textContent = info.tickerText + "   •   ";

    itemsEl.appendChild(seg1);
    itemsEl.appendChild(seg2);

    // Tính tốc độ chạy chữ vừa mắt (~65 px/s, tối thiểu 18s)
    if (typeof seg1.getBoundingClientRect === "function") {
      const w = seg1.getBoundingClientRect().width || seg1.offsetWidth || 0;
      const dur = w > 0 ? Math.max(18, Math.round(w / 65)) : 28;
      itemsEl.style.setProperty("--hn-duration", dur + "s");
    }
  }

  function matchesFilter(item, filter) {
    if (filter === "all") return true;
    if (filter === "vn") return item.group === "vn";
    if (filter === "official") return item.isOfficial;
    if (filter === "catholic") return item.group === "catholic";
    if (filter === "obligation") return item.isObligation;
    if (filter === "custom") return item.group === "custom";
    return true;
  }

  function renderHolidaysTab() {
    const mount = $("holiday-mount");
    const yearLabel = $("holiday-year-label");
    if (!mount) return;

    if (yearLabel) {
      yearLabel.textContent = state.view === "month"
        ? ("Tháng " + pad2(state.month) + " / " + state.year)
        : ("Năm " + state.year);
    }

    const today = vnTodayTuple();
    const todayJdn = jdFromDate(today[0], today[1], today[2]);
    const allYear = getHolidaysForYear(state.year);
    const filtered = allYear.filter((x) => matchesFilter(x, state.filter));

    if (state.view === "list") {
      if (!filtered.length) {
        mount.innerHTML = "<p class='status'>Không có ngày lễ nào khớp bộ lọc trong năm " + state.year + ".</p>";
        return;
      }
      const rows = filtered.map((x) => {
        const diff = x.jdn - todayJdn;
        const rowCls = diff === 0 ? "hl-row is-today" : (diff < 0 ? "hl-row is-past" : "hl-row");
        const badgeCls = x.isOfficial || x.isObligation ? "badge hl-badge-red" : (x.group === "catholic" ? "badge hl-badge-amber" : "badge hl-badge-cyan");
        const lunarStr = x.lunarDay + "/" + x.lunarMonth + (x.lunarLeap ? " nhuận" : "") + " ÂL";
        return "<tr class='" + rowCls + "'>" +
          "<td><strong>" + x.weekday + ", " + pad2(x.dd) + "/" + pad2(x.mm) + "/" + x.yy + "</strong><br><span class='meta'>" + esc(lunarStr) + "</span></td>" +
          "<td><strong>" + esc(x.name) + "</strong>" + (x.note ? "<br><span class='meta'>" + esc(x.note) + "</span>" : "") + "</td>" +
          "<td><span class='" + badgeCls + "'>" + esc(x.badge) + "</span></td>" +
          "<td class='meta'>" + esc(countdownLabel(x.jdn, todayJdn)) + "</td>" +
        "</tr>";
      }).join("");
      mount.innerHTML = "<div class='table-wrap'><table class='port-table holiday-table'>" +
        "<thead><tr><th>Dương / Âm lịch</th><th>Tên lễ</th><th>Phân loại</th><th>Đếm ngược</th></tr></thead>" +
        "<tbody>" + rows + "</tbody></table></div>";
      return;
    }

    // Chế độ Lịch tháng (T2 -> CN)
    const firstDow = dayOfWeek(1, state.month, state.year); // 0=CN..6=T7
    const leadBlanks = (firstDow + 6) % 7; // T2=0 .. CN=6
    const daysInMonth = jdFromDate(1, state.month === 12 ? 1 : state.month + 1, state.month === 12 ? state.year + 1 : state.year) -
      jdFromDate(1, state.month, state.year);

    const byKey = Object.create(null);
    filtered.forEach((x) => {
      if (!byKey[x.key]) byKey[x.key] = [];
      byKey[x.key].push(x);
    });

    const cells = [];
    for (let b = 0; b < leadBlanks; b += 1) cells.push("<div class='cal-cell empty'></div>");
    for (let d = 1; d <= daysInMonth; d += 1) {
      const k = dateKey(d, state.month, state.year);
      const lunar = convertSolar2Lunar(d, state.month, state.year);
      const items = byKey[k] || [];
      const isToday = k === dateKey(today[0], today[1], today[2]);
      const isSel = k === state.selectedDayKey;
      const dots = items.slice(0, 4).map((x) => {
        const dotCls = x.isOfficial || x.isObligation ? "dot-red" : (x.group === "catholic" ? "dot-amber" : "dot-cyan");
        return "<span class='cal-dot " + dotCls + "' title='" + esc(x.name) + "'></span>";
      }).join("");
      const lunarLabel = lunar[0] === 1 ? (lunar[0] + "/" + lunar[1]) : String(lunar[0]);
      cells.push("<button type='button' class='cal-cell" + (isToday ? " is-today" : "") + (isSel ? " is-selected" : "") + (items.length ? " has-holiday" : "") + "' data-cal-day='" + k + "'>" +
        "<span class='cal-solar'>" + d + "</span>" +
        "<span class='cal-lunar'>" + esc(lunarLabel) + "</span>" +
        "<span class='cal-dots'>" + dots + "</span>" +
      "</button>");
    }

    const selKey = state.selectedDayKey || dateKey(today[0], today[1], today[2]);
    const selParts = selKey.split("-").map(Number);
    let detailHtml = "";
    if (selParts.length === 3 && selParts[0] === state.year && selParts[1] === state.month) {
      const selLunar = convertSolar2Lunar(selParts[2], selParts[1], selParts[0]);
      const selItems = byKey[selKey] || [];
      detailHtml = "<div class='cal-detail'>" +
        "<strong>" + WEEKDAYS[dayOfWeek(selParts[2], selParts[1], selParts[0])] + " " + pad2(selParts[2]) + "/" + pad2(selParts[1]) + "/" + selParts[0] +
        " · Âm lịch: " + selLunar[0] + "/" + selLunar[1] + (selLunar[3] ? " nhuận" : "") + "/" + selLunar[2] + "</strong>" +
        (selItems.length
          ? "<ul>" + selItems.map((x) => "<li><b>" + esc(x.name) + "</b> (" + esc(x.badge) + ")" + (x.note ? " — " + esc(x.note) : "") + "</li>").join("") + "</ul>"
          : "<p class='meta' style='margin:4px 0 0'>Không có ngày lễ theo bộ lọc hiện tại.</p>") +
      "</div>";
    }

    mount.innerHTML = "<div class='cal-weekdays'><span>T2</span><span>T3</span><span>T4</span><span>T5</span><span>T6</span><span>T7</span><span>CN</span></div>" +
      "<div class='cal-grid'>" + cells.join("") + "</div>" + detailHtml;
  }

  function renderCustomList() {
    const mount = $("custom-holiday-list");
    if (!mount) return;
    const list = loadCustomHolidays();
    if (!list.length) {
      mount.innerHTML = "<p class='status'>Chưa có ngày kỷ niệm/lễ cá nhân nào trên máy này.</p>";
      return;
    }
    mount.innerHTML = list.map((c) => {
      const calLabel = c.calendar === "lunar" ? "Âm lịch" : "Dương lịch";
      return "<div class='log-item'>" +
        "<div class='log-head'>" +
          "<div><strong>" + esc(c.name) + "</strong> · <span class='meta'>" + esc(c.day + "/" + c.month + " (" + calLabel + ")") + "</span></div>" +
          "<div class='btn-row'>" +
            "<button type='button' class='btn-ghost log-btn' data-ch-edit='" + esc(c.id) + "'>Sửa</button>" +
            "<button type='button' class='btn-ghost log-btn' data-ch-del='" + esc(c.id) + "'>Xóa</button>" +
          "</div>" +
        "</div>" +
        (c.note ? "<p class='log-line meta'>" + esc(c.note) + "</p>" : "") +
      "</div>";
    }).join("");
  }

  // =========================================================================
  // 5. Xuất lịch .ics chuẩn RFC 5545 (UTF-8, CRLF, gập dòng 75 byte)
  // =========================================================================
  function icsEscape(s) {
    return String(s == null ? "" : s)
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\r\n|\r|\n/g, "\\n");
  }

  function utf8ByteLen(str) {
    if (typeof TextEncoder !== "undefined") {
      return new TextEncoder().encode(str).length;
    }
    return unescape(encodeURIComponent(str)).length;
  }

  function foldIcsLine(line) {
    if (utf8ByteLen(line) <= 75) return line;
    const out = [];
    let cur = "";
    let curBytes = 0;
    let limit = 75;
    for (const ch of line) {
      const b = utf8ByteLen(ch);
      if (curBytes + b > limit) {
        out.push(cur);
        cur = " " + ch;
        curBytes = 1 + b;
        limit = 75;
      } else {
        cur += ch;
        curBytes += b;
      }
    }
    if (cur) out.push(cur);
    return out.join("\r\n");
  }

  function buildIcs(year, scope, withAlarm) {
    const y = Number(year) || vnTodayTuple()[2];
    const all = getHolidaysForYear(y);
    let items;
    if (scope === "major") {
      items = all.filter((x) => x.isOfficial || x.isObligation);
    } else if (scope === "custom") {
      items = all.filter((x) => x.group === "custom");
    } else {
      items = all.filter((x) => matchesFilter(x, state.filter));
    }

    const now = new Date();
    const dtStamp = now.getUTCFullYear() +
      pad2(now.getUTCMonth() + 1) +
      pad2(now.getUTCDate()) + "T" +
      pad2(now.getUTCHours()) +
      pad2(now.getUTCMinutes()) +
      pad2(now.getUTCSeconds()) + "Z";

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//TNhan Rescue Hub//VN//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:TNhan Rescue - Lich Le " + y
    ];

    items.forEach((x, idx) => {
      const startStr = x.yy + pad2(x.mm) + pad2(x.dd);
      const nextDay = addDaysJdn(x.dd, x.mm, x.yy, 1);
      const endStr = nextDay[2] + pad2(nextDay[1]) + pad2(nextDay[0]);
      const lunarStr = x.lunarDay + "/" + x.lunarMonth + (x.lunarLeap ? " nhuận" : "") + " ÂL";
      const desc = "Âm lịch: " + lunarStr + " | Phân loại: " + x.badge + (x.note ? " | " + x.note : "");
      const uid = "tnhan-" + x.key + "-" + x.group + "-" + idx + "@tnhan-rescue.local";

      lines.push("BEGIN:VEVENT");
      lines.push("UID:" + uid);
      lines.push("DTSTAMP:" + dtStamp);
      lines.push("DTSTART;VALUE=DATE:" + startStr);
      lines.push("DTEND;VALUE=DATE:" + endStr);
      lines.push("SUMMARY:" + icsEscape(x.name));
      lines.push("DESCRIPTION:" + icsEscape(desc));
      if (withAlarm && (x.isOfficial || x.isObligation || x.group === "custom")) {
        lines.push("BEGIN:VALARM");
        lines.push("ACTION:DISPLAY");
        lines.push("DESCRIPTION:" + icsEscape("Nhắc trước 1 ngày: " + x.name));
        lines.push("TRIGGER:-P1D");
        lines.push("END:VALARM");
      }
      lines.push("END:VEVENT");
    });

    lines.push("END:VCALENDAR");
    return lines.map(foldIcsLine).join("\r\n") + "\r\n";
  }

  function exportIcs() {
    const scopeEl = $("holiday-ics-scope");
    const alarmEl = $("holiday-ics-alarm");
    const scope = scopeEl ? scopeEl.value : "filtered";
    const withAlarm = alarmEl ? alarmEl.checked : true;
    const content = buildIcs(state.year, scope, withAlarm);
    const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "tnhan-lich-le-" + state.year + ".ics";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    if (window.TNhanApp && window.TNhanApp.toast) {
      window.TNhanApp.toast("Đã xuất file tnhan-lich-le-" + state.year + ".ics");
    }
  }

  function resetCustomForm() {
    state.editingId = "";
    if ($("ch-name")) $("ch-name").value = "";
    if ($("ch-day")) $("ch-day").value = "";
    if ($("ch-month")) $("ch-month").value = "";
    if ($("ch-cal")) $("ch-cal").value = "solar";
    if ($("ch-note")) $("ch-note").value = "";
    if ($("ch-submit")) $("ch-submit").textContent = "Thêm ngày lễ riêng";
    if ($("ch-cancel")) $("ch-cancel").hidden = true;
  }

  function bindEvents() {
    const toggle = $("holiday-notice-toggle");
    if (toggle) {
      toggle.addEventListener("click", () => {
        const next = localStorage.getItem(COLLAPSE_KEY) !== "1";
        localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
        renderNoticeBar();
      });
    }

    const marquee = $("holiday-notice-marquee");
    if (marquee) {
      const jump = () => {
        const barEl = $("holiday-notice");
        const key = barEl && barEl.dataset.jumpKey;
        if (key) {
          const parts = key.split("-").map(Number);
          if (parts.length === 3) {
            state.year = parts[0];
            state.month = parts[1];
            state.selectedDayKey = key;
          }
        }
        if (window.TNhanApp && window.TNhanApp.switchTab) window.TNhanApp.switchTab("holidays");
        renderHolidaysTab();
      };
      marquee.addEventListener("click", jump);
      marquee.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          jump();
        }
      });
    }

    document.querySelectorAll("[data-hl-filter]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filter = btn.dataset.hlFilter;
        document.querySelectorAll("[data-hl-filter]").forEach((b) => {
          b.setAttribute("aria-pressed", b.dataset.hlFilter === state.filter ? "true" : "false");
        });
        renderHolidaysTab();
      });
    });

    document.querySelectorAll("[data-hl-view]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.view = btn.dataset.hlView;
        document.querySelectorAll("[data-hl-view]").forEach((b) => {
          b.setAttribute("aria-pressed", b.dataset.hlView === state.view ? "true" : "false");
        });
        renderHolidaysTab();
      });
    });

    const prevBtn = $("holiday-prev");
    const nextBtn = $("holiday-next");
    const todayBtn = $("holiday-today");
    if (prevBtn) {
      prevBtn.addEventListener("click", () => {
        if (state.view === "month") {
          state.month -= 1;
          if (state.month < 1) { state.month = 12; state.year -= 1; }
        } else {
          state.year -= 1;
        }
        renderHolidaysTab();
      });
    }
    if (nextBtn) {
      nextBtn.addEventListener("click", () => {
        if (state.view === "month") {
          state.month += 1;
          if (state.month > 12) { state.month = 1; state.year += 1; }
        } else {
          state.year += 1;
        }
        renderHolidaysTab();
      });
    }
    if (todayBtn) {
      todayBtn.addEventListener("click", () => {
        const t = vnTodayTuple();
        state.year = t[2];
        state.month = t[1];
        state.selectedDayKey = dateKey(t[0], t[1], t[2]);
        renderHolidaysTab();
      });
    }

    const mount = $("holiday-mount");
    if (mount) {
      mount.addEventListener("click", (ev) => {
        const cell = ev.target.closest("[data-cal-day]");
        if (cell) {
          state.selectedDayKey = cell.dataset.calDay;
          renderHolidaysTab();
        }
      });
    }

    const form = $("custom-holiday-form");
    if (form) {
      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        const name = ($("ch-name").value || "").trim().slice(0, 80);
        const day = Number($("ch-day").value);
        const month = Number($("ch-month").value);
        const calendar = $("ch-cal").value === "lunar" ? "lunar" : "solar";
        const note = ($("ch-note").value || "").trim().slice(0, 160);
        const maxDay = calendar === "lunar" ? 30 : 31;
        if (!name || !Number.isInteger(day) || day < 1 || day > maxDay || !Number.isInteger(month) || month < 1 || month > 12) {
          if (window.TNhanApp) window.TNhanApp.toast("Kiểm tra lại tên, ngày (1–" + maxDay + ") và tháng (1–12)");
          return;
        }
        const list = loadCustomHolidays();
        if (state.editingId) {
          const idx = list.findIndex((x) => x.id === state.editingId);
          if (idx >= 0) list[idx] = { id: state.editingId, name, day, month, calendar, note };
          saveCustomHolidays(list);
          resetCustomForm();
          if (window.TNhanApp) window.TNhanApp.toast("Đã cập nhật ngày lễ riêng");
        } else {
          list.push({
            id: "ch-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
            name, day, month, calendar, note
          });
          saveCustomHolidays(list);
          resetCustomForm();
          if (window.TNhanApp) window.TNhanApp.toast("Đã thêm ngày lễ riêng trên máy này");
        }
        renderCustomList();
        renderNoticeBar();
        renderHolidaysTab();
      });
    }

    if ($("ch-cancel")) $("ch-cancel").addEventListener("click", resetCustomForm);

    const customListEl = $("custom-holiday-list");
    if (customListEl) {
      customListEl.addEventListener("click", (ev) => {
        const editBtn = ev.target.closest("[data-ch-edit]");
        if (editBtn) {
          const item = loadCustomHolidays().find((x) => x.id === editBtn.dataset.chEdit);
          if (!item) return;
          state.editingId = item.id;
          $("ch-name").value = item.name;
          $("ch-day").value = String(item.day);
          $("ch-month").value = String(item.month);
          $("ch-cal").value = item.calendar === "lunar" ? "lunar" : "solar";
          $("ch-note").value = item.note || "";
          $("ch-submit").textContent = "Cập nhật ngày lễ";
          $("ch-cancel").hidden = false;
          $("ch-name").focus();
          return;
        }
        const delBtn = ev.target.closest("[data-ch-del]");
        if (delBtn) {
          const next = loadCustomHolidays().filter((x) => x.id !== delBtn.dataset.chDel);
          saveCustomHolidays(next);
          if (state.editingId === delBtn.dataset.chDel) resetCustomForm();
          renderCustomList();
          renderNoticeBar();
          renderHolidaysTab();
          if (window.TNhanApp) window.TNhanApp.toast("Đã xóa ngày lễ riêng");
        }
      });
    }
    const icsBtn = $("holiday-export-ics");
    if (icsBtn) icsBtn.addEventListener("click", exportIcs);
  }

  function getSearchableHolidays(year) {
    const y = year || vnTodayTuple()[2];
    return getHolidaysForYear(y).map((x) => ({
      name: x.name,
      dateText: x.weekday + " " + pad2(x.dd) + "/" + pad2(x.mm) + "/" + x.yy + " (" + x.lunarDay + "/" + x.lunarMonth + " ÂL)",
      badge: x.badge,
      note: x.note,
      key: x.key
    }));
  }

  function focusDate(key) {
    const parts = String(key || "").split("-").map(Number);
    if (parts.length === 3) {
      state.year = parts[0];
      state.month = parts[1];
      state.selectedDayKey = key;
      renderHolidaysTab();
    }
  }

  bindEvents();
  renderNoticeBar();
  renderCustomList();
  renderHolidaysTab();

  window.TNhanHolidays = {
    convertSolar2Lunar: convertSolar2Lunar,
    convertLunar2Solar: convertLunar2Solar,
    getEasterSunday: getEasterSunday,
    getHolidaysForYear: getHolidaysForYear,
    getSearchableHolidays: getSearchableHolidays,
    focusDate: focusDate,
    buildNoticeData: buildNoticeData,
    renderNoticeBar: renderNoticeBar,
    renderCustomList: renderCustomList,
    renderHolidaysTab: renderHolidaysTab,
    buildIcs: buildIcs,
    foldIcsLine: foldIcsLine,
    icsEscape: icsEscape,
    countdownLabel: countdownLabel,
    jdFromDate: jdFromDate
  };
})();
