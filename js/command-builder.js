(function () {
  const DRIVE_RE = /^[A-Za-z]$/;
  const SHELL_META_RE = /[&|;<>^`$\r\n]/;
  const CTRL_RE = /[\x00-\x1F\x7F]/;
  const PS_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
  const HOST_RE = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
  const PORT_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,63}$/;
  const SERVICE_RE = /^[A-Za-z0-9_.-]{1,64}$/;
  const IPV4_RE = /^(\d{1,3}\.){3}\d{1,3}$/;

  function cleanParam(s) {
    return String(s == null ? "" : s).replace(CTRL_RE, "").trim();
  }

  function validIpv4(s) {
    if (!IPV4_RE.test(s)) return false;
    return s.split(".").every((o) => { const n = Number(o); return n >= 0 && n <= 255; });
  }

  function $(id) { return document.getElementById(id); }

  function stripNewlines(s) {
    return String(s == null ? "" : s).replace(/[\r\n]+/g, " ");
  }

  function psSingleQuote(s) {
    return "'" + stripNewlines(s).replace(/'/g, "''") + "'";
  }

  function cmdQuote(s) {
    return "\"" + stripNewlines(s).replace(/"/g, "") + "\"";
  }

  // Ghi chú nhanh theo kịch bản — 3 dòng: Tác dụng / Quyền & cách chạy / Cảnh báo.
  const SCENARIO_NOTES = {
    boot: {
      effect: "Tác dụng: dựng USB/WinPE cứu hộ và nạp lại boot Windows (UEFI hoặc Legacy/MBR).",
      rights: "Quyền: các lệnh diskpart/bcdboot cần PowerShell hoặc CMD quyền Administrator, thường chạy trong WinPE/PE.",
      warn: "Cảnh báo: kiểm tra kỹ ký tự ổ (disk) và phân vùng trước khi ghi — nhầm phân vùng dữ liệu có thể mất dữ liệu."
    },
    dism: {
      effect: "Tác dụng: quét và sửa image Windows offline bằng DISM / SFC (dùng trong WinPE khi Windows không boot).",
      rights: "Quyền: PowerShell hoặc CMD quyền Administrator trong môi trường PE.",
      warn: "Cảnh báo: chỉ định đúng ổ Windows offline (vd D:\\); lệnh có thể chạy rất lâu — không ngắt giữa chừng."
    },
    printer: {
      effect: "Tác dụng: reset Print Spooler, xóa lệnh in kẹt và mở Print Server Properties dọn driver.",
      rights: "Quyền: net stop/start spooler cần Administrator; printui.exe mở được với user thường.",
      warn: "Cảnh báo: dừng spooler sẽ hủy các lệnh in đang chờ trong hàng đợi — lưu ý trước khi chạy."
    },
    network: {
      effect: "Tác dụng: reset Winsock/TCP-IP, khởi động lại dịch vụ Smart Card và kiểm tra chứng thư số.",
      rights: "Quyền: netsh winsock reset cần Administrator; các lệnh còn lại thường không bắt buộc.",
      warn: "Cảnh báo: reset Winsock xóa một số cấu hình mạng tùy chỉnh — ghi lại trước khi chạy."
    },
    spooler: {
      effect: "Tác dụng: dừng dịch vụ Spooler, XÓA TOÀN BỘ lệnh in đang chờ trong %SystemRoot%\\System32\\spool\\PRINTERS rồi khởi động lại.",
      rights: "Quyền: PowerShell hoặc CMD quyền Administrator.",
      warn: "Cảnh báo: mọi lệnh in chưa in xong sẽ bị xóa vĩnh viễn khỏi hàng đợi — chỉ chạy khi chắc chắn kẹt lệnh in."
    },
    printerport: {
      effect: "Tác dụng: thêm cổng TCP/IP tĩnh cho máy in mạng (Add-PrinterPort) và liệt kê các cổng hiện có (Get-PrinterPort).",
      rights: "Quyền: Add-PrinterPort/Get-PrinterPort cần PowerShell hoặc CMD quyền Administrator.",
      warn: "Cảnh báo: kiểm tra đúng IP máy in trước khi thêm; sau đó cần gán cổng vào máy in (Add-Printer -PortName) thì in mới hoạt động."
    },
    netrefresh: {
      effect: "Tác dụng: xả DNS cache (flushdns), đăng ký lại DNS, refresh NetBIOS (nbtstat -R) và kiểm tra kết nối cổng TCP (Test-NetConnection).",
      rights: "Quyền: hầu hết lệnh chạy được với user thường; một số tùy chọn Test-NetConnection có thể cần quyền cao hơn.",
      warn: "Cảnh báo: thay đúng tên host và số cổng cần kiểm tra (vd 443 HTTPS, 9100 máy in) trước khi kết luận mạng lỗi."
    },
    service: {
      effect: "Tác dụng: xem trạng thái và khởi động lại một dịch vụ Windows (mặc định Spooler).",
      rights: "Quyền: sc query/Get-Service chạy được với user thường; Restart-Service/net stop-start cần Administrator.",
      warn: "Cảnh báo: chỉ khởi động lại đúng dịch vụ bạn hiểu rõ — một số dịch vụ hệ thống không nên tắt/kết thúc."
    }
  };

  function buildCommands(opts) {
    const scenario = opts.scenario || "boot";
    const shell = opts.shell === "cmd" ? "cmd" : "ps";
    const winDrive = String(opts.winDrive || "C").trim().toUpperCase();
    const efiDrive = String(opts.efiDrive || "S").trim().toUpperCase();
    const bootMode = opts.bootMode || "UEFI";
    const wimPath = stripNewlines(opts.wimPath || "").trim();
    const printerName = stripNewlines(opts.printerName || "MayIn-VanPhong").trim() || "MayIn-VanPhong";
    const portName = cleanParam(opts.portName || "HP_M404_LAN").trim() || "HP_M404_LAN";
    const printerIp = cleanParam(opts.printerIp || "192.168.1.50").trim() || "192.168.1.50";
    const netHost = cleanParam(opts.netHost || "192.168.1.1").trim() || "192.168.1.1";
    const netPortRaw = cleanParam(opts.netPort || "443").trim() || "443";
    const netPort = /^\d{1,5}$/.test(netPortRaw) ? String(parseInt(netPortRaw, 10)) : "";
    const serviceName = cleanParam(opts.serviceName || "Spooler").trim() || "Spooler";

    if (!DRIVE_RE.test(winDrive)) {
      return { error: "Ký tự ổ Windows phải là 1 chữ cái từ A đến Z (vd: C, D, E)." };
    }
    if (scenario === "boot" && bootMode !== "Legacy" && !DRIVE_RE.test(efiDrive)) {
      return { error: "Ký tự phân vùng EFI phải là 1 chữ cái từ A đến Z (vd: S, Z)." };
    }

    if (scenario === "printerport") {
      if (!PORT_NAME_RE.test(portName) || /["'`$&|;<>^]/.test(portName)) {
        return { error: "Tên cổng không hợp lệ — chỉ dùng chữ, số, dấu cách, gạch ngang, chấm, gạch dưới (tối đa 64 ký tự)." };
      }
      if (!validIpv4(printerIp)) {
        return { error: "IP máy in phải là IPv4 hợp lệ (vd 192.168.1.50)." };
      }
    }
    if (scenario === "netrefresh") {
      if (!HOST_RE.test(netHost) || /["'`$&|;<>^\s]/.test(netHost)) {
        return { error: "Host kiểm tra không hợp lệ — chỉ dùng chữ, số, dấu chấm, gạch ngang (vd 192.168.1.1 hoặc may-in-01)." };
      }
      if (!netPort || Number(netPort) < 1 || Number(netPort) > 65535) {
        return { error: "Cổng TCP phải là số nguyên từ 1 đến 65535." };
      }
    }
    if (scenario === "service" && (!SERVICE_RE.test(serviceName))) {
      return { error: "Tên dịch vụ không hợp lệ — chỉ dùng chữ, số, gạch dưới, chấm, gạch ngang (vd Spooler)." };
    }

    const hasCmdRisk = shell === "cmd" && (
      (scenario === "dism" && SHELL_META_RE.test(wimPath)) ||
      (scenario === "printer" && SHELL_META_RE.test(printerName)) ||
      (scenario === "printerport" && SHELL_META_RE.test(printerIp + portName)) ||
      (scenario === "netrefresh" && SHELL_META_RE.test(netHost)) ||
      (scenario === "service" && SHELL_META_RE.test(serviceName))
    );

    const lines = [];
    if (scenario === "boot") {
      if (bootMode === "UEFI") {
        lines.push("# 1. Kiem tra phan vung EFI trong diskpart (neu chua co chu o " + efiDrive + ":):");
        lines.push("#    diskpart -> list disk -> select disk 0 -> list partition -> select partition <EFI> -> assign letter=" + efiDrive);
        lines.push("bcdboot " + winDrive + ":\\Windows /s " + efiDrive + ": /f UEFI");
        lines.push("bcdedit /enum all");
      } else if (bootMode === "Legacy") {
        lines.push("bootrec /fixmbr");
        lines.push("bootrec /fixboot");
        lines.push("bootrec /scanos");
        lines.push("bootrec /rebuildbcd");
        lines.push("bcdboot " + winDrive + ":\\Windows /s " + winDrive + ": /f BIOS");
        lines.push("bootsect /nt60 SYS /mbr");
      } else {
        lines.push("bcdboot " + winDrive + ":\\Windows /s " + efiDrive + ": /f ALL");
        lines.push("bcdedit /enum all");
      }
    } else if (scenario === "dism") {
      const imgRoot = winDrive + ":\\";
      const winDir = winDrive + ":\\Windows";
      if (wimPath) {
        const wimArg = shell === "ps" ? psSingleQuote("WIM:" + wimPath) : cmdQuote("WIM:" + wimPath);
        lines.push("dism /Image:" + imgRoot + " /Cleanup-Image /RestoreHealth /Source:" + wimArg + " /LimitAccess");
      } else {
        lines.push("dism /Image:" + imgRoot + " /Cleanup-Image /RestoreHealth");
      }
      lines.push("sfc /scannow /offbootdir=" + imgRoot + " /offwindir=" + winDir);
    } else if (scenario === "printer") {
      if (shell === "ps") {
        lines.push("Stop-Service -Name Spooler -Force");
        lines.push("Remove-Item -Path 'C:\\Windows\\System32\\spool\\PRINTERS\\*' -Force -ErrorAction SilentlyContinue");
        lines.push("Start-Service -Name Spooler");
        lines.push("# Xoa hang doi lenh in / kiem tra may in: " + printerName);
        lines.push("Get-PrintJob -PrinterName " + psSingleQuote(printerName) + " | Remove-PrintJob");
        lines.push("printui.exe /s");
      } else {
        lines.push("net stop spooler");
        lines.push("del /Q /F %systemroot%\\System32\\spool\\PRINTERS\\*");
        lines.push("net start spooler");
        lines.push("REM Mo Print Server Properties de xoa driver trung / kiem tra port cho " + printerName);
        lines.push("printui.exe /s");
      }
    } else if (scenario === "spooler") {
      if (shell === "ps") {
        lines.push("Stop-Service -Name Spooler -Force");
        lines.push("Remove-Item -Path \"$env:SystemRoot\\System32\\spool\\PRINTERS\\*\" -Force -ErrorAction SilentlyContinue");
        lines.push("Start-Service -Name Spooler");
        lines.push("Get-Service -Name Spooler");
      } else {
        lines.push("net stop spooler");
        lines.push("del /Q /F \"%SystemRoot%\\System32\\spool\\PRINTERS\\*\"");
        lines.push("net start spooler");
        lines.push("sc query spooler");
      }
    } else if (scenario === "printerport") {
      const psPort = "Add-PrinterPort -Name " + psSingleQuote(portName) + " -PrinterHostAddress " + psSingleQuote(printerIp);
      if (shell === "ps") {
        lines.push(psPort);
        lines.push("Get-PrinterPort -Name " + psSingleQuote(portName));
        lines.push("# Gan cong vao may in sau khi da Add-Printer (doi ten driver phu hop):");
        lines.push("# Add-Printer -Name " + psSingleQuote(portName) + " -DriverName 'Generic / Text Only' -PortName " + psSingleQuote(portName));
      } else {
        lines.push("powershell -NoProfile -Command \"" + psPort.replace(/"/g, "") + "\"");
        lines.push("powershell -NoProfile -Command \"Get-PrinterPort -Name " + psSingleQuote(portName) + "\"");
      }
    } else if (scenario === "netrefresh") {
      lines.push("ipconfig /flushdns");
      lines.push("ipconfig /registerdns");
      lines.push("nbtstat -R");
      const tnc = "Test-NetConnection -ComputerName " + psSingleQuote(netHost) + " -Port " + netPort;
      if (shell === "ps") {
        lines.push(tnc);
      } else {
        lines.push("powershell -NoProfile -Command \"" + tnc.replace(/"/g, "") + "\"");
      }
    } else if (scenario === "service") {
      if (shell === "ps") {
        lines.push("sc.exe query " + serviceName);
        lines.push("Get-Service -Name " + psSingleQuote(serviceName));
        lines.push("Restart-Service -Name " + psSingleQuote(serviceName) + " -Force");
        lines.push("Get-Service -Name " + psSingleQuote(serviceName));
      } else {
        lines.push("sc query " + serviceName);
        lines.push("net stop " + serviceName + " & net start " + serviceName);
      }
    } else if (scenario === "network") {
      lines.push("ipconfig /flushdns");
      lines.push("netsh winsock reset");
      lines.push("netsh int ip reset");
      if (shell === "ps") {
        lines.push("Restart-Service -Name SCardSvr -Force");
        lines.push("Get-Service -Name SCardSvr");
      } else {
        lines.push("net stop SCardSvr & net start SCardSvr");
      }
      lines.push("certutil -scinfo");
    }

    return {
      error: "",
      shell: shell,
      hasCmdRisk: hasCmdRisk,
      command: lines.join("\n")
    };
  }

  function renderBuilder() {
    const scenarioEl = $("cb-scenario");
    const shellEl = $("cb-shell");
    const winEl = $("cb-win-drive");
    const efiEl = $("cb-efi-drive");
    const modeEl = $("cb-boot-mode");
    const wimEl = $("cb-wim-path");
    const printerEl = $("cb-printer-name");
    const outEl = $("cb-out");
    const errEl = $("cb-err");
    const warnEl = $("cb-cmd-warn");
    const badgeEl = $("cb-shell-badge");
    const copyBtn = $("cb-copy");

    const portEl = $("cb-port-name");
    const ipEl = $("cb-printer-ip");
    const hostEl = $("cb-net-host");
    const tportEl = $("cb-net-port");
    const svcEl = $("cb-service-name");

    if (!scenarioEl || !outEl) return null;

    const scenario = scenarioEl.value;
    const rows = { boot: "cb-row-boot", dism: "cb-row-dism", printer: "cb-row-printer", printerport: "cb-row-port", netrefresh: "cb-row-net", service: "cb-row-service" };
    Object.keys(rows).forEach((key) => {
      const el = $(rows[key]);
      if (el) el.hidden = scenario !== key;
    });
    const winRow = $("cb-row-win-drive");
    if (winRow) winRow.hidden = !(scenario === "boot" || scenario === "dism");

    const res = buildCommands({
      scenario: scenario,
      shell: shellEl ? shellEl.value : "ps",
      winDrive: winEl ? winEl.value : "C",
      efiDrive: efiEl ? efiEl.value : "S",
      bootMode: modeEl ? modeEl.value : "UEFI",
      wimPath: wimEl ? wimEl.value : "",
      printerName: printerEl ? printerEl.value : "MayIn-VanPhong",
      portName: portEl ? portEl.value : "HP_M404_LAN",
      printerIp: ipEl ? ipEl.value : "192.168.1.50",
      netHost: hostEl ? hostEl.value : "192.168.1.1",
      netPort: tportEl ? tportEl.value : "443",
      serviceName: svcEl ? svcEl.value : "Spooler"
    });

    if (badgeEl) badgeEl.textContent = (shellEl && shellEl.value === "cmd") ? "cmd" : "powershell";

    const noteEl = $("cb-note");
    if (noteEl) {
      const note = SCENARIO_NOTES[scenario];
      if (note) {
        noteEl.textContent = "";
        [note.effect, note.rights, note.warn].forEach((line) => {
          const p = document.createElement("div");
          p.className = "cb-note-line";
          p.textContent = line;
          noteEl.appendChild(p);
        });
      } else {
        noteEl.textContent = "";
      }
    }

    if (res.error) {
      if (errEl) { errEl.textContent = res.error; errEl.hidden = false; }
      if (warnEl) warnEl.hidden = true;
      outEl.textContent = "";
      if (copyBtn) copyBtn.disabled = true;
      return res;
    }

    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }
    if (warnEl) warnEl.hidden = !res.hasCmdRisk;
    outEl.textContent = res.command;
    if (copyBtn) {
      copyBtn.disabled = false;
      copyBtn.dataset.copy = res.command;
    }
    return res;
  }

  function bindEvents() {
    ["cb-scenario", "cb-shell", "cb-win-drive", "cb-efi-drive", "cb-boot-mode", "cb-wim-path", "cb-printer-name",
      "cb-port-name", "cb-printer-ip", "cb-net-host", "cb-net-port", "cb-service-name"]
      .forEach((id) => {
        const el = $(id);
        if (!el) return;
        el.addEventListener("input", renderBuilder);
        el.addEventListener("change", renderBuilder);
      });
    renderBuilder();
  }

  bindEvents();

  window.TNhanCmdBuilder = {
    buildCommands: buildCommands,
    renderBuilder: renderBuilder,
    psSingleQuote: psSingleQuote
  };
})();
