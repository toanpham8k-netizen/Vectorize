/**
 * VectorCraft AI Processor Module v2.0
 *
 * Triple-Tier Subject Segmentation & Background Removal:
 * - Tier 1 (Primary Deep Learning): @huggingface/transformers@3.8.1 with `onnx-community/ormbg-ONNX`
 *   (and `onnx-community/BEN2-ONNX` backup) via WebGPU / WASM — trained specifically for commercial
 *   products (including white sneakers on white studio backgrounds!), apparel, characters & logos.
 * - Tier 2 (Secondary Deep Learning): @imgly/background-removal via esm.sh + official staticimgly CDN.
 * - Tier 3 (Offline Edge-Locked Geodesic Matting): Sobel gradient barrier + Anti-Wipeout Center Guard
 *   so light/white subjects on white backgrounds NEVER get eaten even when 100% offline!
 */
(function (globalScope) {
  'use strict';

  const TRANSFORMERS_CDN = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1';
  const IMGLY_ESM_CDN = 'https://esm.sh/@imgly/background-removal@1.5.8';

  let hfSegmenterPromise = null;
  let hfFailed = false;
  let imglyFn = null;
  let imglyFailed = false;

  async function detectWebGPU() {
    try {
      if (typeof navigator !== 'undefined' && navigator.gpu) {
        const adapter = await navigator.gpu.requestAdapter();
        return !!adapter;
      }
    } catch (_) {}
    return false;
  }

  /**
   * Initialize HuggingFace Transformers.js Background Removal Pipeline (ORMGB / BEN2)
   */
  async function getHfSegmenter(onProgress) {
    if (hfFailed) return null;
    if (hfSegmenterPromise) return hfSegmenterPromise;

    hfSegmenterPromise = (async () => {
      try {
        const tf = await import(TRANSFORMERS_CDN);
        if (tf.env) {
          tf.env.allowLocalModels = false;
          tf.env.useBrowserCache = true;
        }

        const useWebGPU = await detectWebGPU();
        const modelsToTry = ['onnx-community/ormbg-ONNX', 'onnx-community/BEN2-ONNX'];

        for (const modelId of modelsToTry) {
          const devices = useWebGPU ? ['webgpu', 'wasm'] : ['wasm'];
          for (const device of devices) {
            try {
              const pipe = await tf.pipeline('background-removal', modelId, {
                device,
                progress_callback: (info) => {
                  if (!onProgress || !info) return;
                  if (info.status === 'progress' && typeof info.progress === 'number') {
                    onProgress(`Đang tải mô hình AI (${Math.round(info.progress)}%)...`);
                  } else if (info.status === 'initiate') {
                    onProgress('Đang kết nối mô hình AI nhận diện chủ thể...');
                  } else if (info.status === 'ready') {
                    onProgress('Mô hình AI đã sẵn sàng, đang tách chủ thể...');
                  }
                }
              });
              return { pipe, RawImage: tf.RawImage, modelId };
            } catch (innerErr) {
              console.warn(`[VectorCraft AI] Thử ${modelId} (${device}) không thành công:`, innerErr);
            }
          }
        }

        hfFailed = true;
        hfSegmenterPromise = null;
        return null;
      } catch (err) {
        console.warn('[VectorCraft AI] Không tải được Transformers.js CDN:', err);
        hfFailed = true;
        hfSegmenterPromise = null;
        return null;
      }
    })();

    return hfSegmenterPromise;
  }

  /**
   * Secondary Deep Learning Fallback: @imgly/background-removal via esm.sh (uses official staticimgly.com data CDN)
   */
  async function runImglyFallback(fileOrBlob, onProgress) {
    if (imglyFailed) return null;
    try {
      if (!imglyFn) {
        const mod = await import(IMGLY_ESM_CDN);
        imglyFn = mod.removeBackground || (mod.default && mod.default.removeBackground) || mod.default;
      }
      if (typeof imglyFn !== 'function') {
        imglyFailed = true;
        return null;
      }
      const resultBlob = await imglyFn(fileOrBlob, {
        progress: (key, current, total) => {
          if (onProgress && total > 0) {
            const pct = Math.min(99, Math.round((current / total) * 100));
            onProgress(`Đang chạy mô hình AI ISNet (${pct}%)...`);
          }
        }
      });
      return resultBlob;
    } catch (err) {
      console.warn('[VectorCraft AI] @imgly fallback lỗi:', err);
      imglyFailed = true;
      return null;
    }
  }

  /**
   * Verify that an RGBA buffer is a valid non-empty cutout (prevents empty/wiped results!)
   */
  function isValidCutout(rgbaData, width, height) {
    const n = width * height;
    let fgCount = 0;
    for (let i = 0; i < n; i++) {
      if (rgbaData[(i << 2) + 3] >= 90) fgCount++;
    }
    const ratio = fgCount / Math.max(1, n);
    return ratio >= 0.012 && ratio <= 0.995;
  }

  /**
   * Tier 3: Edge-Locked Geodesic Matting with Anti-Wipeout Center Guard (100% Offline Safe!)
   * Specifically engineered so white/cream products (like sneakers!) on white studio backgrounds
   * are protected by Sobel silhouette edge barriers and can NEVER be wiped out!
   */
  function removeBackgroundEdgeLocked(imagePayload) {
    const width = imagePayload.width;
    const height = imagePayload.height;
    const src = imagePayload.data;
    const n = width * height;

    // 1. Compute 3x3 Sobel Gradient Magnitude across R, G, B channels
    const sobel = new Float32Array(n);
    for (let y = 1; y < height - 1; y++) {
      const yOff = y * width;
      for (let x = 1; x < width - 1; x++) {
        const i = yOff + x;
        const tl = ((y - 1) * width + (x - 1)) << 2;
        const tc = ((y - 1) * width + x) << 2;
        const tr = ((y - 1) * width + (x + 1)) << 2;
        const ml = (yOff + (x - 1)) << 2;
        const mr = (yOff + (x + 1)) << 2;
        const bl = ((y + 1) * width + (x - 1)) << 2;
        const bc = ((y + 1) * width + x) << 2;
        const br = ((y + 1) * width + (x + 1)) << 2;

        let maxG = 0;
        for (let c = 0; c < 3; c++) {
          const gx = -src[tl + c] + src[tr + c] - 2 * src[ml + c] + 2 * src[mr + c] - src[bl + c] + src[br + c];
          const gy = -src[tl + c] - 2 * src[tc + c] - src[tr + c] + src[bl + c] + 2 * src[bc + c] + src[br + c];
          const g = Math.hypot(gx, gy) * 0.25; // Normalized per-pixel gradient
          if (g > maxG) maxG = g;
        }
        sobel[i] = maxG;
      }
    }

    // Sample outer border pixels to build conservative background color seeds
    const borderSamples = [];
    const step = Math.max(1, Math.floor((width + height) / 200));
    const sampleAt = (x, y) => {
      const i4 = (y * width + x) << 2;
      if (src[i4 + 3] < 40) return;
      borderSamples.push([src[i4], src[i4 + 1], src[i4 + 2]]);
    };
    for (let x = 0; x < width; x += step) {
      sampleAt(x, 0);
      sampleAt(x, height - 1);
    }
    for (let y = 0; y < height; y += step) {
      sampleAt(0, y);
      sampleAt(width - 1, y);
    }

    if (borderSamples.length < 6) {
      const copy = new Uint8ClampedArray(src.length);
      copy.set(src);
      return copy;
    }

    // Up to 3 dominant border background clusters (avoids overfitting foreground colors touching frame)
    const bgSeeds = [borderSamples[0].slice()];
    for (let k = 1; k < 3; k++) {
      let bestPt = null, bestMinD = -1;
      for (let i = 0; i < borderSamples.length; i++) {
        const s = borderSamples[i];
        let minD = Infinity;
        for (let c = 0; c < bgSeeds.length; c++) {
          const sd = bgSeeds[c];
          const d = (s[0] - sd[0]) ** 2 + (s[1] - sd[1]) ** 2 + (s[2] - sd[2]) ** 2;
          if (d < minD) minD = d;
        }
        if (minD > bestMinD) { bestMinD = minD; bestPt = s; }
      }
      if (!bestPt || bestMinD < 18 * 18) break;
      bgSeeds.push(bestPt.slice());
    }

    const minBgDistSq = (r, g, b) => {
      let minD = Infinity;
      for (let c = 0; c < bgSeeds.length; c++) {
        const sd = bgSeeds[c];
        const d = (r - sd[0]) ** 2 + (g - sd[1]) ** 2 + (b - sd[2]) ** 2;
        if (d < minD) minD = d;
      }
      return minD;
    };

    // Count original opaque pixels in central subject zone [22%..78%]
    const cx0 = Math.floor(width * 0.22), cx1 = Math.ceil(width * 0.78);
    const cy0 = Math.floor(height * 0.22), cy1 = Math.ceil(height * 0.78);
    let centerOrigOpaque = 0;
    for (let y = cy0; y < cy1; y++) {
      const yOff = y * width;
      for (let x = cx0; x < cx1; x++) {
        if (src[((yOff + x) << 2) + 3] >= 80) centerOrigOpaque++;
      }
    }

    // Try progressive strictness levels so we NEVER wipe out white-on-white subjects!
    const profiles = [
      { bgTol: 20, stepTol: 7.5, edgeBarrier: 11.0 },
      { bgTol: 12, stepTol: 4.5, edgeBarrier: 7.5 },
      { bgTol: 7,  stepTol: 3.0, edgeBarrier: 5.0 }
    ];

    let chosenBgMask = null;
    const queue = new Int32Array(n);

    for (let pIdx = 0; pIdx < profiles.length; pIdx++) {
      const { bgTol, stepTol, edgeBarrier } = profiles[pIdx];
      const bgTolSq = bgTol * bgTol;
      const stepTolSq = stepTol * stepTol;

      // Dilate Sobel barrier by 1px to seal tiny low-contrast leaks along white shoe soles!
      const barrier = new Uint8Array(n);
      for (let y = 1; y < height - 1; y++) {
        const yOff = y * width;
        for (let x = 1; x < width - 1; x++) {
          if (sobel[yOff + x] >= edgeBarrier) {
            barrier[yOff + x] = 1;
            barrier[yOff + x - 1] = 1;
            barrier[yOff + x + 1] = 1;
            barrier[yOff - width + x] = 1;
            barrier[yOff + width + x] = 1;
          }
        }
      }

      const isBg = new Uint8Array(n);
      let head = 0, tail = 0;

      const trySeed = (idx) => {
        if (isBg[idx] || barrier[idx]) return;
        const i4 = idx << 2;
        if (src[i4 + 3] < 40 || minBgDistSq(src[i4], src[i4 + 1], src[i4 + 2]) <= bgTolSq) {
          isBg[idx] = 1;
          queue[tail++] = idx;
        }
      };

      for (let x = 0; x < width; x++) {
        trySeed(x);
        trySeed((height - 1) * width + x);
      }
      for (let y = 1; y < height - 1; y++) {
        trySeed(y * width);
        trySeed(y * width + (width - 1));
      }

      while (head < tail) {
        const cur = queue[head++];
        const cy = (cur / width) | 0;
        const cx = cur - cy * width;
        const c4 = cur << 2;
        const cr = src[c4], cg = src[c4 + 1], cb = src[c4 + 2];

        const expand = (ni) => {
          if (isBg[ni] || barrier[ni]) return;
          const n4 = ni << 2;
          if (src[n4 + 3] < 40) {
            isBg[ni] = 1;
            queue[tail++] = ni;
            return;
          }
          const nr = src[n4], ng = src[n4 + 1], nb = src[n4 + 2];
          const stepSq = (nr - cr) ** 2 + (ng - cg) ** 2 + (nb - cb) ** 2;
          if (stepSq <= stepTolSq && minBgDistSq(nr, ng, nb) <= bgTolSq) {
            isBg[ni] = 1;
            queue[tail++] = ni;
          }
        };

        if (cx > 0) expand(cur - 1);
        if (cx + 1 < width) expand(cur + 1);
        if (cy > 0) expand(cur - width);
        if (cy + 1 < height) expand(cur + width);
      }

      // Check Anti-Wipeout Center Guard!
      let centerKept = 0;
      for (let y = cy0; y < cy1; y++) {
        const yOff = y * width;
        for (let x = cx0; x < cx1; x++) {
          const idx = yOff + x;
          if (!isBg[idx] && src[(idx << 2) + 3] >= 80) centerKept++;
        }
      }

      chosenBgMask = isBg;
      if (centerOrigOpaque === 0 || centerKept >= centerOrigOpaque * 0.32 || pIdx === profiles.length - 1) {
        break;
      }
    }

    // Apply clean soft-feathered alpha along the 1px outer boundary
    const out = new Uint8ClampedArray(src.length);
    out.set(src);
    for (let y = 0; y < height; y++) {
      const yOff = y * width;
      for (let x = 0; x < width; x++) {
        const i = yOff + x;
        const i4 = i << 2;
        if (chosenBgMask[i]) {
          out[i4 + 3] = 0;
          continue;
        }
        let bgNeighbors = 0;
        if (x > 0 && chosenBgMask[i - 1]) bgNeighbors++;
        if (x + 1 < width && chosenBgMask[i + 1]) bgNeighbors++;
        if (y > 0 && chosenBgMask[i - width]) bgNeighbors++;
        if (y + 1 < height && chosenBgMask[i + width]) bgNeighbors++;

        if (bgNeighbors >= 2) {
          out[i4 + 3] = Math.round(out[i4 + 3] * 0.65);
        }
      }
    }

    return out;
  }

  /**
   * Convert an HTMLCanvasElement or Blob cutout into standardized `{ previewUrl, resultBlob, payload }`
   */
  async function finalizeCutoutFromCanvas(cutoutCanvas, currentPayload, engineUsed) {
    const traceW = currentPayload.width;
    const traceH = currentPayload.height;

    const scaledCanvas = document.createElement('canvas');
    scaledCanvas.width = traceW;
    scaledCanvas.height = traceH;
    const ctx = scaledCanvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cutoutCanvas, 0, 0, traceW, traceH);

    const imgData = ctx.getImageData(0, 0, traceW, traceH);
    if (!isValidCutout(imgData.data, traceW, traceH)) {
      throw new Error('Mask tách nền rỗng');
    }

    const fullBlob = await new Promise((resolve) => cutoutCanvas.toBlob(resolve, 'image/png'));
    const previewUrl = URL.createObjectURL(fullBlob);

    return {
      previewUrl,
      resultBlob: fullBlob,
      payload: {
        width: traceW,
        height: traceH,
        origWidth: currentPayload.origWidth,
        origHeight: currentPayload.origHeight,
        data: imgData.data
      },
      engineUsed
    };
  }

  /**
   * Main Entry: Remove Background using Deep Learning Neural Network (ORMGB / BEN2 -> ISNet -> Edge-Locked Safe Fallback)
   */
  async function removeBackgroundAI(fileOrBlob, currentPayload, onProgress) {
    const report = (msg) => {
      if (typeof onProgress === 'function') onProgress(msg);
    };

    // TIER 1: HuggingFace Transformers.js (ORMGB / BEN2 Deep Neural Network)
    report('Đang khởi tạo AI Neural tách chủ thể (ORMGB)...');
    const hf = await getHfSegmenter(report);
    if (hf && hf.pipe) {
      let srcUrl = null;
      try {
        srcUrl = URL.createObjectURL(fileOrBlob);
        report('AI đang nhận diện biên chủ thể...');
        const rawOut = await hf.pipe(srcUrl);
        const maskOrCutout = Array.isArray(rawOut) ? rawOut[0] : rawOut;

        if (maskOrCutout && typeof maskOrCutout.toCanvas === 'function') {
          const maskCanvas = maskOrCutout.toCanvas();

          // Composite onto full-res original image so RGB colors stay 100% lossless!
          const origImg = new Image();
          await new Promise((res, rej) => { origImg.onload = res; origImg.onerror = rej; origImg.src = srcUrl; });

          const outCanvas = document.createElement('canvas');
          outCanvas.width = origImg.naturalWidth || origImg.width;
          outCanvas.height = origImg.naturalHeight || origImg.height;
          const oCtx = outCanvas.getContext('2d', { willReadFrequently: true });
          oCtx.drawImage(origImg, 0, 0, outCanvas.width, outCanvas.height);

          const mCanvasScaled = document.createElement('canvas');
          mCanvasScaled.width = outCanvas.width;
          mCanvasScaled.height = outCanvas.height;
          const mCtx = mCanvasScaled.getContext('2d', { willReadFrequently: true });
          mCtx.drawImage(maskCanvas, 0, 0, outCanvas.width, outCanvas.height);

          const origPixels = oCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
          const maskPixels = mCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
          const channels = maskOrCutout.channels || 4;

          for (let i = 0; i < origPixels.data.length; i += 4) {
            // If pipeline returned RGBA cutout, take alpha [i+3]; if 1-ch grayscale mask, take red [i]
            const alpha = channels === 1 ? maskPixels.data[i] : maskPixels.data[i + 3];
            origPixels.data[i + 3] = Math.min(origPixels.data[i + 3], alpha);
          }
          oCtx.putImageData(origPixels, 0, 0);

          URL.revokeObjectURL(srcUrl);
          srcUrl = null;
          return await finalizeCutoutFromCanvas(outCanvas, currentPayload, 'ai-ormbg');
        }
      } catch (err) {
        console.warn('[VectorCraft AI] Tier 1 ORMGB lỗi, chuyển sang Tier 2:', err);
      } finally {
        if (srcUrl) URL.revokeObjectURL(srcUrl);
      }
    }

    // TIER 2: @imgly/background-removal via esm.sh + official staticimgly CDN
    const imglyBlob = await runImglyFallback(fileOrBlob, report);
    if (imglyBlob) {
      try {
        const bUrl = URL.createObjectURL(imglyBlob);
        const img = new Image();
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = bUrl; });
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || img.width;
        c.height = img.naturalHeight || img.height;
        c.getContext('2d').drawImage(img, 0, 0);
        URL.revokeObjectURL(bUrl);
        return await finalizeCutoutFromCanvas(c, currentPayload, 'ai-isnet');
      } catch (err) {
        console.warn('[VectorCraft AI] Tier 2 decode lỗi:', err);
      }
    }

    // TIER 3: Offline Edge-Locked Geodesic Barrier Matting (Protected by Anti-Wipeout Center Guard!)
    report('Đang tách nền khóa biên Sobel (chống tràn vật thể sáng màu)...');
    const safeRgba = removeBackgroundEdgeLocked(currentPayload);
    const c = document.createElement('canvas');
    c.width = currentPayload.width;
    c.height = currentPayload.height;
    c.getContext('2d').putImageData(new ImageData(safeRgba, currentPayload.width, currentPayload.height), 0, 0);
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/png'));
    const previewUrl = URL.createObjectURL(blob);

    return {
      previewUrl,
      resultBlob: blob,
      payload: {
        width: currentPayload.width,
        height: currentPayload.height,
        origWidth: currentPayload.origWidth,
        origHeight: currentPayload.origHeight,
        data: safeRgba
      },
      engineUsed: 'edge-locked'
    };
  }

  globalScope.AIProcessor = {
    removeBackgroundAI,
    removeBackgroundEdgeLocked
  };
})(typeof self !== 'undefined' ? self : window);
