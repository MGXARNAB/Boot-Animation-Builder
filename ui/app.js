(() => {
  "use strict";

  const STORAGE_KEY = "bootanim_studio_prefs_v3";
  const MAX_LOG_LINES = 400;
  const MAX_CLIPS = 3;
  const ROLE_ORDER = { intro: 0, video: 1, loop: 2 };

  const DEFAULT_PRESETS = [
    { id: "hd_waterdrop", name: "Waterdrop", width: 720, height: 1600, corner_radius_px: 26, cutout: "waterdrop" },
    { id: "fhd_punch_center", name: "Center Punch", width: 1080, height: 2400, corner_radius_px: 30, cutout: "punch_center" },
    { id: "pixel_compact", name: "Compact", width: 1080, height: 2424, corner_radius_px: 34, cutout: "punch_center" },
    { id: "qhd_ultra", name: "Ultra", width: 1440, height: 3120, corner_radius_px: 16, cutout: "punch_center" },
    { id: "fhd_punch_left", name: "Left Punch", width: 1080, height: 2400, corner_radius_px: 28, cutout: "punch_left" },
    { id: "fhd_pill", name: "Dual Pill", width: 1080, height: 2412, corner_radius_px: 32, cutout: "pill" },
    { id: "classic_16_9", name: "Classic 16:9", width: 1080, height: 1920, corner_radius_px: 12, cutout: "none" },
  ];

  const CUTOUT_LABELS = {
    waterdrop: "WATERDROP",
    punch_center: "CENTER PUNCH",
    punch_left: "LEFT PUNCH",
    pill: "DUAL PILL",
    none: "NO CUTOUT",
  };

  const DESC_HINTS = {
    standard: "Interruptible parts (p). Boot completes immediately once Android is ready.",
    complete_intro: "Plays intro completely (c), then interruptible video and loop (p).",
    complete_all: "Plays intro and main video completely (c), loops final part (p).",
    custom: "Configure exact p (interruptible) or c (play full) directive per clip.",
  };

  const state = {
    currentDir: "",
    parentDir: "",
    allVideos: [],
    allBootanims: [],
    allDonors: [],

    // Multi-clip video sequence (max 3) & premade lock
    clips: [],
    activeClipUid: null,
    premadeBootanim: null,
    selectedDonor: null,

    // Live device preview config (dimensions + cutout only)
    devicePresets: DEFAULT_PRESETS,
    devicePresetId: "hd_waterdrop",
    cutout: "waterdrop",
    activeInspectorTab: "render",

    // Canvas & render config
    width: 720,
    height: 1600,
    scaleMode: "crop",
    format: "png",
    pngLevel: "balanced",
    descTemplate: "standard",

    // Playback state
    sequencePlaying: false,
    sequenceIdx: 0,
    usingThumbFallback: false,
    thumbTimer: null,
    premadePlaying: false,
    premadeTimer: null,
    premadePartIdx: 0,
    premadeFrameIdx: 0,
    premadeErrors: 0,

    // Build & session state
    activeJobId: null,
    lastResult: null,
    history: [],
    eventSource: null,
    building: false,
    buildStartedAt: 0,
    elapsedTimer: null,
    isTermux: false,
    aboutLoaded: false,
  };

  const $ = (id) => document.getElementById(id);
  let snackTimer = null;

  /* ─── Utilities ─── */
  function toast(msg) {
    const el = $("snackbar");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(snackTimer);
    snackTimer = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function makeUid() {
    return `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function clampEven(val, min, max, fallback) {
    const n = parseInt(val, 10);
    if (!Number.isFinite(n)) return fallback;
    const c = Math.max(min, Math.min(max, n));
    return c - (c % 2);
  }

  function syncSliderFill(input) {
    if (!input) return;
    const min = parseFloat(input.min) || 0;
    const max = parseFloat(input.max) || 100;
    const val = parseFloat(input.value) || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--pct", `${Math.max(0, Math.min(100, pct))}%`);
  }

  function setTimelineProgress(pct) {
    const clamped = Math.max(0, Math.min(100, Number.isFinite(pct) ? pct : 0));
    $("timelineFill").style.width = `${clamped}%`;
    $("timelinePlayhead").style.left = `${clamped}%`;
  }

  function resetTimelineVisual() {
    setTimelineProgress(0);
    $("timelineWindow").style.left = "0%";
    $("timelineWindow").style.width = "0%";
    $("timelineIntro").classList.add("hidden");
  }

  function setSegActive(groupName, value) {
    const wrap = document.querySelector(`.seg-group[data-group="${groupName}"]`);
    if (!wrap) return;
    wrap.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.value === value);
    });
  }

  function syncScaleModeControls(mode) {
    state.scaleMode = mode;
    setSegActive("scaleMode", mode);
    setSegActive("previewScaleMode", mode);
  }

  function getOrderedClips() {
    return [...state.clips]
      .map((clip, idx) => ({ clip, idx }))
      .sort((a, b) => {
        const ra = ROLE_ORDER[a.clip.role] ?? 1;
        const rb = ROLE_ORDER[b.clip.role] ?? 1;
        return ra !== rb ? ra - rb : a.idx - b.idx;
      })
      .map((entry, partIdx) => ({
        ...entry.clip,
        part_name: `part${partIdx}`,
      }));
  }

  function getActiveClip() {
    if (!state.activeClipUid) return null;
    return state.clips.find((c) => c.uid === state.activeClipUid) || null;
  }

  function getCurrentPreset() {
    return (
      state.devicePresets.find((p) => p.id === state.devicePresetId) ||
      state.devicePresets[0]
    );
  }

  function setPlayButtonState(playing) {
    const label = playing ? "❚❚ Pause" : "▶ Play";
    $("playPauseBtn").textContent = label;
    $("livePlayBtn").textContent = label;
  }

  /* ─── Preferences Persistence ─── */
  function savePrefs() {
    try {
      const prefs = {
        width: state.width,
        height: state.height,
        devicePresetId: state.devicePresetId,
        cutout: state.cutout,
        scaleMode: state.scaleMode,
        format: state.format,
        pngLevel: state.pngLevel,
        descTemplate: state.descTemplate,
        fps: parseInt($("fpsInput").value, 10) || 30,
        jpgQuality: parseInt($("jpgQualityRange").value, 10) || 3,
        mediaDir: $("mediaDirSelect").value,
        includeDark: $("darkZipToggle").checked,
        cleanupWork: $("cleanupToggle").checked,
        outputName: $("outputNameInput").value,
        propId: $("propId").value,
        propAuthor: $("propAuthor").value,
        propName: $("propName").value,
        propVersion: $("propVersion").value,
        propVersionCode: $("propVersionCode").value,
        propDesc: $("propDesc").value,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {}
  }

  function restorePrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);

      if (p.devicePresetId) state.devicePresetId = p.devicePresetId;
      if (["waterdrop", "punch_center", "punch_left", "pill", "none"].includes(p.cutout)) {
        state.cutout = p.cutout;
      }

      if (p.width && p.height) {
        state.width = clampEven(p.width, 240, 2160, 720);
        state.height = clampEven(p.height, 240, 3840, 1600);
        $("widthInput").value = String(state.width);
        $("heightInput").value = String(state.height);
        syncResolutionButtons();
      }
      if (["crop", "fit", "stretch"].includes(p.scaleMode)) {
        syncScaleModeControls(p.scaleMode);
      }
      if (["png", "jpg"].includes(p.format)) {
        state.format = p.format;
        setSegActive("format", p.format);
        $("jpgQualityWrap").classList.toggle("hidden", p.format !== "jpg");
        $("pngLevelWrap").classList.toggle("hidden", p.format !== "png");
      }
      if (["fast", "balanced", "max"].includes(p.pngLevel)) {
        state.pngLevel = p.pngLevel;
        setSegActive("pngLevel", p.pngLevel);
      }
      if (["standard", "complete_intro", "complete_all", "custom"].includes(p.descTemplate)) {
        state.descTemplate = p.descTemplate;
        $("descTemplateSelect").value = p.descTemplate;
      }
      if (p.fps) $("fpsInput").value = String(Math.max(15, Math.min(60, p.fps)));
      if (p.jpgQuality) {
        $("jpgQualityRange").value = String(p.jpgQuality);
        $("jpgQualityValue").textContent = String(p.jpgQuality);
      }
      if (p.mediaDir) $("mediaDirSelect").value = p.mediaDir;
      if (typeof p.includeDark === "boolean") $("darkZipToggle").checked = p.includeDark;
      if (typeof p.cleanupWork === "boolean") $("cleanupToggle").checked = p.cleanupWork;
      if (p.outputName) $("outputNameInput").value = p.outputName;
      if (p.propId) $("propId").value = p.propId;
      if (p.propAuthor) $("propAuthor").value = p.propAuthor;
      if (p.propName) $("propName").value = p.propName;
      if (p.propVersion) $("propVersion").value = p.propVersion;
      if (p.propVersionCode) $("propVersionCode").value = p.propVersionCode;
      if (p.propDesc) $("propDesc").value = p.propDesc;
    } catch {}
  }

  function resetDefaults() {
    localStorage.removeItem(STORAGE_KEY);
    state.devicePresetId = "hd_waterdrop";
    state.cutout = "waterdrop";
    state.width = 720;
    state.height = 1600;
    state.format = "png";
    state.pngLevel = "balanced";
    state.descTemplate = "standard";

    $("devicePresetSelect").value = "hd_waterdrop";
    $("cutoutSelect").value = "waterdrop";
    $("widthInput").value = "720";
    $("heightInput").value = "1600";
    $("fpsInput").value = "30";
    $("jpgQualityRange").value = "3";
    $("jpgQualityValue").textContent = "3";
    $("descTemplateSelect").value = "standard";
    $("mediaDirSelect").value = "system/product/media";
    $("darkZipToggle").checked = true;
    $("cleanupToggle").checked = true;
    $("outputNameInput").value = "Custom_BootAnimation_KSU.zip";
    $("propId").value = "custom_bootanim";
    $("propAuthor").value = "Custom";
    $("propName").value = "Custom Boot Animation";
    $("propVersion").value = "v1.0";
    $("propVersionCode").value = "1";
    $("propDesc").value = "Custom KernelSU / Magisk boot animation module";

    syncResolutionButtons();
    syncScaleModeControls("crop");
    setSegActive("format", "png");
    setSegActive("pngLevel", "balanced");
    $("jpgQualityWrap").classList.add("hidden");
    $("pngLevelWrap").classList.remove("hidden");

    applyCutoutToFrame();
    updateUI();
    toast("Settings reset to clean defaults");
  }

  function syncResolutionButtons() {
    const key = `${state.width}x${state.height}`;
    const known = ["720x1600", "1080x2400", "1080x1920", "1440x3120"].includes(key);
    setSegActive("resolution", known ? key : "custom");
    $("customResWrap").classList.toggle("hidden", known);
  }

  /* ─── Material 3 Expressive Theme Engine ─── */
  function syncThemeColor() {
    const bg = getComputedStyle(document.documentElement).getPropertyValue("--surface").trim();
    if (bg) $("themeColorMeta").setAttribute("content", bg);
  }

  function updateThemeIcons(theme) {
    $("themeIconSun").classList.toggle("hidden", theme === "light");
    $("themeIconMoon").classList.toggle("hidden", theme === "dark");
  }

  function initTheme() {
    const theme = localStorage.getItem("studio_theme") || "dark";
    const accent = localStorage.getItem("studio_accent") || "violet";
    const amoled = localStorage.getItem("studio_amoled") === "true";

    const root = document.documentElement;
    root.dataset.theme = theme;
    root.dataset.accent = accent;
    root.dataset.amoled = String(amoled);
    $("amoledToggle").checked = amoled;
    updateThemeIcons(theme);
    syncThemeColor();

    const menu = $("paletteMenu");
    $("paletteBtn").addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("hidden");
    });

    document.querySelectorAll(".swatch").forEach((sw) => {
      sw.classList.toggle("active", sw.dataset.accent === accent);
      sw.addEventListener("click", () => {
        const next = sw.dataset.accent;
        root.dataset.accent = next;
        localStorage.setItem("studio_accent", next);
        document.querySelectorAll(".swatch").forEach((s) => s.classList.toggle("active", s === sw));
      });
    });

    $("amoledToggle").addEventListener("change", (e) => {
      const on = e.target.checked;
      root.dataset.amoled = String(on);
      localStorage.setItem("studio_amoled", String(on));
      if (on && root.dataset.theme !== "dark") {
        root.dataset.theme = "dark";
        localStorage.setItem("studio_theme", "dark");
        updateThemeIcons("dark");
      }
      syncThemeColor();
    });

    $("themeToggle").addEventListener("click", () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      root.dataset.theme = next;
      localStorage.setItem("studio_theme", next);
      updateThemeIcons(next);
      syncThemeColor();
    });
  }

  /* ─── Right-Pane Full-Height Live Device Preview (Dimensions + Cutout) ─── */
  function applyCutoutToFrame() {
    $("phoneFrame").dataset.cutout = state.cutout;
    $("deviceCutout").dataset.cutout = state.cutout;
    $("cutoutSelect").value = state.cutout;
  }

  function populateDevicePresets(presets) {
    if (!Array.isArray(presets) || !presets.length) return;
    state.devicePresets = presets;
    const sel = $("devicePresetSelect");
    sel.innerHTML = "";
    presets.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.width}×${p.height} — ${p.name}`;
      sel.appendChild(opt);
    });
    if (!presets.some((p) => p.id === state.devicePresetId)) {
      state.devicePresetId = presets[0].id;
    }
    sel.value = state.devicePresetId;
  }

  function fitPhoneFrame() {
    const rig = $("phoneRig");
    const frame = $("phoneFrame");
    const screen = $("phoneScreen");
    const stage = $("livePreviewStage");

    const hasMedia = Boolean(state.premadeBootanim || state.clips.length);
    $("livePreviewEmpty").classList.toggle("hidden", hasMedia);
    rig.classList.toggle("hidden", !hasMedia);
    $("livePlayBtn").disabled = !hasMedia;
    if (!hasMedia) return;

    const activeW = state.premadeBootanim ? state.premadeBootanim.width : state.width;
    const activeH = state.premadeBootanim ? state.premadeBootanim.height : state.height;
    const targetRatio = Math.max(0.25, activeW / Math.max(1, activeH));

    const liveVideo = $("liveVideoPreview");
    const liveThumb = $("liveThumbFallback");
    const fitMap = { crop: "cover", fit: "contain", stretch: "fill" };
    const cssFit = state.premadeBootanim ? "contain" : (fitMap[state.scaleMode] || "cover");
    liveVideo.style.objectFit = cssFit;
    liveThumb.style.objectFit = cssFit;

    const cutoutLabel = CUTOUT_LABELS[state.cutout] || state.cutout.toUpperCase();
    const scaleLabel = state.premadeBootanim ? `${state.premadeBootanim.fps} FPS` : state.scaleMode.toUpperCase();
    $("liveDimTag").textContent = `${activeW}×${activeH} • ${scaleLabel} • ${cutoutLabel}`;

    // Skip sizing math if Live Preview tab is currently hidden
    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    if (stageW < 40 || stageH < 40) return;

    const bezelChrome = 14; // 7px padding per side
    const availW = Math.max(110, stageW - 32);
    const availH = Math.max(150, stageH - 58);

    let screenH = availH - bezelChrome;
    let screenW = screenH * targetRatio;
    if (screenW > availW - bezelChrome) {
      screenW = availW - bezelChrome;
      screenH = screenW / targetRatio;
    }

    const boxW = Math.round(screenW + bezelChrome);
    const boxH = Math.round(screenH + bezelChrome);
    const preset = getCurrentPreset();
    const cornerScale = Math.max(0.55, Math.min(1.2, screenW / 230));
    const screenRad = Math.round((preset.corner_radius_px || 26) * cornerScale);

    frame.style.width = `${boxW}px`;
    frame.style.height = `${boxH}px`;
    frame.style.borderRadius = `${screenRad + 7}px`;
    screen.style.borderRadius = `${screenRad}px`;
  }

  function setBothMediaSources(videoUrl, thumbUrl, useThumb) {
    const mainVid = $("videoPreview");
    const liveVid = $("liveVideoPreview");
    const mainImg = $("thumbFallback");
    const liveImg = $("liveThumbFallback");

    if (useThumb) {
      mainVid.classList.add("hidden");
      liveVid.classList.add("hidden");
      mainImg.classList.remove("hidden");
      liveImg.classList.remove("hidden");
      if (thumbUrl) {
        mainImg.src = thumbUrl;
        liveImg.src = thumbUrl;
      }
      return;
    }

    mainImg.classList.add("hidden");
    liveImg.classList.add("hidden");
    mainVid.classList.remove("hidden");
    liveVid.classList.remove("hidden");

    if (videoUrl) {
      const resolvedUrl = new URL(videoUrl, window.location.origin).href;
      if (mainVid.src !== resolvedUrl) {
        mainVid.src = resolvedUrl;
        mainVid.load();
      }
      if (liveVid.src !== resolvedUrl) {
        liveVid.src = resolvedUrl;
        liveVid.load();
      }
    }
  }

  function clearBothMediaElements() {
    [$("videoPreview"), $("liveVideoPreview")].forEach((v) => {
      v.pause();
      v.removeAttribute("src");
      v.load();
    });
    [$("thumbFallback"), $("liveThumbFallback")].forEach((img) => {
      img.classList.add("hidden");
      img.removeAttribute("src");
    });
  }

  /* ─── Left Pane: Always-Visible Selected Media List ─── */
  function renderSelectedMedia() {
    const wrap = $("selectedMediaList");
    const countBadge = $("selectedMediaCount");
    wrap.innerHTML = "";

    if (state.premadeBootanim) {
      const info = state.premadeBootanim;
      countBadge.textContent = "1";
      const row = document.createElement("div");
      row.className = "selected-media-item premade-item";
      row.innerHTML = `
        <div class="sel-media-main">
          <span class="sel-media-name"></span>
          <span class="sel-media-meta">${info.width}×${info.height} • ${info.fps} FPS • ${info.size_mb} MB</span>
        </div>
        <div class="sel-media-actions">
          <span class="role-pill loop">ZIP</span>
          <button type="button" class="clip-remove-btn" title="Remove premade ZIP" aria-label="Remove premade ZIP">✕</button>
        </div>`;
      row.querySelector(".sel-media-name").textContent = info.name;
      row.querySelector(".clip-remove-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        clearPremadeBootanim();
      });
      wrap.appendChild(row);
      return;
    }

    const ordered = getOrderedClips();
    if (!ordered.length) {
      countBadge.textContent = "0";
      wrap.innerHTML = `<div class="empty-row compact-empty">Nothing selected yet</div>`;
      return;
    }

    countBadge.textContent = `${ordered.length}/${MAX_CLIPS}`;
    ordered.forEach((clip) => {
      const row = document.createElement("div");
      row.className = "selected-media-item" + (clip.uid === state.activeClipUid ? " active" : "");
      row.innerHTML = `
        <div class="sel-media-main">
          <span class="sel-media-name"></span>
          <span class="sel-media-meta">${clip.part_name} • ${clip.clip_duration}s • ${clip.size_mb} MB</span>
        </div>
        <div class="sel-media-actions">
          <span class="role-pill ${clip.role}">${clip.role}</span>
          <button type="button" class="clip-remove-btn" title="Remove clip" aria-label="Remove clip">✕</button>
        </div>`;
      row.querySelector(".sel-media-name").textContent = clip.name;
      row.title = clip.path;
      row.addEventListener("click", (e) => {
        if (e.target.closest(".clip-remove-btn")) return;
        selectActiveClip(clip.uid);
      });
      row.querySelector(".clip-remove-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        removeClip(clip.uid);
      });
      wrap.appendChild(row);
    });
  }

  /* ─── Premade bootanimation.zip Mode & Strict Video Lock ─── */
  function stopPremadePlayback() {
    state.premadePlaying = false;
    clearTimeout(state.premadeTimer);
    state.premadeTimer = null;
  }

  function stepPremadeFrame() {
    const info = state.premadeBootanim;
    if (!info || !state.premadePlaying) return;

    const parts = (info.parts || []).filter((p) => p.frame_count > 0);
    if (!parts.length) {
      stopPremadePlayback();
      return;
    }

    const part = parts[state.premadePartIdx % parts.length];
    const frameIdx = state.premadeFrameIdx;
    const url = `/api/bootanim-frame?path=${encodeURIComponent(info.path)}&part=${encodeURIComponent(part.path)}&index=${frameIdx}`;

    const nextTick = () => {
      if (!state.premadePlaying || !state.premadeBootanim) return;
      state.premadeFrameIdx += 1;
      if (state.premadeFrameIdx >= part.frame_count) {
        state.premadeFrameIdx = 0;
        if (part.count !== 0 && state.premadePartIdx < parts.length - 1) {
          state.premadePartIdx += 1;
        }
      }
      const effectiveFps = Math.min(18, Math.max(4, info.fps || 15));
      state.premadeTimer = setTimeout(stepPremadeFrame, Math.round(1000 / effectiveFps));
    };

    const preload = new Image();
    preload.onload = () => {
      if (!state.premadePlaying || !state.premadeBootanim) return;
      state.premadeErrors = 0;
      $("thumbFallback").src = preload.src;
      $("liveThumbFallback").src = preload.src;
      $("partStageTag").textContent = `${part.path.toUpperCase()} • ${frameIdx + 1}/${part.frame_count}`;
      $("partStageTag").classList.remove("hidden");
      $("timeReadout").textContent = `${part.path} (${frameIdx + 1}/${part.frame_count})`;
      const pct = ((frameIdx + 1) / Math.max(1, part.frame_count)) * 100;
      setTimelineProgress(pct);
      nextTick();
    };
    preload.onerror = () => {
      state.premadeErrors += 1;
      if (state.premadeErrors >= 3) {
        stopPremadePlayback();
        setPlayButtonState(false);
        $("playSegBtn").classList.remove("active");
        toast("Stopped preview: failed to load frames from bootanimation.zip");
        return;
      }
      nextTick();
    };
    preload.src = url;
  }

  function applyPremadeBootanim(info) {
    stopSequencePlayback();
    stopPremadePlayback();
    clearBothMediaElements();

    // Enforce strict mutual exclusion: clear video clips and lock video inputs
    state.clips = [];
    state.activeClipUid = null;
    state.premadeBootanim = info;
    state.premadePartIdx = 0;
    state.premadeFrameIdx = 0;
    state.premadeErrors = 0;
    $("singleSplitToggle").checked = false;

    $("fallbackNotice").classList.add("hidden");
    $("stageEmpty").classList.add("hidden");
    $("sourceMonitor").classList.remove("hidden");
    $("timelineBar").classList.remove("disabled");
    $("useCurrentTimeBtn").disabled = true;

    const firstPart = (info.parts || []).find((p) => p.frame_count > 0);
    if (firstPart) {
      const frameUrl = `/api/bootanim-frame?path=${encodeURIComponent(info.path)}&part=${encodeURIComponent(firstPart.path)}&index=0`;
      setBothMediaSources(null, frameUrl, true);
      $("partStageTag").textContent = `${firstPart.path.toUpperCase()} • 1/${firstPart.frame_count}`;
      $("partStageTag").classList.remove("hidden");
      $("timeReadout").textContent = `${firstPart.path} (1/${firstPart.frame_count})`;
    }

    $("premadeNameLabel").textContent = info.name;
    $("premadeMetaLabel").textContent = `${info.width}×${info.height} • ${info.fps} FPS • ${info.total_frames} frames • ${info.size_mb} MB`;
    $("premadeDescPreview").textContent = info.desc_txt;
    $("premadeStoredTag").textContent = info.needs_fix ? "WILL AUTO-FIX TO STORED" : "ZIP_STORED OK";

    $("videoBadges").innerHTML = `
      <span class="info-tag">PREMADE ZIP</span>
      <span class="info-tag">${info.width}×${info.height}</span>
      <span class="info-tag">${info.fps} FPS</span>
      <span class="info-tag">${info.total_frames} frames</span>
      <span class="info-tag">${info.size_mb} MB</span>`;

    setPlayButtonState(false);
    $("activeClipChip").textContent = info.name;
    $("activeClipChip").classList.remove("hidden");
    $("timelineWindow").style.left = "0%";
    $("timelineWindow").style.width = "100%";
    $("timelineIntro").classList.add("hidden");
    setTimelineProgress(0);

    renderFilteredLists();
    updateUI();
    toast(`Loaded premade ${info.name} — video additions locked`);
  }

  function clearPremadeBootanim() {
    if (!state.premadeBootanim) return;
    stopPremadePlayback();
    clearBothMediaElements();
    state.premadeBootanim = null;
    state.premadeErrors = 0;
    $("useCurrentTimeBtn").disabled = false;
    $("partStageTag").classList.add("hidden");
    $("stageEmpty").classList.remove("hidden");
    $("sourceMonitor").classList.add("hidden");
    $("timelineBar").classList.add("disabled");
    $("activeClipChip").classList.add("hidden");
    $("videoBadges").innerHTML = `<span class="info-tag muted">No media loaded</span>`;
    $("timeReadout").textContent = "0.0s / 0.0s";
    resetTimelineVisual();
    setPlayButtonState(false);
    renderFilteredLists();
    updateUI();
    toast("Premade ZIP removed — video mode unlocked");
  }

  /* ─── Multi-Clip Sequence Management (Max 3 Videos) ─── */
  function chooseDefaultRoleForNewClip() {
    const hasLoop = state.clips.some((c) => c.role === "loop");
    const hasIntro = state.clips.some((c) => c.role === "intro");
    if (!hasLoop) return "loop";
    if (!hasIntro) return "intro";
    return "video";
  }

  function addVideoClip(info) {
    if (state.premadeBootanim) {
      toast("Remove the premade bootanimation.zip before adding videos.");
      return;
    }
    if (state.clips.length >= MAX_CLIPS) {
      toast(`Maximum ${MAX_CLIPS} videos allowed (Intro, Video, Loop). Remove one first.`);
      return;
    }

    const defaultDur = info.duration > 0 ? Math.min(30, Math.max(1, Math.round(info.duration))) : 8;
    const clip = {
      uid: makeUid(),
      path: info.path,
      name: info.name,
      duration: info.duration || 0,
      width: info.width || 0,
      height: info.height || 0,
      fps: info.fps || 30,
      codec: info.codec || "unknown",
      size_mb: info.size_mb || 0,
      role: chooseDefaultRoleForNewClip(),
      start_sec: 0,
      clip_duration: defaultDur,
      play_count: 1,
      pause: 0,
      part_type: "p",
      pad_short_video: false,
    };

    state.clips.push(clip);
    selectActiveClip(clip.uid);
    toast(`Added "${clip.name}" as ${clip.role.toUpperCase()} (${state.clips.length}/${MAX_CLIPS})`);
  }

  function removeClip(uid) {
    stopSequencePlayback();
    const idx = state.clips.findIndex((c) => c.uid === uid);
    if (idx === -1) return;
    state.clips.splice(idx, 1);

    if (!state.clips.length) {
      state.activeClipUid = null;
      $("singleSplitToggle").checked = false;
      clearBothMediaElements();
      $("stageEmpty").classList.remove("hidden");
      $("sourceMonitor").classList.add("hidden");
      $("timelineBar").classList.add("disabled");
      $("activeClipChip").classList.add("hidden");
      $("partStageTag").classList.add("hidden");
      $("videoBadges").innerHTML = `<span class="info-tag muted">No media loaded</span>`;
      $("timeReadout").textContent = "0.0s / 0.0s";
      resetTimelineVisual();
      setPlayButtonState(false);
    } else if (state.activeClipUid === uid) {
      selectActiveClip(state.clips[Math.min(idx, state.clips.length - 1)].uid);
      return;
    }

    renderFilteredLists();
    updateUI();
  }

  function clearAllClips() {
    stopSequencePlayback();
    state.clips = [];
    state.activeClipUid = null;
    $("singleSplitToggle").checked = false;
    clearBothMediaElements();
    $("stageEmpty").classList.remove("hidden");
    $("sourceMonitor").classList.add("hidden");
    $("timelineBar").classList.add("disabled");
    $("activeClipChip").classList.add("hidden");
    $("partStageTag").classList.add("hidden");
    $("videoBadges").innerHTML = `<span class="info-tag muted">No media loaded</span>`;
    $("timeReadout").textContent = "0.0s / 0.0s";
    resetTimelineVisual();
    setPlayButtonState(false);
    renderFilteredLists();
    updateUI();
    toast("Cleared video sequence");
  }

  function selectActiveClip(uid, preservePlayback = false) {
    const clip = state.clips.find((c) => c.uid === uid);
    if (!clip) return;
    if (!preservePlayback) stopSequencePlayback();

    state.activeClipUid = uid;
    state.usingThumbFallback = false;

    $("stageEmpty").classList.add("hidden");
    $("sourceMonitor").classList.remove("hidden");
    $("timelineBar").classList.remove("disabled");
    $("useCurrentTimeBtn").disabled = false;
    $("fallbackNotice").classList.add("hidden");

    const targetSrc = `/api/video-preview?path=${encodeURIComponent(clip.path)}`;
    setBothMediaSources(targetSrc, null, false);

    $("videoBadges").innerHTML = `
      <span class="info-tag">${clip.width}×${clip.height}</span>
      <span class="info-tag">${clip.duration}s</span>
      <span class="info-tag">${clip.fps} FPS</span>
      <span class="info-tag">${clip.codec}</span>
      <span class="info-tag">${clip.size_mb} MB</span>`;

    const ordered = getOrderedClips();
    const orderedMatch = ordered.find((c) => c.uid === clip.uid);
    const partLabel = orderedMatch ? `${orderedMatch.part_name.toUpperCase()} • ${clip.role.toUpperCase()}` : clip.role.toUpperCase();
    $("partStageTag").textContent = partLabel;
    $("partStageTag").classList.remove("hidden");
    $("activeClipChip").textContent = `${partLabel}: ${clip.name}`;
    $("activeClipChip").classList.remove("hidden");
    $("timeReadout").textContent = `0.0s / ${clip.duration.toFixed(1)}s`;
    setTimelineProgress(0);
    if (!preservePlayback) setPlayButtonState(false);

    syncActiveClipEditorInputs(clip);
    updateUI();
  }

  function syncActiveClipEditorInputs(clip) {
    if (!clip) {
      $("activeClipEditor").classList.add("hidden");
      return;
    }
    $("activeClipEditor").classList.remove("hidden");
    $("activeClipName").textContent = clip.name;
    setSegActive("clipRole", clip.role);
    $("durationRange").value = String(clip.clip_duration);
    $("durationValue").textContent = String(clip.clip_duration);
    syncSliderFill($("durationRange"));

    $("startSecInput").value = String(clip.start_sec);
    $("playCountInput").value = String(clip.role === "loop" ? 0 : clip.play_count);
    $("playCountInput").disabled = clip.role === "loop";
    $("pauseFramesInput").value = String(clip.pause);
    setSegActive("partType", clip.part_type);
    $("padToggle").checked = Boolean(clip.pad_short_video);
  }

  function renderClipQueue() {
    const ordered = getOrderedClips();
    const wrap = $("clipQueueList");
    $("clipCountBadge").textContent = `${ordered.length} / ${MAX_CLIPS}`;
    $("clearClipsBtn").classList.toggle("hidden", ordered.length === 0);

    wrap.innerHTML = "";
    if (!ordered.length) {
      wrap.innerHTML = `<div class="empty-row">Click any video in Explorer or drop one to add clip #1</div>`;
      $("activeClipEditor").classList.add("hidden");
      return;
    }

    ordered.forEach((clip) => {
      const item = document.createElement("div");
      item.className = "clip-item" + (clip.uid === state.activeClipUid ? " active" : "");
      item.innerHTML = `
        <div class="clip-item-left">
          <span class="clip-part-num">${clip.part_name}</span>
          <div class="clip-item-info">
            <span class="clip-item-name"></span>
            <span class="clip-item-sub">${clip.clip_duration}s • start ${clip.start_sec}s</span>
          </div>
        </div>
        <div class="clip-item-right">
          <span class="role-pill ${clip.role}">${clip.role}</span>
          <button type="button" class="clip-remove-btn" title="Remove clip" aria-label="Remove clip">✕</button>
        </div>`;
      item.querySelector(".clip-item-name").textContent = clip.name;

      item.addEventListener("click", (e) => {
        if (e.target.closest(".clip-remove-btn")) return;
        selectActiveClip(clip.uid);
      });
      item.querySelector(".clip-remove-btn").addEventListener("click", (e) => {
        e.stopPropagation();
        removeClip(clip.uid);
      });
      wrap.appendChild(item);
    });
  }

  /* ─── Fixed desc.txt Generator & Live UI Sync ─── */
  function resolvePartDirective(clip, template) {
    const role = clip.role;
    const pause = Math.max(0, parseInt(clip.pause, 10) || 0);
    const count = role === "loop" ? 0 : Math.max(1, parseInt(clip.play_count, 10) || 1);

    let ptype = "p";
    if (template === "complete_intro") {
      ptype = role === "intro" ? "c" : "p";
    } else if (template === "complete_all") {
      ptype = role === "intro" || role === "video" ? "c" : "p";
    } else if (template === "custom") {
      ptype = clip.part_type === "c" ? "c" : "p";
    }
    return { ptype, count, pause };
  }

  function computeDescAndFrames() {
    const fps = Math.min(60, Math.max(15, parseInt($("fpsInput").value, 10) || 30));
    const ordered = getOrderedClips();

    if (!ordered.length) {
      return {
        desc: `${state.width} ${state.height} ${fps}\np 0 0 part0`,
        totalFrames: 0,
        partsSpec: [],
      };
    }

    let partsSpec = ordered;
    const canSplit = ordered.length === 1 && ordered[0].role === "loop" && ordered[0].clip_duration >= 2;
    const splitOn = canSplit && $("singleSplitToggle").checked;
    const introSec = splitOn ? Math.min(ordered[0].clip_duration - 1, Math.max(1, parseInt($("introRange").value, 10) || 1)) : 0;

    if (splitOn && introSec > 0) {
      partsSpec = [
        { ...ordered[0], role: "intro", part_name: "part0", play_count: 1 },
        { ...ordered[0], role: "loop", part_name: "part1", play_count: 0 },
      ];
    }

    const lines = [`${state.width} ${state.height} ${fps}`];
    partsSpec.forEach((spec) => {
      const { ptype, count, pause } = resolvePartDirective(spec, state.descTemplate);
      lines.push(`${ptype} ${count} ${pause} ${spec.part_name}`);
    });

    let totalFrames = 0;
    ordered.forEach((clip) => {
      const avail = clip.duration > 0 ? Math.max(0.2, clip.duration - clip.start_sec) : clip.clip_duration;
      const eff = clip.pad_short_video ? clip.clip_duration : Math.min(clip.clip_duration, avail);
      totalFrames += Math.max(1, Math.round(eff * fps));
    });

    return {
      desc: lines.join("\n"),
      totalFrames,
      partsSpec,
      splitIntroSec: introSec,
    };
  }

  function updateTimelineVisual() {
    if (state.premadeBootanim) return;
    const clip = getActiveClip();
    if (!clip || !clip.duration) return;

    const total = clip.duration;
    const start = Math.max(0, Math.min(total, clip.start_sec || 0));
    const dur = clip.clip_duration || 8;
    const leftPct = (start / total) * 100;
    const widthPct = Math.min(100 - leftPct, (dur / total) * 100);

    const win = $("timelineWindow");
    win.style.left = `${leftPct}%`;
    win.style.width = `${Math.max(1, widthPct)}%`;

    const showSplit = state.clips.length === 1 && clip.role === "loop" && clip.clip_duration >= 2 && $("singleSplitToggle").checked;
    const introEl = $("timelineIntro");
    introEl.classList.toggle("hidden", !showSplit);
    if (showSplit) {
      const introSec = parseInt($("introRange").value, 10) || 1;
      introEl.style.width = `${Math.min(100, (introSec / dur) * 100)}%`;
    }
  }

  function updateUI() {
    const isPremade = Boolean(state.premadeBootanim);

    // Lock / unlock video controls & badges
    $("explorerLockBanner").classList.toggle("hidden", !isPremade);
    $("premadeBanner").classList.toggle("hidden", !isPremade);
    $("renderLockedNotice").classList.toggle("hidden", !isPremade);
    $("renderControlsWrap").classList.toggle("hidden", isPremade);
    $("videoSection").classList.toggle("is-locked", isPremade);
    $("videoUploadLabel").classList.toggle("disabled-label", isPremade);
    $("videoUpload").disabled = isPremade;

    const previewScaleWrap = document.querySelector('.seg-group[data-group="previewScaleMode"]');
    if (previewScaleWrap) previewScaleWrap.classList.toggle("is-disabled", isPremade);

    const modeBadge = $("modeBadge");
    modeBadge.textContent = isPremade ? "Premade ZIP Mode" : "Video Mode";
    modeBadge.classList.toggle("premade", isPremade);

    // Custom per-clip p/c directive control
    $("customPartTypeWrap").classList.toggle("hidden", state.descTemplate !== "custom");
    $("descTemplateHint").textContent = DESC_HINTS[state.descTemplate] || "";
    $("descModeTag").textContent = state.descTemplate.replace("_", " ").toUpperCase();

    // Single-clip intro+loop split availability
    const activeClip = getActiveClip();
    const canSingleSplit =
      !isPremade &&
      state.clips.length === 1 &&
      activeClip &&
      activeClip.role === "loop" &&
      activeClip.clip_duration >= 2;
    $("singleSplitWrap").classList.toggle("hidden", !canSingleSplit);
    if (canSingleSplit) {
      const maxIntro = Math.max(1, activeClip.clip_duration - 1);
      const introRange = $("introRange");
      introRange.max = String(maxIntro);
      if (parseInt(introRange.value, 10) > maxIntro) introRange.value = String(maxIntro);
      $("introValue").textContent = introRange.value;
      syncSliderFill(introRange);
      $("introSplitSliderWrap").classList.toggle("hidden", !$("singleSplitToggle").checked);
    }

    syncSliderFill($("jpgQualityRange"));
    renderSelectedMedia();
    renderClipQueue();

    // Live desc.txt + frame count + size estimate
    const { desc, totalFrames } = computeDescAndFrames();
    $("descPreview").textContent = desc;
    $("frameBudgetBadge").textContent = `${totalFrames} frames`;

    const pixels = state.width * state.height;
    let bpp;
    if (state.format === "jpg") {
      const q = parseInt($("jpgQualityRange").value, 10) || 3;
      bpp = Math.max(0.05, 0.24 - (q - 2) * 0.028);
    } else {
      bpp = state.pngLevel === "max" ? 0.36 : state.pngLevel === "fast" ? 0.52 : 0.43;
    }
    const darkMult = $("darkZipToggle").checked ? 2 : 1;
    const estMb = totalFrames > 0 ? Math.max(0.2, (totalFrames * pixels * bpp * darkMult) / (1024 * 1024)) : 0;
    $("estSizeBadge").textContent = estMb > 0 ? `~${estMb < 10 ? estMb.toFixed(1) : Math.round(estMb)} MB est.` : "~0 MB est.";

    // Clean module.prop preview
    const propLines = [
      `id=${$("propId").value.trim() || "custom_bootanim"}`,
      `name=${$("propName").value.trim() || "Custom Boot Animation"}`,
      `version=${$("propVersion").value.trim() || "v1.0"}`,
      `versionCode=${$("propVersionCode").value.trim() || "1"}`,
      `author=${$("propAuthor").value.trim() || "Custom"}`,
      `description=${$("propDesc").value.trim() || "Custom KernelSU / Magisk boot animation module"}`,
    ];
    $("modulePropPreview").textContent = propLines.join("\n");

    // Topbar summary & primary build CTA
    const fps = parseInt($("fpsInput").value, 10) || 30;
    if (isPremade) {
      const info = state.premadeBootanim;
      $("projectSummary").textContent = `Premade: ${info.name} (${info.width}×${info.height} • ${info.fps} FPS) → ${$("mediaDirSelect").value}`;
    } else if (state.clips.length) {
      const roles = getOrderedClips().map((c) => c.role).join(" → ");
      $("projectSummary").textContent = `${state.clips.length} clip(s) [${roles}] → ${state.width}×${state.height} • ${fps} FPS • .${state.format}`;
    } else {
      $("projectSummary").textContent = "Add up to 3 videos or drop a premade bootanimation.zip";
    }

    if (state.building) {
      $("buildBtnLabel").textContent = "Building...";
      $("buildBtn").disabled = true;
    } else if (isPremade) {
      $("buildBtnLabel").textContent = "Build Premade Module";
      $("buildBtn").disabled = false;
    } else if (state.clips.length > 0) {
      $("buildBtnLabel").textContent = `Build Module (${state.clips.length} clip${state.clips.length > 1 ? "s" : ""})`;
      $("buildBtn").disabled = false;
    } else {
      $("buildBtnLabel").textContent = "Add Media";
      $("buildBtn").disabled = true;
    }

    fitPhoneFrame();
    updateTimelineVisual();
    savePrefs();
  }

  /* ─── Video Transport & Synchronized Dual-Player Preview ─── */
  function stopSequencePlayback() {
    state.sequencePlaying = false;
    $("playSegBtn").classList.remove("active");
  }

  function refreshThumbFallback() {
    const clip = getActiveClip();
    if (!state.usingThumbFallback || !clip) return;
    clearTimeout(state.thumbTimer);
    state.thumbTimer = setTimeout(() => {
      const t = Math.max(0, clip.start_sec || 0);
      const url = `/api/video-thumb?path=${encodeURIComponent(clip.path)}&t=${t.toFixed(2)}&_=${Date.now()}`;
      setBothMediaSources(null, url, true);
    }, 180);
  }

  function syncLiveVideoToMain(forceSeek = false) {
    const mainVid = $("videoPreview");
    const liveVid = $("liveVideoPreview");
    if (state.premadeBootanim || state.usingThumbFallback) return;
    if (!liveVid.src || liveVid.readyState < 1) return;

    const drift = Math.abs((liveVid.currentTime || 0) - (mainVid.currentTime || 0));
    if (forceSeek || drift > 0.22) {
      try {
        liveVid.currentTime = mainVid.currentTime;
      } catch {}
    }
    if (!mainVid.paused && liveVid.paused) {
      liveVid.play().catch(() => {});
    } else if (mainVid.paused && !liveVid.paused) {
      liveVid.pause();
    }
  }

  function startSequenceClipAt(ordered, idx) {
    const target = ordered[idx];
    if (!target) {
      stopSequencePlayback();
      return;
    }
    state.sequenceIdx = idx;
    const video = $("videoPreview");

    const playNow = () => {
      video.currentTime = Math.max(0, target.start_sec || 0);
      video.play().catch(() => {});
      syncLiveVideoToMain(true);
    };

    if (state.activeClipUid !== target.uid) {
      selectActiveClip(target.uid, true);
      if (video.readyState >= 1) playNow();
      else video.addEventListener("loadedmetadata", playNow, { once: true });
    } else {
      playNow();
    }
  }

  function advanceOrLoopSequence(video, clip) {
    const ordered = getOrderedClips();
    const curIdx = ordered.findIndex((c) => c.uid === clip.uid);
    const start = clip.start_sec || 0;
    const dur = clip.duration || 0;
    const end = Math.min(dur || clip.clip_duration, start + (clip.clip_duration || 8));
    const isSingleSplit =
      ordered.length === 1 &&
      clip.role === "loop" &&
      clip.clip_duration >= 2 &&
      $("singleSplitToggle").checked;

    if (isSingleSplit) {
      const introSec = parseInt($("introRange").value, 10) || 1;
      video.currentTime = Math.min(Math.max(0, end - 0.1), start + introSec);
      video.play().catch(() => {});
      syncLiveVideoToMain(true);
    } else if (curIdx >= 0 && curIdx < ordered.length - 1) {
      startSequenceClipAt(ordered, curIdx + 1);
    } else if (clip.role === "loop") {
      video.currentTime = start;
      video.play().catch(() => {});
      syncLiveVideoToMain(true);
    } else {
      video.pause();
      stopSequencePlayback();
      setPlayButtonState(false);
    }
  }

  function togglePlayPause() {
    if (state.premadeBootanim) {
      if (state.premadePlaying) {
        stopPremadePlayback();
        setPlayButtonState(false);
        $("playSegBtn").classList.remove("active");
      } else {
        state.premadeErrors = 0;
        state.premadePlaying = true;
        setPlayButtonState(true);
        stepPremadeFrame();
      }
      return;
    }
    const video = $("videoPreview");
    if (!getActiveClip() || state.usingThumbFallback) return;
    stopSequencePlayback();
    if (video.paused) video.play().catch(() => {});
    else video.pause();
  }

  function initVideoStage() {
    const video = $("videoPreview");
    const liveVideo = $("liveVideoPreview");

    video.addEventListener("error", () => {
      if (!getActiveClip() || state.premadeBootanim) return;
      state.usingThumbFallback = true;
      $("fallbackNotice").classList.remove("hidden");
      refreshThumbFallback();
    });

    video.addEventListener("play", () => {
      if (!state.premadeBootanim) {
        setPlayButtonState(true);
        syncLiveVideoToMain(true);
      }
    });
    video.addEventListener("pause", () => {
      if (!state.premadeBootanim) {
        setPlayButtonState(false);
        if (!liveVideo.paused) liveVideo.pause();
      }
    });
    video.addEventListener("seeked", () => syncLiveVideoToMain(true));
    liveVideo.addEventListener("loadedmetadata", () => syncLiveVideoToMain(true));
    liveVideo.addEventListener("canplay", () => syncLiveVideoToMain(true));

    video.addEventListener("ended", () => {
      if (state.premadeBootanim) return;
      const clip = getActiveClip();
      if (state.sequencePlaying && clip) {
        advanceOrLoopSequence(video, clip);
        return;
      }
      if (!liveVideo.paused) liveVideo.pause();
      setPlayButtonState(false);
      setTimelineProgress(100);
    });

    video.addEventListener("timeupdate", () => {
      const clip = getActiveClip();
      if (!clip || !clip.duration || state.premadeBootanim) return;
      const dur = clip.duration;
      const cur = video.currentTime || 0;
      $("timeReadout").textContent = `${cur.toFixed(1)}s / ${dur.toFixed(1)}s`;
      setTimelineProgress((cur / dur) * 100);
      syncLiveVideoToMain(false);

      if (state.sequencePlaying) {
        const start = clip.start_sec || 0;
        const end = Math.min(dur, start + (clip.clip_duration || 8));
        if (cur >= end - 0.06) {
          advanceOrLoopSequence(video, clip);
        }
      }
    });

    $("playPauseBtn").addEventListener("click", togglePlayPause);
    $("livePlayBtn").addEventListener("click", togglePlayPause);

    $("playSegBtn").addEventListener("click", () => {
      if (state.premadeBootanim) {
        if (state.premadePlaying) {
          stopPremadePlayback();
          setPlayButtonState(false);
          $("playSegBtn").classList.remove("active");
        } else {
          state.premadePartIdx = 0;
          state.premadeFrameIdx = 0;
          state.premadeErrors = 0;
          state.premadePlaying = true;
          setPlayButtonState(true);
          $("playSegBtn").classList.add("active");
          stepPremadeFrame();
        }
        return;
      }

      const ordered = getOrderedClips();
      if (!ordered.length || state.usingThumbFallback) return;
      if (state.sequencePlaying) {
        stopSequencePlayback();
        video.pause();
        return;
      }
      state.sequencePlaying = true;
      $("playSegBtn").classList.add("active");
      startSequenceClipAt(ordered, 0);
    });

    $("useCurrentTimeBtn").addEventListener("click", () => {
      const clip = getActiveClip();
      if (!clip || state.premadeBootanim) return;
      const t = parseFloat((video.currentTime || 0).toFixed(1));
      clip.start_sec = t;
      $("startSecInput").value = String(t);
      updateUI();
      refreshThumbFallback();
      toast(`Trim start set to ${t}s`);
    });

    // Smooth click & pointer-drag timeline scrubbing
    const track = $("timelineTrack");
    const seekTrack = (ev) => {
      const rect = track.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));

      if (state.premadeBootanim) {
        const parts = (state.premadeBootanim.parts || []).filter((p) => p.frame_count > 0);
        if (!parts.length) return;
        const part = parts[state.premadePartIdx % parts.length];
        const idx = Math.min(part.frame_count - 1, Math.floor(ratio * part.frame_count));
        state.premadeFrameIdx = idx;
        const url = `/api/bootanim-frame?path=${encodeURIComponent(state.premadeBootanim.path)}&part=${encodeURIComponent(part.path)}&index=${idx}`;
        $("thumbFallback").src = url;
        $("liveThumbFallback").src = url;
        setTimelineProgress(ratio * 100);
        $("timeReadout").textContent = `${part.path} (${idx + 1}/${part.frame_count})`;
        return;
      }

      const clip = getActiveClip();
      if (!clip || !clip.duration) return;
      const targetTime = ratio * clip.duration;
      setTimelineProgress(ratio * 100);
      $("timeReadout").textContent = `${targetTime.toFixed(1)}s / ${clip.duration.toFixed(1)}s`;
      if (!state.usingThumbFallback) {
        video.currentTime = targetTime;
        syncLiveVideoToMain(true);
      } else {
        clip.start_sec = parseFloat(targetTime.toFixed(1));
        $("startSecInput").value = String(clip.start_sec);
        updateUI();
        refreshThumbFallback();
      }
    };

    let draggingTimeline = false;
    track.addEventListener("pointerdown", (ev) => {
      draggingTimeline = true;
      try { track.setPointerCapture(ev.pointerId); } catch {}
      seekTrack(ev);
    });
    track.addEventListener("pointermove", (ev) => {
      if (draggingTimeline) seekTrack(ev);
    });
    const endDrag = () => { draggingTimeline = false; };
    track.addEventListener("pointerup", endDrag);
    track.addEventListener("pointercancel", endDrag);

    // Dimensions Preset & Cutout Selectors in Right-Pane Live Preview Tab
    $("devicePresetSelect").addEventListener("change", (e) => {
      state.devicePresetId = e.target.value;
      const preset = getCurrentPreset();
      if (preset) {
        state.width = preset.width;
        state.height = preset.height;
        state.cutout = preset.cutout;
        $("widthInput").value = String(preset.width);
        $("heightInput").value = String(preset.height);
        syncResolutionButtons();
        applyCutoutToFrame();
        updateUI();
        toast(`Dimensions set to ${preset.width}×${preset.height}`);
      }
    });

    $("cutoutSelect").addEventListener("change", (e) => {
      state.cutout = e.target.value;
      applyCutoutToFrame();
      fitPhoneFrame();
      savePrefs();
    });

    new ResizeObserver(() => fitPhoneFrame()).observe($("livePreviewStage"));
  }

  /* ─── Backend Explorer, Probing & Uploads ─── */
  async function loadStatus() {
    try {
      const res = await fetch("/api/status");
      const data = await res.json();
      state.isTermux = Boolean(data.deps.termux);
      populateDevicePresets(data.device_presets);
      applyCutoutToFrame();

      const badge = $("engineBadge");
      if (!data.deps.ffmpeg || !data.deps.ffprobe) {
        badge.textContent = "FFmpeg Missing";
        badge.className = "status-pill err";
        const banner = $("depBanner");
        banner.textContent = state.isTermux
          ? "FFmpeg / FFprobe missing. Run 'pkg install ffmpeg' in Termux (premade ZIP mode still works)."
          : "FFmpeg / FFprobe not found in PATH. Install FFmpeg for video builds (premade ZIP mode still works).";
        banner.classList.remove("hidden");
      } else {
        badge.textContent = `FFmpeg Ready • ${data.cpu_count}T Parallel`;
        badge.className = "status-pill ok";
      }

      if (!$("outputDirInput").value.trim()) {
        $("outputDirInput").value = data.output_dir || data.cwd;
      }

      const quickWrap = $("quickDirs");
      quickWrap.innerHTML = "";
      (data.quick_dirs || []).forEach((item) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "m3-chip";
        btn.textContent = item.label;
        btn.dataset.path = item.path;
        btn.addEventListener("click", () => scanDirectory(item.path));
        quickWrap.appendChild(btn);
      });

      await scanDirectory(data.cwd);
    } catch {
      toast("Failed to connect to Flask backend.");
    }
  }

  async function loadAboutInfo() {
    if (state.aboutLoaded) return;
    try {
      const res = await fetch("/api/about");
      if (!res.ok) return;
      const d = await res.json();
      state.aboutLoaded = true;

      if (d.version) $("appVersionTag").textContent = `v${d.version} • Open Source Desktop & Termux Edition`;
      if (d.avatar_url) $("devAvatar").src = d.avatar_url;
      if (d.developer) $("devName").textContent = d.developer;
      if (d.handle) $("devHandle").textContent = d.handle;
      if (d.bio) $("devBio").textContent = d.bio;
      if (d.instagram) $("devInstagramHandle").textContent = d.instagram;
      if (d.instagram_url) $("devInstagramLink").href = d.instagram_url;
      if (d.github) $("devGithubLink").href = d.github;
      if (d.license) {
        if (d.license.url) $("licenseLink").href = d.license.url;
        if (d.license.name) $("licenseBadgeText").textContent = d.license.spdx || d.license.name;
        if (d.license.summary) $("licenseSummary").textContent = d.license.summary;
      }
      if (d.disclaimer) $("devDisclaimer").textContent = d.disclaimer;
    } catch {}
  }

  async function scanDirectory(dirPath) {
    try {
      const res = await fetch(`/api/scan?dir=${encodeURIComponent(dirPath)}`);
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Unable to open folder.");
        return;
      }
      state.currentDir = data.dir;
      state.parentDir = data.parent || "";
      state.allVideos = data.videos || [];
      state.allBootanims = data.bootanims || [];
      state.allDonors = data.donors || [];

      $("scanDirInput").value = data.dir;
      $("upDirBtn").disabled = !state.parentDir || state.parentDir === state.currentDir;

      document.querySelectorAll("#quickDirs .m3-chip").forEach((chip) => {
        chip.classList.toggle("active", chip.dataset.path === data.dir);
      });

      renderSubdirs(data.subdirs || []);
      renderFilteredLists();
    } catch {
      toast("Folder scan error.");
    }
  }

  function renderSubdirs(subdirs) {
    const wrap = $("subdirStrip");
    wrap.innerHTML = "";
    if (!subdirs.length) {
      wrap.classList.add("hidden");
      return;
    }
    wrap.classList.remove("hidden");
    subdirs.slice(0, 24).forEach((d) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "dir-chip";
      btn.textContent = `📁 ${d.name}`;
      btn.title = d.path;
      btn.addEventListener("click", () => scanDirectory(d.path));
      wrap.appendChild(btn);
    });
  }

  function renderFilteredLists() {
    const q = $("fileFilterInput").value.trim().toLowerCase();
    const videos = q ? state.allVideos.filter((v) => v.name.toLowerCase().includes(q)) : state.allVideos;
    const bootanims = q ? state.allBootanims.filter((z) => z.name.toLowerCase().includes(q)) : state.allBootanims;
    const donors = q ? state.allDonors.filter((z) => z.name.toLowerCase().includes(q)) : state.allDonors;

    renderVideoList(videos);
    renderBootanimList(bootanims);
    renderDonorList(donors);
  }

  function renderVideoList(videos) {
    const wrap = $("videoList");
    $("videoCountBadge").textContent = String(videos.length);
    wrap.innerHTML = "";
    if (!videos.length) {
      wrap.innerHTML = `<div class="empty-row">No videos in this folder — browse or drop a video</div>`;
      return;
    }
    videos.forEach((vid, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const inQueue = state.clips.some((c) => c.path === vid.path);
      btn.className = "file-row" + (inQueue ? " selected" : "");
      btn.innerHTML = `
        <div class="file-main">
          <span class="file-badge">${inQueue ? "✓" : idx + 1}</span>
          <span class="file-name"></span>
        </div>
        <span class="file-size">${vid.size_mb} MB</span>`;
      btn.querySelector(".file-name").textContent = vid.name;
      btn.title = vid.path;
      btn.addEventListener("click", () => probeAndAddVideo(vid.path));
      wrap.appendChild(btn);
    });
  }

  function renderBootanimList(bootanims) {
    const wrap = $("bootanimList");
    $("bootanimCountBadge").textContent = String(bootanims.length);
    wrap.innerHTML = "";
    if (!bootanims.length) {
      wrap.innerHTML = `<div class="empty-row">No bootanimation.zip detected here</div>`;
      return;
    }
    bootanims.forEach((z, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = state.premadeBootanim && state.premadeBootanim.path === z.path;
      btn.className = "file-row" + (isSelected ? " selected-premade" : "");
      btn.innerHTML = `
        <div class="file-main">
          <span class="file-badge">${idx + 1}</span>
          <span class="file-name"></span>
        </div>
        <span class="file-size">${z.size_mb} MB</span>`;
      btn.querySelector(".file-name").textContent = z.name;
      btn.title = z.path;
      btn.addEventListener("click", () => inspectAndSelectBootanim(z.path));
      wrap.appendChild(btn);
    });
  }

  function renderDonorList(donors) {
    const wrap = $("donorList");
    $("donorCountBadge").textContent = String(donors.length + 1);
    wrap.innerHTML = "";

    const builtIn = document.createElement("button");
    builtIn.type = "button";
    builtIn.className = "file-row" + (state.selectedDonor === null ? " selected" : "");
    builtIn.innerHTML = `
      <div class="file-main">
        <span class="file-badge">★</span>
        <span class="file-name">Clean Built-in KSU Template</span>
      </div>
      <span class="file-size">Auto</span>`;
    builtIn.addEventListener("click", () => {
      state.selectedDonor = null;
      renderDonorList(donors);
      toast("Using clean built-in KernelSU template");
    });
    wrap.appendChild(builtIn);

    donors.forEach((z, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = state.selectedDonor && state.selectedDonor.path === z.path;
      btn.className = "file-row" + (isSelected ? " selected" : "");
      btn.innerHTML = `
        <div class="file-main">
          <span class="file-badge">${idx + 1}</span>
          <span class="file-name"></span>
        </div>
        <span class="file-size">${z.size_mb} MB</span>`;
      btn.querySelector(".file-name").textContent = z.name;
      btn.title = z.path;
      btn.addEventListener("click", () => selectDonor(z));
      wrap.appendChild(btn);
    });
  }

  async function probeAndAddVideo(path) {
    if (state.premadeBootanim) {
      toast("Remove the premade bootanimation.zip to add videos.");
      return;
    }
    if (state.clips.length >= MAX_CLIPS) {
      toast(`Maximum ${MAX_CLIPS} clips reached. Remove one to add another.`);
      return;
    }
    try {
      const res = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path }),
      });
      const info = await res.json();
      if (!res.ok) {
        toast(info.error || "Could not probe video.");
        return;
      }
      addVideoClip(info);
      renderFilteredLists();
    } catch {
      toast("Failed to inspect video.");
    }
  }

  async function inspectAndSelectBootanim(path) {
    try {
      const res = await fetch("/api/inspect-bootanim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path }),
      });
      const info = await res.json();
      if (!res.ok) {
        toast(info.error || "Invalid bootanimation.zip.");
        return;
      }
      applyPremadeBootanim(info);
    } catch {
      toast("Failed to inspect bootanimation.zip.");
    }
  }

  async function selectDonor(donorObj) {
    try {
      const res = await fetch("/api/donor-info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: donorObj.path }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast(data.error || "Invalid donor ZIP.");
        return;
      }
      state.selectedDonor = donorObj;
      fillModuleProps(data.props);
      renderFilteredLists();
      updateUI();
      toast(`Loaded module.prop from ${donorObj.name}`);
    } catch {
      toast("Failed to read donor ZIP.");
    }
  }

  function fillModuleProps(props) {
    if (!props) return;
    if (props.id) $("propId").value = props.id;
    if (props.name) $("propName").value = props.name;
    if (props.version) $("propVersion").value = props.version;
    if (props.versionCode) $("propVersionCode").value = props.versionCode;
    if (props.author) $("propAuthor").value = props.author;
    if (props.description) $("propDesc").value = props.description;
  }

  async function uploadFile(file, kind) {
    if (!file) return;
    if (kind === "video" && state.premadeBootanim) {
      toast("Video uploads are locked while a premade bootanimation.zip is active.");
      return;
    }
    if (kind === "video" && state.clips.length >= MAX_CLIPS) {
      toast(`Maximum ${MAX_CLIPS} clips reached. Remove one first.`);
      return;
    }

    toast(`Uploading ${file.name}...`);
    const formData = new FormData();
    formData.append("kind", kind);
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data.error || "Upload failed." };
      }
      if (kind === "video") {
        addVideoClip(data.info);
        renderFilteredLists();
      } else if (kind === "bootanim") {
        applyPremadeBootanim(data.info);
      } else {
        state.selectedDonor = { name: data.name, path: data.path };
        fillModuleProps(data.props);
        renderFilteredLists();
        updateUI();
        toast(`Loaded donor template: ${data.name}`);
      }
      return { ok: true };
    } catch {
      return { ok: false, error: "Upload failed." };
    }
  }

  async function smartHandleDroppedFile(file) {
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    if (ext === "zip") {
      const firstTry = await uploadFile(file, "bootanim");
      if (firstTry && !firstTry.ok) {
        const secondTry = await uploadFile(file, "donor");
        if (secondTry && !secondTry.ok) {
          toast("ZIP is neither a valid bootanimation.zip nor a KSU/Magisk donor module.");
        }
      }
    } else {
      const res = await uploadFile(file, "video");
      if (res && !res.ok) toast(res.error);
    }
  }

  /* ─── Build Pipeline, SSE Stream & Console ─── */
  function switchDockTab(tab) {
    document.querySelectorAll(".dock-tab").forEach((b) => b.classList.toggle("active", b.dataset.dockTab === tab));
    $("dockPanelLog").classList.toggle("active", tab === "log");
    $("dockPanelResult").classList.toggle("active", tab === "result");
    $("dockPanelHistory").classList.toggle("active", tab === "history");
  }

  function switchInspectorTab(tab) {
    state.activeInspectorTab = tab;
    document.querySelectorAll(".ins-tab").forEach((b) => b.classList.toggle("active", b.dataset.inspectorTab === tab));
    $("inspectorPanelRender").classList.toggle("active", tab === "render");
    $("inspectorPanelModule").classList.toggle("active", tab === "module");
    $("inspectorPanelPreview").classList.toggle("active", tab === "preview");
    $("inspectorBody").classList.toggle("preview-active", tab === "preview");
    $("openLivePreviewTabBtn").textContent = tab === "preview" ? "← Back to Render" : "Open Live Preview →";

    if (tab === "preview") {
      requestAnimationFrame(() => {
        fitPhoneFrame();
        syncLiveVideoToMain(true);
      });
    }
  }

  function appendLog(msg, level = "info") {
    const box = $("logBox");
    const line = document.createElement("div");
    line.className = `log-${level}`;
    line.textContent = `› ${msg}`;
    box.appendChild(line);
    while (box.childElementCount > MAX_LOG_LINES) {
      box.removeChild(box.firstElementChild);
    }
    box.scrollTop = box.scrollHeight;
  }

  function setProgress(pct) {
    const clamped = Math.max(0, Math.min(100, pct));
    $("progressFill").style.transform = `scaleX(${clamped / 100})`;
    $("buildPctLabel").textContent = `${Math.round(clamped)}%`;
  }

  function stopElapsedTimer() {
    clearInterval(state.elapsedTimer);
    state.elapsedTimer = null;
  }

  function renderResult(r) {
    state.lastResult = r;
    $("resultEmpty").classList.add("hidden");
    $("resultCard").classList.remove("hidden");

    const modeTag = r.mode === "premade" ? "Premade Pass-Through" : `${r.frames}f (${r.actual_seconds}s @ ${r.fps} FPS)`;
    $("resultStats").innerHTML = `
      <div class="r-item span2"><span>Module ZIP</span><strong></strong></div>
      <div class="r-item"><span>Size</span><strong>${r.size_mb} MB</strong></div>
      <div class="r-item"><span>Build</span><strong>${modeTag}</strong></div>
      <div class="r-item span2 mono"><span>Saved Path</span><strong></strong></div>
      <div class="r-item span2 mono"><span>SHA-256</span><strong>${r.sha256}</strong></div>`;

    const strongs = $("resultStats").querySelectorAll("strong");
    strongs[0].textContent = r.filename;
    strongs[3].textContent = r.path;
    $("downloadBtn").href = r.download_url;
    $("openFolderBtn").classList.toggle("hidden", state.isTermux);
  }

  function renderHistory() {
    const wrap = $("historyList");
    wrap.innerHTML = "";
    if (!state.history.length) {
      wrap.innerHTML = `<div class="empty-row">Completed builds from this session will appear here.</div>`;
      return;
    }
    state.history.forEach((item) => {
      const row = document.createElement("div");
      row.className = "hist-row";
      const label = item.mode === "premade" ? "PREMADE" : `.${item.format}`;
      row.innerHTML = `
        <div class="hist-meta">
          <span class="hist-name"></span>
          <span class="hist-sub">${item.size_mb} MB • ${item.width}×${item.height} • ${item.frames}f ${label}</span>
        </div>
        <div class="inline-actions">
          <a href="${item.download_url}" class="tonal-btn xs">Download</a>
          <button type="button" class="mini-btn">Inspect</button>
        </div>`;
      row.querySelector(".hist-name").textContent = item.filename;
      row.querySelector(".mini-btn").addEventListener("click", () => {
        renderResult(item);
        switchDockTab("result");
      });
      wrap.appendChild(row);
    });
  }

  async function startBuild() {
    if (state.building) return;
    const isPremade = Boolean(state.premadeBootanim);
    if (!isPremade && !state.clips.length) return;

    const common = {
      donor_path: state.selectedDonor ? state.selectedDonor.path : "",
      output_dir: $("outputDirInput").value.trim(),
      output_name: $("outputNameInput").value.trim(),
      media_dir: $("mediaDirSelect").value,
      include_dark: $("darkZipToggle").checked,
      cleanup_work: $("cleanupToggle").checked,
      module_prop: {
        id: $("propId").value.trim(),
        name: $("propName").value.trim(),
        version: $("propVersion").value.trim(),
        versionCode: $("propVersionCode").value.trim(),
        author: $("propAuthor").value.trim(),
        description: $("propDesc").value.trim(),
      },
    };

    let payload;
    if (isPremade) {
      payload = {
        ...common,
        mode: "premade",
        premade_zip_path: state.premadeBootanim.path,
      };
    } else {
      const ordered = getOrderedClips();
      const canSplit = ordered.length === 1 && ordered[0].role === "loop" && ordered[0].clip_duration >= 2 && $("singleSplitToggle").checked;
      payload = {
        ...common,
        mode: "video",
        width: state.width,
        height: state.height,
        fps: parseInt($("fpsInput").value, 10) || 30,
        scale_mode: state.scaleMode,
        image_format: state.format,
        png_level: state.pngLevel,
        jpg_quality: parseInt($("jpgQualityRange").value, 10) || 3,
        desc_template: state.descTemplate,
        single_split_intro_sec: canSplit ? parseInt($("introRange").value, 10) || 0 : 0,
        clips: ordered.map((c) => ({
          video_path: c.path,
          name: c.name,
          role: c.role,
          start_sec: c.start_sec,
          duration: c.clip_duration,
          play_count: c.role === "loop" ? 0 : c.play_count,
          pause: c.pause,
          part_type: c.part_type,
          pad_short_video: c.pad_short_video,
          scale_mode: state.scaleMode,
        })),
      };
    }

    state.building = true;
    state.buildStartedAt = performance.now();
    updateUI();
    switchDockTab("log");
    $("cancelBuildBtn").classList.remove("hidden");
    $("progressBarWrap").classList.add("active");
    $("logBox").innerHTML = "";
    $("buildStepLabel").textContent = isPremade ? "STEP 1 / 4" : "STEP 1 / 6";
    $("buildStageTitle").textContent = isPremade ? "Packaging premade bootanimation.zip..." : "Starting parallel render pipeline...";
    $("buildElapsedLabel").textContent = "0.0s";
    setProgress(2);

    stopElapsedTimer();
    state.elapsedTimer = setInterval(() => {
      const secs = (performance.now() - state.buildStartedAt) / 1000;
      $("buildElapsedLabel").textContent = `${secs.toFixed(1)}s`;
    }, 150);

    try {
      const res = await fetch("/api/build", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        finishBuildError(data.error || "Build failed to start.");
        return;
      }
      state.activeJobId = data.job_id;
      connectEventStream(data.job_id);
    } catch {
      finishBuildError("Lost connection to Flask backend.");
    }
  }

  function handleBuildComplete(r) {
    stopElapsedTimer();
    state.building = false;
    state.activeJobId = null;
    $("progressBarWrap").classList.remove("active");
    $("cancelBuildBtn").classList.add("hidden");
    $("buildStepLabel").textContent = "VERIFIED";
    $("buildStageTitle").textContent = `Ready: ${r.filename} (${r.size_mb} MB)`;
    setProgress(100);
    updateUI();

    renderResult(r);
    state.history.unshift(r);
    renderHistory();
    switchDockTab("result");
    toast("KernelSU module verified & ready!");
  }

  function handleBuildCancelled() {
    stopElapsedTimer();
    state.building = false;
    state.activeJobId = null;
    $("progressBarWrap").classList.remove("active");
    $("cancelBuildBtn").classList.add("hidden");
    $("buildStepLabel").textContent = "CANCELLED";
    $("buildStageTitle").textContent = "Build cancelled";
    updateUI();
    toast("Build cancelled.");
  }

  function finishBuildError(message) {
    stopElapsedTimer();
    state.building = false;
    state.activeJobId = null;
    $("progressBarWrap").classList.remove("active");
    $("cancelBuildBtn").classList.add("hidden");
    $("buildStepLabel").textContent = "FAILED";
    $("buildStageTitle").textContent = "Build failed";
    updateUI();
    appendLog(message, "error");
    toast(message);
  }

  function connectEventStream(jobId) {
    if (state.eventSource) state.eventSource.close();
    const es = new EventSource(`/api/build/stream/${jobId}`);
    state.eventSource = es;

    es.addEventListener("progress", (ev) => {
      const p = JSON.parse(ev.data);
      setProgress(p.progress);
      $("buildStepLabel").textContent = `STEP ${p.step} / ${p.total_steps}`;
      $("buildStageTitle").textContent = p.stage;
    });

    es.addEventListener("log", (ev) => {
      const l = JSON.parse(ev.data);
      appendLog(l.message, l.level);
    });

    es.addEventListener("complete", (ev) => {
      es.close();
      handleBuildComplete(JSON.parse(ev.data));
    });

    es.addEventListener("cancelled", () => {
      es.close();
      handleBuildCancelled();
    });

    es.addEventListener("error_event", (ev) => {
      es.close();
      const e = JSON.parse(ev.data);
      finishBuildError(e.message || "Build failed.");
    });

    es.onerror = async () => {
      if (!state.building || !state.activeJobId) {
        es.close();
        return;
      }
      try {
        const res = await fetch(`/api/build/status/${jobId}`);
        if (!res.ok) return;
        const snap = await res.json();
        if (snap.status === "done" && snap.result) {
          es.close();
          handleBuildComplete(snap.result);
        } else if (snap.status === "cancelled") {
          es.close();
          handleBuildCancelled();
        } else if (snap.status === "error") {
          es.close();
          finishBuildError(snap.error || "Build failed.");
        }
      } catch {
        es.close();
        finishBuildError("Lost connection to backend during build.");
      }
    };
  }

  /* ─── Controls, Drag-and-Drop, Modals & Shortcuts ─── */
  function bindSegGroup(groupName, onSelect) {
    const wrap = document.querySelector(`.seg-group[data-group="${groupName}"]`);
    if (!wrap) return;
    wrap.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        wrap.querySelectorAll(".seg-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        onSelect(btn.dataset.value);
      });
    });
  }

  function initDragDrop() {
    const targets = [$("dropZone"), $("monitorWrap"), $("livePreviewStage")];
    const onDrop = (e) => {
      e.preventDefault();
      $("dropZone").classList.remove("dragover");
      const files = Array.from((e.dataTransfer && e.dataTransfer.files) || []);
      if (!files.length) return;
      smartHandleDroppedFile(files[0]);
    };

    targets.forEach((el) => {
      el.addEventListener("dragover", (e) => {
        e.preventDefault();
        $("dropZone").classList.add("dragover");
      });
      el.addEventListener("dragleave", () => $("dropZone").classList.remove("dragover"));
      el.addEventListener("drop", onDrop);
    });
  }

  function initControls() {
    // Tabs
    document.querySelectorAll(".dock-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchDockTab(btn.dataset.dockTab));
    });
    document.querySelectorAll(".ins-tab").forEach((btn) => {
      btn.addEventListener("click", () => switchInspectorTab(btn.dataset.inspectorTab));
    });
    $("goToModuleTabBtn").addEventListener("click", () => switchInspectorTab("module"));
    $("openLivePreviewTabBtn").addEventListener("click", () => {
      switchInspectorTab(state.activeInspectorTab === "preview" ? "render" : "preview");
    });

    // Explorer navigation
    $("scanDirBtn").addEventListener("click", () => scanDirectory($("scanDirInput").value.trim()));
    $("refreshScanBtn").addEventListener("click", () => scanDirectory(state.currentDir));
    $("upDirBtn").addEventListener("click", () => { if (state.parentDir) scanDirectory(state.parentDir); });
    $("scanDirInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") scanDirectory($("scanDirInput").value.trim());
    });
    $("fileFilterInput").addEventListener("input", renderFilteredLists);

    // File pickers
    const wireUpload = (inputId, kind) => {
      $(inputId).addEventListener("change", async (e) => {
        const f = e.target.files && e.target.files[0];
        e.target.value = "";
        if (!f) return;
        const res = await uploadFile(f, kind);
        if (res && !res.ok) toast(res.error);
      });
    };
    wireUpload("videoUpload", "video");
    wireUpload("emptyVideoUpload", "video");
    wireUpload("bootanimUpload", "bootanim");
    wireUpload("emptyBootanimUpload", "bootanim");
    wireUpload("donorUpload", "donor");

    // Premade unlock triggers
    [$("clearPremadeBtn"), $("unlockVideosBtn"), $("unlockFromInspectorBtn")].forEach((btn) => {
      btn.addEventListener("click", clearPremadeBootanim);
    });

    // Clip queue & active clip editor bindings
    $("clearClipsBtn").addEventListener("click", clearAllClips);

    bindSegGroup("clipRole", (val) => {
      const clip = getActiveClip();
      if (!clip) return;
      if (val === "loop") {
        const otherLoop = state.clips.find((c) => c.uid !== clip.uid && c.role === "loop");
        if (otherLoop) {
          const hasIntro = state.clips.some((c) => c.uid !== otherLoop.uid && c.role === "intro");
          otherLoop.role = hasIntro ? "video" : "intro";
          toast(`Moved "${otherLoop.name}" to ${otherLoop.role.toUpperCase()} (only 1 infinite loop allowed)`);
        }
      }
      clip.role = val;
      syncActiveClipEditorInputs(clip);
      selectActiveClip(clip.uid);
    });

    bindSegGroup("partType", (val) => {
      const clip = getActiveClip();
      if (!clip) return;
      clip.part_type = val;
      updateUI();
    });

    $("durationRange").addEventListener("input", (e) => {
      const clip = getActiveClip();
      if (!clip) return;
      clip.clip_duration = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 8));
      $("durationValue").textContent = String(clip.clip_duration);
      syncSliderFill(e.target);
      updateUI();
    });

    $("startSecInput").addEventListener("input", (e) => {
      const clip = getActiveClip();
      if (!clip) return;
      clip.start_sec = Math.max(0, parseFloat(e.target.value) || 0);
      updateUI();
      refreshThumbFallback();
    });

    $("startSecInput").addEventListener("blur", (e) => {
      const clip = getActiveClip();
      if (!clip || !clip.duration) return;
      const maxStart = Math.max(0, +(clip.duration - 0.5).toFixed(1));
      if (clip.start_sec > maxStart) {
        clip.start_sec = maxStart;
        e.target.value = String(maxStart);
        updateUI();
        refreshThumbFallback();
        toast(`Start offset clamped to ${maxStart}s`);
      }
    });

    $("playCountInput").addEventListener("input", (e) => {
      const clip = getActiveClip();
      if (!clip || clip.role === "loop") return;
      clip.play_count = Math.max(1, Math.min(10, parseInt(e.target.value, 10) || 1));
      updateUI();
    });

    $("pauseFramesInput").addEventListener("input", (e) => {
      const clip = getActiveClip();
      if (!clip) return;
      clip.pause = Math.max(0, Math.min(120, parseInt(e.target.value, 10) || 0));
      updateUI();
    });

    $("padToggle").addEventListener("change", (e) => {
      const clip = getActiveClip();
      if (!clip) return;
      clip.pad_short_video = e.target.checked;
      updateUI();
    });

    $("singleSplitToggle").addEventListener("change", updateUI);
    $("introRange").addEventListener("input", updateUI);

    // desc.txt template selector
    $("descTemplateSelect").addEventListener("change", (e) => {
      state.descTemplate = e.target.value;
      updateUI();
    });

    // Canvas, encoding & module controls
    $("fpsInput").addEventListener("input", updateUI);
    $("fpsInput").addEventListener("blur", () => {
      $("fpsInput").value = String(Math.max(15, Math.min(60, parseInt($("fpsInput").value, 10) || 30)));
      updateUI();
    });
    $("darkZipToggle").addEventListener("change", updateUI);
    $("cleanupToggle").addEventListener("change", savePrefs);
    $("mediaDirSelect").addEventListener("change", updateUI);
    $("jpgQualityRange").addEventListener("input", (e) => {
      $("jpgQualityValue").textContent = e.target.value;
      updateUI();
    });

    ["outputNameInput", "propId", "propAuthor", "propName", "propVersion", "propVersionCode", "propDesc"].forEach((id) => {
      $(id).addEventListener("input", updateUI);
    });

    bindSegGroup("scaleMode", (val) => { syncScaleModeControls(val); updateUI(); });
    bindSegGroup("previewScaleMode", (val) => { syncScaleModeControls(val); updateUI(); });
    bindSegGroup("pngLevel", (val) => { state.pngLevel = val; updateUI(); });
    bindSegGroup("format", (val) => {
      state.format = val;
      $("jpgQualityWrap").classList.toggle("hidden", val !== "jpg");
      $("pngLevelWrap").classList.toggle("hidden", val !== "png");
      updateUI();
    });

    bindSegGroup("resolution", (val) => {
      if (val === "custom") {
        $("customResWrap").classList.remove("hidden");
        state.width = clampEven($("widthInput").value, 240, 2160, 720);
        state.height = clampEven($("heightInput").value, 240, 3840, 1600);
      } else {
        $("customResWrap").classList.add("hidden");
        const [w, h] = val.split("x").map(Number);
        state.width = w;
        state.height = h;
        $("widthInput").value = String(w);
        $("heightInput").value = String(h);
      }
      updateUI();
    });

    const syncCustomRes = () => {
      state.width = clampEven($("widthInput").value, 240, 2160, 720);
      state.height = clampEven($("heightInput").value, 240, 3840, 1600);
      updateUI();
    };
    $("widthInput").addEventListener("change", () => {
      $("widthInput").value = String(clampEven($("widthInput").value, 240, 2160, 720));
      syncCustomRes();
    });
    $("heightInput").addEventListener("change", () => {
      $("heightInput").value = String(clampEven($("heightInput").value, 240, 3840, 1600));
      syncCustomRes();
    });

    // Output directory & utilities
    $("useCwdOutputBtn").addEventListener("click", () => {
      if (state.currentDir) {
        $("outputDirInput").value = state.currentDir;
        toast("Output folder set to current directory");
      }
    });

    const openPathInOS = async (targetPath) => {
      try {
        const res = await fetch("/api/open-folder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ path: targetPath }),
        });
        const data = await res.json();
        if (!res.ok) toast(data.error || "Cannot open folder.");
      } catch {
        toast("Failed to open folder.");
      }
    };

    $("openOutputDirBtn").addEventListener("click", () => openPathInOS($("outputDirInput").value.trim()));
    $("openFolderBtn").addEventListener("click", () => {
      if (state.lastResult) openPathInOS(state.lastResult.path);
    });

    $("cleanUploadsBtn").addEventListener("click", async () => {
      const res = await fetch("/api/cleanup-uploads", { method: "POST" });
      const data = await res.json();
      toast(data.message || "Uploads cache cleared");
    });

    $("copyShaBtn").addEventListener("click", async () => {
      if (!state.lastResult) return;
      try {
        await navigator.clipboard.writeText(state.lastResult.sha256);
        toast("SHA-256 copied to clipboard");
      } catch {
        toast("Clipboard unavailable");
      }
    });

    $("clearLogBtn").addEventListener("click", () => { $("logBox").innerHTML = ""; });
    $("copyLogBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText($("logBox").innerText);
        toast("Console logs copied");
      } catch {
        toast("Clipboard unavailable");
      }
    });

    $("resetSettingsBtn").addEventListener("click", resetDefaults);
    $("buildBtn").addEventListener("click", startBuild);
    $("cancelBuildBtn").addEventListener("click", async () => {
      if (!state.activeJobId) return;
      await fetch(`/api/build/cancel/${state.activeJobId}`, { method: "POST" });
    });

    // Modals: About Developer (i button) & Keyboard Shortcuts
    const aboutModal = $("aboutModal");
    const openAbout = () => {
      loadAboutInfo();
      aboutModal.classList.remove("hidden");
    };
    $("aboutBtn").addEventListener("click", openAbout);
    $("closeAboutBtn").addEventListener("click", () => aboutModal.classList.add("hidden"));
    aboutModal.addEventListener("click", (e) => { if (e.target === aboutModal) aboutModal.classList.add("hidden"); });

    const shortcutsModal = $("shortcutsModal");
    $("shortcutsBtn").addEventListener("click", () => shortcutsModal.classList.remove("hidden"));
    $("closeShortcutsBtn").addEventListener("click", () => shortcutsModal.classList.add("hidden"));
    shortcutsModal.addEventListener("click", (e) => { if (e.target === shortcutsModal) shortcutsModal.classList.add("hidden"); });

    // Close palette popover on outside click
    document.addEventListener("click", (e) => {
      const pMenu = $("paletteMenu");
      if (!pMenu.classList.contains("hidden") && !pMenu.contains(e.target) && e.target !== $("paletteBtn")) {
        pMenu.classList.add("hidden");
      }
    });

    // Global keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        aboutModal.classList.add("hidden");
        shortcutsModal.classList.add("hidden");
        $("paletteMenu").classList.add("hidden");
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        startBuild();
        return;
      }
      const tag = (e.target && e.target.tagName) || "";
      if (["INPUT", "TEXTAREA", "SELECT"].includes(tag)) return;

      if (e.code === "Space") {
        e.preventDefault();
        togglePlayPause();
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        $("playSegBtn").click();
      } else if (e.shiftKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        openAbout();
      } else if (e.key.toLowerCase() === "i") {
        e.preventDefault();
        $("useCurrentTimeBtn").click();
      } else if (e.key === "?") {
        shortcutsModal.classList.toggle("hidden");
      }
    });
  }

  /* ─── Bootstrapping ─── */
  initTheme();
  restorePrefs();
  initVideoStage();
  initDragDrop();
  initControls();
  applyCutoutToFrame();
  updateUI();
  loadStatus();
})();
