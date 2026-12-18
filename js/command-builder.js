(function () {
  const DRIVE_RE = /^[A-Za-z]$/;
  const SHELL_META_RE = /[&|;<>^`$\r\n]/;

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

  function buildCommands(opts) {
    const scenario = opts.scenario || "boot";
    const shell = opts.shell === "cmd" ? "cmd" : "ps";
    const winDrive = String(opts.winDrive || "C").trim().toUpperCase();
    const efiDrive = String(opts.efiDrive || "S").trim().toUpperCase();
    const bootMode = opts.bootMode || "UEFI";
    const wimPath = stripNewlines(opts.wimPath || "").trim();
    const printerName = stripNewlines(opts.printerName || "MayIn-VanPhong").trim() || "MayIn-VanPhong";

    if (!DRIVE_RE.test(winDrive)) {
      return { error: "Ký tự ổ Windows phải là 1 chữ cái từ A đến Z (vd: C, D, E)." };
    }
    if (scenario === "boot" && bootMode !== "Legacy" && !DRIVE_RE.test(efiDrive)) {
      return { error: "Ký tự phân vùng EFI phải là 1 chữ cái từ A đến Z (vd: S, Z)." };
    }

    const hasCmdRisk = shell === "cmd" && (
      (scenario === "dism" && SHELL_META_RE.test(wimPath)) ||
      (scenario === "printer" && SHELL_META_RE.test(printerName))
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

    if (!scenarioEl || !outEl) return null;

    const scenario = scenarioEl.value;
    if ($("cb-row-boot")) $("cb-row-boot").hidden = scenario !== "boot";
    if ($("cb-row-dism")) $("cb-row-dism").hidden = scenario !== "dism";
    if ($("cb-row-printer")) $("cb-row-printer").hidden = scenario !== "printer";
    if ($("cb-row-win-drive")) $("cb-row-win-drive").hidden = scenario === "printer" || scenario === "network";

    const res = buildCommands({
      scenario: scenario,
      shell: shellEl ? shellEl.value : "ps",
      winDrive: winEl ? winEl.value : "C",
      efiDrive: efiEl ? efiEl.value : "S",
      bootMode: modeEl ? modeEl.value : "UEFI",
      wimPath: wimEl ? wimEl.value : "",
      printerName: printerEl ? printerEl.value : "MayIn-VanPhong"
    });

    if (badgeEl) badgeEl.textContent = (shellEl && shellEl.value === "cmd") ? "cmd" : "powershell";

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
    ["cb-scenario", "cb-shell", "cb-win-drive", "cb-efi-drive", "cb-boot-mode", "cb-wim-path", "cb-printer-name"]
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
