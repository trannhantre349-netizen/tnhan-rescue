(function () {
  const MAX_UTF8_BYTES = 250;

  // GF(256) với đa thức nguyên thủy 0x11d (ISO/IEC 18004)
  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGf() {
    let x = 1;
    for (let i = 0; i < 255; i += 1) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i += 1) {
      GF_EXP[i] = GF_EXP[i - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGenerator(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i += 1) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j += 1) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    const gen = rsGenerator(ecLen);
    const res = new Array(data.length + ecLen).fill(0);
    for (let i = 0; i < data.length; i += 1) res[i] = data[i];
    for (let i = 0; i < data.length; i += 1) {
      const coef = res[i];
      if (coef === 0) continue;
      for (let j = 0; j < gen.length; j += 1) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
    return res.slice(data.length);
  }

  // Bảng cấu hình Version 1..10: [version, ecLevelBits, ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data, remBits]
  // ecLevelBits: M = 0 (format 00), L = 1 (format 01)
  const VERSIONS_M = [
    [1, 0, 10, 1, 16, 0, 0, 0],
    [2, 0, 16, 1, 28, 0, 0, 7],
    [3, 0, 26, 1, 44, 0, 0, 7],
    [4, 0, 18, 2, 32, 0, 0, 7],
    [5, 0, 24, 2, 43, 0, 0, 7],
    [6, 0, 16, 4, 27, 0, 0, 7],
    [7, 0, 18, 4, 31, 0, 0, 0],
    [8, 0, 22, 2, 38, 2, 39, 0],
    [9, 0, 22, 3, 36, 2, 37, 0],
    [10, 0, 26, 4, 43, 1, 44, 0]
  ];
  const VERSION_10_L = [10, 1, 18, 2, 68, 2, 69, 0];

  const ALIGN_POS = {
    1: [],
    2: [6, 18],
    3: [6, 22],
    4: [6, 26],
    5: [6, 30],
    6: [6, 34],
    7: [6, 22, 38],
    8: [6, 24, 42],
    9: [6, 26, 46],
    10: [6, 28, 50]
  };

  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") {
      return Array.from(new TextEncoder().encode(String(str || "")));
    }
    const enc = unescape(encodeURIComponent(String(str || "")));
    const out = [];
    for (let i = 0; i < enc.length; i += 1) out.push(enc.charCodeAt(i));
    return out;
  }

  function totalDataCodewords(spec) {
    return spec[3] * spec[4] + spec[5] * spec[6];
  }

  function selectVersion(byteLen) {
    for (let i = 0; i < VERSIONS_M.length; i += 1) {
      const spec = VERSIONS_M[i];
      const ccBits = spec[0] >= 10 ? 16 : 8;
      const capBits = totalDataCodewords(spec) * 8;
      if (4 + ccBits + byteLen * 8 <= capBits) return spec;
    }
    // Chuỗi dài (214..250 byte): tự hạ sang ECC Level L ở Version 10
    const capL = totalDataCodewords(VERSION_10_L) * 8;
    if (4 + 16 + byteLen * 8 <= capL) return VERSION_10_L;
    return null;
  }

  function buildCodewords(bytes, spec) {
    const version = spec[0];
    const ccBits = version >= 10 ? 16 : 8;
    const totalData = totalDataCodewords(spec);
    const bits = [];

    function pushBits(val, len) {
      for (let i = len - 1; i >= 0; i -= 1) {
        bits.push((val >> i) & 1);
      }
    }

    pushBits(4, 4); // Byte mode 0100
    pushBits(bytes.length, ccBits);
    for (let i = 0; i < bytes.length; i += 1) pushBits(bytes[i], 8);

    const maxBits = totalData * 8;
    const term = Math.min(4, maxBits - bits.length);
    for (let i = 0; i < term; i += 1) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j += 1) b = (b << 1) | bits[i + j];
      data.push(b);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (data.length < totalData) {
      data.push(pads[p % 2]);
      p += 1;
    }

    // Chia block và tính Reed-Solomon ECC
    const ecLen = spec[2];
    const g1Blocks = spec[3];
    const g1Size = spec[4];
    const g2Blocks = spec[5];
    const g2Size = spec[6];

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;

    for (let i = 0; i < g1Blocks; i += 1) {
      const blk = data.slice(offset, offset + g1Size);
      offset += g1Size;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }
    for (let i = 0; i < g2Blocks; i += 1) {
      const blk = data.slice(offset, offset + g2Size);
      offset += g2Size;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }

    const out = [];
    const maxDataLen = Math.max(g1Size, g2Size);
    for (let i = 0; i < maxDataLen; i += 1) {
      for (let b = 0; b < dataBlocks.length; b += 1) {
        if (i < dataBlocks[b].length) out.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecLen; i += 1) {
      for (let b = 0; b < ecBlocks.length; b += 1) {
        out.push(ecBlocks[b][i]);
      }
    }
    return out;
  }

  function createMatrix(size) {
    const m = [];
    const fn = [];
    for (let r = 0; r < size; r += 1) {
      m.push(new Int8Array(size));
      fn.push(new Uint8Array(size));
    }
    return { m: m, fn: fn, size: size };
  }

  function setFn(grid, r, c, dark) {
    grid.m[r][c] = dark ? 1 : 0;
    grid.fn[r][c] = 1;
  }

  function drawFinder(grid, r0, c0) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || r >= grid.size || c < 0 || c >= grid.size) continue;
        const inFinder = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark = inFinder && (
          dr === 0 || dr === 6 || dc === 0 || dc === 6 ||
          (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4)
        );
        setFn(grid, r, c, dark);
      }
    }
  }

  function drawAlignment(grid, r0, c0) {
    for (let dr = -2; dr <= 2; dr += 1) {
      for (let dc = -2; dc <= 2; dc += 1) {
        const dark = Math.abs(dr) === 2 || Math.abs(dc) === 2 || (dr === 0 && dc === 0);
        setFn(grid, r0 + dr, c0 + dc, dark);
      }
    }
  }

  function bchFormatInfo(ecLevelBits, maskId) {
    const data = (ecLevelBits << 3) | maskId;
    let rem = data << 10;
    const gen = 0x537;
    for (let i = 14; i >= 10; i -= 1) {
      if ((rem >> i) & 1) rem ^= gen << (i - 10);
    }
    return ((data << 10) | rem) ^ 0x5412;
  }

  function bchVersionInfo(version) {
    let rem = version << 12;
    const gen = 0x1f25;
    for (let i = 17; i >= 12; i -= 1) {
      if ((rem >> i) & 1) rem ^= gen << (i - 12);
    }
    return (version << 12) | rem;
  }

  function placeFormatAndVersion(grid, version, ecLevelBits, maskId) {
    const size = grid.size;
    const fmt = bchFormatInfo(ecLevelBits, maskId);
    for (let i = 0; i < 15; i += 1) {
      const bit = (fmt >> i) & 1;
      if (i < 6) setFn(grid, i, 8, bit);
      else if (i < 8) setFn(grid, i + 1, 8, bit);
      else setFn(grid, size - 15 + i, 8, bit);

      if (i < 8) setFn(grid, 8, size - 1 - i, bit);
      else if (i < 9) setFn(grid, 8, 15 - i, bit);
      else setFn(grid, 8, 14 - i, bit);
    }
    setFn(grid, 4 * version + 9, 8, 1); // Dark module

    if (version >= 7) {
      const ver = bchVersionInfo(version);
      for (let i = 0; i < 18; i += 1) {
        const bit = (ver >> i) & 1;
        const r = Math.floor(i / 3);
        const c = size - 11 + (i % 3);
        setFn(grid, r, c, bit);
        setFn(grid, c, r, bit);
      }
    }
  }

  function maskFn(id, r, c) {
    switch (id) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    }
  }

  function penaltyScore(m, size) {
    let score = 0;
    // Rule 1: 5+ ô cùng màu liên tiếp theo hàng/cột
    for (let r = 0; r < size; r += 1) {
      let runC = 1;
      let runR = 1;
      for (let c = 1; c < size; c += 1) {
        if (m[r][c] === m[r][c - 1]) runR += 1;
        else { if (runR >= 5) score += 3 + (runR - 5); runR = 1; }
        if (m[c][r] === m[c - 1][r]) runC += 1;
        else { if (runC >= 5) score += 3 + (runC - 5); runC = 1; }
      }
      if (runR >= 5) score += 3 + (runR - 5);
      if (runC >= 5) score += 3 + (runC - 5);
    }
    // Rule 2: Khối 2x2 cùng màu
    for (let r = 0; r < size - 1; r += 1) {
      for (let c = 0; c < size - 1; c += 1) {
        const v = m[r][c];
        if (v === m[r][c + 1] && v === m[r + 1][c] && v === m[r + 1][c + 1]) score += 3;
      }
    }
    // Rule 3: Mẫu 1:1:3:1:1
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c <= size - 11; c += 1) {
        const rowHit = (
          m[r][c] === 1 && m[r][c + 1] === 0 && m[r][c + 2] === 1 && m[r][c + 3] === 1 && m[r][c + 4] === 1 && m[r][c + 5] === 0 && m[r][c + 6] === 1 &&
          ((m[r][c + 7] === 0 && m[r][c + 8] === 0 && m[r][c + 9] === 0 && m[r][c + 10] === 0) ||
           (c >= 4 && m[r][c - 1] === 0 && m[r][c - 2] === 0 && m[r][c - 3] === 0 && m[r][c - 4] === 0))
        );
        if (rowHit) score += 40;
      }
    }
    // Rule 4: Tỷ lệ ô đen
    let dark = 0;
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) if (m[r][c]) dark += 1;
    }
    const pct = (dark * 100) / (size * size);
    score += Math.floor(Math.abs(pct - 50) / 5) * 10;
    return score;
  }

  function encodeMatrix(text) {
    const str = String(text || "");
    if (!str) return { error: "Nhập nội dung hoặc URL để tạo mã QR." };

    const bytes = utf8Bytes(str);
    if (bytes.length > MAX_UTF8_BYTES) {
      return {
        error: "Nội dung dài " + bytes.length + " byte UTF-8 (vượt giới hạn " + MAX_UTF8_BYTES + " byte của QR offline). Hãy rút gọn hoặc dùng lệnh ngắn hơn.",
        byteLength: bytes.length
      };
    }

    const spec = selectVersion(bytes.length);
    if (!spec) {
      return { error: "Nội dung quá dài cho QR offline.", byteLength: bytes.length };
    }

    const version = spec[0];
    const ecLevelBits = spec[1];
    const size = 21 + 4 * (version - 1);
    const codewords = buildCodewords(bytes, spec);

    const bitStream = [];
    for (let i = 0; i < codewords.length; i += 1) {
      for (let b = 7; b >= 0; b -= 1) bitStream.push((codewords[i] >> b) & 1);
    }
    for (let i = 0; i < spec[7]; i += 1) bitStream.push(0);

    let bestMask = 0;
    let bestScore = Infinity;
    let bestMatrix = null;

    for (let maskId = 0; maskId < 8; maskId += 1) {
      const grid = createMatrix(size);
      drawFinder(grid, 0, 0);
      drawFinder(grid, 0, size - 7);
      drawFinder(grid, size - 7, 0);

      for (let i = 8; i < size - 8; i += 1) {
        setFn(grid, 6, i, i % 2 === 0);
        setFn(grid, i, 6, i % 2 === 0);
      }

      const align = ALIGN_POS[version] || [];
      for (let i = 0; i < align.length; i += 1) {
        for (let j = 0; j < align.length; j += 1) {
          const r = align[i];
          const c = align[j];
          if ((r <= 8 && c <= 8) || (r <= 8 && c >= size - 9) || (r >= size - 9 && c <= 8)) continue;
          drawAlignment(grid, r, c);
        }
      }

      placeFormatAndVersion(grid, version, ecLevelBits, maskId);

      // Đặt bit dữ liệu zig-zag từ phải sang trái
      let bitIdx = 0;
      let up = true;
      for (let col = size - 1; col >= 1; col -= 2) {
        if (col === 6) col -= 1;
        for (let step = 0; step < size; step += 1) {
          const r = up ? (size - 1 - step) : step;
          for (let dx = 0; dx < 2; dx += 1) {
            const c = col - dx;
            if (grid.fn[r][c]) continue;
            const rawBit = bitIdx < bitStream.length ? bitStream[bitIdx] : 0;
            bitIdx += 1;
            grid.m[r][c] = (rawBit ^ (maskFn(maskId, r, c) ? 1 : 0));
          }
        }
        up = !up;
      }

      const sc = penaltyScore(grid.m, size);
      if (sc < bestScore) {
        bestScore = sc;
        bestMask = maskId;
        bestMatrix = grid.m;
      }
    }

    return {
      version: version,
      ecc: ecLevelBits === 0 ? "M" : "L",
      mask: bestMask,
      size: size,
      quietZone: 4,
      byteLength: bytes.length,
      matrix: bestMatrix
    };
  }

  function $(id) { return document.getElementById(id); }

  function renderCanvas() {
    const input = $("qr-input");
    const canvas = $("qr-canvas");
    const errEl = $("qr-err");
    const countEl = $("qr-byte-count");
    const dlBtn = $("qr-download");
    if (!input || !canvas) return;

    const text = input.value;
    const bytes = utf8Bytes(text);
    const res = encodeMatrix(text);

    if (countEl) {
      countEl.textContent = bytes.length + " / " + MAX_UTF8_BYTES + " byte" +
        (res.version ? (" · V" + res.version + " (" + res.ecc + ")") : "");
    }

    if (res.error) {
      if (errEl) { errEl.textContent = res.error; errEl.hidden = false; }
      canvas.hidden = true;
      if (dlBtn) dlBtn.disabled = true;
      return;
    }

    if (errEl) { errEl.textContent = ""; errEl.hidden = true; }
    canvas.hidden = false;
    if (dlBtn) dlBtn.disabled = false;

    const totalModules = res.size + res.quietZone * 2;
    const cssSize = 264;
    const dpr = Math.max(1, Math.min(3, Math.ceil(window.devicePixelRatio || 1)));
    const scale = Math.max(4, Math.floor((cssSize * dpr) / totalModules));
    const pxSize = totalModules * scale;

    canvas.width = pxSize;
    canvas.height = pxSize;
    canvas.style.width = cssSize + "px";
    canvas.style.height = cssSize + "px";

    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, pxSize, pxSize);
    ctx.fillStyle = "#000000";

    for (let r = 0; r < res.size; r += 1) {
      for (let c = 0; c < res.size; c += 1) {
        if (res.matrix[r][c]) {
          ctx.fillRect((c + res.quietZone) * scale, (r + res.quietZone) * scale, scale, scale);
        }
      }
    }
  }

  function openModal(initialText) {
    const modal = $("qr-modal");
    const input = $("qr-input");
    if (!modal || !input) return;
    if (typeof initialText === "string") input.value = initialText;
    modal.hidden = false;
    renderCanvas();
    input.focus();
  }

  function closeModal() {
    const modal = $("qr-modal");
    if (modal) modal.hidden = true;
  }

  function bindEvents() {
    const openBtn = $("open-qr");
    if (openBtn) openBtn.addEventListener("click", () => openModal());

    const closeBtn = $("qr-close");
    if (closeBtn) closeBtn.addEventListener("click", closeModal);

    const modal = $("qr-modal");
    if (modal) {
      modal.addEventListener("click", (ev) => {
        if (ev.target === modal) closeModal();
      });
    }

    const input = $("qr-input");
    if (input) input.addEventListener("input", renderCanvas);

    const dlBtn = $("qr-download");
    if (dlBtn) {
      dlBtn.addEventListener("click", () => {
        const canvas = $("qr-canvas");
        if (!canvas || canvas.hidden) return;
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = "tnhan-rescue-qr.png";
        document.body.appendChild(a);
        a.click();
        a.remove();
        if (window.TNhanApp && window.TNhanApp.toast) window.TNhanApp.toast("Đã tải ảnh mã QR (.png)");
      });
    }

    document.addEventListener("click", (ev) => {
      const qrBtn = ev.target.closest("[data-qr]");
      if (qrBtn) {
        openModal(qrBtn.dataset.qr || "");
      }
    });

    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        const m = $("qr-modal");
        if (m && !m.hidden) closeModal();
      }
    });
  }

  bindEvents();

  window.TNhanQR = {
    encodeMatrix: encodeMatrix,
    utf8Bytes: utf8Bytes,
    openModal: openModal,
    closeModal: closeModal,
    MAX_UTF8_BYTES: MAX_UTF8_BYTES
  };
})();
