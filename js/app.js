/**
 * VectorCraft Studio — Application Controller
 * Connects Clipboard Paste (Ctrl+V), Multi-file Drag & Drop, Parallel Web Worker Queue,
 * Interactive Split / Side-by-Side / Wireframe-Nodes Viewport, and Single/Batch SVG+ZIP Export.
 */
(function () {
  'use strict';

  const MAX_TRACE_DIMENSION = 1400;

  // Preset definitions tuned after Vector Magic's Wizard profiles
  const PRESET_PROFILES = {
    original: {
      preset: 'original',
      autoColors: true,
      maxColors: 10,
      layerMode: 'stacked',
      regionClean: 1.0,
      smoothness: 1.2,
      curveTolerance: 1.40,
      cornerThreshold: 62,
      filterSpeckle: 6,
      denoise: 0
    },
    logo: {
      preset: 'logo',
      autoColors: true,
      maxColors: 10,
      layerMode: 'stacked',
      regionClean: 1.3,
      smoothness: 1.2,
      curveTolerance: 1.40,
      cornerThreshold: 62,
      filterSpeckle: 6,
      denoise: 1.1
    },
    artwork_simple: {
      preset: 'artwork_simple',
      autoColors: true,
      maxColors: 6,
      layerMode: 'stacked',
      regionClean: 2.1,
      smoothness: 1.6,
      curveTolerance: 2.15,
      cornerThreshold: 66,
      filterSpeckle: 16,
      denoise: 1.6
    },
    bw: {
      preset: 'bw',
      autoColors: true,
      maxColors: 2,
      layerMode: 'stacked',
      regionClean: 1.0,
      smoothness: 1.2,
      curveTolerance: 1.30,
      cornerThreshold: 60,
      filterSpeckle: 5,
      denoise: 0.9
    },
    detailed: {
      preset: 'detailed',
      autoColors: true,
      maxColors: 18,
      layerMode: 'stacked',
      regionClean: 1.0,
      smoothness: 1.0,
      curveTolerance: 1.15,
      cornerThreshold: 58,
      filterSpeckle: 4,
      denoise: 0.8
    },
    poster: {
      preset: 'poster',
      autoColors: false,
      maxColors: 9,
      layerMode: 'stacked',
      regionClean: 1.6,
      smoothness: 1.4,
      curveTolerance: 1.55,
      cornerThreshold: 60,
      filterSpeckle: 10,
      denoise: 1.8
    },
    silhouette: {
      preset: 'silhouette',
      autoColors: true,
      maxColors: 1,
      layerMode: 'stacked',
      regionClean: 1.2,
      smoothness: 1.4,
      curveTolerance: 1.50,
      cornerThreshold: 62,
      filterSpeckle: 8,
      denoise: 1.0
    },
    pixelart: {
      preset: 'pixelart',
      autoColors: true,
      maxColors: 16,
      layerMode: 'cutout',
      regionClean: 0,
      smoothness: 0,
      curveTolerance: 0.25,
      cornerThreshold: 80,
      filterSpeckle: 0,
      denoise: 0
    }
  };

  // Application State
  const state = {
    items: [],             // Array of batch items
    selectedId: null,
    nextId: 1,
    viewMode: 'split',     // 'split' | 'sbs' | 'vector' | 'outline'
    bgMode: 'checker',     // 'checker' | 'dark' | 'light'
    splitRatio: 0.5,       // 0..1 across stage width
    zoom: 1,
    panX: 0,
    panY: 0,
    options: Object.assign({
      removeBackground: false,
      stickerOutline: false,
      stickerThickness: 14,
      stickerSmooth: 55,
      stickerColor: '#ffffff'
    }, PRESET_PROFILES.logo),
    brush: {
      active: false,
      mode: 'erase',      // 'erase' | 'restore'
      size: 28,           // in original artboard px
      softness: 15,       // 0..80%
      spaceHeld: false,
      isPainting: false
    },
    workerPool: new window.VectorWorkerPool(),
    parsedOutlineCache: new Map()
  };

  // DOM Elements
  const dom = {
    fileInput: document.getElementById('fileInput'),
    btnAddFiles: document.getElementById('btnAddFiles'),
    btnLoadSamples: document.getElementById('btnLoadSamples'),
    btnHeroBrowse: document.getElementById('btnHeroBrowse'),
    btnHeroSamples: document.getElementById('btnHeroSamples'),
    heroDropCard: document.getElementById('heroDropCard'),
    btnClearAll: document.getElementById('btnClearAll'),
    queueCountPill: document.getElementById('queueCountPill'),
    queueList: document.getElementById('queueList'),
    queueEmptyState: document.getElementById('queueEmptyState'),
    batchProgressBar: document.getElementById('batchProgressBar'),
    batchProgressLabel: document.getElementById('batchProgressLabel'),
    batchProgressNumbers: document.getElementById('batchProgressNumbers'),
    batchProgressFill: document.getElementById('batchProgressFill'),
    btnDownloadZip: document.getElementById('btnDownloadZip'),
    btnDownloadZipText: document.getElementById('btnDownloadZipText'),
    btnDownloadAllIndividual: document.getElementById('btnDownloadAllIndividual'),

    emptyHero: document.getElementById('emptyHero'),
    canvasViewport: document.getElementById('canvasViewport'),
    singleStageContainer: document.getElementById('singleStageContainer'),
    artboardWrapper: document.getElementById('artboardWrapper'),
    brushGhostImg: document.getElementById('brushGhostImg'),
    rasterLayer: document.getElementById('rasterLayer'),
    rasterPreviewImg: document.getElementById('rasterPreviewImg'),
    vectorLayer: document.getElementById('vectorLayer'),
    paintLiveCanvas: document.getElementById('paintLiveCanvas'),
    xrayCanvas: document.getElementById('xrayCanvas'),
    brushCursorRing: document.getElementById('brushCursorRing'),
    splitDivider: document.getElementById('splitDivider'),
    badgeLeft: document.getElementById('badgeLeft'),
    badgeRight: document.getElementById('badgeRight'),

    sbsContainer: document.getElementById('sbsContainer'),
    sbsLeftPane: document.getElementById('sbsLeftPane'),
    sbsRightPane: document.getElementById('sbsRightPane'),
    sbsRasterWrapper: document.getElementById('sbsRasterWrapper'),
    sbsRasterImg: document.getElementById('sbsRasterImg'),
    sbsVectorWrapper: document.getElementById('sbsVectorWrapper'),
    sbsVectorLayer: document.getElementById('sbsVectorLayer'),

    stageLoading: document.getElementById('stageLoading'),
    loadingStageTitle: document.getElementById('loadingStageTitle'),
    loadingStageSub: document.getElementById('loadingStageSub'),

    viewModeGroup: document.getElementById('viewModeGroup'),
    btnZoomIn: document.getElementById('btnZoomIn'),
    btnZoomOut: document.getElementById('btnZoomOut'),
    btnZoomFit: document.getElementById('btnZoomFit'),
    zoomReadout: document.getElementById('zoomReadout'),

    statDim: document.getElementById('statDim'),
    statColors: document.getElementById('statColors'),
    statPaths: document.getElementById('statPaths'),
    statNodes: document.getElementById('statNodes'),
    statSize: document.getElementById('statSize'),

    presetGrid: document.getElementById('presetGrid'),
    btnResetParams: document.getElementById('btnResetParams'),
    btnRemoveBgAI: document.getElementById('btnRemoveBgAI'),
    btnRestoreOrigBg: document.getElementById('btnRestoreOrigBg'),
    tagRemoveBgState: document.getElementById('tagRemoveBgState'),
    btnToggleBrush: document.getElementById('btnToggleBrush'),
    tagBrushState: document.getElementById('tagBrushState'),
    brushSubpanel: document.getElementById('brushSubpanel'),
    brushModeGroup: document.getElementById('brushModeGroup'),
    rngBrushSize: document.getElementById('rngBrushSize'),
    valBrushSize: document.getElementById('valBrushSize'),
    rngBrushSoftness: document.getElementById('rngBrushSoftness'),
    valBrushSoftness: document.getElementById('valBrushSoftness'),
    btnBrushUndo: document.getElementById('btnBrushUndo'),
    btnBrushDone: document.getElementById('btnBrushDone'),
    btnStickerOutline: document.getElementById('btnStickerOutline'),
    tagStickerState: document.getElementById('tagStickerState'),
    stickerOutlinePanel: document.getElementById('stickerOutlinePanel'),
    rngStickerThickness: document.getElementById('rngStickerThickness'),
    valStickerThickness: document.getElementById('valStickerThickness'),
    rngStickerSmooth: document.getElementById('rngStickerSmooth'),
    valStickerSmooth: document.getElementById('valStickerSmooth'),
    outlineColorGroup: document.getElementById('outlineColorGroup'),
    inpStickerCustomColor: document.getElementById('inpStickerCustomColor'),
    chkRemoveBg: document.getElementById('chkRemoveBg'),
    chkAutoColors: document.getElementById('chkAutoColors'),
    manualColorSliderWrap: document.getElementById('manualColorSliderWrap'),
    rngMaxColors: document.getElementById('rngMaxColors'),
    valMaxColors: document.getElementById('valMaxColors'),
    paletteSwatches: document.getElementById('paletteSwatches'),

    layerModeGroup: document.getElementById('layerModeGroup'),
    rngRegionClean: document.getElementById('rngRegionClean'),
    valRegionClean: document.getElementById('valRegionClean'),
    rngSmoothness: document.getElementById('rngSmoothness'),
    valSmoothness: document.getElementById('valSmoothness'),
    rngCurveTol: document.getElementById('rngCurveTol'),
    valCurveTol: document.getElementById('valCurveTol'),
    rngCorner: document.getElementById('rngCorner'),
    valCorner: document.getElementById('valCorner'),
    rngSpeckle: document.getElementById('rngSpeckle'),
    valSpeckle: document.getElementById('valSpeckle'),
    btnApplyBatch: document.getElementById('btnApplyBatch'),

    btnCopySvg: document.getElementById('btnCopySvg'),
    btnDownloadCurrent: document.getElementById('btnDownloadCurrent'),
    dropOverlay: document.getElementById('dropOverlay'),
    toastContainer: document.getElementById('toastContainer')
  };

  // Move xrayCanvas to singleStageContainer so wireframes & handles stay crisp at any zoom!
  dom.singleStageContainer.appendChild(dom.xrayCanvas);

  function showToast(message) {
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    dom.toastContainer.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.25s ease';
      setTimeout(() => el.remove(), 260);
    }, 2600);
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    return (bytes / 1024).toFixed(1) + ' KB';
  }

  function getSelectedItem() {
    return state.items.find((it) => it.id === state.selectedId) || null;
  }

  /**
   * Decode File/Blob into Image + RGBA Payload
   */
  function decodeImageFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const origWidth = img.naturalWidth || img.width;
          const origHeight = img.naturalHeight || img.height;
          if (!origWidth || !origHeight) {
            URL.revokeObjectURL(url);
            reject(new Error('Ảnh không hợp lệ'));
            return;
          }

          let traceW = origWidth;
          let traceH = origHeight;
          const maxSide = Math.max(origWidth, origHeight);
          if (maxSide > MAX_TRACE_DIMENSION) {
            const scale = MAX_TRACE_DIMENSION / maxSide;
            traceW = Math.max(1, Math.round(origWidth * scale));
            traceH = Math.max(1, Math.round(origHeight * scale));
          }

          const canvas = document.createElement('canvas');
          canvas.width = traceW;
          canvas.height = traceH;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, traceW, traceH);

          const imageData = ctx.getImageData(0, 0, traceW, traceH);
          resolve({
            previewUrl: url,
            origWidth,
            origHeight,
            payload: {
              width: traceW,
              height: traceH,
              origWidth,
              origHeight,
              data: imageData.data
            }
          });
        } catch (err) {
          URL.revokeObjectURL(url);
          reject(err);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Không thể đọc định dạng ảnh: ' + file.name));
      };
      img.src = url;
    });
  }

  /**
   * Add an array/FileList of image files to the Batch Queue & start parallel vectorization!
   */
  async function ingestFiles(fileList, sourceLabel) {
    const files = Array.from(fileList || []).filter((f) =>
      f && (f.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(f.name || ''))
    );

    if (files.length === 0) {
      showToast('Không tìm thấy file hình ảnh hợp lệ (PNG, JPG, WEBP, BMP).');
      return;
    }

    const newItems = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      let displayName = file.name;
      if (!displayName || displayName === 'image.png') {
        const stamp = new Date().toLocaleTimeString('vi-VN', { hour12: false }).replace(/:/g, '');
        displayName = `Clipboard-${stamp}-${state.nextId}.png`;
      }

      const item = {
        id: state.nextId++,
        name: displayName,
        file,
        previewUrl: '',
        origWidth: 0,
        origHeight: 0,
        payload: null,
        status: 'pending',      // 'pending' | 'processing' | 'done' | 'error'
        progress: 0,
        stageText: 'Đang chờ...',
        options: Object.assign({}, state.options, { lockedPalette: null }),
        result: null,
        errorMsg: null,
        runToken: 0
      };
      state.items.push(item);
      newItems.push(item);
    }

    if (!state.selectedId && newItems.length > 0) {
      state.selectedId = newItems[0].id;
    } else if (sourceLabel === 'paste' && newItems.length === 1) {
      // If user hits Ctrl+V to paste an image, focus it immediately!
      state.selectedId = newItems[0].id;
    }

    renderQueueUI();
    updateStageVisibility();

    if (files.length > 1) {
      showToast(`Đã thêm ${files.length} ảnh vào hàng đợi xử lý hàng loạt!`);
    } else if (sourceLabel === 'paste') {
      showToast('Đã dán ảnh từ Clipboard và bắt đầu Vector hóa!');
    }

    // Decode & dispatch all new items concurrently into the Worker Pool
    newItems.forEach((item) => {
      processItem(item, true);
    });
  }

  function blobToDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  async function ensureItemRasterDataUrl(item) {
    if (item.options.preset !== 'original') return null;
    if (item.options.removeBackground && !item.aiBgRemoved && item.payload && window.AIProcessor && window.AIProcessor.removeBackgroundEdgeLocked) {
      const safeRgba = window.AIProcessor.removeBackgroundEdgeLocked(item.payload);
      const c = document.createElement('canvas');
      c.width = item.payload.width;
      c.height = item.payload.height;
      c.getContext('2d').putImageData(new ImageData(safeRgba, c.width, c.height), 0, 0);
      return c.toDataURL('image/png');
    }
    if (!item.cachedRasterDataUrl) {
      item.cachedRasterDataUrl = await blobToDataUrl(item.currentBlob || item.file);
    }
    return item.cachedRasterDataUrl;
  }

  async function processItem(item, fitOnFirstLoad) {
    const token = ++item.runToken;
    item.status = 'processing';
    item.progress = 5;
    item.stageText = 'Đang đọc pixel...';
    state.parsedOutlineCache.delete(item.id);
    renderQueueItemRow(item);

    if (item.id === state.selectedId) {
      updateStageLoadingUI();
    }
    updateBatchProgressUI();

    try {
      if (!item.payload) {
        const decoded = await decodeImageFile(item.file);
        if (token !== item.runToken) return;
        item.previewUrl = decoded.previewUrl;
        item.origWidth = decoded.origWidth;
        item.origHeight = decoded.origHeight;
        item.payload = decoded.payload;
        if (!item.immutableOrig) {
          item.immutableOrig = {
            previewUrl: decoded.previewUrl,
            width: decoded.payload.width,
            height: decoded.payload.height,
            origWidth: decoded.origWidth,
            origHeight: decoded.origHeight,
            data: new Uint8ClampedArray(decoded.payload.data)
          };
          item.brushUndoStack = [];
        }

        renderQueueItemRow(item);
        if (item.id === state.selectedId) {
          loadSelectedIntoStage(fitOnFirstLoad);
        }
      }

      const runOpts = Object.assign({}, item.options);
      if (runOpts.preset === 'original') {
        runOpts.rasterDataUrl = await ensureItemRasterDataUrl(item);
      }

      const res = await state.workerPool.enqueue(
        item.payload,
        runOpts,
        (stage, percent) => {
          if (token !== item.runToken) return;
          item.progress = percent;
          item.stageText = stage;
          if (item.id === state.selectedId) {
            dom.loadingStageSub.textContent = `${stage} (${percent}%)`;
          }
        }
      );

      if (token !== item.runToken) return;

      item.result = res;
      item.status = 'done';
      item.progress = 100;
      renderQueueItemRow(item);
      updateBatchProgressUI();

      if (item.id === state.selectedId) {
        renderSelectedVectorResult(fitOnFirstLoad && state.zoom === 1 && state.panX === 0);
        syncInspectorFromItem(item);
      }
    } catch (err) {
      if (token !== item.runToken) return;
      item.status = 'error';
      item.errorMsg = err && err.message ? err.message : 'Lỗi không xác định';
      renderQueueItemRow(item);
      updateBatchProgressUI();
      if (item.id === state.selectedId) {
        updateStageLoadingUI();
        showToast('Lỗi xử lý ảnh: ' + item.errorMsg);
      }
    }
  }

  /**
   * Queue UI Rendering
   */
  function renderQueueUI() {
    dom.queueCountPill.textContent = String(state.items.length);
    dom.btnClearAll.disabled = state.items.length === 0;
    dom.btnApplyBatch.disabled = state.items.length === 0;

    if (state.items.length === 0) {
      dom.queueList.innerHTML = '';
      dom.queueList.appendChild(dom.queueEmptyState);
      dom.queueEmptyState.style.display = 'block';
      updateBatchProgressUI();
      return;
    }

    dom.queueEmptyState.style.display = 'none';

    // Remove stale rows
    const existingIds = new Set(state.items.map((i) => String(i.id)));
    Array.from(dom.queueList.querySelectorAll('.queue-item')).forEach((el) => {
      if (!existingIds.has(el.dataset.id)) el.remove();
    });

    state.items.forEach((item) => {
      renderQueueItemRow(item);
    });
    updateBatchProgressUI();
  }

  function renderQueueItemRow(item) {
    let row = dom.queueList.querySelector(`.queue-item[data-id="${item.id}"]`);
    if (!row) {
      row = document.createElement('div');
      row.className = 'queue-item';
      row.dataset.id = String(item.id);
      row.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        selectItem(item.id);
      });
      dom.queueList.appendChild(row);
    }

    row.classList.toggle('selected', item.id === state.selectedId);

    let subHtml = '';
    if (item.status === 'done' && item.result) {
      const st = item.result.stats;
      if (item.result.isOriginalPixel) {
        const subDesc = st.paths > 0 ? `Pixel gốc + Viền Vector (${st.nodes} nodes)` : `Pixel gốc • ${formatBytes(st.svgBytes)}`;
        subHtml = `<span class="status-dot done"></span><span>${subDesc}</span>`;
      } else {
        subHtml = `<span class="status-dot done"></span><span>${st.colors} màu • ${st.nodes} nodes • ${formatBytes(st.svgBytes)}</span>`;
      }
    } else if (item.status === 'processing') {
      subHtml = `<span class="status-dot processing"></span><span>Đang xử lý ${item.progress || ''}%</span>`;
    } else if (item.status === 'error') {
      subHtml = `<span class="status-dot error"></span><span style="color:#fca5a5;">Lỗi chuyển đổi</span>`;
    } else {
      subHtml = `<span class="status-dot pending"></span><span>Đang chờ...</span>`;
    }

    const thumbImg = item.previewUrl
      ? `<img src="${item.previewUrl}" alt="" />`
      : `<span style="font-size:10px;color:#64748b;">...</span>`;

    row.innerHTML = `
      <div class="queue-thumb-wrap">${thumbImg}</div>
      <div class="queue-meta">
        <div class="queue-name" title="${escapeAttr(item.name)}">${escapeHtml(item.name)}</div>
        <div class="queue-sub">${subHtml}</div>
      </div>
      <div class="queue-item-actions">
        <button class="icon-btn btn-row-dl" title="Xuất ngay file .SVG này" ${item.status === 'done' ? '' : 'disabled'}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
        </button>
        <button class="icon-btn danger btn-row-del" title="Xóa khỏi hàng đợi">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;

    const dlBtn = row.querySelector('.btn-row-dl');
    if (dlBtn) {
      dlBtn.onclick = (e) => {
        e.stopPropagation();
        if (item.result && item.result.svg) {
          window.ZipExporter.downloadSvgFile(item.result.svg, item.name);
          showToast(`Đã tải xuống ${item.name.replace(/\.[^.]+$/, '')}.svg`);
        }
      };
    }

    const delBtn = row.querySelector('.btn-row-del');
    if (delBtn) {
      delBtn.onclick = (e) => {
        e.stopPropagation();
        removeItem(item.id);
      };
    }
  }

  function updateBatchProgressUI() {
    const total = state.items.length;
    const doneCount = state.items.filter((i) => i.status === 'done').length;
    const busyCount = state.items.filter((i) => i.status === 'processing' || i.status === 'pending').length;

    dom.btnDownloadZip.disabled = doneCount === 0;
    dom.btnDownloadAllIndividual.disabled = doneCount === 0;
    dom.btnDownloadZipText.textContent = `Xuất tất cả ra .ZIP (${doneCount})`;

    if (busyCount > 0 && total > 0) {
      dom.batchProgressBar.classList.add('active');
      dom.batchProgressLabel.textContent = `Đang Vector hóa (${busyCount} ảnh còn lại)...`;
      dom.batchProgressNumbers.textContent = `${doneCount}/${total}`;
      const pct = Math.round(((doneCount + 0.35) / total) * 100);
      dom.batchProgressFill.style.width = `${Math.min(98, pct)}%`;
    } else {
      dom.batchProgressBar.classList.remove('active');
      dom.batchProgressFill.style.width = '100%';
    }
  }

  function selectItem(id) {
    if (state.selectedId === id) return;
    state.selectedId = id;
    Array.from(dom.queueList.querySelectorAll('.queue-item')).forEach((el) => {
      el.classList.toggle('selected', Number(el.dataset.id) === id);
    });
    const item = getSelectedItem();
    if (item) {
      syncInspectorFromItem(item);
      loadSelectedIntoStage(true);
    }
  }

  function removeItem(id) {
    const idx = state.items.findIndex((i) => i.id === id);
    if (idx === -1) return;
    const [removed] = state.items.splice(idx, 1);
    removed.runToken++; // Cancel any in-flight result
    if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
    state.parsedOutlineCache.delete(id);

    if (state.selectedId === id) {
      const next = state.items[idx] || state.items[idx - 1] || null;
      state.selectedId = next ? next.id : null;
      if (next) {
        syncInspectorFromItem(next);
        loadSelectedIntoStage(true);
      }
    }

    renderQueueUI();
    updateStageVisibility();
  }

  function clearAllItems() {
    state.items.forEach((it) => {
      it.runToken++;
      if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
    });
    state.items = [];
    state.selectedId = null;
    state.parsedOutlineCache.clear();
    renderQueueUI();
    updateStageVisibility();
    resetStatsBar();
  }

  /**
   * Stage Viewport, Zoom/Pan, Split Comparison & Outline/Anchor Node X-Ray
   */
  function updateStageVisibility() {
    const hasItems = state.items.length > 0 && getSelectedItem() !== null;
    dom.emptyHero.style.display = hasItems ? 'none' : 'flex';
    dom.canvasViewport.classList.toggle('active', hasItems);
    dom.btnRemoveBgAI.disabled = !hasItems;
    dom.btnToggleBrush.disabled = !hasItems;
    if (!hasItems) {
      setBrushActive(false);
      dom.btnCopySvg.disabled = true;
      dom.btnDownloadCurrent.disabled = true;
      dom.btnRestoreOrigBg.style.display = 'none';
    }
  }

  function updateStageLoadingUI() {
    const item = getSelectedItem();
    const loading = !!(item && (item.status === 'processing' || item.status === 'pending'));
    dom.stageLoading.classList.toggle('active', loading);
    if (loading && item) {
      dom.loadingStageSub.textContent = item.stageText || 'Đang xử lý...';
    }
  }

  function loadSelectedIntoStage(shouldFit) {
    updateStageVisibility();
    const item = getSelectedItem();
    if (!item) return;

    updateStageLoadingUI();

    if (item.origWidth && item.origHeight) {
      dom.artboardWrapper.style.width = `${item.origWidth}px`;
      dom.artboardWrapper.style.height = `${item.origHeight}px`;
      dom.sbsRasterWrapper.style.width = `${item.origWidth}px`;
      dom.sbsRasterWrapper.style.height = `${item.origHeight}px`;
      dom.sbsVectorWrapper.style.width = `${item.origWidth}px`;
      dom.sbsVectorWrapper.style.height = `${item.origHeight}px`;

      dom.rasterPreviewImg.src = item.previewUrl;
      dom.sbsRasterImg.src = item.previewUrl;
      syncBrushOverlaysForSelectedItem();

      if (shouldFit) {
        requestAnimationFrame(() => zoomToFit());
      } else {
        applyViewportTransform();
      }
    }

    if (item.result && item.status === 'done') {
      renderSelectedVectorResult(false);
    } else {
      dom.vectorLayer.innerHTML = '';
      dom.sbsVectorLayer.innerHTML = '';
      dom.btnCopySvg.disabled = true;
      dom.btnDownloadCurrent.disabled = true;
      resetStatsBar();
      clearXrayCanvas();
    }
  }

  function renderSelectedVectorResult(shouldFit) {
    const item = getSelectedItem();
    updateStageLoadingUI();
    if (!item || !item.result) return;

    const vb = item.result.viewBox || { x: 0, y: 0, width: item.origWidth, height: item.origHeight };
    dom.vectorLayer.style.left = `${vb.x}px`;
    dom.vectorLayer.style.top = `${vb.y}px`;
    dom.vectorLayer.style.width = `${vb.width}px`;
    dom.vectorLayer.style.height = `${vb.height}px`;

    dom.sbsVectorLayer.style.position = 'absolute';
    dom.sbsVectorLayer.style.left = `${vb.x}px`;
    dom.sbsVectorLayer.style.top = `${vb.y}px`;
    dom.sbsVectorLayer.style.width = `${vb.width}px`;
    dom.sbsVectorLayer.style.height = `${vb.height}px`;

    dom.vectorLayer.innerHTML = item.result.svg;
    dom.sbsVectorLayer.innerHTML = item.result.svg;
    syncBrushOverlaysForSelectedItem();

    const st = item.result.stats;
    dom.statDim.textContent = `${st.width} × ${st.height} px`;
    dom.statColors.textContent = String(st.colors);
    dom.statPaths.textContent = String(st.paths);
    dom.statNodes.textContent = String(st.nodes);
    dom.statSize.textContent = `${formatBytes(st.svgBytes)} (${st.elapsedMs}ms)`;

    dom.btnCopySvg.disabled = false;
    dom.btnDownloadCurrent.disabled = false;

    if (shouldFit) {
      zoomToFit();
    } else {
      applyViewportTransform();
    }
  }

  function resetStatsBar() {
    dom.statDim.textContent = '—';
    dom.statColors.textContent = '—';
    dom.statPaths.textContent = '—';
    dom.statNodes.textContent = '—';
    dom.statSize.textContent = '—';
  }

  function zoomToFit() {
    const item = getSelectedItem();
    if (!item || !item.origWidth || !item.origHeight) return;

    const container = state.viewMode === 'sbs' ? dom.sbsLeftPane : dom.singleStageContainer;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;

    const pad = 48;
    const scaleX = (rect.width - pad * 2) / item.origWidth;
    const scaleY = (rect.height - pad * 2) / item.origHeight;
    state.zoom = Math.max(0.08, Math.min(8, Math.min(scaleX, scaleY)));
    state.panX = (rect.width - item.origWidth * state.zoom) * 0.5;
    state.panY = (rect.height - item.origHeight * state.zoom) * 0.5;

    applyViewportTransform();
  }

  function zoomAroundPoint(factor, clientX, clientY) {
    const item = getSelectedItem();
    if (!item || !item.origWidth) return;

    const container = state.viewMode === 'sbs' ? dom.sbsLeftPane : dom.singleStageContainer;
    const rect = container.getBoundingClientRect();
    const cx = clientX != null ? clientX - rect.left : rect.width * 0.5;
    const cy = clientY != null ? clientY - rect.top : rect.height * 0.5;

    const prevZoom = state.zoom;
    const nextZoom = Math.max(0.08, Math.min(32, prevZoom * factor));
    if (nextZoom === prevZoom) return;

    // Keep artboard point under cursor stationary
    const worldX = (cx - state.panX) / prevZoom;
    const worldY = (cy - state.panY) / prevZoom;
    state.zoom = nextZoom;
    state.panX = cx - worldX * nextZoom;
    state.panY = cy - worldY * nextZoom;

    applyViewportTransform();
  }

  function applyViewportTransform() {
    const item = getSelectedItem();
    dom.zoomReadout.textContent = `${Math.round(state.zoom * 100)}%`;

    const isSbs = state.viewMode === 'sbs';
    dom.singleStageContainer.style.display = isSbs ? 'none' : 'block';
    dom.sbsContainer.classList.toggle('active', isSbs);

    const tf = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;

    if (isSbs) {
      dom.sbsRasterWrapper.style.transform = tf;
      dom.sbsVectorWrapper.style.transform = tf;
      return;
    }

    dom.artboardWrapper.style.transform = tf;

    const stageRect = dom.singleStageContainer.getBoundingClientRect();
    const dividerX = state.splitRatio * stageRect.width;

    if (state.viewMode === 'split') {
      dom.splitDivider.classList.add('visible');
      dom.splitDivider.style.left = `${dividerX}px`;
      dom.badgeLeft.style.display = 'block';
      dom.badgeRight.style.display = 'block';
      dom.badgeRight.textContent = 'VECTOR SVG';
      dom.rasterLayer.style.display = 'block';
      dom.vectorLayer.style.display = 'block';
      dom.vectorLayer.style.opacity = '1';

      if (item && item.origWidth > 0) {
        const localX = (dividerX - state.panX) / state.zoom;
        const pctRas = Math.max(0, Math.min(100, (localX / item.origWidth) * 100));
        const vb = (item.result && item.result.viewBox) || { x: 0, width: item.origWidth };
        const pctVec = Math.max(0, Math.min(100, ((localX - vb.x) / vb.width) * 100));
        dom.rasterLayer.style.clipPath = `inset(0 ${100 - pctRas}% 0 0)`;
        dom.vectorLayer.style.clipPath = `inset(0 0 0 ${pctVec}%)`;
      }
      clearXrayCanvas();
    } else if (state.viewMode === 'vector') {
      dom.splitDivider.classList.remove('visible');
      dom.badgeLeft.style.display = 'none';
      dom.badgeRight.style.display = 'block';
      dom.badgeRight.textContent = 'VECTOR SVG';
      dom.rasterLayer.style.display = 'none';
      dom.vectorLayer.style.display = 'block';
      dom.vectorLayer.style.opacity = '1';
      dom.vectorLayer.style.clipPath = 'none';
      clearXrayCanvas();
    } else if (state.viewMode === 'outline') {
      dom.splitDivider.classList.remove('visible');
      dom.badgeLeft.style.display = 'none';
      dom.badgeRight.style.display = 'block';
      dom.badgeRight.textContent = 'KHUNG DÂY & ĐIỂM NEO BÉZIER';
      dom.rasterLayer.style.display = 'none';
      dom.vectorLayer.style.display = 'block';
      dom.vectorLayer.style.opacity = '0.22';
      dom.vectorLayer.style.clipPath = 'none';
      renderXrayOverlay();
    }
  }

  /**
   * Parse SVG paths once per result and draw razor-sharp Illustrator-style Wireframe & Anchor Nodes!
   */
  function parseSvgForXray(svgString) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgString, 'image/svg+xml');
    const pathEls = doc.querySelectorAll('path');
    const parsedPaths = [];

    const tokenRe = /([MLCZmlcz])|(-?\d*\.?\d+)/g;

    pathEls.forEach((pEl) => {
      const d = pEl.getAttribute('d') || '';
      const path2d = new Path2D(d);
      const anchors = [];
      const handles = [];

      const tokens = d.match(tokenRe) || [];
      let idx = 0;
      let cmd = '';
      let cx = 0, cy = 0;
      let sx = 0, sy = 0;

      while (idx < tokens.length) {
        const tk = tokens[idx];
        if (/^[A-Za-z]$/.test(tk)) {
          cmd = tk;
          idx++;
          if (cmd === 'Z' || cmd === 'z') {
            cx = sx;
            cy = sy;
          }
          continue;
        }

        if (cmd === 'M') {
          cx = parseFloat(tokens[idx++]);
          cy = parseFloat(tokens[idx++]);
          sx = cx; sy = cy;
          anchors.push({ x: cx, y: cy });
          cmd = 'L';
        } else if (cmd === 'L') {
          cx = parseFloat(tokens[idx++]);
          cy = parseFloat(tokens[idx++]);
          anchors.push({ x: cx, y: cy });
        } else if (cmd === 'C') {
          const x1 = parseFloat(tokens[idx++]);
          const y1 = parseFloat(tokens[idx++]);
          const x2 = parseFloat(tokens[idx++]);
          const y2 = parseFloat(tokens[idx++]);
          const x = parseFloat(tokens[idx++]);
          const y = parseFloat(tokens[idx++]);
          handles.push({ ax: cx, ay: cy, hx: x1, hy: y1 });
          handles.push({ ax: x, ay: y, hx: x2, hy: y2 });
          cx = x; cy = y;
          anchors.push({ x: cx, y: cy });
        } else {
          idx++;
        }
      }

      parsedPaths.push({ path2d, anchors, handles });
    });

    return parsedPaths;
  }

  function clearXrayCanvas() {
    dom.xrayCanvas.classList.remove('visible');
  }

  function renderXrayOverlay() {
    const item = getSelectedItem();
    if (!item || !item.result || !item.result.svg) {
      clearXrayCanvas();
      return;
    }

    dom.xrayCanvas.classList.add('visible');
    const rect = dom.singleStageContainer.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(rect.width * dpr));
    const ch = Math.max(1, Math.round(rect.height * dpr));

    if (dom.xrayCanvas.width !== cw || dom.xrayCanvas.height !== ch) {
      dom.xrayCanvas.width = cw;
      dom.xrayCanvas.height = ch;
    }

    let parsed = state.parsedOutlineCache.get(item.id);
    if (!parsed) {
      parsed = parseSvgForXray(item.result.svg);
      state.parsedOutlineCache.set(item.id, parsed);
    }

    const ctx = dom.xrayCanvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);

    // 1. Draw crisp vector path outlines in screen space (scaled via transform, constant 1.3px stroke!)
    ctx.save();
    ctx.translate(state.panX, state.panY);
    ctx.scale(state.zoom, state.zoom);
    ctx.lineWidth = 1.35 / state.zoom;
    ctx.strokeStyle = state.bgMode === 'light' ? '#4f46e5' : '#38bdf8';
    for (let i = 0; i < parsed.length; i++) {
      ctx.stroke(parsed[i].path2d);
    }
    ctx.restore();

    // 2. When zoomed >= 120% (or node count <= 1500), draw Bezier tangent handles & Anchor Point squares!
    const totalNodes = item.result.stats.nodes || 0;
    const showHandles = state.zoom >= 1.8 && totalNodes <= 1800;
    const showAnchors = totalNodes <= 3500 || state.zoom >= 1.2;

    if (showHandles) {
      ctx.strokeStyle = state.bgMode === 'light' ? 'rgba(99, 102, 241, 0.45)' : 'rgba(244, 114, 182, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i < parsed.length; i++) {
        const hs = parsed[i].handles;
        for (let j = 0; j < hs.length; j++) {
          const h = hs[j];
          ctx.moveTo(h.ax * state.zoom + state.panX, h.ay * state.zoom + state.panY);
          ctx.lineTo(h.hx * state.zoom + state.panX, h.hy * state.zoom + state.panY);
        }
      }
      ctx.stroke();
    }

    if (showAnchors) {
      const box = state.zoom >= 2.0 ? 5 : 4;
      const half = box * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#4f46e5';
      ctx.lineWidth = 1.3;

      for (let i = 0; i < parsed.length; i++) {
        const pts = parsed[i].anchors;
        for (let j = 0; j < pts.length; j++) {
          const sx = pts[j].x * state.zoom + state.panX;
          const sy = pts[j].y * state.zoom + state.panY;
          if (sx < -10 || sx > rect.width + 10 || sy < -10 || sy > rect.height + 10) continue;
          ctx.fillRect(sx - half, sy - half, box, box);
          ctx.strokeRect(sx - half, sy - half, box, box);
        }
      }
    }
  }

  /**
   * Inspector Synchronization & Live Parameter Tweaking
   */
  function syncInspectorFromItem(item) {
    if (!item) return;
    const opt = item.options;

    Array.from(dom.presetGrid.querySelectorAll('.preset-card')).forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === opt.preset);
    });

    dom.chkRemoveBg.checked = !!opt.removeBackground;
    dom.btnRemoveBgAI.classList.toggle('active', !!item.aiBgRemoved);
    dom.tagRemoveBgState.textContent = item.aiBgRemoved ? 'Đã tách AI' : 'Tách chủ thể';
    dom.btnRestoreOrigBg.style.display = (item.origBackup || (item.brushUndoStack && item.brushUndoStack.length > 0)) ? 'inline-flex' : 'none';
    dom.btnBrushUndo.disabled = !(item.brushUndoStack && item.brushUndoStack.length > 0);

    const stickerOn = !!opt.stickerOutline;
    dom.btnStickerOutline.classList.toggle('active', stickerOn);
    dom.tagStickerState.textContent = stickerOn ? 'Đang bật' : 'Tắt';
    dom.stickerOutlinePanel.classList.toggle('visible', stickerOn);

    const sThick = opt.stickerThickness != null ? opt.stickerThickness : 14;
    dom.rngStickerThickness.value = String(sThick);
    dom.valStickerThickness.textContent = `${sThick} px`;

    const sSmooth = opt.stickerSmooth != null ? opt.stickerSmooth : 55;
    dom.rngStickerSmooth.value = String(sSmooth);
    dom.valStickerSmooth.textContent = `${sSmooth}%`;

    const sCol = (opt.stickerColor || '#ffffff').toLowerCase();
    dom.inpStickerCustomColor.value = sCol;
    Array.from(dom.outlineColorGroup.querySelectorAll('.outline-swatch')).forEach((sw) => {
      sw.classList.toggle('active', sw.dataset.color === sCol);
    });
    dom.chkAutoColors.checked = opt.autoColors !== false;
    dom.manualColorSliderWrap.style.display = opt.autoColors === false ? 'flex' : 'none';
    dom.rngMaxColors.value = String(opt.maxColors || 10);
    dom.valMaxColors.textContent = `${opt.maxColors || 10} màu`;

    Array.from(dom.layerModeGroup.querySelectorAll('.seg-btn')).forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.layer === opt.layerMode);
    });

    const rc = opt.regionClean != null ? opt.regionClean : 1.3;
    dom.rngRegionClean.value = String(rc);
    dom.valRegionClean.textContent = rc === 0 ? 'Tắt (0)' : rc >= 1.8 ? `Rất mạnh (${rc.toFixed(1)})` : `${rc.toFixed(1)}`;

    dom.rngSmoothness.value = String(opt.smoothness);
    dom.valSmoothness.textContent = opt.smoothness === 0 ? 'Tắt (0)' : `${Number(opt.smoothness).toFixed(1)}`;

    const ct = Number(opt.curveTolerance);
    dom.rngCurveTol.value = String(ct);
    dom.valCurveTol.textContent = ct >= 2.2 ? `Siêu gọn (${ct.toFixed(2)})` : ct <= 0.7 ? `Chi tiết (${ct.toFixed(2)})` : `Chuẩn (${ct.toFixed(2)})`;

    dom.rngCorner.value = String(opt.cornerThreshold);
    dom.valCorner.textContent = `${opt.cornerThreshold}°`;

    dom.rngSpeckle.value = String(opt.filterSpeckle);
    dom.valSpeckle.textContent = `${opt.filterSpeckle} px`;

    renderPaletteSwatches(item);
  }

  function renderPaletteSwatches(item) {
    dom.paletteSwatches.innerHTML = '';
    if (item && item.options && item.options.preset === 'original') {
      dom.paletteSwatches.innerHTML = `<span style="font-size:11.5px;color:#a5b4fc;">Đang giữ nguyên ảnh Pixel gốc 100% (kết hợp tốt với Xóa Background AI &amp; Viền trắng Vector).</span>`;
      return;
    }
    if (!item || !item.result || !item.result.palette || item.result.palette.length === 0) {
      dom.paletteSwatches.innerHTML = `<span style="font-size:11.5px;color:var(--text-muted);">Bảng màu sẽ hiện sau khi phân tích ảnh</span>`;
      return;
    }

    item.result.palette.forEach((sw, idx) => {
      const btn = document.createElement('button');
      btn.className = 'color-chip' + (sw.hidden ? ' hidden-color' : '');
      btn.style.backgroundColor = sw.hex;
      btn.title = `${sw.hex.toUpperCase()} — Bấm để ${sw.hidden ? 'hiện lại' : 'ẩn/tách bỏ'} màu này`;
      btn.onclick = () => {
        const nextPalette = item.result.palette.map((c, i) => ({
          hex: c.hex,
          count: c.count,
          hidden: i === idx ? !c.hidden : c.hidden
        }));
        item.options.lockedPalette = nextPalette;
        processItem(item, false);
      };
      dom.paletteSwatches.appendChild(btn);
    });
  }

  let retraceTimer = null;
  function scheduleCurrentItemRetrace(clearLockedPalette) {
    const item = getSelectedItem();
    if (!item) return;

    item.options = Object.assign({}, state.options, {
      lockedPalette: clearLockedPalette ? null : item.options.lockedPalette
    });

    clearTimeout(retraceTimer);
    retraceTimer = setTimeout(() => {
      processItem(item, false);
    }, 85);
  }

  /**
   * Interactive Erase / Restore Background Brush Engine (60fps Direct RGBA Buffer Stamping)
   */
  function setBrushActive(active) {
    state.brush.active = !!active;
    dom.btnToggleBrush.classList.toggle('active', state.brush.active);
    dom.tagBrushState.textContent = state.brush.active ? 'Đang vẽ' : 'Tắt';
    dom.brushSubpanel.classList.toggle('visible', state.brush.active);
    dom.canvasViewport.classList.toggle('brush-active', state.brush.active && !state.brush.spaceHeld);

    if (state.brush.active && (state.viewMode === 'sbs' || state.viewMode === 'split')) {
      const wasSbs = state.viewMode === 'sbs';
      state.viewMode = 'vector';
      Array.from(dom.viewModeGroup.querySelectorAll('.seg-btn')).forEach((b) => {
        b.classList.toggle('active', b.dataset.view === 'vector');
      });
      if (wasSbs) zoomToFit();
      else applyViewportTransform();
    }

    if (!state.brush.active) {
      dom.brushCursorRing.classList.remove('visible');
    }
    syncBrushOverlaysForSelectedItem();
  }

  function syncBrushOverlaysForSelectedItem() {
    const item = getSelectedItem();
    if (!item || !item.payload || !item.immutableOrig) {
      dom.paintLiveCanvas.classList.remove('visible');
      dom.brushGhostImg.classList.remove('visible');
      return;
    }

    if (dom.brushGhostImg.src !== item.immutableOrig.previewUrl) {
      dom.brushGhostImg.src = item.immutableOrig.previewUrl;
    }

    const showGhost = state.brush.active && state.brush.mode === 'restore';
    dom.brushGhostImg.classList.toggle('visible', showGhost);

    // Sync paintLiveCanvas pixels from current item.payload
    const w = item.payload.width;
    const h = item.payload.height;
    if (dom.paintLiveCanvas.width !== w || dom.paintLiveCanvas.height !== h) {
      dom.paintLiveCanvas.width = w;
      dom.paintLiveCanvas.height = h;
    }

    if (!state.brush.isPainting) {
      item.liveImageData = new ImageData(new Uint8ClampedArray(item.payload.data), w, h);
      const ctx = dom.paintLiveCanvas.getContext('2d');
      ctx.putImageData(item.liveImageData, 0, 0);
      dom.paintLiveCanvas.classList.toggle('visible', false);
    }
  }

  function updateBrushCursorVisual(clientX, clientY) {
    if (!state.brush.active || state.brush.spaceHeld) {
      dom.brushCursorRing.classList.remove('visible');
      return;
    }
    const rect = dom.singleStageContainer.getBoundingClientRect();
    if (
      clientX < rect.left || clientX > rect.right ||
      clientY < rect.top || clientY > rect.bottom
    ) {
      dom.brushCursorRing.classList.remove('visible');
      return;
    }

    const diameterScreenPx = Math.max(6, state.brush.size * state.zoom);
    dom.brushCursorRing.style.width = `${diameterScreenPx}px`;
    dom.brushCursorRing.style.height = `${diameterScreenPx}px`;
    dom.brushCursorRing.style.left = `${clientX - rect.left}px`;
    dom.brushCursorRing.style.top = `${clientY - rect.top}px`;
    dom.brushCursorRing.classList.toggle('restore-mode', state.brush.mode === 'restore');
    dom.brushCursorRing.classList.add('visible');
  }

  function clientToPayloadCoords(item, clientX, clientY) {
    const rect = dom.singleStageContainer.getBoundingClientRect();
    const artX = (clientX - rect.left - state.panX) / state.zoom;
    const artY = (clientY - rect.top - state.panY) / state.zoom;
    return {
      x: artX * (item.payload.width / item.origWidth),
      y: artY * (item.payload.height / item.origHeight)
    };
  }

  function stampBrushSegment(item, x0, y0, x1, y1) {
    if (!item || !item.liveImageData || !item.immutableOrig) return;
    const w = item.payload.width;
    const h = item.payload.height;
    const live = item.liveImageData.data;
    const orig = item.immutableOrig.data;

    const scaleRatio = w / item.origWidth;
    const radius = Math.max(1, (state.brush.size * 0.5) * scaleRatio);
    const softFrac = Math.max(0, Math.min(0.85, state.brush.softness / 100));
    const hardRadius = radius * (1 - softFrac);
    const featherSpan = Math.max(1e-4, radius - hardRadius);
    const isErase = state.brush.mode === 'erase';

    const dist = Math.hypot(x1 - x0, y1 - y0);
    const step = Math.max(0.75, radius * 0.25);
    const steps = Math.max(1, Math.ceil(dist / step));

    let dirtyMinX = w, dirtyMinY = h, dirtyMaxX = 0, dirtyMaxY = 0;

    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;

      const bx0 = Math.max(0, Math.floor(cx - radius));
      const bx1 = Math.min(w - 1, Math.ceil(cx + radius));
      const by0 = Math.max(0, Math.floor(cy - radius));
      const by1 = Math.min(h - 1, Math.ceil(cy + radius));

      if (bx0 < dirtyMinX) dirtyMinX = bx0;
      if (by0 < dirtyMinY) dirtyMinY = by0;
      if (bx1 > dirtyMaxX) dirtyMaxX = bx1;
      if (by1 > dirtyMaxY) dirtyMaxY = by1;

      const rSq = radius * radius;
      for (let py = by0; py <= by1; py++) {
        const dy = py - cy;
        const dySq = dy * dy;
        const rowOff = py * w;
        for (let px = bx0; px <= bx1; px++) {
          const dx = px - cx;
          const dSq = dx * dx + dySq;
          if (dSq > rSq) continue;

          const d = Math.sqrt(dSq);
          const strength = d <= hardRadius ? 1.0 : (radius - d) / featherSpan;
          const i4 = (rowOff + px) << 2;

          if (isErase) {
            const nextA = Math.round(live[i4 + 3] * (1 - strength));
            if (nextA < live[i4 + 3]) live[i4 + 3] = nextA;
          } else {
            // Restore original untouched RGB + Alpha cleanly!
            live[i4] = orig[i4];
            live[i4 + 1] = orig[i4 + 1];
            live[i4 + 2] = orig[i4 + 2];
            const origA = orig[i4 + 3];
            const nextA = Math.round(live[i4 + 3] + (origA - live[i4 + 3]) * strength);
            if (nextA > live[i4 + 3]) live[i4 + 3] = nextA;
          }
        }
      }
    }

    if (dirtyMaxX >= dirtyMinX && dirtyMaxY >= dirtyMinY) {
      const ctx = dom.paintLiveCanvas.getContext('2d');
      ctx.putImageData(
        item.liveImageData,
        0, 0,
        dirtyMinX, dirtyMinY,
        dirtyMaxX - dirtyMinX + 1,
        dirtyMaxY - dirtyMinY + 1
      );
    }
  }

  async function commitBrushStroke(item) {
    if (!item || !item.liveImageData) return;
    item.payload.data = new Uint8ClampedArray(item.liveImageData.data);

    const blob = await new Promise((resolve) => dom.paintLiveCanvas.toBlob(resolve, 'image/png'));
    if (blob) {
      item.currentBlob = blob;
      item.previewUrl = URL.createObjectURL(blob);
      item.cachedRasterDataUrl = null;
      dom.rasterPreviewImg.src = item.previewUrl;
      dom.sbsRasterImg.src = item.previewUrl;
      renderQueueItemRow(item);
    }

    dom.vectorLayer.style.opacity = state.viewMode === 'outline' ? '0.22' : '1';
    dom.rasterLayer.style.opacity = '1';
    dom.paintLiveCanvas.classList.remove('visible');

    syncInspectorFromItem(item);
    await processItem(item, false);
  }

  async function undoBrushStroke() {
    const item = getSelectedItem();
    if (!item || !item.brushUndoStack || item.brushUndoStack.length === 0) return;

    const prevData = item.brushUndoStack.pop();
    item.payload.data = prevData;
    item.liveImageData = new ImageData(new Uint8ClampedArray(prevData), item.payload.width, item.payload.height);
    const ctx = dom.paintLiveCanvas.getContext('2d');
    ctx.putImageData(item.liveImageData, 0, 0);

    const blob = await new Promise((resolve) => dom.paintLiveCanvas.toBlob(resolve, 'image/png'));
    if (blob) {
      item.currentBlob = blob;
      item.previewUrl = URL.createObjectURL(blob);
      item.cachedRasterDataUrl = null;
      dom.rasterPreviewImg.src = item.previewUrl;
      dom.sbsRasterImg.src = item.previewUrl;
      renderQueueItemRow(item);
    }

    syncInspectorFromItem(item);
    processItem(item, false);
    showToast('Đã hoàn tác nét cọ.');
  }

  /**
   * Event Listeners Setup
   */
  function initEvents() {
    // File Input & Sample Buttons
    const openPicker = () => {
      dom.fileInput.value = '';
      dom.fileInput.click();
    };
    dom.btnAddFiles.addEventListener('click', openPicker);
    dom.btnHeroBrowse.addEventListener('click', openPicker);
    dom.heroDropCard.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      openPicker();
    });

    dom.fileInput.addEventListener('change', (e) => {
      if (e.target.files && e.target.files.length > 0) {
        ingestFiles(e.target.files, 'picker');
      }
    });

    const loadSamples = async () => {
      showToast('Đang khởi tạo 3 ảnh mẫu kiểm thử...');
      const sampleFiles = await window.SampleGenerator.generateSampleFiles();
      ingestFiles(sampleFiles, 'samples');
    };
    dom.btnLoadSamples.addEventListener('click', loadSamples);
    dom.btnHeroSamples.addEventListener('click', loadSamples);

    dom.btnClearAll.addEventListener('click', clearAllItems);

    // Global Clipboard Paste (Ctrl + V anywhere in window!)
    window.addEventListener('paste', (e) => {
      const cd = e.clipboardData;
      if (!cd) return;
      const pastedFiles = [];

      if (cd.items && cd.items.length > 0) {
        for (let i = 0; i < cd.items.length; i++) {
          const it = cd.items[i];
          if (it.kind === 'file' && it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) pastedFiles.push(f);
          }
        }
      }
      if (pastedFiles.length === 0 && cd.files && cd.files.length > 0) {
        for (let i = 0; i < cd.files.length; i++) {
          if (cd.files[i].type.startsWith('image/')) {
            pastedFiles.push(cd.files[i]);
          }
        }
      }

      if (pastedFiles.length > 0) {
        e.preventDefault();
        ingestFiles(pastedFiles, 'paste');
      }
    });

    // Global Full-Window Drag & Drop
    let dragDepth = 0;
    window.addEventListener('dragenter', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        dragDepth++;
        dom.dropOverlay.classList.add('visible');
      }
    });

    window.addEventListener('dragover', (e) => {
      if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }
    });

    window.addEventListener('dragleave', (e) => {
      if (dragDepth > 0) {
        dragDepth--;
        if (dragDepth === 0) {
          dom.dropOverlay.classList.remove('visible');
        }
      }
    });

    window.addEventListener('drop', (e) => {
      e.preventDefault();
      dragDepth = 0;
      dom.dropOverlay.classList.remove('visible');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
        ingestFiles(e.dataTransfer.files, 'drop');
      }
    });

    // View Mode Switching
    dom.viewModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      const prevMode = state.viewMode;
      state.viewMode = btn.dataset.view;
      Array.from(dom.viewModeGroup.querySelectorAll('.seg-btn')).forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      if ((prevMode === 'sbs') !== (state.viewMode === 'sbs')) {
        zoomToFit();
      } else {
        applyViewportTransform();
      }
    });

    // Canvas Background Switching
    document.querySelectorAll('.bg-swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.bgMode = btn.dataset.bg;
        document.querySelectorAll('.bg-swatch-btn').forEach((b) => b.classList.toggle('active', b === btn));
        dom.canvasViewport.classList.remove('bg-checker', 'bg-dark', 'bg-light');
        dom.canvasViewport.classList.add('bg-' + state.bgMode);
        if (state.viewMode === 'outline') renderXrayOverlay();
      });
    });

    // Zoom Controls + Wheel Zoom + Drag Pan + Split Slider Drag
    dom.btnZoomIn.addEventListener('click', () => zoomAroundPoint(1.3));
    dom.btnZoomOut.addEventListener('click', () => zoomAroundPoint(1 / 1.3));
    dom.btnZoomFit.addEventListener('click', zoomToFit);
    dom.zoomReadout.addEventListener('click', zoomToFit);

    dom.canvasViewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.16 : 1 / 1.16;
      zoomAroundPoint(factor, e.clientX, e.clientY);
    }, { passive: false });

    let draggingSplit = false;
    let panningCanvas = false;
    let panStartX = 0;
    let panStartY = 0;
    let startPanOriginX = 0;
    let startPanOriginY = 0;
    let lastPaintPt = null;

    dom.splitDivider.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      e.preventDefault();
      draggingSplit = true;
    });

    dom.canvasViewport.addEventListener('mousedown', (e) => {
      if (draggingSplit) return;
      if (e.target.closest('.split-divider')) return;

      // Middle/Right click OR Space+LeftClick always pans, even when Brush is active!
      const wantPan = !state.brush.active || state.brush.spaceHeld || e.button === 1 || e.button === 2;
      if (wantPan) {
        if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
        e.preventDefault();
        panningCanvas = true;
        panStartX = e.clientX;
        panStartY = e.clientY;
        startPanOriginX = state.panX;
        startPanOriginY = state.panY;
        dom.canvasViewport.classList.add('panning');
        return;
      }

      // Active Left-Click Brush Stroke!
      if (e.button === 0 && state.brush.active) {
        const item = getSelectedItem();
        if (!item || !item.payload || !item.immutableOrig) return;
        e.preventDefault();

        // Push current state onto Undo Stack (capped at 12 snapshots)
        if (!item.brushUndoStack) item.brushUndoStack = [];
        if (item.brushUndoStack.length >= 12) item.brushUndoStack.shift();
        item.brushUndoStack.push(new Uint8ClampedArray(item.payload.data));
        dom.btnBrushUndo.disabled = false;

        if (!item.liveImageData) {
          item.liveImageData = new ImageData(new Uint8ClampedArray(item.payload.data), item.payload.width, item.payload.height);
          dom.paintLiveCanvas.getContext('2d').putImageData(item.liveImageData, 0, 0);
        }

        state.brush.isPainting = true;
        dom.paintLiveCanvas.classList.add('visible');
        dom.vectorLayer.style.opacity = '0.24';
        dom.rasterLayer.style.opacity = '0';

        const pt = clientToPayloadCoords(item, e.clientX, e.clientY);
        lastPaintPt = pt;
        stampBrushSegment(item, pt.x, pt.y, pt.x, pt.y);
      }
    });

    dom.canvasViewport.addEventListener('contextmenu', (e) => {
      if (state.brush.active) e.preventDefault();
    });

    dom.canvasViewport.addEventListener('mouseleave', () => {
      dom.brushCursorRing.classList.remove('visible');
    });

    window.addEventListener('mousemove', (e) => {
      if (state.brush.active) {
        updateBrushCursorVisual(e.clientX, e.clientY);
      }

      if (draggingSplit) {
        const rect = dom.singleStageContainer.getBoundingClientRect();
        if (rect.width > 0) {
          state.splitRatio = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
          applyViewportTransform();
        }
        return;
      }

      if (state.brush.isPainting) {
        const item = getSelectedItem();
        if (item && item.payload && lastPaintPt) {
          const pt = clientToPayloadCoords(item, e.clientX, e.clientY);
          stampBrushSegment(item, lastPaintPt.x, lastPaintPt.y, pt.x, pt.y);
          lastPaintPt = pt;
        }
        return;
      }

      if (panningCanvas) {
        state.panX = startPanOriginX + (e.clientX - panStartX);
        state.panY = startPanOriginY + (e.clientY - panStartY);
        applyViewportTransform();
      }
    });

    window.addEventListener('mouseup', () => {
      draggingSplit = false;
      if (state.brush.isPainting) {
        state.brush.isPainting = false;
        lastPaintPt = null;
        const item = getSelectedItem();
        if (item) commitBrushStroke(item);
      }
      if (panningCanvas) {
        panningCanvas = false;
        dom.canvasViewport.classList.remove('panning');
      }
    });

    // Keyboard shortcuts: Spacebar to pan in Brush Mode, [ / ] for Brush Size, Ctrl+Z to Undo Brush!
    window.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) && e.target.type !== 'range') return;

      if (e.code === 'Space' && state.brush.active && !state.brush.spaceHeld) {
        e.preventDefault();
        state.brush.spaceHeld = true;
        dom.canvasViewport.classList.remove('brush-active');
        dom.brushCursorRing.classList.remove('visible');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        const item = getSelectedItem();
        if (item && item.brushUndoStack && item.brushUndoStack.length > 0) {
          e.preventDefault();
          undoBrushStroke();
        }
      } else if (state.brush.active && (e.key === '[' || e.key === ']')) {
        e.preventDefault();
        const delta = e.key === ']' ? 6 : -6;
        const nextSize = Math.max(4, Math.min(160, state.brush.size + delta));
        state.brush.size = nextSize;
        dom.rngBrushSize.value = String(nextSize);
        dom.valBrushSize.textContent = `${nextSize} px`;
      } else if (e.key === 'Escape' && state.brush.active) {
        setBrushActive(false);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space' && state.brush.spaceHeld) {
        state.brush.spaceHeld = false;
        if (state.brush.active) {
          dom.canvasViewport.classList.add('brush-active');
        }
      }
    });

    window.addEventListener('resize', () => {
      if (getSelectedItem()) applyViewportTransform();
    });

    // Inspector Controls
    dom.presetGrid.addEventListener('click', (e) => {
      const card = e.target.closest('.preset-card');
      if (!card) return;
      const pKey = card.dataset.preset;
      const profile = PRESET_PROFILES[pKey];
      if (!profile) return;

      Object.assign(state.options, profile);
      const item = getSelectedItem();
      if (item) {
        item.options = Object.assign({}, state.options, { lockedPalette: null });
        syncInspectorFromItem(item);
        processItem(item, false);
      } else {
        syncInspectorFromItem({ options: state.options, result: null });
      }
    });

    // 1. AI Remove Background Toggle Row (Clicking when active restores original background cleanly!)
    dom.btnRemoveBgAI.addEventListener('click', async () => {
      const item = getSelectedItem();
      if (!item || !item.payload) return;

      if (item.aiBgRemoved && item.immutableOrig) {
        dom.btnRestoreOrigBg.click();
        return;
      }

      dom.btnRemoveBgAI.disabled = true;
      dom.stageLoading.classList.add('active');
      dom.loadingStageTitle.textContent = 'AI đang nhận diện & xóa Background...';
      dom.loadingStageSub.textContent = 'Khởi chạy mô hình học sâu tách chủ thể';

      try {
        if (!item.origBackup) {
          item.origBackup = {
            previewUrl: item.previewUrl,
            payload: {
              width: item.payload.width,
              height: item.payload.height,
              origWidth: item.payload.origWidth,
              origHeight: item.payload.origHeight,
              data: new Uint8ClampedArray(item.payload.data)
            }
          };
        }

        const aiRes = await window.AIProcessor.removeBackgroundAI(
          item.file,
          item.origBackup.payload,
          (progressMsg) => {
            dom.loadingStageSub.textContent = progressMsg;
          }
        );

        item.previewUrl = aiRes.previewUrl;
        item.currentBlob = aiRes.resultBlob;
        item.cachedRasterDataUrl = null;
        item.payload = aiRes.payload;
        item.aiBgRemoved = true;
        item.options.removeBackground = false;
        item.options.lockedPalette = null;

        dom.rasterPreviewImg.src = item.previewUrl;
        dom.sbsRasterImg.src = item.previewUrl;
        renderQueueItemRow(item);
        syncInspectorFromItem(item);

        dom.loadingStageTitle.textContent = 'Đang chuyển sang Vector...';
        await processItem(item, false);
        showToast(
          String(aiRes.engineUsed || '').startsWith('ai-')
            ? 'AI Neural đã xóa sạch Background và cập nhật Vector!'
            : 'Đã tách nền khóa biên thông minh quanh chủ thể!'
        );
      } catch (err) {
        dom.stageLoading.classList.remove('active');
        showToast('Không thể tách nền: ' + (err && err.message ? err.message : String(err)));
      } finally {
        dom.btnRemoveBgAI.disabled = !getSelectedItem();
        dom.loadingStageTitle.textContent = 'Đang chuyển sang Vector...';
      }
    });

    dom.btnRestoreOrigBg.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item || !item.immutableOrig) return;
      item.previewUrl = item.immutableOrig.previewUrl;
      item.payload = {
        width: item.immutableOrig.width,
        height: item.immutableOrig.height,
        origWidth: item.immutableOrig.origWidth,
        origHeight: item.immutableOrig.origHeight,
        data: new Uint8ClampedArray(item.immutableOrig.data)
      };
      item.origBackup = null;
      item.brushUndoStack = [];
      item.currentBlob = null;
      item.cachedRasterDataUrl = null;
      item.aiBgRemoved = false;
      item.options.lockedPalette = null;
      dom.rasterPreviewImg.src = item.previewUrl;
      dom.sbsRasterImg.src = item.previewUrl;
      syncBrushOverlaysForSelectedItem();
      renderQueueItemRow(item);
      syncInspectorFromItem(item);
      processItem(item, false);
      showToast('Đã khôi phục toàn bộ ảnh nền gốc.');
    });

    // 1B. Interactive Erase / Restore Brush Controls
    dom.btnToggleBrush.addEventListener('click', () => {
      setBrushActive(!state.brush.active);
    });

    dom.btnBrushDone.addEventListener('click', () => {
      setBrushActive(false);
    });

    dom.brushModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.brush-mode-btn');
      if (!btn) return;
      state.brush.mode = btn.dataset.bmode;
      Array.from(dom.brushModeGroup.querySelectorAll('.brush-mode-btn')).forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      dom.brushCursorRing.classList.toggle('restore-mode', state.brush.mode === 'restore');
      syncBrushOverlaysForSelectedItem();
    });

    dom.rngBrushSize.addEventListener('input', () => {
      const v = parseInt(dom.rngBrushSize.value, 10);
      state.brush.size = v;
      dom.valBrushSize.textContent = `${v} px`;
    });

    dom.rngBrushSoftness.addEventListener('input', () => {
      const v = parseInt(dom.rngBrushSoftness.value, 10);
      state.brush.softness = v;
      dom.valBrushSoftness.textContent = `${v}%`;
    });

    dom.btnBrushUndo.addEventListener('click', () => {
      undoBrushStroke();
    });

    // 2. Vector White Subject Outline Toggle & Sliders (Thickness + Smoothness + Color)
    dom.btnStickerOutline.addEventListener('click', () => {
      state.options.stickerOutline = !state.options.stickerOutline;
      if (state.options.stickerOutline && state.bgMode === 'light' && (state.options.stickerColor || '#ffffff') === '#ffffff') {
        state.bgMode = 'checker';
        document.querySelectorAll('.bg-swatch-btn').forEach((b) => b.classList.toggle('active', b.dataset.bg === 'checker'));
        dom.canvasViewport.classList.remove('bg-checker', 'bg-dark', 'bg-light');
        dom.canvasViewport.classList.add('bg-checker');
      }
      const item = getSelectedItem();
      if (item) {
        item.options.stickerOutline = state.options.stickerOutline;
        item.options.stickerThickness = state.options.stickerThickness;
        item.options.stickerSmooth = state.options.stickerSmooth;
        item.options.stickerColor = state.options.stickerColor;
        syncInspectorFromItem(item);
        processItem(item, false);
      } else {
        syncInspectorFromItem({ options: state.options, result: null });
      }
    });

    dom.rngStickerThickness.addEventListener('input', () => {
      const v = parseInt(dom.rngStickerThickness.value, 10);
      state.options.stickerThickness = v;
      dom.valStickerThickness.textContent = `${v} px`;
      scheduleCurrentItemRetrace(false);
    });

    dom.rngStickerSmooth.addEventListener('input', () => {
      const v = parseInt(dom.rngStickerSmooth.value, 10);
      state.options.stickerSmooth = v;
      dom.valStickerSmooth.textContent = `${v}%`;
      scheduleCurrentItemRetrace(false);
    });

    dom.outlineColorGroup.addEventListener('click', (e) => {
      const sw = e.target.closest('.outline-swatch');
      if (!sw) return;
      const col = sw.dataset.color;
      state.options.stickerColor = col;
      dom.inpStickerCustomColor.value = col;
      Array.from(dom.outlineColorGroup.querySelectorAll('.outline-swatch')).forEach((b) => {
        b.classList.toggle('active', b === sw);
      });
      scheduleCurrentItemRetrace(false);
    });

    dom.inpStickerCustomColor.addEventListener('input', () => {
      const col = dom.inpStickerCustomColor.value.toLowerCase();
      state.options.stickerColor = col;
      Array.from(dom.outlineColorGroup.querySelectorAll('.outline-swatch')).forEach((b) => {
        b.classList.toggle('active', b.dataset.color === col);
      });
      scheduleCurrentItemRetrace(false);
    });

    dom.btnResetParams.addEventListener('click', () => {
      state.options = Object.assign({
        removeBackground: false,
        stickerOutline: false,
        stickerThickness: 14,
        stickerSmooth: 55,
        stickerColor: '#ffffff'
      }, PRESET_PROFILES.logo);
      const item = getSelectedItem();
      if (item) {
        item.options = Object.assign({}, state.options, { lockedPalette: null });
        syncInspectorFromItem(item);
        processItem(item, false);
      } else {
        syncInspectorFromItem({ options: state.options, result: null });
      }
      showToast('Đã khôi phục thông số mặc định.');
    });

    dom.chkRemoveBg.addEventListener('change', () => {
      state.options.removeBackground = dom.chkRemoveBg.checked;
      scheduleCurrentItemRetrace(true);
    });

    dom.chkAutoColors.addEventListener('change', () => {
      state.options.autoColors = dom.chkAutoColors.checked;
      dom.manualColorSliderWrap.style.display = state.options.autoColors ? 'none' : 'flex';
      scheduleCurrentItemRetrace(true);
    });

    dom.rngMaxColors.addEventListener('input', () => {
      const v = parseInt(dom.rngMaxColors.value, 10);
      state.options.maxColors = v;
      dom.valMaxColors.textContent = `${v} màu`;
      scheduleCurrentItemRetrace(true);
    });

    dom.layerModeGroup.addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      state.options.layerMode = btn.dataset.layer;
      Array.from(dom.layerModeGroup.querySelectorAll('.seg-btn')).forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      scheduleCurrentItemRetrace(false);
    });

    dom.rngRegionClean.addEventListener('input', () => {
      const v = parseFloat(dom.rngRegionClean.value);
      state.options.regionClean = v;
      dom.valRegionClean.textContent = v === 0 ? 'Tắt (0)' : v >= 1.8 ? `Rất mạnh (${v.toFixed(1)})` : `${v.toFixed(1)}`;
      scheduleCurrentItemRetrace(true);
    });

    dom.rngSmoothness.addEventListener('input', () => {
      const v = parseFloat(dom.rngSmoothness.value);
      state.options.smoothness = v;
      dom.valSmoothness.textContent = v === 0 ? 'Tắt (0)' : v.toFixed(1);
      scheduleCurrentItemRetrace(false);
    });

    dom.rngCurveTol.addEventListener('input', () => {
      const v = parseFloat(dom.rngCurveTol.value);
      state.options.curveTolerance = v;
      dom.valCurveTol.textContent = v >= 2.2 ? `Siêu gọn (${v.toFixed(2)})` : v <= 0.7 ? `Chi tiết (${v.toFixed(2)})` : `Chuẩn (${v.toFixed(2)})`;
      scheduleCurrentItemRetrace(false);
    });

    dom.rngCorner.addEventListener('input', () => {
      const v = parseInt(dom.rngCorner.value, 10);
      state.options.cornerThreshold = v;
      dom.valCorner.textContent = `${v}°`;
      scheduleCurrentItemRetrace(false);
    });

    dom.rngSpeckle.addEventListener('input', () => {
      const v = parseInt(dom.rngSpeckle.value, 10);
      state.options.filterSpeckle = v;
      dom.valSpeckle.textContent = `${v} px`;
      scheduleCurrentItemRetrace(false);
    });

    // Apply current settings to ENTIRE Batch Queue
    dom.btnApplyBatch.addEventListener('click', () => {
      if (state.items.length === 0) return;
      state.items.forEach((item) => {
        item.options = Object.assign({}, state.options, { lockedPalette: null });
        processItem(item, false);
      });
      showToast(`Đang áp dụng thông số và xử lý lại toàn bộ ${state.items.length} ảnh!`);
    });

    // Single Export & Copy to Figma/Illustrator
    dom.btnDownloadCurrent.addEventListener('click', () => {
      const item = getSelectedItem();
      if (!item || !item.result) return;
      window.ZipExporter.downloadSvgFile(item.result.svg, item.name);
      showToast(`Đã xuất file ${item.name.replace(/\.[^.]+$/, '')}.svg`);
    });

    dom.btnCopySvg.addEventListener('click', async () => {
      const item = getSelectedItem();
      if (!item || !item.result) return;
      const svgText = item.result.svg;
      try {
        await navigator.clipboard.writeText(svgText);
        showToast('Đã Copy SVG! Mở Figma hoặc Illustrator và bấm Ctrl+V để dán ngay.');
      } catch (_) {
        // Fallback for local file:// environments
        const ta = document.createElement('textarea');
        ta.value = svgText;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        showToast('Đã Copy SVG! Mở Figma hoặc Illustrator và bấm Ctrl+V để dán ngay.');
      }
    });

    // Batch Export: Download All as Single .ZIP
    dom.btnDownloadZip.addEventListener('click', () => {
      const completed = state.items.filter((i) => i.status === 'done' && i.result);
      if (completed.length === 0) return;

      const files = completed.map((item) => ({
        name: item.name.replace(/\.[^.]+$/, '') + '.svg',
        content: item.result.svg
      }));

      const zipBlob = window.ZipExporter.createZipBlob(files);
      const stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-');
      window.ZipExporter.triggerBlobDownload(zipBlob, `VectorCraft-Batch-${completed.length}-files-${stamp}.zip`);
      showToast(`Đã đóng gói và xuất ${completed.length} file SVG vào .ZIP!`);
    });

    // Batch Export: Download Individual .SVG Files sequentially
    dom.btnDownloadAllIndividual.addEventListener('click', () => {
      const completed = state.items.filter((i) => i.status === 'done' && i.result);
      if (completed.length === 0) return;

      showToast(`Đang tải lần lượt ${completed.length} file .SVG...`);
      completed.forEach((item, index) => {
        setTimeout(() => {
          window.ZipExporter.downloadSvgFile(item.result.svg, item.name);
        }, index * 180);
      });
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function escapeAttr(str) {
    return escapeHtml(str).replace(/'/g, '&#39;');
  }

  initEvents();
})();
