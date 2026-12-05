/**
 * Zero-Dependency Pure-JS ZIP Archive Builder (CRC32 + UTF-8 Filenames)
 * Enables instant offline Batch Export of dozens/hundreds of SVG files into a single .zip!
 */
(function (globalScope) {
  'use strict';

  // Precompute IEEE 802.3 CRC-32 table
  const CRC_TABLE = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    CRC_TABLE[n] = c >>> 0;
  }

  function crc32(bytes) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  function dosDateTime(date) {
    const d = date || new Date();
    const year = Math.max(1980, d.getFullYear());
    const dosTime = ((d.getHours() & 0x1F) << 11) |
                    ((d.getMinutes() & 0x3F) << 5) |
                    ((d.getSeconds() >> 1) & 0x1F);
    const dosDate = (((year - 1980) & 0x7F) << 9) |
                    (((d.getMonth() + 1) & 0x0F) << 5) |
                    (d.getDate() & 0x1F);
    return { dosTime, dosDate };
  }

  /**
   * Build a standard .zip Blob from an array of `{ name: string, content: string | Uint8Array }`
   */
  function createZipBlob(files) {
    const encoder = new TextEncoder();
    const { dosTime, dosDate } = dosDateTime(new Date());
    const usedNames = new Set();

    const localChunks = [];
    const centralChunks = [];
    let offset = 0;

    for (let i = 0; i < files.length; i++) {
      const item = files[i];
      let safeName = (item.name || `vector-${i + 1}.svg`).replace(/[\\:*?"<>|]/g, '_');
      if (usedNames.has(safeName.toLowerCase())) {
        const dot = safeName.lastIndexOf('.');
        const base = dot > 0 ? safeName.slice(0, dot) : safeName;
        const ext = dot > 0 ? safeName.slice(dot) : '.svg';
        let suffix = 2;
        while (usedNames.has(`${base}-${suffix}${ext}`.toLowerCase())) suffix++;
        safeName = `${base}-${suffix}${ext}`;
      }
      usedNames.add(safeName.toLowerCase());

      const nameBytes = encoder.encode(safeName);
      const dataBytes = typeof item.content === 'string'
        ? encoder.encode(item.content)
        : item.content;

      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + filename)
      const localHeader = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(localHeader.buffer);
      lv.setUint32(0, 0x04034B50, true); // Signature
      lv.setUint16(4, 20, true);         // Version needed (2.0)
      lv.setUint16(6, 0x0800, true);     // General purpose bit flag: bit 11 = UTF-8 filename!
      lv.setUint16(8, 0, true);          // Compression: 0 = Store (instant, zero CPU overhead)
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);      // Compressed size
      lv.setUint32(22, size, true);      // Uncompressed size
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);         // Extra field length
      localHeader.set(nameBytes, 30);

      localChunks.push(localHeader, dataBytes);

      // Central Directory Header (46 bytes + filename)
      const centralHeader = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(centralHeader.buffer);
      cv.setUint32(0, 0x02014B50, true); // Signature
      cv.setUint16(4, 20, true);         // Version made by
      cv.setUint16(6, 20, true);         // Version needed
      cv.setUint16(8, 0x0800, true);     // UTF-8 flag
      cv.setUint16(10, 0, true);         // Compression: Store
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);         // Extra len
      cv.setUint16(32, 0, true);         // Comment len
      cv.setUint16(34, 0, true);         // Disk number
      cv.setUint16(36, 0, true);         // Internal attrs
      cv.setUint32(38, 0, true);         // External attrs
      cv.setUint32(42, offset, true);    // Relative offset of local header
      centralHeader.set(nameBytes, 46);

      centralChunks.push(centralHeader);
      offset += localHeader.length + size;
    }

    let centralSize = 0;
    for (const c of centralChunks) centralSize += c.length;

    // End of Central Directory Record (22 bytes)
    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054B50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, files.length, true);
    ev.setUint16(10, files.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    return new Blob([...localChunks, ...centralChunks, eocd], { type: 'application/zip' });
  }

  function triggerBlobDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }

  function downloadSvgFile(svgString, baseName) {
    const cleanBase = (baseName || 'vector').replace(/\.[^.]+$/, '');
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    triggerBlobDownload(blob, `${cleanBase}.svg`);
  }

  globalScope.ZipExporter = {
    createZipBlob,
    triggerBlobDownload,
    downloadSvgFile
  };
})(typeof self !== 'undefined' ? self : window);
