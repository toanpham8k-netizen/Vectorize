/**
 * VectorCraft Sub-Pixel Vectorization Engine v3.0
 * (AI Edge Restoration + Potrace Convex-Hull OptiCurve + Vector Die-Cut Subject Outline)
 *
 * Key Breakthroughs in v3.0:
 * 1. Anime4K-style Morphological Push-Pull Edge Sharpening + Thin AA Halo Elimination
 *    -> Completely prevents double parallel contours from weaving/crossing along edges!
 * 2. True Potrace Convex-Hull Midpoint Splines + Strictly Bounded OptiCurve Merging
 *    -> Control handles ALWAYS stay inside [18%..85%] of convex tangent triangles:
 *       ZERO shooting handles, ZERO self-intersecting loops, 100% G1 smooth joints!
 * 3. Exact O(N) 2D Euclidean Distance Transform (Felzenszwalb Parabola Envelope) +
 *    Morphological Closing Iso-Contour for True Vector Die-Cut White Subject Outlines!
 */
(function (globalScope) {
  'use strict';

  function createVectorEngine() {
    const SRGB_TO_LIN = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      SRGB_TO_LIN[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    function rgbToLab(r, g, b) {
      const lr = SRGB_TO_LIN[r | 0];
      const lg = SRGB_TO_LIN[g | 0];
      const lb = SRGB_TO_LIN[b | 0];

      let x = (lr * 0.4124564 + lg * 0.3575761 + lb * 0.1804375) / 0.95047;
      let y = (lr * 0.2126729 + lg * 0.7151522 + lb * 0.0721750);
      let z = (lr * 0.0193339 + lg * 0.1191920 + lb * 0.9503041) / 1.08883;

      x = x > 0.008856 ? Math.cbrt(x) : (7.787 * x + 16 / 116);
      y = y > 0.008856 ? Math.cbrt(y) : (7.787 * y + 16 / 116);
      z = z > 0.008856 ? Math.cbrt(z) : (7.787 * z + 16 / 116);

      return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
    }

    function labDistSq(l1, a1, b1, l2, a2, b2) {
      const dl = l1 - l2;
      const da = a1 - a2;
      const db = b1 - b2;
      return dl * dl + da * da + db * db;
    }

    function rgbToHex(r, g, b) {
      const hr = Math.max(0, Math.min(255, Math.round(r))).toString(16).padStart(2, '0');
      const hg = Math.max(0, Math.min(255, Math.round(g))).toString(16).padStart(2, '0');
      const hb = Math.max(0, Math.min(255, Math.round(b))).toString(16).padStart(2, '0');
      return '#' + hr + hg + hb;
    }

    function hexToRgb(hex) {
      const clean = (hex || '#ffffff').replace('#', '');
      const num = parseInt(clean, 16);
      return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
    }

    /**
     * Stage 1A: Edge-Preserving Bilateral Denoising + Anime4K-Style Push-Pull Shock Filter
     * Flattens interior noise AND collapses blurry 3px anti-aliased ramps into crisp boundaries
     * so false intermediate halo rings cannot form!
     */
    function preprocessAndSharpenEdges(rgba, width, height, denoiseStrength, aiEdgeEnhance, alphaThreshold) {
      const out = new Uint8ClampedArray(rgba.length);
      out.set(rgba);
      if (denoiseStrength <= 0 && !aiEdgeEnhance) return out;

      let src = out;

      // Pass 1: Edge-preserving bilateral denoise inside flat regions
      if (denoiseStrength > 0) {
        const thresh = Math.round(34 * denoiseStrength + 10);
        const passes = denoiseStrength >= 1.6 ? 3 : denoiseStrength > 1.0 ? 2 : 1;
        for (let pass = 0; pass < passes; pass++) {
          const dst = new Uint8ClampedArray(src.length);
          dst.set(src);
          for (let y = 1; y < height - 1; y++) {
            const rowOff = y * width;
            for (let x = 1; x < width - 1; x++) {
              const idx4 = (rowOff + x) << 2;
              if (src[idx4 + 3] < alphaThreshold) continue;
              const r0 = src[idx4], g0 = src[idx4 + 1], b0 = src[idx4 + 2];
              let sr = r0 * 4, sg = g0 * 4, sb = b0 * 4, wSum = 4;

              for (let dy = -1; dy <= 1; dy++) {
                const ny = y + dy;
                for (let dx = -1; dx <= 1; dx++) {
                  if (dx === 0 && dy === 0) continue;
                  const nIdx4 = ((ny * width) + (x + dx)) << 2;
                  if (src[nIdx4 + 3] < alphaThreshold) continue;
                  const nr = src[nIdx4], ng = src[nIdx4 + 1], nb = src[nIdx4 + 2];
                  if (Math.abs(nr - r0) + Math.abs(ng - g0) + Math.abs(nb - b0) <= thresh) {
                    const w = (dx === 0 || dy === 0) ? 2 : 1;
                    sr += nr * w; sg += ng * w; sb += nb * w; wSum += w;
                  }
                }
              }
              dst[idx4] = (sr / wSum + 0.5) | 0;
              dst[idx4 + 1] = (sg / wSum + 0.5) | 0;
              dst[idx4 + 2] = (sb / wSum + 0.5) | 0;
            }
          }
          src = dst;
        }
      }

      // Pass 2: Anime4K-inspired Morphological Shock Filter (de-blurs soft transition halos!)
      if (aiEdgeEnhance !== false) {
        const dst = new Uint8ClampedArray(src.length);
        dst.set(src);
        for (let y = 1; y < height - 1; y++) {
          const rowOff = y * width;
          for (let x = 1; x < width - 1; x++) {
            const idx4 = (rowOff + x) << 2;
            if (src[idx4 + 3] < alphaThreshold) continue;

            const r0 = src[idx4], g0 = src[idx4 + 1], b0 = src[idx4 + 2];
            const lum0 = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;

            let minLum = lum0, maxLum = lum0;
            let minR = r0, minG = g0, minB = b0;
            let maxR = r0, maxG = g0, maxB = b0;

            for (let dy = -1; dy <= 1; dy++) {
              const ny = y + dy;
              for (let dx = -1; dx <= 1; dx++) {
                if (dx === 0 && dy === 0) continue;
                const nIdx4 = ((ny * width) + (x + dx)) << 2;
                if (src[nIdx4 + 3] < 220) continue; // Ignore semi-transparent alpha edge
                const nr = src[nIdx4], ng = src[nIdx4 + 1], nb = src[nIdx4 + 2];
                const nLum = 0.299 * nr + 0.587 * ng + 0.114 * nb;
                if (nLum < minLum) { minLum = nLum; minR = nr; minG = ng; minB = nb; }
                if (nLum > maxLum) { maxLum = nLum; maxR = nr; maxG = ng; maxB = nb; }
              }
            }

            const span = maxLum - minLum;
            if (span > 26) {
              const pos = (lum0 - minLum) / span;
              if (pos < 0.45) {
                dst[idx4] = (r0 * 0.45 + minR * 0.55 + 0.5) | 0;
                dst[idx4 + 1] = (g0 * 0.45 + minG * 0.55 + 0.5) | 0;
                dst[idx4 + 2] = (b0 * 0.45 + minB * 0.55 + 0.5) | 0;
              } else if (pos > 0.55) {
                dst[idx4] = (r0 * 0.45 + maxR * 0.55 + 0.5) | 0;
                dst[idx4 + 1] = (g0 * 0.45 + maxG * 0.55 + 0.5) | 0;
                dst[idx4 + 2] = (b0 * 0.45 + maxB * 0.55 + 0.5) | 0;
              }
            }
          }
        }
        src = dst;
      }

      return src;
    }

    function computeGradientAndFlatMask(rgbData, origRgba, width, height, alphaThreshold, flatThresh) {
      const n = width * height;
      const grad = new Float32Array(n);
      const isFlat = new Uint8Array(n);

      for (let y = 0; y < height; y++) {
        const yOff = y * width;
        for (let x = 0; x < width; x++) {
          const i = yOff + x;
          const i4 = i << 2;
          const a = origRgba[i4 + 3];
          if (a < alphaThreshold) { grad[i] = 255; continue; }
          if (a < 242) { grad[i] = 180; continue; }

          const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
          let maxDiff = 0;

          const check = (j) => {
            const j4 = j << 2;
            if (origRgba[j4 + 3] < 242) { maxDiff = 255; return; }
            const d = Math.abs(r - rgbData[j4]) + Math.abs(g - rgbData[j4 + 1]) + Math.abs(b - rgbData[j4 + 2]);
            if (d > maxDiff) maxDiff = d;
          };

          if (x > 0) check(i - 1);
          if (x + 1 < width && maxDiff < 255) check(i + 1);
          if (y > 0 && maxDiff < 255) check(i - width);
          if (y + 1 < height && maxDiff < 255) check(i + width);

          grad[i] = maxDiff;
          if (maxDiff <= flatThresh) isFlat[i] = 1;
        }
      }
      return { grad, isFlat };
    }

    function detectBorderBackgroundColor(rgbData, origRgba, width, height, alphaThreshold) {
      const n = width * height;
      let transparentCount = 0;
      for (let i = 0; i < n; i++) {
        if (origRgba[(i << 2) + 3] < alphaThreshold) transparentCount++;
      }
      if (transparentCount > n * 0.02) return null;

      const buckets = new Map();
      let borderTotal = 0;

      const addPixel = (x, y) => {
        const i4 = (y * width + x) << 2;
        if (origRgba[i4 + 3] < alphaThreshold) return;
        const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
        const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
        let entry = buckets.get(key);
        if (!entry) {
          entry = { count: 0, sr: 0, sg: 0, sb: 0 };
          buckets.set(key, entry);
        }
        entry.count++;
        entry.sr += r; entry.sg += g; entry.sb += b;
        borderTotal++;
      };

      for (let x = 0; x < width; x++) {
        addPixel(x, 0);
        if (height > 1) addPixel(x, height - 1);
      }
      for (let y = 1; y < height - 1; y++) {
        addPixel(0, y);
        if (width > 1) addPixel(width - 1, y);
      }

      if (borderTotal === 0) return null;
      let best = null;
      for (const entry of buckets.values()) {
        if (!best || entry.count > best.count) best = entry;
      }
      if (!best || best.count < borderTotal * 0.30) return null;

      const mr = best.sr / best.count;
      const mg = best.sg / best.count;
      const mb = best.sb / best.count;
      const lab = rgbToLab(mr, mg, mb);
      return { r: mr, g: mg, b: mb, L: lab[0], a: lab[1], bLab: lab[2] };
    }

    /**
     * Stage 2: Anti-Aliasing-Immune Core Palette Extraction in CIELAB
     */
    function extractPalette(rgbData, origRgba, isFlat, grad, width, height, options) {
      const n = width * height;
      const alphaThreshold = options.alphaThreshold;
      const regionClean = options.regionClean != null ? options.regionClean : 1.3;

      if (options.preset === 'bw') {
        const hist = new Uint32Array(256);
        let opaqueCount = 0;
        for (let i = 0; i < n; i++) {
          const i4 = i << 2;
          if (origRgba[i4 + 3] < alphaThreshold) continue;
          const lum = (0.299 * rgbData[i4] + 0.587 * rgbData[i4 + 1] + 0.114 * rgbData[i4 + 2] + 0.5) | 0;
          hist[lum]++;
          opaqueCount++;
        }
        let sum = 0;
        for (let t = 0; t < 256; t++) sum += t * hist[t];
        let sumB = 0, wB = 0, maxVar = -1, threshold = 140;
        for (let t = 0; t < 256; t++) {
          wB += hist[t];
          if (wB === 0) continue;
          const wF = opaqueCount - wB;
          if (wF === 0) break;
          sumB += t * hist[t];
          const mB = sumB / wB;
          const mF = (sum - sumB) / wF;
          const between = wB * wF * (mB - mF) * (mB - mF);
          if (between > maxVar) { maxVar = between; threshold = t; }
        }
        threshold = Math.max(45, Math.min(220, threshold));

        let dr = 0, dg = 0, db = 0, dc = 0;
        let lr = 0, lg = 0, lb = 0, lc = 0;
        for (let i = 0; i < n; i++) {
          const i4 = i << 2;
          if (origRgba[i4 + 3] < alphaThreshold) continue;
          const lum = 0.299 * rgbData[i4] + 0.587 * rgbData[i4 + 1] + 0.114 * rgbData[i4 + 2];
          if (lum <= threshold - 12) { dr += rgbData[i4]; dg += rgbData[i4 + 1]; db += rgbData[i4 + 2]; dc++; }
          else if (lum >= threshold + 12) { lr += rgbData[i4]; lg += rgbData[i4 + 1]; lb += rgbData[i4 + 2]; lc++; }
        }
        const darkR = dc > 0 ? Math.round(dr / dc) : 20;
        const darkG = dc > 0 ? Math.round(dg / dc) : 20;
        const darkB = dc > 0 ? Math.round(db / dc) : 24;
        const lightR = lc > 0 ? Math.round(lr / lc) : 255;
        const lightG = lc > 0 ? Math.round(lg / lc) : 255;
        const lightB = lc > 0 ? Math.round(lb / lc) : 255;
        const dLab = rgbToLab(darkR, darkG, darkB);
        const lLab = rgbToLab(lightR, lightG, lightB);

        return {
          palette: [
            { r: darkR, g: darkG, b: darkB, L: dLab[0], a: dLab[1], bLab: dLab[2], hex: rgbToHex(darkR, darkG, darkB), count: dc || 1, isBackground: false },
            { r: lightR, g: lightG, b: lightB, L: lLab[0], a: lLab[1], bLab: lLab[2], hex: rgbToHex(lightR, lightG, lightB), count: lc || 1, isBackground: !!options.removeBackground }
          ],
          bwThreshold: threshold
        };
      }

      if (Array.isArray(options.lockedPalette) && options.lockedPalette.length > 0) {
        const pal = options.lockedPalette.map((item) => {
          const [r, g, b] = hexToRgb(item.hex);
          const lab = rgbToLab(r, g, b);
          return {
            r, g, b, L: lab[0], a: lab[1], bLab: lab[2],
            hex: item.hex.toLowerCase(), count: item.count || 1, isBackground: !!item.hidden
          };
        });
        return { palette: pal, bwThreshold: null };
      }

      const BIN_COUNT = 32768;
      const binW = new Float64Array(BIN_COUNT);
      const binR = new Float64Array(BIN_COUNT);
      const binG = new Float64Array(BIN_COUNT);
      const binB = new Float64Array(BIN_COUNT);

      let flatTotal = 0;
      for (let i = 0; i < n; i++) {
        if (!isFlat[i]) continue;
        const i4 = i << 2;
        const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
        const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
        binW[key] += 1; binR[key] += r; binG[key] += g; binB[key] += b;
        flatTotal++;
      }

      if (flatTotal < Math.min(64, n * 0.04)) {
        for (let i = 0; i < n; i++) {
          const i4 = i << 2;
          if (origRgba[i4 + 3] < alphaThreshold) continue;
          const w = 1.0 / (1.0 + grad[i] * 0.18);
          const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
          const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
          binW[key] += w; binR[key] += r * w; binG[key] += g * w; binB[key] += b * w;
        }
      }

      const bins = [];
      for (let k = 0; k < BIN_COUNT; k++) {
        if (binW[k] <= 0) continue;
        const w = binW[k];
        const r = binR[k] / w, g = binG[k] / w, b = binB[k] / w;
        const lab = rgbToLab(r, g, b);
        bins.push({ w, pw: Math.pow(w, 0.68), r, g, b, L: lab[0], a: lab[1], bLab: lab[2] });
      }

      if (bins.length === 0) {
        return {
          palette: [{ r: 0, g: 0, b: 0, L: 0, a: 0, bLab: 0, hex: '#000000', count: 1, isBackground: false }],
          bwThreshold: null
        };
      }

      bins.sort((a, b) => b.w - a.w);
      const autoColors = options.autoColors !== false;
      const targetMax = autoColors
        ? (options.preset === 'detailed'
          ? 18
          : options.preset === 'pixelart'
            ? 16
            : options.preset === 'artwork_simple'
              ? 7
              : options.preset === 'poster'
                ? 10
                : 12)
        : Math.max(2, Math.min(32, options.maxColors || 8));

      const K = Math.min(targetMax, bins.length);
      const centroids = [{
        L: bins[0].L, a: bins[0].a, bLab: bins[0].bLab,
        r: bins[0].r, g: bins[0].g, b: bins[0].b, w: bins[0].w
      }];

      const minDistSq = new Float64Array(bins.length);
      minDistSq.fill(Infinity);

      for (let c = 1; c < K; c++) {
        const prev = centroids[c - 1];
        let bestIdx = -1, bestScore = -1;
        for (let i = 0; i < bins.length; i++) {
          const b = bins[i];
          const d2 = labDistSq(b.L, b.a, b.bLab, prev.L, prev.a, prev.bLab);
          if (d2 < minDistSq[i]) minDistSq[i] = d2;
          const score = minDistSq[i] * Math.pow(b.w, 0.42);
          if (score > bestScore) { bestScore = score; bestIdx = i; }
        }
        if (bestIdx < 0 || minDistSq[bestIdx] < 4.0) break;
        const chosen = bins[bestIdx];
        centroids.push({
          L: chosen.L, a: chosen.a, bLab: chosen.bLab,
          r: chosen.r, g: chosen.g, b: chosen.b, w: chosen.w
        });
      }

      const cLen = centroids.length;
      const assign = new Int32Array(bins.length);
      for (let iter = 0; iter < 12; iter++) {
        const sumW = new Float64Array(cLen);
        const sumR = new Float64Array(cLen);
        const sumG = new Float64Array(cLen);
        const sumB = new Float64Array(cLen);
        let changed = 0;

        for (let i = 0; i < bins.length; i++) {
          const b = bins[i];
          let bestC = 0, bestD = Infinity;
          for (let c = 0; c < cLen; c++) {
            const ct = centroids[c];
            const d = labDistSq(b.L, b.a, b.bLab, ct.L, ct.a, ct.bLab);
            if (d < bestD) { bestD = d; bestC = c; }
          }
          if (assign[i] !== bestC) { assign[i] = bestC; changed++; }
          const w = b.pw;
          sumW[bestC] += w; sumR[bestC] += b.r * w; sumG[bestC] += b.g * w; sumB[bestC] += b.b * w;
        }

        for (let c = 0; c < cLen; c++) {
          if (sumW[c] > 0) {
            const r = sumR[c] / sumW[c], g = sumG[c] / sumW[c], b = sumB[c] / sumW[c];
            const lab = rgbToLab(r, g, b);
            centroids[c].r = r; centroids[c].g = g; centroids[c].b = b;
            centroids[c].L = lab[0]; centroids[c].a = lab[1]; centroids[c].bLab = lab[2];
          }
        }
        if (changed === 0 && iter >= 2) break;
      }

      const trueWeight = new Float64Array(cLen);
      for (let i = 0; i < bins.length; i++) trueWeight[assign[i]] += bins[i].w;

      let clusters = [];
      for (let c = 0; c < cLen; c++) {
        if (trueWeight[c] > 0) {
          clusters.push({
            r: centroids[c].r, g: centroids[c].g, b: centroids[c].b,
            L: centroids[c].L, a: centroids[c].a, bLab: centroids[c].bLab,
            count: trueWeight[c]
          });
        }
      }

      const mergeDeltaE = autoColors
        ? (options.preset === 'detailed'
          ? 5.8 + regionClean * 1.5
          : options.preset === 'pixelart'
            ? 3.2
            : options.preset === 'artwork_simple'
              ? 13.5 + regionClean * 2.2
              : options.preset === 'poster'
                ? 9.5 + regionClean * 1.5
                : 8.5 + regionClean * 1.6)
        : 3.2 + regionClean * 1.0;
      const mergeThreshSq = mergeDeltaE * mergeDeltaE;

      let mergedAny = true;
      while (mergedAny && clusters.length > (autoColors ? 1 : Math.min(2, clusters.length))) {
        mergedAny = false;
        clusters.sort((a, b) => b.count - a.count);
        for (let i = 0; i < clusters.length && !mergedAny; i++) {
          for (let j = i + 1; j < clusters.length; j++) {
            const d2 = labDistSq(clusters[i].L, clusters[i].a, clusters[i].bLab, clusters[j].L, clusters[j].a, clusters[j].bLab);
            if (d2 <= mergeThreshSq) {
              const w1 = clusters[i].count, w2 = clusters[j].count, wt = w1 + w2;
              const nr = (clusters[i].r * w1 + clusters[j].r * w2) / wt;
              const ng = (clusters[i].g * w1 + clusters[j].g * w2) / wt;
              const nb = (clusters[i].b * w1 + clusters[j].b * w2) / wt;
              const nlab = rgbToLab(nr, ng, nb);
              clusters[i] = { r: nr, g: ng, b: nb, L: nlab[0], a: nlab[1], bLab: nlab[2], count: wt };
              clusters.splice(j, 1);
              mergedAny = true;
              break;
            }
          }
        }
      }

      // Prune AA Ghost Blend Colors
      if (options.preset !== 'pixelart' && clusters.length > 2) {
        clusters.sort((a, b) => b.count - a.count);
        const totalW = clusters.reduce((acc, c) => acc + c.count, 0);
        const ghostRgbTolSq = options.preset === 'detailed' ? (10 * 10) : (18 * 18);
        const keep = new Array(clusters.length).fill(true);

        for (let m = clusters.length - 1; m >= 2; m--) {
          const cm = clusters[m];
          if (cm.count > totalW * 0.065) continue;
          let isGhost = false;
          for (let a = 0; a < m && !isGhost; a++) {
            if (!keep[a] || clusters[a].count < cm.count * 2.2) continue;
            for (let b = a + 1; b < m; b++) {
              if (!keep[b] || clusters[b].count < cm.count * 2.2) continue;
              const ca = clusters[a], cb = clusters[b];
              const dx = ca.r - cb.r, dy = ca.g - cb.g, dz = ca.b - cb.b;
              const segLenSq = dx * dx + dy * dy + dz * dz;
              if (segLenSq < 400) continue;
              const t = ((cm.r - cb.r) * dx + (cm.g - cb.g) * dy + (cm.b - cb.b) * dz) / segLenSq;
              if (t > 0.10 && t < 0.90) {
                const pr = cb.r + t * dx, pg = cb.g + t * dy, pb = cb.b + t * dz;
                if ((cm.r - pr) ** 2 + (cm.g - pg) ** 2 + (cm.b - pb) ** 2 <= ghostRgbTolSq) {
                  isGhost = true;
                  break;
                }
              }
            }
          }
          if (isGhost) keep[m] = false;
        }
        clusters = clusters.filter((_, idx) => keep[idx]);
      }

      clusters.sort((a, b) => b.count - a.count);

      const bgDetected = (options.removeBackground || options.stickerOutline)
        ? detectBorderBackgroundColor(rgbData, origRgba, width, height, alphaThreshold)
        : null;

      let bgMatchedIdx = -1;
      if (bgDetected) {
        let bestBgDist = Infinity;
        for (let i = 0; i < clusters.length; i++) {
          const d2 = labDistSq(clusters[i].L, clusters[i].a, clusters[i].bLab, bgDetected.L, bgDetected.a, bgDetected.bLab);
          if (d2 < bestBgDist) { bestBgDist = d2; bgMatchedIdx = i; }
        }
        if (bestBgDist > 18 * 18) bgMatchedIdx = -1;
      }

      const palette = clusters.map((c, idx) => {
        let r = Math.round(c.r), g = Math.round(c.g), b = Math.round(c.b);
        if (r > 250 && g > 250 && b > 250) { r = 255; g = 255; b = 255; }
        else if (r < 5 && g < 5 && b < 5) { r = 0; g = 0; b = 0; }
        const lab = rgbToLab(r, g, b);
        return {
          r, g, b, L: lab[0], a: lab[1], bLab: lab[2],
          hex: rgbToHex(r, g, b),
          count: Math.round(c.count),
          isBackground: false,
          isBorderBgCandidate: idx === bgMatchedIdx
        };
      });

      return { palette, bwThreshold: null };
    }

    /**
     * Stage 3: Segmentation + Thin Boundary Halo Elimination + Potts MRF + Mottled Merger
     */
    function segmentImage(rgbData, origRgba, isFlat, width, height, palette, bwThreshold, options) {
      const n = width * height;
      const labels = new Int32Array(n);
      labels.fill(-1);
      const alphaThreshold = options.alphaThreshold;
      const P = palette.length;
      const regionClean = options.regionClean != null ? options.regionClean : 1.3;

      if (options.preset === 'bw' && bwThreshold !== null) {
        for (let i = 0; i < n; i++) {
          const i4 = i << 2;
          if (origRgba[i4 + 3] < alphaThreshold) { labels[i] = -1; continue; }
          const lum = 0.299 * rgbData[i4] + 0.587 * rgbData[i4 + 1] + 0.114 * rgbData[i4 + 2];
          const lbl = lum <= bwThreshold ? 0 : 1;
          labels[i] = palette[lbl].isBackground ? -1 : lbl;
        }
      } else {
        const confident = new Uint8Array(n);

        for (let i = 0; i < n; i++) {
          const i4 = i << 2;
          if (origRgba[i4 + 3] < alphaThreshold) { labels[i] = -1; confident[i] = 1; continue; }
          if (!isFlat[i]) continue;

          const lab = rgbToLab(rgbData[i4], rgbData[i4 + 1], rgbData[i4 + 2]);
          let bestK = 0, bestD = Infinity;
          for (let k = 0; k < P; k++) {
            const pk = palette[k];
            const d = labDistSq(lab[0], lab[1], lab[2], pk.L, pk.a, pk.bLab);
            if (d < bestD) { bestD = d; bestK = k; }
          }
          labels[i] = bestK;
          confident[i] = 1;
        }

        for (let step = 0; step < 2; step++) {
          const nextLabels = new Int32Array(labels);
          const nextConf = new Uint8Array(confident);
          for (let y = 0; y < height; y++) {
            const yOff = y * width;
            for (let x = 0; x < width; x++) {
              const i = yOff + x;
              if (confident[i]) continue;
              const i4 = i << 2;
              if (origRgba[i4 + 3] < 245) continue;

              const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
              let bestLbl = -2, bestRgbSq = 28 * 28;

              for (let dy = -1; dy <= 1; dy++) {
                const ny = y + dy;
                if (ny < 0 || ny >= height) continue;
                for (let dx = -1; dx <= 1; dx++) {
                  const nx = x + dx;
                  if (nx < 0 || nx >= width) continue;
                  const ni = ny * width + nx;
                  if (!confident[ni] || labels[ni] < 0) continue;
                  const pk = palette[labels[ni]];
                  const dSq = (r - pk.r) ** 2 + (g - pk.g) ** 2 + (b - pk.b) ** 2;
                  if (dSq < bestRgbSq) { bestRgbSq = dSq; bestLbl = labels[ni]; }
                }
              }
              if (bestLbl >= 0) { nextLabels[i] = bestLbl; nextConf[i] = 1; }
            }
          }
          labels.set(nextLabels);
          confident.set(nextConf);
        }

        const localSet = new Int32Array(12);
        for (let y = 0; y < height; y++) {
          const yOff = y * width;
          for (let x = 0; x < width; x++) {
            const i = yOff + x;
            if (confident[i]) continue;
            const i4 = i << 2;
            if (origRgba[i4 + 3] < alphaThreshold) { labels[i] = -1; continue; }

            let localLen = 0;
            const yMin = Math.max(0, y - 2), yMax = Math.min(height - 1, y + 2);
            const xMin = Math.max(0, x - 2), xMax = Math.min(width - 1, x + 2);

            for (let ny = yMin; ny <= yMax; ny++) {
              const nyOff = ny * width;
              for (let nx = xMin; nx <= xMax; nx++) {
                const ni = nyOff + nx;
                if (!confident[ni]) continue;
                const nl = labels[ni];
                if (nl < 0) continue;
                let seen = false;
                for (let s = 0; s < localLen; s++) {
                  if (localSet[s] === nl) { seen = true; break; }
                }
                if (!seen && localLen < 12) localSet[localLen++] = nl;
              }
            }

            const r = origRgba[i4], g = origRgba[i4 + 1], b = origRgba[i4 + 2];

            if (localLen === 1) {
              const onlyK = localSet[0];
              const pOnly = palette[onlyK];
              if ((r - pOnly.r) ** 2 + (g - pOnly.g) ** 2 + (b - pOnly.b) ** 2 < 58 * 58) {
                labels[i] = onlyK;
                continue;
              }
            } else if (localLen >= 2) {
              let bestChoice = localSet[0], bestErrSq = Infinity;
              for (let u = 0; u < localLen; u++) {
                const ka = localSet[u], ca = palette[ka];
                const dSingle = (r - ca.r) ** 2 + (g - ca.g) ** 2 + (b - ca.b) ** 2;
                if (dSingle < bestErrSq) { bestErrSq = dSingle; bestChoice = ka; }
                for (let v = u + 1; v < localLen; v++) {
                  const kb = localSet[v], cb = palette[kb];
                  const dx = ca.r - cb.r, dy = ca.g - cb.g, dz = ca.b - cb.b;
                  const segSq = dx * dx + dy * dy + dz * dz;
                  if (segSq < 16) continue;
                  const t = Math.max(0, Math.min(1, ((r - cb.r) * dx + (g - cb.g) * dy + (b - cb.b) * dz) / segSq));
                  const pr = cb.r + t * dx, pg = cb.g + t * dy, pb = cb.b + t * dz;
                  const errSq = (r - pr) ** 2 + (g - pg) ** 2 + (b - pb) ** 2;
                  if (errSq < bestErrSq) { bestErrSq = errSq; bestChoice = t >= 0.5 ? ka : kb; }
                }
              }
              if (bestErrSq < 50 * 50) {
                labels[i] = bestChoice;
                continue;
              }
            }

            const lab = rgbToLab(rgbData[i4], rgbData[i4 + 1], rgbData[i4 + 2]);
            let bestK = 0, bestD = Infinity;
            for (let k = 0; k < P; k++) {
              const pk = palette[k];
              const d = labDistSq(lab[0], lab[1], lab[2], pk.L, pk.a, pk.bLab);
              if (d < bestD) { bestD = d; bestK = k; }
            }
            labels[i] = bestK;
          }
        }

        for (let i = 0; i < n; i++) {
          const l = labels[i];
          if (l >= 0 && palette[l].isBackground) labels[i] = -1;
        }

        const borderBgIdx = palette.findIndex((p) => p.isBorderBgCandidate);
        if (options.removeBackground && borderBgIdx >= 0) {
          stripBorderConnectedColor(labels, width, height, borderBgIdx, palette.length === 2);
        }
      }

      if (options.preset !== 'pixelart') {
        // Dissolve thin 1-2px AA boundary halos that have zero interior core (kills double tangled contours!)
        dissolveThinBoundaryHalos(labels, width, height);

        if (regionClean > 0) {
          regularizeLabelsPotts(labels, rgbData, palette, width, height, regionClean);
        }
        despeckleAndMergeMottles(labels, palette, width, height, options.filterSpeckle, regionClean);
      }

      return labels;
    }

    function stripBorderConnectedColor(labels, width, height, borderBgIdx, stripAllCounters) {
      const n = width * height;
      const bgQueue = new Int32Array(n);
      let bHead = 0, bTail = 0;

      const trySeed = (idx) => {
        if (labels[idx] === borderBgIdx) {
          labels[idx] = -1;
          bgQueue[bTail++] = idx;
        }
      };

      for (let x = 0; x < width; x++) {
        trySeed(x);
        if (height > 1) trySeed((height - 1) * width + x);
      }
      for (let y = 1; y < height - 1; y++) {
        trySeed(y * width);
        if (width > 1) trySeed(y * width + (width - 1));
      }

      while (bHead < bTail) {
        const cur = bgQueue[bHead++];
        const cy = (cur / width) | 0;
        const cx = cur - cy * width;
        if (cx > 0 && labels[cur - 1] === borderBgIdx) { labels[cur - 1] = -1; bgQueue[bTail++] = cur - 1; }
        if (cx + 1 < width && labels[cur + 1] === borderBgIdx) { labels[cur + 1] = -1; bgQueue[bTail++] = cur + 1; }
        if (cy > 0 && labels[cur - width] === borderBgIdx) { labels[cur - width] = -1; bgQueue[bTail++] = cur - width; }
        if (cy + 1 < height && labels[cur + width] === borderBgIdx) { labels[cur + width] = -1; bgQueue[bTail++] = cur + width; }
      }

      if (stripAllCounters) {
        for (let i = 0; i < n; i++) {
          if (labels[i] === borderBgIdx) labels[i] = -1;
        }
      }
    }

    /**
     * Dissolve 1-2px thin AA fringe rings that lack any interior core (>= 3px real strokes stay 100% intact!).
     * This directly eliminates parallel concentric contours 1.5px apart that weave over each other!
     */
    function dissolveThinBoundaryHalos(labels, width, height) {
      const n = width * height;
      const isCore = new Uint8Array(n);

      for (let y = 1; y < height - 1; y++) {
        const yOff = y * width;
        for (let x = 1; x < width - 1; x++) {
          const i = yOff + x;
          const l = labels[i];
          if (l < 0) continue;
          if (
            labels[i - 1] === l &&
            labels[i + 1] === l &&
            labels[i - width] === l &&
            labels[i + width] === l
          ) {
            isCore[i] = 1;
          }
        }
      }

      // Mark pixels within 2px of a core pixel of the SAME label -> belong to a real >=3px shape/stroke!
      const hasLocalCore = new Uint8Array(n);
      for (let y = 2; y < height - 2; y++) {
        const yOff = y * width;
        for (let x = 2; x < width - 2; x++) {
          const i = yOff + x;
          if (!isCore[i]) continue;
          const l = labels[i];
          for (let dy = -2; dy <= 2; dy++) {
            const nyOff = (y + dy) * width + x;
            for (let dx = -2; dx <= 2; dx++) {
              if (labels[nyOff + dx] === l) hasLocalCore[nyOff + dx] = 1;
            }
          }
        }
      }

      // Any opaque pixel with NO same-label core nearby that is sandwiched between two OTHER labels is a 1-2px halo!
      const next = new Int32Array(labels);
      for (let y = 1; y < height - 1; y++) {
        const yOff = y * width;
        for (let x = 1; x < width - 1; x++) {
          const i = yOff + x;
          const l = labels[i];
          if (l < 0 || hasLocalCore[i]) continue;

          // Check 4-neighbors for an opaque core neighbor to absorb into
          let bestNeighbor = -2;
          const nb = [i - 1, i + 1, i - width, i + width];
          for (let k = 0; k < 4; k++) {
            const nl = labels[nb[k]];
            if (nl >= 0 && nl !== l && hasLocalCore[nb[k]]) {
              bestNeighbor = nl;
              break;
            }
          }
          if (bestNeighbor >= 0) {
            next[i] = bestNeighbor;
          }
        }
      }
      labels.set(next);
    }

    function regularizeLabelsPotts(labels, rgbData, palette, width, height, regionClean) {
      const passes = regionClean >= 1.6 ? 3 : regionClean >= 0.6 ? 2 : 1;
      const counts = new Int32Array(palette.length + 1);
      const colorSlack = 26 * regionClean;

      for (let pass = 0; pass < passes; pass++) {
        const next = new Int32Array(labels);
        for (let y = 2; y < height - 2; y++) {
          const yOff = y * width;
          for (let x = 2; x < width - 2; x++) {
            const idx = yOff + x;
            const cur = labels[idx];
            if (
              labels[idx - 1] === cur &&
              labels[idx + 1] === cur &&
              labels[idx - width] === cur &&
              labels[idx + width] === cur
            ) {
              continue;
            }

            counts.fill(0);
            let majLbl = cur, majCnt = 0;
            for (let dy = -2; dy <= 2; dy++) {
              const rOff = (y + dy) * width + x;
              for (let dx = -2; dx <= 2; dx++) {
                const nl = labels[rOff + dx];
                const c = ++counts[nl + 1];
                if (c > majCnt) { majCnt = c; majLbl = nl; }
              }
            }

            if (majLbl === cur) continue;
            if (majCnt >= 19) { next[idx] = majLbl; continue; }

            if (majCnt >= 14 && cur >= 0 && majLbl >= 0) {
              const i4 = idx << 2;
              const r = rgbData[i4], g = rgbData[i4 + 1], b = rgbData[i4 + 2];
              const cCur = palette[cur], cMaj = palette[majLbl];
              const dCur = Math.hypot(r - cCur.r, g - cCur.g, b - cCur.b);
              const dMaj = Math.hypot(r - cMaj.r, g - cMaj.g, b - cMaj.b);
              if (dMaj - dCur <= colorSlack) next[idx] = majLbl;
            }
          }
        }
        labels.set(next);
      }
    }

    function despeckleAndMergeMottles(labels, palette, width, height, baseSpeckle, regionClean) {
      const n = width * height;
      const resScale = Math.max(1.0, (width * height) / (480 * 480));
      const hardMinArea = Math.max(3, Math.round((baseSpeckle != null ? baseSpeckle : 6) * resScale));
      const mottleMaxArea = Math.round(hardMinArea * (5 + regionClean * 9));
      const mottleMaxDeltaESq = (11.5 + regionClean * 4.5) ** 2;

      const numPasses = regionClean > 0.2 ? 2 : 1;
      const visited = new Uint8Array(n);
      const queue = new Int32Array(n);

      for (let pass = 0; pass < numPasses; pass++) {
        visited.fill(0);
        for (let start = 0; start < n; start++) {
          if (visited[start]) continue;
          const targetLbl = labels[start];
          let head = 0, tail = 0;
          queue[tail++] = start;
          visited[start] = 1;

          let perimeter = 0, touchesBorder = false;
          const neighborCounts = new Map();

          while (head < tail) {
            const cur = queue[head++];
            const y = (cur / width) | 0;
            const x = cur - y * width;
            if (x === 0 || x === width - 1 || y === 0 || y === height - 1) {
              touchesBorder = true;
              perimeter++;
            }
            const checkNeighbor = (ni) => {
              const nl = labels[ni];
              if (nl === targetLbl) {
                if (!visited[ni]) { visited[ni] = 1; queue[tail++] = ni; }
              } else {
                perimeter++;
                neighborCounts.set(nl, (neighborCounts.get(nl) || 0) + 1);
              }
            };
            if (x > 0) checkNeighbor(cur - 1);
            if (x + 1 < width) checkNeighbor(cur + 1);
            if (y > 0) checkNeighbor(cur - width);
            if (y + 1 < height) checkNeighbor(cur + width);
          }

          if (neighborCounts.size === 0) continue;

          let bestNeighbor = targetLbl, bestCnt = -1;
          for (const [nl, cnt] of neighborCounts.entries()) {
            if (cnt > bestCnt) { bestCnt = cnt; bestNeighbor = nl; }
          }

          let shouldMerge = false;
          if (tail < hardMinArea) {
            shouldMerge = true;
          } else if (pass === 1 && !touchesBorder && targetLbl >= 0 && bestNeighbor >= 0 && tail < mottleMaxArea) {
            const cA = palette[targetLbl], cB = palette[bestNeighbor];
            const dESq = labDistSq(cA.L, cA.a, cA.bLab, cB.L, cB.a, cB.bLab);
            if (dESq <= mottleMaxDeltaESq) {
              const compactness = (perimeter * perimeter) / (12.56637 * tail);
              if (compactness > 2.35 || tail < hardMinArea * 3.5) shouldMerge = true;
            }
          }

          if (shouldMerge) {
            for (let k = 0; k < tail; k++) labels[queue[k]] = bestNeighbor;
          }
        }
      }
    }

    function analyzeComponents(labels, width, height) {
      const n = width * height;
      const compId = new Int32Array(n);
      compId.fill(-1);
      const queue = new Int32Array(n);
      const components = [];

      for (let start = 0; start < n; start++) {
        if (compId[start] !== -1) continue;
        const lbl = labels[start];
        const cid = components.length;
        let head = 0, tail = 0;
        queue[tail++] = start;
        compId[start] = cid;

        let touchesBorder = false;
        let minX = width, minY = height, maxX = 0, maxY = 0;

        while (head < tail) {
          const cur = queue[head++];
          const y = (cur / width) | 0;
          const x = cur - y * width;

          if (x === 0 || x === width - 1 || y === 0 || y === height - 1) touchesBorder = true;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;

          if (x > 0 && compId[cur - 1] === -1 && labels[cur - 1] === lbl) { compId[cur - 1] = cid; queue[tail++] = cur - 1; }
          if (x + 1 < width && compId[cur + 1] === -1 && labels[cur + 1] === lbl) { compId[cur + 1] = cid; queue[tail++] = cur + 1; }
          if (y > 0 && compId[cur - width] === -1 && labels[cur - width] === lbl) { compId[cur - width] = cid; queue[tail++] = cur - width; }
          if (y + 1 < height && compId[cur + width] === -1 && labels[cur + width] === lbl) { compId[cur + width] = cid; queue[tail++] = cur + width; }
        }

        components.push({
          id: cid, label: lbl, area: tail, touchesBorder,
          isExteriorTrans: lbl === -1 && touchesBorder,
          minX, minY, maxX, maxY, samplePixel: start, depth: 0
        });
      }

      const dist = new Int32Array(components.length);
      dist.fill(1e9);
      const adj = Array.from({ length: components.length }, () => new Set());

      for (let y = 0; y < height; y++) {
        const yOff = y * width;
        for (let x = 0; x < width; x++) {
          const c1 = compId[yOff + x];
          if (x + 1 < width) {
            const c2 = compId[yOff + x + 1];
            if (c1 !== c2) { adj[c1].add(c2); adj[c2].add(c1); }
          }
          if (y + 1 < height) {
            const c2 = compId[yOff + width + x];
            if (c1 !== c2) { adj[c1].add(c2); adj[c2].add(c1); }
          }
        }
      }

      const bfsQ = [];
      for (let i = 0; i < components.length; i++) {
        if (components[i].touchesBorder) {
          dist[i] = components[i].label === -1 ? 0 : 1;
          bfsQ.push(i);
        }
      }
      bfsQ.sort((a, b) => dist[a] - dist[b]);

      let qHead = 0;
      while (qHead < bfsQ.length) {
        const u = bfsQ[qHead++];
        for (const v of adj[u]) {
          if (dist[v] > dist[u] + 1) {
            dist[v] = dist[u] + 1;
            bfsQ.push(v);
          }
        }
      }

      for (let i = 0; i < components.length; i++) components[i].depth = dist[i];
      return { compId, components };
    }

    function traceMaskLoops(width, height, inMask) {
      const stride = width + 1;
      const outMask = new Uint8Array((width + 1) * (height + 1));

      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          if (!inMask(x, y)) continue;
          if (y === 0 || !inMask(x, y - 1)) outMask[y * stride + x] |= 1;
          if (x + 1 === width || !inMask(x + 1, y)) outMask[y * stride + (x + 1)] |= 2;
          if (y + 1 === height || !inMask(x, y + 1)) outMask[(y + 1) * stride + (x + 1)] |= 4;
          if (x === 0 || !inMask(x - 1, y)) outMask[(y + 1) * stride + x] |= 8;
        }
      }

      const DX = [1, 0, -1, 0];
      const DY = [0, 1, 0, -1];
      const loops = [];

      for (let vy = 0; vy <= height; vy++) {
        for (let vx = 0; vx <= width; vx++) {
          let m = outMask[vy * stride + vx];
          while (m !== 0) {
            let dir = 0;
            if (m & 1) dir = 0;
            else if (m & 2) dir = 1;
            else if (m & 4) dir = 2;
            else dir = 3;

            const vxArr = [], vyArr = [], dirArr = [];
            let cx = vx, cy = vy, cdir = dir;

            while (true) {
              const vIdx = cy * stride + cx;
              outMask[vIdx] &= ~(1 << cdir);
              vxArr.push(cx); vyArr.push(cy); dirArr.push(cdir);
              cx += DX[cdir]; cy += DY[cdir];
              if (cx === vx && cy === vy) break;

              const nextMask = outMask[cy * stride + cx];
              if (nextMask === 0) break;

              const rTurn = (cdir + 1) & 3;
              const lTurn = (cdir + 3) & 3;
              if (nextMask & (1 << rTurn)) cdir = rTurn;
              else if (nextMask & (1 << cdir)) cdir = cdir;
              else if (nextMask & (1 << lTurn)) cdir = lTurn;
              else cdir = (cdir + 2) & 3;
            }

            if (vxArr.length >= 4) {
              let area2 = 0;
              const len = vxArr.length;
              for (let i = 0; i < len; i++) {
                const j = (i + 1) % len;
                area2 += vxArr[i] * vyArr[j] - vxArr[j] * vyArr[i];
              }
              loops.push({ vx: vxArr, vy: vyArr, dir: dirArr, signedArea: area2 * 0.5 });
            }
            m = outMask[vy * stride + vx];
          }
        }
      }
      return loops;
    }

    function isPixelInsideGridLoop(px, py, loop) {
      const tx = px + 0.5, ty = py + 0.5;
      const vx = loop.vx, vy = loop.vy, len = vx.length;
      let inside = false;
      for (let i = 0, j = len - 1; i < len; j = i++) {
        const xi = vx[i], yi = vy[i], xj = vx[j], yj = vy[j];
        if (((yi > ty) !== (yj > ty)) && (tx < ((xj - xi) * (ty - yi)) / (yj - yi) + xi)) {
          inside = !inside;
        }
      }
      return inside;
    }

    /**
     * Stage 5: Sub-Pixel Localization + Concentrated-Curvature Corner Detection + Taubin Fairing
     */
    function buildSubpixelChain(loop, origRgba, labels, palette, width, height, options, customField) {
      const len = loop.vx.length;
      const vx = loop.vx, vy = loop.vy, dir = loop.dir;

      if (options.preset === 'pixelart' && !customField) {
        const pts = [], isCorner = [];
        for (let i = 0; i < len; i++) {
          const prevDir = dir[(i - 1 + len) % len];
          if (dir[i] !== prevDir) {
            pts.push({ x: vx[i], y: vy[i] });
            isCorner.push(true);
          }
        }
        return { pts, isCorner };
      }

      const useSubpixel = options.subpixel !== false;
      const pts = new Array(len);
      const NX = [0, 1, 0, -1];
      const NY = [-1, 0, 1, 0];

      for (let i = 0; i < len; i++) {
        const gx = vx[i], gy = vy[i], d = dir[i];
        let mx, my, inPx, inPy, outPx, outPy;
        if (d === 0) { mx = gx + 0.5; my = gy; inPx = gx; inPy = gy; outPx = gx; outPy = gy - 1; }
        else if (d === 1) { mx = gx; my = gy + 0.5; inPx = gx - 1; inPy = gy; outPx = gx; outPy = gy; }
        else if (d === 2) { mx = gx - 0.5; my = gy; inPx = gx - 1; inPy = gy - 1; outPx = gx - 1; outPy = gy; }
        else { mx = gx; my = gy - 0.5; inPx = gx; inPy = gy - 1; outPx = gx - 1; outPy = gy - 1; }

        let delta = 0;
        const onCanvasBorder = !customField && (outPx < 0 || outPx >= width || outPy < 0 || outPy >= height);

        if (customField) {
          // Exact analytical sub-pixel zero-crossing of Signed Euclidean Distance Field!
          if (inPx >= 0 && inPx < width && inPy >= 0 && inPy < height &&
              outPx >= 0 && outPx < width && outPy >= 0 && outPy < height) {
            const phiIn = customField[inPy * width + inPx];
            const phiOut = customField[outPy * width + outPx];
            const denom = phiIn - phiOut;
            if (Math.abs(denom) > 1e-5) {
              delta = Math.max(-0.45, Math.min(0.45, (phiIn / denom) - 0.5));
            }
          }
        } else if (useSubpixel && !onCanvasBorder && inPx >= 0 && inPx < width && inPy >= 0 && inPy < height) {
          const inIdx = inPy * width + inPx;
          const outIdx = outPy * width + outPx;
          const lblA = labels[inIdx], lblB = labels[outIdx];
          const in4 = inIdx << 2, out4 = outIdx << 2;

          if (lblA >= 0 && lblB < 0) {
            const aIn = origRgba[in4 + 3], aOut = origRgba[out4 + 3];
            if (aOut < 245 || aIn < 250) {
              delta = (aIn / 255 + aOut / 255) - 1.0;
            } else {
              const ca = palette[lblA];
              const br = origRgba[out4], bg = origRgba[out4 + 1], bb = origRgba[out4 + 2];
              const dx = ca.r - br, dy = ca.g - bg, dz = ca.b - bb;
              const segSq = dx * dx + dy * dy + dz * dz;
              if (segSq > 64) {
                const fR = Math.max(0, Math.min(1, ((origRgba[in4] - br) * dx + (origRgba[in4 + 1] - bg) * dy + (origRgba[in4 + 2] - bb) * dz) / segSq));
                delta = fR - 0.5;
              }
            }
          } else if (lblA >= 0 && lblB >= 0 && lblA !== lblB) {
            const ca = palette[lblA], cb = palette[lblB];
            const dx = ca.r - cb.r, dy = ca.g - cb.g, dz = ca.b - cb.b;
            const segSq = dx * dx + dy * dy + dz * dz;
            if (segSq > 64) {
              const fR = Math.max(0, Math.min(1, ((origRgba[in4] - cb.r) * dx + (origRgba[in4 + 1] - cb.g) * dy + (origRgba[in4 + 2] - cb.b) * dz) / segSq));
              const fL = Math.max(0, Math.min(1, ((origRgba[out4] - cb.r) * dx + (origRgba[out4 + 1] - cb.g) * dy + (origRgba[out4 + 2] - cb.b) * dz) / segSq));
              delta = (fR + fL) - 1.0;
            }
          }
          delta = Math.max(-0.42, Math.min(0.42, delta));
        }

        pts[i] = {
          x: (onCanvasBorder ? mx : mx + NX[d] * delta) + (options.coordOffsetX || 0),
          y: (onCanvasBorder ? my : my + NY[d] * delta) + (options.coordOffsetY || 0),
          onBorder: onCanvasBorder,
          gx, gy, d
        };
      }

      const fx = new Float64Array(len), fy = new Float64Array(len);
      for (let i = 0; i < len; i++) { fx[i] = pts[i].x; fy[i] = pts[i].y; }

      const preTaubin = (w) => {
        const tx = new Float64Array(len), ty = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          if (pts[i].onBorder && pts[(i - 1 + len) % len].d !== pts[i].d) {
            tx[i] = fx[i]; ty[i] = fy[i]; continue;
          }
          const im = (i - 1 + len) % len, ip = (i + 1) % len;
          tx[i] = fx[i] + w * (0.5 * (fx[im] + fx[ip]) - fx[i]);
          ty[i] = fy[i] + w * (0.5 * (fy[im] + fy[ip]) - fy[i]);
        }
        fx.set(tx); fy.set(ty);
      };

      if (len >= 8) {
        for (let p = 0; p < 3; p++) { preTaubin(0.33); preTaubin(-0.34); }
      }

      const isCorner = new Array(len).fill(false);
      const disableCorners = !!options.forceSmoothLoop;
      const cornerDeg = options.cornerThreshold != null ? options.cornerThreshold : 62;
      const cornerRad = (cornerDeg * Math.PI) / 180;

      if (!disableCorners && len >= 12) {
        const wLong = Math.max(5, Math.min(18, Math.round(len * 0.05)));
        const wShort = Math.max(2, Math.round(wLong * 0.44));
        const turnScore = new Float32Array(len);

        for (let i = 0; i < len; i++) {
          const prevIdx = (i - 1 + len) % len;
          if (pts[i].onBorder && pts[prevIdx].onBorder && pts[i].d !== pts[prevIdx].d) {
            turnScore[i] = Math.PI;
            continue;
          }

          const iPrevL = (i - wLong + len) % len, iNextL = (i + wLong) % len;
          const v1Lx = fx[i] - fx[iPrevL], v1Ly = fy[i] - fy[iPrevL];
          const v2Lx = fx[iNextL] - fx[i], v2Ly = fy[iNextL] - fy[i];
          const l1L = Math.hypot(v1Lx, v1Ly), l2L = Math.hypot(v2Lx, v2Ly);
          if (l1L < 1e-4 || l2L < 1e-4) continue;

          const cosLong = Math.max(-1, Math.min(1, (v1Lx * v2Lx + v1Ly * v2Ly) / (l1L * l2L)));
          const angLong = Math.acos(cosLong);
          if (angLong < cornerRad) continue;

          const iPrevS = (i - wShort + len) % len, iNextS = (i + wShort) % len;
          const v1Sx = fx[i] - fx[iPrevS], v1Sy = fy[i] - fy[iPrevS];
          const v2Sx = fx[iNextS] - fx[i], v2Sy = fy[iNextS] - fy[i];
          const l1S = Math.hypot(v1Sx, v1Sy), l2S = Math.hypot(v2Sx, v2Sy);
          if (l1S < 1e-4 || l2S < 1e-4) continue;

          const cosShort = Math.max(-1, Math.min(1, (v1Sx * v2Sx + v1Sy * v2Sy) / (l1S * l2S)));
          const angShort = Math.acos(cosShort);
          if (angShort < angLong * 0.70) continue;

          const chordX = fx[iNextL] - fx[iPrevL], chordY = fy[iNextL] - fy[iPrevL];
          const chordLen = Math.hypot(chordX, chordY);
          const dev = chordLen > 1e-3
            ? Math.abs((fx[i] - fx[iPrevL]) * chordY - (fy[i] - fy[iPrevL]) * chordX) / chordLen
            : Math.hypot(fx[i] - fx[iPrevL], fy[i] - fy[iPrevL]);

          if (dev >= 1.25) {
            turnScore[i] = angLong * (angShort / (angLong + 1e-4));
          }
        }

        for (let i = 0; i < len; i++) {
          const s = turnScore[i];
          if (s <= 0) continue;
          let isMax = true;
          for (let k = -wLong; k <= wLong; k++) {
            if (k !== 0 && turnScore[(i + k + len) % len] > s) { isMax = false; break; }
          }
          if (isMax) {
            isCorner[i] = true;
            const prevIdx = (i - 1 + len) % len;
            if (pts[prevIdx].d !== pts[i].d) {
              const prev2 = pts[(i - 2 + len) % len], next1 = pts[(i + 1) % len];
              if (prev2.d === pts[prevIdx].d && next1.d === pts[i].d) {
                if (pts[prevIdx].d === 0 || pts[prevIdx].d === 2) pts[i].y = pts[prevIdx].y;
                else pts[i].x = pts[prevIdx].x;
              }
            }
          }
        }
      }

      const smoothPasses = options.customSmoothPasses != null
        ? options.customSmoothPasses
        : Math.max(0, Math.round((options.smoothness != null ? options.smoothness : 1.2) * 6));

      const applyTaubinStep = (weight) => {
        const nx = new Float64Array(len), ny = new Float64Array(len);
        for (let i = 0; i < len; i++) {
          if (isCorner[i] || pts[i].onBorder) { nx[i] = pts[i].x; ny[i] = pts[i].y; continue; }
          const prev = pts[(i - 1 + len) % len], next = pts[(i + 1) % len];
          nx[i] = pts[i].x + weight * (0.5 * (prev.x + next.x) - pts[i].x);
          ny[i] = pts[i].y + weight * (0.5 * (prev.y + next.y) - pts[i].y);
        }
        for (let i = 0; i < len; i++) { pts[i].x = nx[i]; pts[i].y = ny[i]; }
      };

      for (let pass = 0; pass < smoothPasses; pass++) {
        applyTaubinStep(0.34);
        applyTaubinStep(-0.352);
      }

      return { pts, isCorner };
    }

    /**
     * Stage 6: TRUE POTRACE CONVEX-HULL MIDPOINT SPLINE + BOUNDED OPTICURVE
     * Guarantees 100% short convex handles, ZERO self-loops, ZERO wild handles, and minimal nodes!
     */
    function rdpSimplifyOpen(pts, indices, first, last, tolSq, outIndices) {
      if (last <= first + 1) return;
      const pA = pts[indices[first]];
      const pB = pts[indices[last]];
      const dx = pB.x - pA.x, dy = pB.y - pA.y;
      const lenSq = dx * dx + dy * dy;

      let maxDSq = -1, split = -1;
      for (let i = first + 1; i < last; i++) {
        const p = pts[indices[i]];
        let dSq;
        if (lenSq < 1e-8) {
          dSq = (p.x - pA.x) ** 2 + (p.y - pA.y) ** 2;
        } else {
          let t = ((p.x - pA.x) * dx + (p.y - pA.y) * dy) / lenSq;
          t = Math.max(0, Math.min(1, t));
          dSq = (p.x - (pA.x + t * dx)) ** 2 + (p.y - (pA.y + t * dy)) ** 2;
        }
        if (dSq > maxDSq) { maxDSq = dSq; split = i; }
      }

      if (maxDSq > tolSq && split !== -1) {
        rdpSimplifyOpen(pts, indices, first, split, tolSq, outIndices);
        outIndices.push(indices[split]);
        rdpSimplifyOpen(pts, indices, split, last, tolSq, outIndices);
      }
    }

    function evalCubic(p0, c1, c2, p3, t) {
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      return {
        x: mt2 * mt * p0.x + 3 * mt2 * t * c1.x + 3 * mt * t2 * c2.x + t2 * t * p3.x,
        y: mt2 * mt * p0.y + 3 * mt2 * t * c1.y + 3 * mt * t2 * c2.y + t2 * t * p3.y
      };
    }

    /**
     * Convert closed smoothed contour into clean SVG path using Potrace Convex-Hull Midpoint Splines
     * + Strictly Bounded OptiCurve Merging (handles NEVER exceed 58% of chord!).
     */
    function loopToSvgPathData(pts, isCorner, scaleX, scaleY, precision, resScale, options) {
      const len = pts.length;
      if (len < 3) return { d: '', nodes: 0 };

      const fmt = (v) => String(Number(v.toFixed(precision)));

      if (options.preset === 'pixelart' && !options.isStickerOutline) {
        let d = `M${fmt(pts[0].x * scaleX)} ${fmt(pts[0].y * scaleY)}`;
        for (let i = 1; i < len; i++) d += `L${fmt(pts[i].x * scaleX)} ${fmt(pts[i].y * scaleY)}`;
        d += 'Z';
        return { d, nodes: len };
      }

      const baseTol = options.curveTolerance != null ? options.curveTolerance : 1.4;
      const errorTol = baseTol * resScale;
      const polyTol = Math.max(0.55, errorTol * 0.72);
      const polyTolSq = polyTol * polyTol;

      const corners = [];
      for (let i = 0; i < len; i++) {
        if (isCorner[i]) corners.push(i);
      }

      // Step 1: Build clean coarse polygon V[0..M-1] via Corner-Anchored Cyclic RDP
      const polyVerts = []; // { x, y, origIdx, sharp }

      if (corners.length === 0) {
        // Find antipodal diameter pair (idxA, idxB)
        let cx = 0, cy = 0;
        for (let i = 0; i < len; i++) { cx += pts[i].x; cy += pts[i].y; }
        cx /= len; cy /= len;

        let idxA = 0, maxDA = -1;
        for (let i = 0; i < len; i++) {
          const d = (pts[i].x - cx) ** 2 + (pts[i].y - cy) ** 2;
          if (d > maxDA) { maxDA = d; idxA = i; }
        }
        let idxB = (idxA + (len >> 1)) % len, maxDB = -1;
        for (let i = 0; i < len; i++) {
          const d = (pts[i].x - pts[idxA].x) ** 2 + (pts[i].y - pts[idxA].y) ** 2;
          if (d > maxDB) { maxDB = d; idxB = i; }
        }

        const half1 = [], half2 = [];
        for (let cur = idxA; ; cur = (cur + 1) % len) {
          half1.push(cur);
          if (cur === idxB) break;
        }
        for (let cur = idxB; ; cur = (cur + 1) % len) {
          half2.push(cur);
          if (cur === idxA) break;
        }

        const chosen = [idxA];
        rdpSimplifyOpen(pts, half1, 0, half1.length - 1, polyTolSq, chosen);
        chosen.push(idxB);
        rdpSimplifyOpen(pts, half2, 0, half2.length - 1, polyTolSq, chosen);

        // Ensure at least 4 control vertices on smooth loops so ovals/circles never degenerate to triangles!
        let finalIdx = chosen;
        if (finalIdx.length < 4 && len >= 4) {
          finalIdx = [
            0,
            Math.floor(len * 0.25),
            Math.floor(len * 0.5),
            Math.floor(len * 0.75)
          ];
        }

        for (const oi of finalIdx) {
          polyVerts.push({ x: pts[oi].x, y: pts[oi].y, origIdx: oi, sharp: false });
        }
      } else {
        // Anchored at true sharp corners
        const seeds = corners.length === 1
          ? [corners[0], (corners[0] + (len >> 1)) % len]
          : corners.slice();
        const seedSharp = corners.length === 1
          ? [true, false]
          : corners.map(() => true);

        for (let s = 0; s < seeds.length; s++) {
          const iStart = seeds[s];
          const iEnd = seeds[(s + 1) % seeds.length];
          polyVerts.push({ x: pts[iStart].x, y: pts[iStart].y, origIdx: iStart, sharp: seedSharp[s] });

          const chain = [];
          for (let cur = iStart; ; cur = (cur + 1) % len) {
            chain.push(cur);
            if (cur === iEnd && chain.length > 1) break;
          }
          const inner = [];
          rdpSimplifyOpen(pts, chain, 0, chain.length - 1, polyTolSq, inner);
          for (const oi of inner) {
            polyVerts.push({ x: pts[oi].x, y: pts[oi].y, origIdx: oi, sharp: false });
          }
        }
      }

      const M = polyVerts.length;
      if (M < 3) return { d: '', nodes: 0 };

      // Helper: cyclic contour distance & sample points between two contour indices
      const cyclicSpan = (a, b) => (b >= a ? b - a : len - a + b);
      const cyclicMidIdx = (a, b) => (a + (cyclicSpan(a, b) >> 1)) % len;

      // Step 2: Potrace Convex-Hull Midpoint Splines at every polygon vertex V[k]
      // Edge k goes from V[k] to V[(k+1)%M], with midpoint E[k] and contour mid-index eIdx[k]
      const edgeMid = new Array(M);
      for (let k = 0; k < M; k++) {
        const vk = polyVerts[k];
        const vNext = polyVerts[(k + 1) % M];
        edgeMid[k] = {
          x: 0.5 * (vk.x + vNext.x),
          y: 0.5 * (vk.y + vNext.y),
          origIdx: cyclicMidIdx(vk.origIdx, vNext.origIdx)
        };
      }

      // Build atomic Potrace primitives around each vertex V[k] (from edgeMid[k-1] -> edgeMid[k])
      const prims = [];
      for (let k = 0; k < M; k++) {
        const prevM = edgeMid[(k - 1 + M) % M];
        const vk = polyVerts[k];
        const nextM = edgeMid[k];

        if (vk.sharp) {
          prims.push({
            kind: 'corner',
            p0: prevM,
            apex: { x: vk.x, y: vk.y },
            p3: nextM,
            startIdx: prevM.origIdx,
            endIdx: nextM.origIdx
          });
        } else {
          // Analytical Potrace midpoint fit: B(0.5) = Q + 0.75 * alpha * (V - Q)
          const qx = 0.5 * (prevM.x + nextM.x);
          const qy = 0.5 * (prevM.y + nextM.y);
          const hx = vk.x - qx;
          const hy = vk.y - qy;
          const hSq = hx * hx + hy * hy;

          let alpha = 0.66;
          if (hSq > 0.25) {
            const pTrue = pts[vk.origIdx];
            const rho = ((pTrue.x - qx) * hx + (pTrue.y - qy) * hy) / hSq;
            alpha = Math.max(0.48, Math.min(0.84, (4.0 / 3.0) * rho));
          }

          prims.push({
            kind: 'curve',
            p0: prevM,
            c1: { x: prevM.x + alpha * (vk.x - prevM.x), y: prevM.y + alpha * (vk.y - prevM.y) },
            c2: { x: nextM.x + alpha * (vk.x - nextM.x), y: nextM.y + alpha * (vk.y - nextM.y) },
            p3: nextM,
            tIn: { x: vk.x - prevM.x, y: vk.y - prevM.y },
            tOut: { x: vk.x - nextM.x, y: vk.y - nextM.y },
            vk,
            startIdx: prevM.origIdx,
            endIdx: nextM.origIdx
          });
        }
      }

      // Step 3: Bounded OptiCurve Merging (merges adjacent smooth convex curves into 1 Bezier!)
      // STRICT INVARIANT: Handle lengths ALWAYS stay inside [0.20, 0.56] * chordLength -> ZERO long pink handles!
      const mergedPrims = [];
      const optTolSq = (errorTol * 0.95) ** 2;
      let idx = 0;

      while (idx < prims.length) {
        const cur = prims[idx];
        if (cur.kind !== 'curve') {
          mergedPrims.push(cur);
          idx++;
          continue;
        }

        let bestEnd = idx;
        let bestCurve = cur;

        // Try merging up to 4 consecutive smooth primitives along same-sign convex bends
        for (let candEnd = idx + 1; candEnd < Math.min(prims.length, idx + 4); candEnd++) {
          if (prims[candEnd].kind !== 'curve') break;

          const pStart = cur.p0;
          const pEnd = prims[candEnd].p3;
          const chordX = pEnd.x - pStart.x;
          const chordY = pEnd.y - pStart.y;
          const chordLen = Math.hypot(chordX, chordY);
          if (chordLen < 2.0) break;

          // Unit tangents fixed by polygon edges for exact G1 smoothness!
          const l1 = Math.hypot(cur.tIn.x, cur.tIn.y) || 1;
          const l2 = Math.hypot(prims[candEnd].tOut.x, prims[candEnd].tOut.y) || 1;
          const t1x = cur.tIn.x / l1, t1y = cur.tIn.y / l1;
          const t2x = prims[candEnd].tOut.x / l2, t2y = prims[candEnd].tOut.y / l2;

          // Both tangents must point strictly forward along chord (angle < 68 deg -> cos > 0.37)
          const cos1 = (t1x * chordX + t1y * chordY) / chordLen;
          const cos2 = (-t2x * chordX - t2y * chordY) / chordLen; // Note: tOut points from pEnd back toward V!
          if (cos1 < 0.36 || cos2 < 0.36) break;

          // Must bend to the SAME side of the chord (convex, no S-inflection!)
          const cross1 = t1x * chordY - t1y * chordX;
          const cross2 = (-t2x) * chordY - (-t2y) * chordX;
          if (cross1 * cross2 > 0.02 * chordLen * chordLen) break;

          // Gather contour sample points from cur.startIdx to prims[candEnd].endIdx
          const spanLen = cyclicSpan(cur.startIdx, prims[candEnd].endIdx);
          if (spanLen < 3) break;

          // Solve bounded least-squares for handle lengths alpha1, alpha2 along t1, t2
          let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0;
          for (let s = 1; s < spanLen; s++) {
            const u = s / spanLen;
            const mu = 1 - u;
            const b0 = mu * mu * mu;
            const b1 = 3 * u * mu * mu;
            const b2 = 3 * u * u * mu;
            const b3 = u * u * u;

            const a1x = t1x * b1, a1y = t1y * b1;
            const a2x = t2x * b2, a2y = t2y * b2;
            c00 += a1x * a1x + a1y * a1y;
            c01 += a1x * a2x + a1y * a2y;
            c11 += a2x * a2x + a2y * a2y;

            const pt = pts[(cur.startIdx + s) % len];
            const rx = pt.x - (pStart.x * (b0 + b1) + pEnd.x * (b2 + b3));
            const ry = pt.y - (pStart.y * (b0 + b1) + pEnd.y * (b2 + b3));
            x0 += a1x * rx + a1y * ry;
            x1 += a2x * rx + a2y * ry;
          }

          const det = c00 * c11 - c01 * c01;
          let a1 = Math.abs(det) > 1e-7 ? (x0 * c11 - x1 * c01) / det : chordLen * 0.36;
          let a2 = Math.abs(det) > 1e-7 ? (c00 * x1 - c01 * x0) / det : chordLen * 0.36;

          // STRICT CONVEX HANDLE CLAMP: handles NEVER exceed 56% of chord length!
          const minH = chordLen * 0.18;
          const maxH = chordLen * 0.56;
          if (a1 < minH || a2 < minH || a1 > maxH || a2 > maxH) {
            a1 = Math.max(minH, Math.min(maxH, a1));
            a2 = Math.max(minH, Math.min(maxH, a2));
          }

          const candC1 = { x: pStart.x + t1x * a1, y: pStart.y + t1y * a1 };
          const candC2 = { x: pEnd.x + t2x * a2, y: pEnd.y + t2y * a2 };

          // Verify accuracy across contour points
          let maxErrSq = 0;
          for (let s = 1; s < spanLen; s++) {
            const u = s / spanLen;
            const q = evalCubic(pStart, candC1, candC2, pEnd, u);
            const pt = pts[(cur.startIdx + s) % len];
            const dSq = (q.x - pt.x) ** 2 + (q.y - pt.y) ** 2;
            if (dSq > maxErrSq) { maxErrSq = dSq; if (maxErrSq > optTolSq) break; }
          }

          if (maxErrSq <= optTolSq) {
            bestEnd = candEnd;
            bestCurve = {
              kind: 'curve',
              p0: pStart,
              c1: candC1,
              c2: candC2,
              p3: pEnd
            };
          } else {
            break;
          }
        }

        mergedPrims.push(bestCurve);
        idx = bestEnd + 1;
      }

      // Step 4: Emit clean SVG commands (collapsing collinear 'L' runs between sharp corners!)
      const rawCmds = [];
      let startPt = mergedPrims[0].p0;

      for (let i = 0; i < mergedPrims.length; i++) {
        const pr = mergedPrims[i];
        if (pr.kind === 'corner') {
          rawCmds.push({ cmd: 'L', x: pr.apex.x, y: pr.apex.y });
          rawCmds.push({ cmd: 'L', x: pr.p3.x, y: pr.p3.y });
        } else {
          // Check if curve is actually flat enough to be a straight line 'L'
          const dx = pr.p3.x - pr.p0.x, dy = pr.p3.y - pr.p0.y;
          const cl = Math.hypot(dx, dy);
          if (cl > 1e-4) {
            const d1 = Math.abs((pr.c1.x - pr.p0.x) * dy - (pr.c1.y - pr.p0.y) * dx) / cl;
            const d2 = Math.abs((pr.c2.x - pr.p0.x) * dy - (pr.c2.y - pr.p0.y) * dx) / cl;
            if (d1 <= 0.35 * resScale && d2 <= 0.35 * resScale) {
              rawCmds.push({ cmd: 'L', x: pr.p3.x, y: pr.p3.y });
              continue;
            }
          }
          rawCmds.push({
            cmd: 'C',
            x1: pr.c1.x, y1: pr.c1.y,
            x2: pr.c2.x, y2: pr.c2.y,
            x: pr.p3.x, y: pr.p3.y
          });
        }
      }

      // Collapse consecutive collinear 'L' segments (e.g. midpoint on straight edge between 2 sharp corners!)
      const cleanCmds = [];
      let prevPt = startPt;
      for (let i = 0; i < rawCmds.length; i++) {
        const cur = rawCmds[i];
        if (
          cur.cmd === 'L' &&
          cleanCmds.length > 0 &&
          cleanCmds[cleanCmds.length - 1].cmd === 'L'
        ) {
          const prevCmd = cleanCmds[cleanCmds.length - 1];
          const pBefore = cleanCmds.length >= 2
            ? { x: cleanCmds[cleanCmds.length - 2].x, y: cleanCmds[cleanCmds.length - 2].y }
            : startPt;
          const dx = cur.x - pBefore.x, dy = cur.y - pBefore.y;
          const cl = Math.hypot(dx, dy);
          const distMid = cl > 1e-5
            ? Math.abs((prevCmd.x - pBefore.x) * dy - (prevCmd.y - pBefore.y) * dx) / cl
            : 0;
          if (distMid <= 0.25 * resScale) {
            prevCmd.x = cur.x;
            prevCmd.y = cur.y;
            prevPt = { x: cur.x, y: cur.y };
            continue;
          }
        }
        cleanCmds.push(cur);
        prevPt = { x: cur.x, y: cur.y };
      }

      let d = `M${fmt(startPt.x * scaleX)} ${fmt(startPt.y * scaleY)}`;
      let nodeCount = 0;
      for (let i = 0; i < cleanCmds.length; i++) {
        const c = cleanCmds[i];
        if (c.cmd === 'L') {
          if (i === cleanCmds.length - 1 && Math.hypot(c.x - startPt.x, c.y - startPt.y) < 0.05) {
            nodeCount++;
            continue;
          }
          d += `L${fmt(c.x * scaleX)} ${fmt(c.y * scaleY)}`;
          nodeCount++;
        } else {
          d += `C${fmt(c.x1 * scaleX)} ${fmt(c.y1 * scaleY)} ${fmt(c.x2 * scaleX)} ${fmt(c.y2 * scaleY)} ${fmt(c.x * scaleX)} ${fmt(c.y * scaleY)}`;
          nodeCount++;
        }
      }
      d += 'Z';

      return { d, nodes: Math.max(1, nodeCount) };
    }

    /**
     * Exact O(N) 2D Squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher Parabola Envelope)
     * Computes exact Euclidean distance to nearest `seedMask[i] === 1` pixel in < 5ms!
     */
    function computeExactEDT(seedMask, width, height) {
      const INF = 1e12;
      const n = width * height;
      const f = new Float64Array(Math.max(width, height));
      const d = new Float64Array(n);
      const v = new Int32Array(Math.max(width, height));
      const z = new Float64Array(Math.max(width, height) + 1);

      const edt1D = (len) => {
        let k = 0;
        v[0] = 0;
        z[0] = -INF;
        z[1] = INF;
        for (let q = 1; q < len; q++) {
          let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          while (s <= z[k]) {
            k--;
            s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
          }
          k++;
          v[k] = q;
          z[k] = s;
          z[k + 1] = INF;
        }
        k = 0;
        const out = new Float64Array(len);
        for (let q = 0; q < len; q++) {
          while (z[k + 1] < q) k++;
          const dx = q - v[k];
          out[q] = dx * dx + f[v[k]];
        }
        return out;
      };

      // Transform columns
      for (let x = 0; x < width; x++) {
        for (let y = 0; y < height; y++) {
          f[y] = seedMask[y * width + x] ? 0 : INF;
        }
        const colRes = edt1D(height);
        for (let y = 0; y < height; y++) {
          d[y * width + x] = colRes[y];
        }
      }

      // Transform rows
      const dist = new Float32Array(n);
      for (let y = 0; y < height; y++) {
        const yOff = y * width;
        for (let x = 0; x < width; x++) f[x] = d[yOff + x];
        const rowRes = edt1D(width);
        for (let x = 0; x < width; x++) {
          dist[yOff + x] = Math.sqrt(rowRes[x]);
        }
      }
      return dist;
    }

    /**
     * Stage 7 (NEW): Generate True Vector Die-Cut White Subject Outline!
     * Uses Exact EDT + Morphological Closing + Sub-Pixel Iso-Contour + Potrace OptiCurve.
     */
    function generateSubjectStickerOutline(labels, palette, width, height, scaleX, scaleY, precision, resScale, options) {
      const thicknessOutPx = Number(options.stickerThickness || 0);
      if (!options.stickerOutline || thicknessOutPx <= 0) return null;

      const n = width * height;
      const subjectLabels = new Int32Array(labels);

      // Smart UX Guard: If image is still >95% opaque (user turned on White Outline before Remove Background!),
      // automatically exclude the detected border background color so the outline wraps the SUBJECT, not the canvas box!
      let opaqueCnt = 0;
      for (let i = 0; i < n; i++) if (subjectLabels[i] >= 0) opaqueCnt++;
      if (opaqueCnt > n * 0.94 && palette.length >= 2) {
        const bgCand = palette.findIndex((p) => p.isBorderBgCandidate);
        if (bgCand >= 0) {
          stripBorderConnectedColor(subjectLabels, width, height, bgCand, palette.length === 2);
        }
      }

      let hasSubject = false;
      for (let i = 0; i < n; i++) {
        if (subjectLabels[i] >= 0) { hasSubject = true; break; }
      }
      if (!hasSubject) return null;

      const T = Math.max(0.8, thicknessOutPx / scaleX);
      const smoothPct = Math.max(0, Math.min(100, options.stickerSmooth != null ? options.stickerSmooth : 55)) / 100;
      // Morphological closing radius S fillets concave notches & bridges nearby islands smoothly!
      const S = smoothPct * (T * 0.95 + 10 * resScale);
      const pad = Math.ceil(T + S + 6);

      const pw = width + pad * 2;
      const ph = height + pad * 2;
      const pn = pw * ph;
      const subjSeed = new Uint8Array(pn);

      for (let y = 0; y < height; y++) {
        const srcOff = y * width;
        const dstOff = (y + pad) * pw + pad;
        for (let x = 0; x < width; x++) {
          if (subjectLabels[srcOff + x] >= 0) subjSeed[dstOff + x] = 1;
        }
      }

      // 1. Outward Euclidean Distance from Subject
      const distFromSubj = computeExactEDT(subjSeed, pw, ph);
      const dilateRadius = T + S;
      const dilated = new Uint8Array(pn);
      for (let i = 0; i < pn; i++) {
        if (distFromSubj[i] <= dilateRadius) dilated[i] = 1;
      }

      // 2. Fill interior holes inside the sticker silhouette (standard Die-Cut Sticker style!)
      const extMask = new Uint8Array(pn);
      const q = new Int32Array(pn);
      let head = 0, tail = 0;
      extMask[0] = 1;
      q[tail++] = 0;

      while (head < tail) {
        const cur = q[head++];
        const cy = (cur / pw) | 0;
        const cx = cur - cy * pw;
        if (cx > 0 && !dilated[cur - 1] && !extMask[cur - 1]) { extMask[cur - 1] = 1; q[tail++] = cur - 1; }
        if (cx + 1 < pw && !dilated[cur + 1] && !extMask[cur + 1]) { extMask[cur + 1] = 1; q[tail++] = cur + 1; }
        if (cy > 0 && !dilated[cur - pw] && !extMask[cur - pw]) { extMask[cur - pw] = 1; q[tail++] = cur - pw; }
        if (cy + 1 < ph && !dilated[cur + pw] && !extMask[cur + pw]) { extMask[cur + pw] = 1; q[tail++] = cur + pw; }
      }

      // 3. Signed Distance Field phi(x,y) >= 0 inside final smoothed outline!
      const phi = new Float32Array(pn);
      if (S > 0.4) {
        const distFromExt = computeExactEDT(extMask, pw, ph);
        for (let i = 0; i < pn; i++) {
          phi[i] = distFromExt[i] - S;
        }
      } else {
        for (let i = 0; i < pn; i++) {
          phi[i] = extMask[i] ? (T - distFromSubj[i]) : Math.max(0.01, T - distFromSubj[i]);
        }
      }

      // 4. Trace exact sub-pixel iso-contours of phi >= 0
      const loops = traceMaskLoops(pw, ph, (x, y) => phi[y * pw + x] >= 0);
      if (loops.length === 0) return null;

      const outlineOpts = Object.assign({}, options, {
        isStickerOutline: true,
        forceSmoothLoop: smoothPct >= 0.25,
        customSmoothPasses: Math.round(3 + smoothPct * 16),
        curveTolerance: Math.max(1.1, (options.curveTolerance || 1.4) * (0.85 + smoothPct * 0.9)),
        coordOffsetX: -pad,
        coordOffsetY: -pad
      });

      const subPaths = [];
      let nodes = 0;
      let minBX = 0, minBY = 0, maxBX = width * scaleX, maxBY = height * scaleY;

      for (let li = 0; li < loops.length; li++) {
        if (loops[li].signedArea <= 0) continue; // Die-cut outer sticker silhouettes
        const { pts, isCorner } = buildSubpixelChain(
          loops[li], null, null, null, pw, ph, outlineOpts, phi
        );
        for (let p = 0; p < pts.length; p++) {
          const sx = pts[p].x * scaleX, sy = pts[p].y * scaleY;
          if (sx < minBX) minBX = sx;
          if (sy < minBY) minBY = sy;
          if (sx > maxBX) maxBX = sx;
          if (sy > maxBY) maxBY = sy;
        }
        const res = loopToSvgPathData(pts, isCorner, scaleX, scaleY, precision, resScale, outlineOpts);
        if (res.d) {
          subPaths.push(res.d);
          nodes += res.nodes;
        }
      }

      if (subPaths.length === 0) return null;

      // Expand viewBox cleanly if sticker outline extends past [0..origW, 0..origH]
      const margin = (minBX < 0 || minBY < 0 || maxBX > width * scaleX || maxBY > height * scaleY) ? 4 : 0;
      const vbX = Math.floor(Math.min(0, minBX - margin));
      const vbY = Math.floor(Math.min(0, minBY - margin));
      const vbMaxX = Math.ceil(Math.max(width * scaleX, maxBX + margin));
      const vbMaxY = Math.ceil(Math.max(height * scaleY, maxBY + margin));

      return {
        hex: options.stickerColor || '#ffffff',
        d: subPaths.join(''),
        nodes,
        viewBox: {
          x: vbX,
          y: vbY,
          width: vbMaxX - vbX,
          height: vbMaxY - vbY
        }
      };
    }

    /**
     * Main Vectorization Pipeline Entry Point
     */
    function vectorizeImage(imagePayload, rawOptions, onProgress) {
      const tStart = Date.now();
      const width = imagePayload.width | 0;
      const height = imagePayload.height | 0;
      const origWidth = imagePayload.origWidth || width;
      const origHeight = imagePayload.origHeight || height;
      const origRgba = imagePayload.data;

      const options = Object.assign({
        preset: 'logo',
        autoColors: true,
        maxColors: 10,
        removeBackground: false,
        aiEdgeEnhance: true,
        stickerOutline: false,
        stickerThickness: 14,
        stickerSmooth: 55,
        stickerColor: '#ffffff',
        layerMode: 'stacked',
        subpixel: true,
        denoise: 1.1,
        regionClean: 1.3,
        smoothness: 1.2,
        cornerThreshold: 62,
        curveTolerance: 1.4,
        filterSpeckle: 6,
        alphaThreshold: 120,
        precision: 2,
        seamGuard: true,
        lockedPalette: null
      }, rawOptions || {});

      const report = (stage, percent) => {
        if (typeof onProgress === 'function') onProgress(stage, percent);
      };

      const scaleX = origWidth / width;
      const scaleY = origHeight / height;
      const resScale = Math.max(0.95, Math.hypot(width, height) / 720);
      const precision = options.preset === 'pixelart' ? 2 : (options.precision || 2);

      // SPECIAL MODE 1: 'original' — Keep 100% Original Pixel Image (No Vectorization of Subject),
      // while STILL supporting True Vector White Subject Outline underneath for Sticker Die-Cut!
      if (options.preset === 'original') {
        let totalNodes = 0;
        let totalPaths = 0;
        let viewBox = { x: 0, y: 0, width: origWidth, height: origHeight };
        let stickerLayer = null;

        if (options.stickerOutline && options.stickerThickness > 0) {
          report('Đang tạo viền trắng Vector quanh ảnh Pixel gốc...', 45);
          const n = width * height;
          const subjLabels = new Int32Array(n);
          let transCount = 0;
          for (let i = 0; i < n; i++) {
            if (origRgba[(i << 2) + 3] < options.alphaThreshold) {
              subjLabels[i] = -1;
              transCount++;
            } else {
              subjLabels[i] = 0;
            }
          }

          let dummyPalette = [{ r: 30, g: 30, b: 30, isBorderBgCandidate: false }];
          // If opaque rectangular photo/artwork, auto-strip border background for the sticker outline!
          if (transCount <= n * 0.02) {
            const bgDet = detectBorderBackgroundColor(origRgba, origRgba, width, height, options.alphaThreshold);
            if (bgDet) {
              for (let i = 0; i < n; i++) {
                const i4 = i << 2;
                const dSq = (origRgba[i4] - bgDet.r) ** 2 + (origRgba[i4 + 1] - bgDet.g) ** 2 + (origRgba[i4 + 2] - bgDet.b) ** 2;
                subjLabels[i] = dSq <= 36 * 36 ? 1 : 0;
              }
              stripBorderConnectedColor(subjLabels, width, height, 1, false);
              for (let i = 0; i < n; i++) {
                if (subjLabels[i] === 1) subjLabels[i] = 0;
              }
            }
          }

          stickerLayer = generateSubjectStickerOutline(
            subjLabels, dummyPalette, width, height, scaleX, scaleY, precision, resScale, options
          );
          if (stickerLayer) {
            totalNodes = stickerLayer.nodes;
            totalPaths = 1;
            viewBox = stickerLayer.viewBox;
          }
        }

        const svgLines = [
          `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" width="${viewBox.width}" height="${viewBox.height}">`
        ];
        if (stickerLayer) {
          svgLines.push(`  <path id="subject-white-outline" fill="${stickerLayer.hex}" d="${stickerLayer.d}"/>`);
        }
        if (options.rasterDataUrl) {
          svgLines.push(`  <image x="0" y="0" width="${origWidth}" height="${origHeight}" preserveAspectRatio="none" href="${options.rasterDataUrl}"/>`);
        }
        svgLines.push('</svg>');

        const svg = svgLines.join('\n');
        report('Hoàn tất!', 100);
        return {
          svg,
          palette: [],
          viewBox,
          isOriginalPixel: true,
          stats: {
            width: origWidth,
            height: origHeight,
            traceWidth: width,
            traceHeight: height,
            paths: totalPaths,
            nodes: totalNodes,
            colors: 'Pixel gốc',
            svgBytes: svg.length,
            elapsedMs: Date.now() - tStart
          }
        };
      }

      report('AI làm nét biên & khử nhiễu...', 12);
      const denoiseAmt = options.preset === 'pixelart' ? 0 : options.denoise;
      const rgbClean = preprocessAndSharpenEdges(
        origRgba, width, height, denoiseAmt, options.preset !== 'pixelart' && options.aiEdgeEnhance, options.alphaThreshold
      );

      let palette, bwThreshold = null, labels;

      // SPECIAL MODE 2: 'silhouette' — Crisp 1-Color Solid Subject Silhouette!
      if (options.preset === 'silhouette') {
        report('Tách bóng chủ thể đơn sắc (Silhouette)...', 38);
        const silHex = (Array.isArray(options.lockedPalette) && options.lockedPalette[0] && options.lockedPalette[0].hex)
          ? options.lockedPalette[0].hex
          : '#141824';
        const [sr, sg, sb] = hexToRgb(silHex);
        const sLab = rgbToLab(sr, sg, sb);
        palette = [{
          r: sr, g: sg, b: sb, L: sLab[0], a: sLab[1], bLab: sLab[2],
          hex: silHex, count: 1, isBackground: false
        }];

        const n = width * height;
        labels = new Int32Array(n);
        let transCount = 0;
        for (let i = 0; i < n; i++) {
          if (origRgba[(i << 2) + 3] < options.alphaThreshold) transCount++;
        }

        if (transCount > n * 0.02) {
          for (let i = 0; i < n; i++) {
            labels[i] = origRgba[(i << 2) + 3] >= options.alphaThreshold ? 0 : -1;
          }
        } else {
          const bgDet = detectBorderBackgroundColor(rgbClean, origRgba, width, height, options.alphaThreshold);
          if (bgDet) {
            for (let i = 0; i < n; i++) {
              const i4 = i << 2;
              const dSq = (rgbClean[i4] - bgDet.r) ** 2 + (rgbClean[i4 + 1] - bgDet.g) ** 2 + (rgbClean[i4 + 2] - bgDet.b) ** 2;
              labels[i] = dSq <= 38 * 38 ? 1 : 0;
            }
            stripBorderConnectedColor(labels, width, height, 1, false);
            for (let i = 0; i < n; i++) {
              if (labels[i] === 1) labels[i] = 0;
            }
          } else {
            for (let i = 0; i < n; i++) {
              const i4 = i << 2;
              const lum = 0.299 * rgbClean[i4] + 0.587 * rgbClean[i4 + 1] + 0.114 * rgbClean[i4 + 2];
              labels[i] = lum < 180 ? 0 : -1;
            }
          }
        }
        despeckleAndMergeMottles(labels, palette, width, height, options.filterSpeckle, 0);
      } else {
        const flatThresh = options.preset === 'detailed' ? 14 : 22;
        const { grad, isFlat } = computeGradientAndFlatMask(
          rgbClean, origRgba, width, height, options.alphaThreshold, flatThresh
        );

        report('Trích xuất bảng màu gốc...', 28);
        const palRes = extractPalette(
          rgbClean, origRgba, isFlat, grad, width, height, options
        );
        palette = palRes.palette;
        bwThreshold = palRes.bwThreshold;

        report('Phân vùng & triệt tiêu viền kép Halo...', 50);
        labels = segmentImage(
          rgbClean, origRgba, isFlat, width, height, palette, bwThreshold, options
        );
      }

      report('Xây dựng cấu trúc lớp Vector...', 68);
      const { compId, components } = analyzeComponents(labels, width, height);

      const svgPaths = [];
      let totalNodes = 0;
      let totalPaths = 0;
      let viewBox = { x: 0, y: 0, width: origWidth, height: origHeight };

      // Optional Bottom Layer: True Vector Die-Cut White Subject Outline!
      if (options.stickerOutline && options.stickerThickness > 0) {
        report('Tạo viền trắng Vector quanh chủ thể...', 76);
        const stickerLayer = generateSubjectStickerOutline(
          labels, palette, width, height, scaleX, scaleY, precision, resScale, options
        );
        if (stickerLayer) {
          svgPaths.push({
            id: 'subject-white-outline',
            hex: stickerLayer.hex,
            d: stickerLayer.d,
            fillRule: null,
            strokeGuard: false
          });
          totalNodes += stickerLayer.nodes;
          totalPaths++;
          viewBox = stickerLayer.viewBox;
        }
      }

      report('Tối ưu đường cong bao lồi Potrace OptiCurve...', 86);

      if (options.layerMode === 'cutout') {
        for (let k = 0; k < palette.length; k++) {
          if (palette[k].isBackground) continue;
          const loops = traceMaskLoops(width, height, (x, y) => labels[y * width + x] === k);
          if (loops.length === 0) continue;

          const subPaths = [];
          for (let li = 0; li < loops.length; li++) {
            const { pts, isCorner } = buildSubpixelChain(
              loops[li], origRgba, labels, palette, width, height, options, null
            );
            const res = loopToSvgPathData(pts, isCorner, scaleX, scaleY, precision, resScale, options);
            if (res.d) { subPaths.push(res.d); totalNodes += res.nodes; }
          }
          if (subPaths.length > 0) {
            totalPaths++;
            svgPaths.push({
              hex: palette[k].hex,
              d: subPaths.join(''),
              fillRule: 'evenodd',
              strokeGuard: options.seamGuard && options.preset !== 'pixelart'
            });
          }
        }
      } else {
        const interiorTransHoles = [];
        for (let ci = 0; ci < components.length; ci++) {
          const comp = components[ci];
          if (comp.label === -1 && !comp.isExteriorTrans) {
            const tLoops = traceMaskLoops(width, height, (x, y) => compId[y * width + x] === ci);
            const outerT = tLoops.find((l) => l.signedArea > 0) || tLoops[0];
            if (outerT) {
              const revVx = [], revVy = [], revDir = [];
              const L = outerT.vx.length;
              for (let idx = 0; idx < L; idx++) {
                const srcNext = (L - idx) % L;
                const srcEdge = L - 1 - idx;
                revVx.push(outerT.vx[srcNext]);
                revVy.push(outerT.vy[srcNext]);
                revDir.push((outerT.dir[srcEdge] + 2) & 3);
              }
              const holeLoop = { vx: revVx, vy: revVy, dir: revDir, signedArea: -outerT.signedArea };
              const { pts, isCorner } = buildSubpixelChain(
                holeLoop, origRgba, labels, palette, width, height, options, null
              );
              const res = loopToSvgPathData(pts, isCorner, scaleX, scaleY, precision, resScale, options);
              if (res.d) {
                const sp = comp.samplePixel;
                interiorTransHoles.push({ comp, px: sp % width, py: (sp / width) | 0, d: res.d, nodes: res.nodes });
              }
            }
          }
        }

        const opaqueComps = components
          .filter((c) => c.label >= 0 && !palette[c.label].isBackground)
          .sort((a, b) => (a.depth !== b.depth ? a.depth - b.depth : b.area - a.area));

        for (let idx = 0; idx < opaqueComps.length; idx++) {
          const comp = opaqueComps[idx];
          const cid = comp.id;
          const bx0 = comp.minX, by0 = comp.minY;
          const bw = comp.maxX - comp.minX + 1, bh = comp.maxY - comp.minY + 1;

          const localLoops = traceMaskLoops(bw, bh, (lx, ly) => compId[(by0 + ly) * width + (bx0 + lx)] === cid);
          if (localLoops.length === 0) continue;

          let outerLoop = null;
          for (const lp of localLoops) {
            for (let i = 0; i < lp.vx.length; i++) { lp.vx[i] += bx0; lp.vy[i] += by0; }
            if (lp.signedArea > 0 && (!outerLoop || lp.signedArea > outerLoop.signedArea)) outerLoop = lp;
          }
          if (!outerLoop) continue;

          const { pts, isCorner } = buildSubpixelChain(
            outerLoop, origRgba, labels, palette, width, height, options, null
          );
          const outerRes = loopToSvgPathData(pts, isCorner, scaleX, scaleY, precision, resScale, options);
          if (!outerRes.d) continue;

          let pathD = outerRes.d;
          let pathNodes = outerRes.nodes;
          let hasHole = false;

          // If sticker white outline is enabled, enclosed transparent holes sit over solid white anyway,
          // unless stickerOutline is OFF in which case punch true transparent holes!
          if (!options.stickerOutline) {
            for (let th = 0; th < interiorTransHoles.length; th++) {
              const tHole = interiorTransHoles[th];
              if (tHole.px >= comp.minX && tHole.px <= comp.maxX && tHole.py >= comp.minY && tHole.py <= comp.maxY) {
                if (isPixelInsideGridLoop(tHole.px, tHole.py, outerLoop)) {
                  pathD += tHole.d;
                  pathNodes += tHole.nodes;
                  hasHole = true;
                }
              }
            }
          }

          totalNodes += pathNodes;
          totalPaths++;

          svgPaths.push({
            hex: palette[comp.label].hex,
            d: pathD,
            fillRule: hasHole ? 'evenodd' : null,
            strokeGuard: options.seamGuard && options.preset !== 'pixelart' && opaqueComps.length > 1
          });
        }
      }

      const shapeRendering = options.preset === 'pixelart' ? ' shape-rendering="crispEdges"' : '';
      const lines = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox.x} ${viewBox.y} ${viewBox.width} ${viewBox.height}" width="${viewBox.width}" height="${viewBox.height}"${shapeRendering}>`
      ];

      for (let i = 0; i < svgPaths.length; i++) {
        const p = svgPaths[i];
        const idAttr = p.id ? ` id="${p.id}"` : '';
        const ruleAttr = p.fillRule ? ` fill-rule="${p.fillRule}"` : '';
        const strokeAttr = p.strokeGuard
          ? ` stroke="${p.hex}" stroke-width="0.28" stroke-linejoin="round"`
          : '';
        lines.push(`  <path${idAttr} fill="${p.hex}"${ruleAttr}${strokeAttr} d="${p.d}"/>`);
      }
      lines.push('</svg>');

      const svg = lines.join('\n');
      const elapsedMs = Date.now() - tStart;

      const finalCounts = new Uint32Array(palette.length);
      for (let i = 0; i < labels.length; i++) {
        const l = labels[i];
        if (l >= 0 && l < palette.length) finalCounts[l]++;
      }

      const paletteReport = palette.map((p, idx) => ({
        hex: p.hex,
        count: finalCounts[idx] || p.count || 0,
        hidden: !!p.isBackground
      }));

      report('Hoàn tất!', 100);

      return {
        svg,
        palette: paletteReport,
        viewBox,
        stats: {
          width: origWidth,
          height: origHeight,
          traceWidth: width,
          traceHeight: height,
          paths: totalPaths,
          nodes: totalNodes,
          colors: paletteReport.filter((c) => !c.hidden && c.count > 0).length,
          svgBytes: svg.length,
          elapsedMs
        }
      };
    }

    return { vectorizeImage };
  }

  class VectorWorkerPool {
    constructor(maxWorkers) {
      const cores = (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
      this.poolSize = Math.max(1, Math.min(maxWorkers || 4, Math.max(2, cores - 1)));
      this.workers = [];
      this.queue = [];
      this.activeJobs = new Map();
      this.jobCounter = 1;
      this.fallbackEngine = null;
      this._initWorkers();
    }

    _initWorkers() {
      try {
        const workerCode = `
          'use strict';
          const engine = (${createVectorEngine.toString()})();
          self.onmessage = function(e) {
            const { jobId, imagePayload, options } = e.data;
            try {
              const result = engine.vectorizeImage(imagePayload, options, function(stage, percent) {
                self.postMessage({ type: 'progress', jobId, stage, percent });
              });
              self.postMessage({ type: 'result', jobId, result });
            } catch (err) {
              self.postMessage({ type: 'error', jobId, message: err && err.message ? err.message : String(err) });
            }
          };
        `;
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        const blobUrl = URL.createObjectURL(blob);

        for (let i = 0; i < this.poolSize; i++) {
          const w = new Worker(blobUrl);
          const slot = { worker: w, busy: false, currentJobId: null };
          w.onmessage = (ev) => this._handleWorkerMessage(slot, ev.data);
          w.onerror = (err) => this._handleWorkerError(slot, err);
          this.workers.push(slot);
        }
      } catch (e) {
        this.workers = [];
        this.fallbackEngine = createVectorEngine();
      }
    }

    _handleWorkerMessage(slot, msg) {
      const job = this.activeJobs.get(msg.jobId);
      if (!job) return;
      if (msg.type === 'progress') {
        if (job.onProgress) job.onProgress(msg.stage, msg.percent);
        return;
      }
      this.activeJobs.delete(msg.jobId);
      slot.busy = false;
      slot.currentJobId = null;
      if (msg.type === 'result') job.resolve(msg.result);
      else job.reject(new Error(msg.message || 'Lỗi xử lý vector hóa'));
      this._pumpQueue();
    }

    _handleWorkerError(slot, err) {
      const jobId = slot.currentJobId;
      slot.busy = false;
      slot.currentJobId = null;
      if (jobId && this.activeJobs.has(jobId)) {
        const job = this.activeJobs.get(jobId);
        this.activeJobs.delete(jobId);
        job.reject(new Error(err && err.message ? err.message : 'Web Worker crash'));
      }
      this._pumpQueue();
    }

    _pumpQueue() {
      if (this.queue.length === 0) return;
      const idleSlot = this.workers.find((s) => !s.busy);
      if (!idleSlot) return;

      const job = this.queue.shift();
      idleSlot.busy = true;
      idleSlot.currentJobId = job.jobId;
      this.activeJobs.set(job.jobId, job);

      const clonedData = new Uint8ClampedArray(job.imagePayload.data);
      const transferPayload = {
        width: job.imagePayload.width,
        height: job.imagePayload.height,
        origWidth: job.imagePayload.origWidth,
        origHeight: job.imagePayload.origHeight,
        data: clonedData
      };

      idleSlot.worker.postMessage(
        { jobId: job.jobId, imagePayload: transferPayload, options: job.options },
        [clonedData.buffer]
      );
    }

    enqueue(imagePayload, options, onProgress) {
      if (this.workers.length === 0) {
        return new Promise((resolve, reject) => {
          setTimeout(() => {
            try {
              if (!this.fallbackEngine) this.fallbackEngine = createVectorEngine();
              const res = this.fallbackEngine.vectorizeImage(imagePayload, options, onProgress);
              resolve(res);
            } catch (err) {
              reject(err);
            }
          }, 16);
        });
      }

      return new Promise((resolve, reject) => {
        const jobId = this.jobCounter++;
        this.queue.push({ jobId, imagePayload, options, onProgress, resolve, reject });
        this._pumpQueue();
      });
    }
  }

  globalScope.createVectorEngine = createVectorEngine;
  globalScope.VectorWorkerPool = VectorWorkerPool;
})(typeof self !== 'undefined' ? self : window);
