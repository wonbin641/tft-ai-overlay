import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import {
  app,
  BrowserWindow,
  clipboard,
  globalShortcut,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray,
} from 'electron';
import {
  AliskaStatus,
  AntigravityBridgeStatus,
  AppConfig,
  CoachingAdvice,
  CoachingEntry,
  HotkeyActionKey,
  HotkeyUpdateResult,
  LatestMetaSnapshot,
  OutputMode,
  OverlayStateSnapshot,
  OverlayStatusEvent,
  ProgramBBridgeStatus,
  Set19IntelPack,
  SetLookupDictionary,
  SubtitlePayload,
} from '../shared/types';
import {
  AGY_MODEL_PRESETS,
  AntigravityCliBridge,
  getAgyModelLabel,
  installAgyCli,
} from './antigravityClient';
import { ConfigStore, DEFAULT_CONFIG, normalizeAccelerator } from './configStore';
import { loadActiveFlavor, migrateLegacyConfigIfNeeded } from './flavorLoader';
import {
  buildGeminiCoachPrompt,
  parseGeminiCoachingReply,
} from './geminiBridge';
import {
  loadSavedMetaSnapshot,
  loadSavedSetLookup,
  syncLatestPatchMeta,
} from './metaCollector';
import {
  findProgramBExecutable,
  probeProgramBStatus,
  saveExtractedStateTxt,
  sendTxtToProgramB,
} from './programBClient';
import { captureGameScreen, saveLosslessCapturePng } from './screenCapture';
import { loadSet19Intel } from './set19Intel';
import { createTrayIcon } from './trayIcon';
import {
  VISION_MODEL_LABELS,
  extractWithAliska,
  extractWithOrca,
  extractWithTrash,
  probeAliskaServer,
} from './visionExtractors';

const PROJECT_ROOT = path.resolve(__dirname, '../..');
const ACTIVE_FLAVOR = loadActiveFlavor(PROJECT_ROOT);
const EXPANDED_WIDTH = 420;
const EXPANDED_HEIGHT = 640;
const COMPACT_WIDTH = 350;
const COMPACT_HEIGHT = 56;
const SUBTITLE_WIDTH = 820;
const SUBTITLE_HEIGHT = 210;
const MAX_HISTORY = 12;
const META_AUTO_REFRESH_TTL_MS = 6 * 60 * 60 * 1000;

let mainWindow: BrowserWindow | null = null;
let subtitleWindow: BrowserWindow | null = null;
let subtitleHideTimer: NodeJS.Timeout | null = null;
let isSubtitleVisible = false;

let tray: Tray | null = null;
let configStore: ConfigStore;
let antigravityBridge: AntigravityCliBridge | null = null;
let defaultCaptureSaveDir = '';
let geminiTurnCount = 0;
let pendingNewGeminiChat = false;
let metaStorageDir = '';
let latestMeta: LatestMetaSnapshot | null = null;
let setLookup: SetLookupDictionary | null = null;
let set19Intel: Set19IntelPack | null = null;
let isSyncingMeta = false;
let lastMetaError: string | undefined;
let programBStatus: ProgramBBridgeStatus = {
  connected: false,
  url: 'http://127.0.0.1:51790',
  appVersion: '',
  rendererReady: false,
};
let aliskaStatus: AliskaStatus = {
  connected: false,
  endpoint: 'http://127.0.0.1:11434',
  availableModels: [],
  selectedModel: 'qwen2.5vl:7b',
};
let externalPollTimer: NodeJS.Timeout | null = null;

let isClickThrough = false;
let isCompact = false;
let isAnalyzing = false;
let activeRequestSeq = 0;
let isQuitting = false;
let lastExpandedHeight = EXPANDED_HEIGHT;
let lastExpandedWidth = EXPANDED_WIDTH;
let history: CoachingEntry[] = [];

let hotkeysRegistered = {
  capture: false,
  toggleOutputMode: false,
  clickThrough: false,
  visibility: false,
  stopSpeech: false,
};

function sendToRenderer(channel: string, payload?: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.send(channel, payload);
}

function emitStatus(event: OverlayStatusEvent): void {
  sendToRenderer('overlay:status', event);
}

function buildMetaSummary(): OverlayStateSnapshot['metaSummary'] {
  if (!latestMeta) {
    return {
      loaded: false,
      syncing: isSyncingMeta,
      effectivePatch: '-',
      effectivePatchDate: '-',
      generatedAt: '',
      activeSources: 0,
      totalSources: 5,
      compCount: 0,
      excludedStaleCount: 0,
      error: lastMetaError,
    };
  }
  const activeSources = latestMeta.sources.filter(
    (s) => s.status === 'ok' || s.status === 'partial'
  ).length;
  const excludedStaleCount = latestMeta.sources.reduce((sum, s) => sum + s.excludedStale, 0);
  return {
    loaded: true,
    syncing: isSyncingMeta,
    effectivePatch: latestMeta.anchor.effectivePatch,
    effectivePatchDate: latestMeta.anchor.effectivePatchDate,
    generatedAt: latestMeta.generatedAt,
    activeSources,
    totalSources: latestMeta.sources.length,
    compCount: latestMeta.consensusComps.length,
    excludedStaleCount,
    error: lastMetaError,
  };
}

function getEffectiveOpacity(): number {
  const cfg = configStore.get();
  return isClickThrough
    ? Math.max(0.45, Number((cfg.overlayOpacity * 0.85).toFixed(2)))
    : cfg.overlayOpacity;
}

function getAntigravityStatus(): AntigravityBridgeStatus {
  if (antigravityBridge) {
    return antigravityBridge.getStatus();
  }
  return {
    installed: false,
    loggedIn: false,
    sessionReady: false,
    warmingUp: false,
    accountEmail: '',
    cliVersion: '',
    executablePath: '',
    selectedModel: configStore?.get().agyModel ?? DEFAULT_CONFIG.agyModel,
    availableModels: AGY_MODEL_PRESETS,
  };
}

function resolveCaptureSaveDir(cfg: AppConfig): string {
  const custom = (cfg.captureSaveDir || '').trim();
  return custom || defaultCaptureSaveDir;
}

function getAppVersion(): string {
  try {
    const v = app.getVersion();
    if (v && v !== '0.0.0') return v;
  } catch {
    // ignore
  }
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(PROJECT_ROOT, 'package.json'), 'utf-8')
    ) as { version?: string };
    if (pkg.version) return pkg.version;
  } catch {
    // ignore
  }
  return '2.1.1';
}

function getStateSnapshot(): OverlayStateSnapshot {
  const cfg = configStore.get();
  return {
    appVersion: getAppVersion(),
    flavor: ACTIVE_FLAVOR,
    config: cfg,
    effectiveOpacity: getEffectiveOpacity(),
    clickThrough: isClickThrough,
    compact: isCompact,
    visible: Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()),
    subtitleVisible: isSubtitleVisible,
    turnCount: geminiTurnCount,
    hotkeysRegistered: { ...hotkeysRegistered },
    antigravityStatus: getAntigravityStatus(),
    programBStatus: { ...programBStatus },
    aliskaStatus: { ...aliskaStatus },
    captureSaveDir: resolveCaptureSaveDir(cfg),
    history: [...history],
    metaSummary: buildMetaSummary(),
  };
}

function broadcastState(): void {
  sendToRenderer('overlay:state-changed', getStateSnapshot());
  updateTrayMenu();
}

function positionSubtitleWindow(): void {
  if (!subtitleWindow || subtitleWindow.isDestroyed()) return;
  const cfg = configStore.get();
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Math.min(SUBTITLE_WIDTH, workArea.width - 40);
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y =
    cfg.overlayTextPosition === 'bottom'
      ? workArea.y + workArea.height - SUBTITLE_HEIGHT - 130
      : workArea.y + 38;

  subtitleWindow.setBounds({ x, y, width, height: SUBTITLE_HEIGHT });
  subtitleWindow.setContentProtection(false);
  subtitleWindow.setAlwaysOnTop(true, 'screen-saver');
}

function createSubtitleWindow(): void {
  const workArea = screen.getPrimaryDisplay().workArea;
  const width = Math.min(SUBTITLE_WIDTH, workArea.width - 40);
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = workArea.y + 38;

  subtitleWindow = new BrowserWindow({
    x,
    y,
    width,
    height: SUBTITLE_HEIGHT,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    show: false,
    title: 'TFT 훈수 오버레이 텍스트',
    webPreferences: {
      preload: path.join(__dirname, 'subtitlePreload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  subtitleWindow.setIgnoreMouseEvents(true);
  subtitleWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  subtitleWindow.setAlwaysOnTop(true, 'screen-saver');
  subtitleWindow.setContentProtection(false);

  const subtitleHtml = path.join(__dirname, '../../src/renderer/subtitle.html');
  void subtitleWindow.loadFile(subtitleHtml);
}

function hideSubtitleOverlay(): void {
  if (subtitleHideTimer) {
    clearTimeout(subtitleHideTimer);
    subtitleHideTimer = null;
  }
  isSubtitleVisible = false;
  if (subtitleWindow && !subtitleWindow.isDestroyed()) {
    subtitleWindow.webContents.send('subtitle:update', { visible: false });
    subtitleWindow.hide();
  }
  broadcastState();
}

function showSubtitleOverlay(payload: Omit<SubtitlePayload, 'visible' | 'fontSize' | 'durationSec' | 'captureHotkey' | 'outputMode'>): void {
  if (!subtitleWindow || subtitleWindow.isDestroyed()) {
    createSubtitleWindow();
  }
  if (!subtitleWindow || subtitleWindow.isDestroyed()) return;

  const cfg = configStore.get();
  positionSubtitleWindow();

  if (subtitleHideTimer) {
    clearTimeout(subtitleHideTimer);
    subtitleHideTimer = null;
  }

  const fullPayload: SubtitlePayload = {
    ...payload,
    visible: true,
    fontSize: cfg.overlayTextFontSize,
    durationSec: cfg.overlayTextDurationSec,
    captureHotkey: cfg.hotkeyCapture,
    outputMode: cfg.outputMode,
  };

  subtitleWindow.showInactive();
  subtitleWindow.setAlwaysOnTop(true, 'screen-saver');
  subtitleWindow.webContents.send('subtitle:update', fullPayload);
  isSubtitleVisible = true;

  if (cfg.overlayTextDurationSec > 0) {
    subtitleHideTimer = setTimeout(() => {
      hideSubtitleOverlay();
    }, cfg.overlayTextDurationSec * 1000);
  }
  broadcastState();
}

function showEntryInSubtitle(entry: CoachingEntry): void {
  showSubtitleOverlay({
    urgency: entry.advice.urgency,
    stageSummary: entry.advice.stageSummary,
    headline: entry.advice.headline,
    spokenScript: entry.advice.spokenScript,
    actionItems: entry.advice.actionItems,
  });
}

function applyWindowVisualSettings(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  // 주의: Windows에서 transparent: true 창에 setOpacity()를 호출하면
  // SetLayeredWindowAttributes(LWA_ALPHA)가 DWM 알파 채널과 충돌해 창이 완전히 투명(안 보임)해짐.
  // 따라서 창 투명도는 setOpacity() 대신 렌더러 CSS(#overlay-shell opacity)로만 안전하게 제어함.
  mainWindow.setContentProtection(false);
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  positionSubtitleWindow();
}

function setClickThroughMode(enabled: boolean): boolean {
  isClickThrough = enabled;
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (enabled) {
      mainWindow.setIgnoreMouseEvents(true, { forward: true });
    } else {
      mainWindow.setIgnoreMouseEvents(false);
    }
    applyWindowVisualSettings();
  }
  broadcastState();
  return isClickThrough;
}

function setCompactMode(compact: boolean): boolean {
  if (!mainWindow || mainWindow.isDestroyed()) return isCompact;
  if (isCompact === compact) return isCompact;

  const bounds = mainWindow.getBounds();
  if (compact) {
    lastExpandedWidth = Math.max(320, bounds.width);
    lastExpandedHeight = Math.max(360, bounds.height);
    isCompact = true;
    mainWindow.setMinimumSize(300, COMPACT_HEIGHT);
    mainWindow.setBounds({
      x: bounds.x,
      y: bounds.y,
      width: Math.min(bounds.width, COMPACT_WIDTH),
      height: COMPACT_HEIGHT,
    });
  } else {
    isCompact = false;
    mainWindow.setMinimumSize(320, 360);
    mainWindow.setBounds({
      x: bounds.x,
      y: bounds.y,
      width: lastExpandedWidth,
      height: lastExpandedHeight,
    });
  }

  broadcastState();
  return isCompact;
}

function toggleOverlayVisibility(): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isVisible()) {
    mainWindow.hide();
  } else {
    mainWindow.showInactive();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }
  broadcastState();
}

function switchOutputMode(nextMode: OutputMode): OverlayStateSnapshot {
  configStore.update({ outputMode: nextMode });

  if (nextMode === 'overlay_text') {
    // 음성 즉시 중지 후, 최근 훈수가 있으면 바로 오버레이 텍스트 자막으로 전환 표시
    sendToRenderer('overlay:stop-speech');
    if (history.length > 0) {
      showEntryInSubtitle(history[0]);
    }
  } else if (nextMode === 'voice') {
    hideSubtitleOverlay();
  } else if (nextMode === 'both') {
    if (history.length > 0) {
      showEntryInSubtitle(history[0]);
    }
  }

  broadcastState();
  return getStateSnapshot();
}

function cycleOutputMode(): void {
  const cur = configStore.get().outputMode;
  const next: OutputMode =
    cur === 'voice' ? 'overlay_text' : cur === 'overlay_text' ? 'both' : 'voice';
  switchOutputMode(next);
}

function registerGlobalHotkeys(): void {
  globalShortcut.unregisterAll();
  const cfg = configStore.get();

  const safeRegister = (accelerator: string, handler: () => void): boolean => {
    try {
      return globalShortcut.register(accelerator, handler);
    } catch {
      return false;
    }
  };

  hotkeysRegistered = {
    capture: safeRegister(cfg.hotkeyCapture, () => {
      void runCoachingPipeline();
    }),
    toggleOutputMode: safeRegister(cfg.hotkeyToggleOutputMode, () => {
      cycleOutputMode();
    }),
    clickThrough: safeRegister(cfg.hotkeyToggleClickThrough, () => {
      setClickThroughMode(!isClickThrough);
    }),
    visibility: safeRegister(cfg.hotkeyToggleVisibility, () => {
      toggleOverlayVisibility();
    }),
    stopSpeech: safeRegister(cfg.hotkeyStopSpeech, () => {
      sendToRenderer('overlay:stop-speech');
      hideSubtitleOverlay();
    }),
  };

  if (tray) {
    tray.setToolTip(`${ACTIVE_FLAVOR.displayNameKo} v${getAppVersion()} (${cfg.hotkeyCapture}: 화면 캡처)`);
  }
  broadcastState();
}

function updateSingleHotkey(action: HotkeyActionKey, rawAccelerator: string): HotkeyUpdateResult {
  const cfg = configStore.get();
  const normalized = normalizeAccelerator(rawAccelerator, '');
  if (!normalized) {
    return {
      ok: false,
      message: '지원하지 않는 키 형식입니다. F1~F12, Insert, Alt+Q 등 다른 키를 눌러주세요.',
      snapshot: getStateSnapshot(),
    };
  }

  // 다른 단축키와 중복 검사
  const allKeys: HotkeyActionKey[] = [
    'hotkeyCapture',
    'hotkeyToggleOutputMode',
    'hotkeyToggleClickThrough',
    'hotkeyToggleVisibility',
    'hotkeyStopSpeech',
  ];
  for (const k of allKeys) {
    if (k !== action && cfg[k].toLowerCase() === normalized.toLowerCase()) {
      return {
        ok: false,
        message: `[${normalized}] 키는 이미 다른 단축키에 할당되어 있습니다.`,
        snapshot: getStateSnapshot(),
      };
    }
  }

  const previous = cfg[action];
  configStore.update({ [action]: normalized } as Partial<AppConfig>);
  registerGlobalHotkeys();

  const statusMap: Record<HotkeyActionKey, boolean> = {
    hotkeyCapture: hotkeysRegistered.capture,
    hotkeyToggleOutputMode: hotkeysRegistered.toggleOutputMode,
    hotkeyToggleClickThrough: hotkeysRegistered.clickThrough,
    hotkeyToggleVisibility: hotkeysRegistered.visibility,
    hotkeyStopSpeech: hotkeysRegistered.stopSpeech,
  };

  if (!statusMap[action]) {
    // 등록 실패 시 이전 키로 안전 복구
    configStore.update({ [action]: previous } as Partial<AppConfig>);
    registerGlobalHotkeys();
    return {
      ok: false,
      message: `[${normalized}] 키를 등록할 수 없습니다(다른 프로그램과 충돌 또는 시스템 예약 키). 이전 키 [${previous}]를 유지합니다.`,
      snapshot: getStateSnapshot(),
    };
  }

  return {
    ok: true,
    message: `단축키가 [${normalized}]로 즉시 변경되었습니다.`,
    snapshot: getStateSnapshot(),
  };
}

function updateTrayMenu(): void {
  if (!tray) return;
  const cfg = configStore.get();
  const isVisible = Boolean(mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible());

  const contextMenu = Menu.buildFromTemplate([
    {
      label: `${ACTIVE_FLAVOR.emoji} ${ACTIVE_FLAVOR.displayNameKo} v${getAppVersion()}`,
      enabled: false,
    },
    { type: 'separator' },
    {
      label: `지금 화면 캡처 & 훈수 (${cfg.hotkeyCapture})`,
      click: () => {
        void runCoachingPipeline();
      },
    },
    {
      label: `출력 모드: ${
        cfg.outputMode === 'voice'
          ? '🔊 음성'
          : cfg.outputMode === 'overlay_text'
          ? '💬 오버레이 텍스트'
          : '🔊+💬 음성+텍스트'
      } (${cfg.hotkeyToggleOutputMode} 전환)`,
      click: () => cycleOutputMode(),
    },
    {
      label: `음성·자막 중지 (${cfg.hotkeyStopSpeech})`,
      click: () => {
        sendToRenderer('overlay:stop-speech');
        hideSubtitleOverlay();
      },
    },
    { type: 'separator' },
    {
      label: isVisible
        ? `오버레이 숨기기 (${cfg.hotkeyToggleVisibility})`
        : `오버레이 표시 (${cfg.hotkeyToggleVisibility})`,
      click: () => toggleOverlayVisibility(),
    },
    {
      label: `클릭 투과 잠금 (${cfg.hotkeyToggleClickThrough})`,
      type: 'checkbox',
      checked: isClickThrough,
      click: () => setClickThroughMode(!isClickThrough),
    },
    {
      label: '새 판 시작 (Antigravity 새 세션 · 턴 기억 초기화)',
      click: () => {
        geminiTurnCount = 0;
        pendingNewGeminiChat = configStore.get().geminiNewChatOnReset;
        if (ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
          void antigravityBridge.resetSession(configStore.get().agyModel);
        }
        broadcastState();
      },
    },
    ...(ACTIVE_FLAVOR.usesAntigravityCli
      ? [
          {
            label: '🚀 Antigravity CLI 세션 재연결',
            click: () => {
              void antigravityBridge?.warmUp(configStore.get().agyModel);
            },
          },
        ]
      : []),
    {
      label: '📂 자동저장된 캡처 폴더 열기',
      click: () => {
        const dir = resolveCaptureSaveDir(configStore.get());
        fs.mkdirSync(dir, { recursive: true });
        void shell.openPath(dir);
      },
    },
    {
      label: `최신 패치 메타 동기화 (${latestMeta?.anchor.effectivePatch || '동기화'})`,
      click: () => {
        void refreshMetaInBackground();
      },
    },
    { type: 'separator' },
    {
      label: '종료',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

async function refreshMetaInBackground(): Promise<{
  ok: boolean;
  snapshot: LatestMetaSnapshot | null;
  error?: string;
}> {
  if (isSyncingMeta) {
    return { ok: true, snapshot: latestMeta };
  }
  isSyncingMeta = true;
  lastMetaError = undefined;
  broadcastState();

  try {
    latestMeta = await syncLatestPatchMeta(PROJECT_ROOT, metaStorageDir);
    sendToRenderer('overlay:meta-updated', latestMeta);
    return { ok: true, snapshot: latestMeta };
  } catch (err) {
    lastMetaError = err instanceof Error ? err.message : String(err);
    return { ok: false, snapshot: latestMeta, error: lastMetaError };
  } finally {
    isSyncingMeta = false;
    broadcastState();
  }
}

async function refreshExternalStatuses(includeAliska = false): Promise<void> {
  const cfg = configStore.get();
  const prevB = JSON.stringify(programBStatus);
  const prevA = JSON.stringify(aliskaStatus);

  if (ACTIVE_FLAVOR.usesProgramB) {
    programBStatus = await probeProgramBStatus(cfg.programBUrl);
  }
  if (ACTIVE_FLAVOR.usesAliskaVlm && (includeAliska || ACTIVE_FLAVOR.id === 'aliska')) {
    aliskaStatus = await probeAliskaServer(cfg.aliskaEndpoint, cfg.aliskaModel);
  }

  if (JSON.stringify(programBStatus) !== prevB || JSON.stringify(aliskaStatus) !== prevA) {
    broadcastState();
  }
}

async function runCoachingPipeline(): Promise<void> {
  const cfg = configStore.get();
  if (isAnalyzing) {
    emitStatus({
      phase: 'analyzing',
      message: `이미 ${VISION_MODEL_LABELS[cfg.visionModel]}로 분석하는 중입니다...`,
    });
    return;
  }

  const seq = ++activeRequestSeq;
  isAnalyzing = true;
  const startedAt = Date.now();

  // 메인 HUD가 숨겨져 있어도 오버레이 텍스트 모드라면 게임 포커스를 방해하지 않고 자막만 띄울 수 있게 유지
  if (
    cfg.outputMode !== 'overlay_text' &&
    mainWindow &&
    !mainWindow.isDestroyed() &&
    !mainWindow.isVisible()
  ) {
    mainWindow.showInactive();
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
  }

  let hidMainForCapture = false;
  let hidSubForCapture = false;

  try {
    emitStatus({
      phase: 'capturing',
      message: '인게임 원본 최고화질 화면 캡처 중...',
    });

    if (cfg.excludeOverlayFromCapture) {
      if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()) {
        mainWindow.hide();
        hidMainForCapture = true;
      }
      if (subtitleWindow && !subtitleWindow.isDestroyed() && subtitleWindow.isVisible()) {
        subtitleWindow.hide();
        hidSubForCapture = true;
      }
      if (hidMainForCapture || hidSubForCapture) {
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
    }

    const capture = await captureGameScreen(cfg.captureMode);

    // 최고화질 무손실 원본 PNG 자동 저장 (Pictures\TFT-Captures\tft-YYYYMMDD-HHMMSS-WxH.png)
    let savedCapturePath: string | undefined;
    if (cfg.autoSaveCaptures) {
      try {
        const targetDir = resolveCaptureSaveDir(cfg);
        savedCapturePath = saveLosslessCapturePng(
          capture.pngBuffer,
          capture.width,
          capture.height,
          targetDir
        );
        capture.savedFilePath = savedCapturePath;
      } catch {
        // 디스크 저장 실패 시에도 훈수 파이프라인은 중단하지 않음
      }
    }

    if (hidMainForCapture && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
      hidMainForCapture = false;
    }
    if (hidSubForCapture && subtitleWindow && !subtitleWindow.isDestroyed()) {
      subtitleWindow.showInactive();
      subtitleWindow.setAlwaysOnTop(true, 'screen-saver');
      hidSubForCapture = false;
    }

    if (seq !== activeRequestSeq) return;

    let advice: CoachingAdvice;
    let turnCount = 1;
    let engineLabel = '';
    let extractedTxt: string | undefined;
    let savedTxtPath: string | undefined;

    const agyStatus = getAntigravityStatus();

    // === 경로 A: 3종 모델(오르카 / 알리스카 / 쓰레기) → .txt 변환·저장 → 프로그램 ㄴ 자동 입력 → 훈수 ===
    if (cfg.visionModel !== 'gemini_direct') {
      let stateText = '';
      let rawReply = '';
      let modelLabel = VISION_MODEL_LABELS[cfg.visionModel];

      if (cfg.visionModel === 'orca') {
        if (!antigravityBridge) {
          throw new Error('Antigravity CLI 클라이언트가 초기화되지 않았습니다.');
        }
        if (!agyStatus.installed) {
          const refreshed = await antigravityBridge.refreshStatus(cfg.agyPath, cfg.agyModel);
          if (!refreshed.installed) {
            throw new Error(
              refreshed.error ||
                'Antigravity CLI(agy)가 설치되어 있지 않습니다. 상단 [⚡ agy 설치] 버튼을 눌러 1회 설치해 주세요.'
            );
          }
        }
        emitStatus({
          phase: 'analyzing',
          message: `🐋 모델 오르카: Antigravity(${cfg.agyModel})로 화면 상태를 .txt로 추출 중...`,
          detail: capture.sourceName,
        });
        const startNewChat = pendingNewGeminiChat;
        const ext = await extractWithOrca(
          capture.pngBuffer,
          antigravityBridge,
          latestMeta,
          set19Intel,
          (msg) => {
            if (seq === activeRequestSeq) {
              emitStatus({ phase: 'analyzing', message: msg, detail: capture.sourceName });
            }
          },
          {
            startNewChat,
            savedImagePath: savedCapturePath,
            model: cfg.agyModel,
          }
        );
        pendingNewGeminiChat = false;
        stateText = ext.stateText;
        rawReply = ext.rawReply;
        modelLabel = ext.modelLabel;
      } else if (cfg.visionModel === 'aliska') {
        emitStatus({
          phase: 'analyzing',
          message: `🐻‍❄️ 모델 알리스카(${cfg.aliskaModel}): 로컬 VLM으로 화면 → .txt 추출 중...`,
          detail: cfg.aliskaEndpoint,
        });
        const ext = await extractWithAliska(
          capture.pngBuffer,
          cfg,
          latestMeta,
          set19Intel,
          (msg) => {
            if (seq === activeRequestSeq) {
              emitStatus({ phase: 'analyzing', message: msg, detail: cfg.aliskaEndpoint });
            }
          }
        );
        stateText = ext.stateText;
        rawReply = ext.rawReply;
        modelLabel = ext.modelLabel;
      } else {
        emitStatus({
          phase: 'analyzing',
          message: '🗑️ 모델 쓰레기: 초경량 로컬 HUD OCR로 화면 → .txt 추출 중...',
          detail: capture.sourceName,
        });
        const ext = await extractWithTrash(
          capture.pngBuffer,
          PROJECT_ROOT,
          set19Intel,
          setLookup,
          (msg) => {
            if (seq === activeRequestSeq) {
              emitStatus({ phase: 'analyzing', message: msg, detail: capture.sourceName });
            }
          }
        );
        stateText = ext.stateText;
        rawReply = ext.rawReply;
        modelLabel = ext.modelLabel;
      }

      if (seq !== activeRequestSeq) return;
      extractedTxt = stateText;

      // 추출된 .txt 파일 자동 저장
      if (cfg.autoSaveTxt) {
        try {
          savedTxtPath = saveExtractedStateTxt(
            stateText,
            resolveCaptureSaveDir(cfg),
            cfg.visionModel,
            {
              modelLabel,
              capturePath: savedCapturePath,
              rawReply,
            }
          );
        } catch {
          // 디스크 저장 실패 시에도 프로그램 ㄴ 전송은 계속 진행
        }
      }

      // 추출된 .txt를 프로그램 ㄴ으로 자동 전송해 전술 훈수 수신
      emitStatus({
        phase: 'analyzing',
        message: `📡 [${modelLabel}] 추출 완료 → 프로그램 ㄴ에 텍스트 전송 및 전술 계산 중...`,
        detail: stateText.slice(0, 120),
      });

      const progBRes = await sendTxtToProgramB(cfg.programBUrl, {
        text: stateText,
        sourceModel: cfg.visionModel,
        sourceModelLabel: modelLabel,
        capturePath: savedCapturePath,
        txtPath: savedTxtPath,
        persona: cfg.persona,
      });

      if (seq !== activeRequestSeq) return;
      void refreshExternalStatuses(false);

      if (progBRes.ok && progBRes.advice) {
        advice = progBRes.advice;
        geminiTurnCount += 1;
        turnCount = geminiTurnCount;
        const parserTag = progBRes.parserUsed === 'webllm' ? 'WebLLM ft-v3' : '결정론적 파서';
        engineLabel = `${modelLabel} → 프로그램 ㄴ (${parserTag})`;
      } else {
        // 프로그램 ㄴ 미실행 시에도 추출한 .txt를 클립보드에 자동 복사 + 안내
        try {
          clipboard.writeText(stateText);
        } catch {
          // ignore
        }
        advice = {
          stageSummary: `${modelLabel} .txt 추출 완료 (프로그램 ㄴ 미연결 · 클립보드 복사됨)`,
          headline: '프로그램 ㄴ(v1.1.0+)을 실행해 두시면 자동으로 훈수가 계산됩니다',
          urgency: 'medium',
          actionItems: [
            `추출된 .txt: ${stateText}`,
            savedTxtPath
              ? `저장된 .txt: ${savedTxtPath}`
              : '추출된 텍스트가 Windows 클립보드에 복사되었습니다.',
            progBRes.error ||
              '상단 [🚀 프로그램 ㄴ 실행] 버튼으로 프로그램 ㄴ을 켜두면 다음 캡처부터 완전 자동으로 훈수가 출력됩니다.',
          ],
          spokenScript:
            '화면 텍스트 추출과 저장은 완료되었습니다. 프로그램 니은을 켜두시면 자동으로 덱 계산과 음성 훈수가 바로 나옵니다.',
        };
        geminiTurnCount += 1;
        turnCount = geminiTurnCount;
        engineLabel = `${modelLabel} → .txt 저장 완료 (프로그램 ㄴ 대기)`;
      }
    } else {
      // === 경로 B: Antigravity CLI 직접 훈수 모드 (프로그램 직통) ===
      if (!antigravityBridge) {
        throw new Error('Antigravity CLI 클라이언트가 초기화되지 않았습니다.');
      }
      if (!agyStatus.installed) {
        const refreshed = await antigravityBridge.refreshStatus(cfg.agyPath, cfg.agyModel);
        if (!refreshed.installed) {
          try {
            clipboard.writeImage(nativeImage.createFromBuffer(capture.pngBuffer));
          } catch {
            // ignore
          }
          throw new Error(
            refreshed.error ||
              'Antigravity CLI(agy)가 설치되어 있지 않습니다. 상단 [⚡ agy 설치] 버튼을 눌러 1회 설치해 주세요.'
          );
        }
      }

      const startNewChat =
        pendingNewGeminiChat || (!cfg.rememberMatchContext && geminiTurnCount > 0);
      const promptText = buildGeminiCoachPrompt(cfg, latestMeta, set19Intel, {
        turnCount: startNewChat ? 0 : geminiTurnCount,
        startNewChat,
      });

      emitStatus({
        phase: 'analyzing',
        message: `🤖 Antigravity(${cfg.agyModel})에 QHD 캡처 전송 중...`,
        detail: capture.sourceName,
      });

      const agyRes = await antigravityBridge.submitScreenshot(capture.pngBuffer, promptText, {
        savedImagePath: savedCapturePath,
        model: cfg.agyModel,
        startNewChat,
        timeoutMs: 110000,
        onProgress: (ev) => {
          if (seq !== activeRequestSeq) return;
          emitStatus({
            phase: 'analyzing',
            message: `🤖 ${ev.message}`,
            detail: capture.sourceName,
          });
        },
      });

      if (seq !== activeRequestSeq) return;

      if (!agyRes.ok || !agyRes.responseText) {
        throw new Error(
          agyRes.errorMessage ||
            'Antigravity CLI에서 응답을 가져오지 못했습니다. 상단 [↻ 재연결]을 누르거나 로그인 상태를 확인해 주세요.'
        );
      }

      advice = parseGeminiCoachingReply(agyRes.responseText, capture.sourceName);
      geminiTurnCount = startNewChat ? 1 : geminiTurnCount + 1;
      pendingNewGeminiChat = false;
      turnCount = geminiTurnCount;
      engineLabel = `🤖 Antigravity 직통 (${getAgyModelLabel(agyRes.modelUsed).replace(/^[^\s]+\s*/, '')}) + ${
        latestMeta?.anchor.effectivePatch || '19.2b'
      } 메타`;
    }

    if (seq !== activeRequestSeq) return;

    const audio: CoachingEntry['audio'] = {
      engine: cfg.outputMode === 'overlay_text' ? 'none' : 'system',
    };

    const entry: CoachingEntry = {
      id: crypto.randomUUID(),
      timestamp: new Date().toLocaleTimeString('ko-KR', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      }),
      captureSourceName: `${capture.sourceName} · ${capture.width}×${capture.height} PNG`,
      captureWidth: capture.width,
      captureHeight: capture.height,
      savedCapturePath,
      extractedTxt,
      savedTxtPath,
      visionModelUsed: cfg.visionModel,
      thumbnailDataUrl: capture.thumbnailDataUrl,
      advice,
      audio,
      outputModeUsed: cfg.outputMode,
      elapsedMs: Date.now() - startedAt,
      turnCount,
      engineLabel,
    };

    history = [entry, ...history].slice(0, MAX_HISTORY);

    // 오버레이 텍스트 모드 또는 동시 모드이면 클릭투과 자막 오버레이 창 즉시 표시
    if (cfg.outputMode === 'overlay_text' || cfg.outputMode === 'both') {
      showEntryInSubtitle(entry);
    } else {
      hideSubtitleOverlay();
    }

    if (isCompact && cfg.outputMode === 'voice') {
      setCompactMode(false);
    }

    sendToRenderer('overlay:coaching-result', entry);
    broadcastState();
  } catch (err) {
    if (hidMainForCapture && mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.showInactive();
      mainWindow.setAlwaysOnTop(true, 'screen-saver');
    }
    if (hidSubForCapture && subtitleWindow && !subtitleWindow.isDestroyed()) {
      subtitleWindow.showInactive();
      subtitleWindow.setAlwaysOnTop(true, 'screen-saver');
    }
    const detail = err instanceof Error ? err.message : String(err);
    emitStatus({
      phase: 'error',
      message: `${VISION_MODEL_LABELS[cfg.visionModel]} 처리에 실패했습니다.`,
      detail,
    });
  } finally {
    isAnalyzing = false;
  }
}

function createOverlayWindow(): void {
  const cfg = configStore.get();
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;

  const defaultX = primaryWorkArea.x + primaryWorkArea.width - EXPANDED_WIDTH - 20;
  const defaultY = primaryWorkArea.y + 44;

  const initialBounds = cfg.bounds ?? {
    x: defaultX,
    y: defaultY,
    width: EXPANDED_WIDTH,
    height: EXPANDED_HEIGHT,
  };

  const displays = screen.getAllDisplays();
  const isInsideAnyDisplay = displays.some((d) => {
    const b = d.workArea;
    return (
      initialBounds.x >= b.x - 100 &&
      initialBounds.x < b.x + b.width - 60 &&
      initialBounds.y >= b.y - 40 &&
      initialBounds.y < b.y + b.height - 40
    );
  });

  const safeBounds = isInsideAnyDisplay
    ? initialBounds
    : { x: defaultX, y: defaultY, width: EXPANDED_WIDTH, height: EXPANDED_HEIGHT };

  mainWindow = new BrowserWindow({
    x: safeBounds.x,
    y: safeBounds.y,
    width: safeBounds.width,
    height: safeBounds.height,
    minWidth: 320,
    minHeight: 360,
    frame: false,
    transparent: true,
    resizable: true,
    hasShadow: false,
    alwaysOnTop: true,
    skipTaskbar: false,
    focusable: true,
    icon: createTrayIcon(),
    title: `${ACTIVE_FLAVOR.displayNameKo} v${getAppVersion()}`,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  applyWindowVisualSettings();

  const htmlPath = path.join(__dirname, '../../src/renderer/index.html');
  void mainWindow.loadFile(htmlPath);
  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.moveTop();
    mainWindow.focus();
  });

  let saveBoundsTimer: NodeJS.Timeout | null = null;
  const scheduleBoundsSave = () => {
    if (isCompact || !mainWindow || mainWindow.isDestroyed()) return;
    if (saveBoundsTimer) clearTimeout(saveBoundsTimer);
    saveBoundsTimer = setTimeout(() => {
      if (!mainWindow || mainWindow.isDestroyed() || isCompact) return;
      const b = mainWindow.getBounds();
      configStore.update({ bounds: b });
    }, 400);
  };

  mainWindow.on('moved', scheduleBoundsSave);
  mainWindow.on('resized', scheduleBoundsSave);

  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow?.hide();
      broadcastState();
    }
  });
}

function setupIpcHandlers(): void {
  ipcMain.handle('overlay:get-state', () => getStateSnapshot());

  ipcMain.handle('overlay:update-config', (_event, partial: Partial<AppConfig>) => {
    const prev = configStore.get();
    // 독립 프로그램이므로 visionModel은 항상 현재 플레이버로 고정 유지
    const updated = configStore.update({ ...partial, visionModel: ACTIVE_FLAVOR.id });

    applyWindowVisualSettings();

    const hotkeysChanged =
      prev.hotkeyCapture !== updated.hotkeyCapture ||
      prev.hotkeyToggleOutputMode !== updated.hotkeyToggleOutputMode ||
      prev.hotkeyToggleClickThrough !== updated.hotkeyToggleClickThrough ||
      prev.hotkeyToggleVisibility !== updated.hotkeyToggleVisibility ||
      prev.hotkeyStopSpeech !== updated.hotkeyStopSpeech;

    if (ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
      if (prev.agyModel !== updated.agyModel || prev.agyPath !== updated.agyPath) {
        void antigravityBridge.refreshStatus(updated.agyPath, updated.agyModel).then(() => {
          void antigravityBridge?.resetSession(updated.agyModel);
        });
      }
    }

    if (hotkeysChanged) {
      registerGlobalHotkeys();
    } else {
      broadcastState();
    }

    return getStateSnapshot();
  });

  ipcMain.handle(
    'overlay:set-hotkey',
    (_event, args: { action: HotkeyActionKey; accelerator: string }) => {
      return updateSingleHotkey(args.action, args.accelerator);
    }
  );

  ipcMain.handle('overlay:reset-hotkeys', () => {
    configStore.update({
      hotkeyCapture: DEFAULT_CONFIG.hotkeyCapture,
      hotkeyToggleOutputMode: DEFAULT_CONFIG.hotkeyToggleOutputMode,
      hotkeyToggleClickThrough: DEFAULT_CONFIG.hotkeyToggleClickThrough,
      hotkeyToggleVisibility: DEFAULT_CONFIG.hotkeyToggleVisibility,
      hotkeyStopSpeech: DEFAULT_CONFIG.hotkeyStopSpeech,
    });
    registerGlobalHotkeys();
    return {
      ok: true,
      message: '모든 단축키가 기본값(F10 / F7 / F9 / F8 / F11)으로 복원되었습니다.',
      snapshot: getStateSnapshot(),
    };
  });

  ipcMain.handle('overlay:set-output-mode', (_event, mode: OutputMode) => {
    return switchOutputMode(mode);
  });

  ipcMain.handle('overlay:show-subtitle-entry', (_event, entry: CoachingEntry) => {
    if (entry?.advice) {
      sendToRenderer('overlay:stop-speech');
      showEntryInSubtitle(entry);
    }
  });

  ipcMain.handle('overlay:preview-subtitle', () => {
    const patch = latestMeta?.anchor.effectivePatch || '19.2b';
    showSubtitleOverlay({
      urgency: 'high',
      stageSummary: `3-2 스테이지 · 레벨 6 · 48골드 · ${patch} 메타`,
      headline: '48골드 이자 경계선! 대기석 정리해서 50이자 챙기세요',
      spokenScript:
        '지금 48골드라 딱 2골드만 채우면 50이자입니다! 대기석 안 쓰는 기물 정리하고 전쟁기계 애쉬 각으로 가세요!',
      actionItems: [
        '대기석 불필요한 기물을 팔아 50골드 이자를 완성하세요.',
        '애쉬 핵심템: 무한의 대검 / 최후의 속삭임 / 죽음의 검 우선 제작',
      ],
    });
  });

  ipcMain.handle('overlay:hide-subtitle', () => {
    hideSubtitleOverlay();
  });

  ipcMain.handle('overlay:trigger-capture', async () => {
    await runCoachingPipeline();
  });

  ipcMain.handle('overlay:reset-match', () => {
    geminiTurnCount = 0;
    pendingNewGeminiChat = configStore.get().geminiNewChatOnReset;
    if (ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
      void antigravityBridge.resetSession(configStore.get().agyModel);
    }
    broadcastState();
    return getStateSnapshot();
  });

  ipcMain.handle('overlay:refresh-antigravity', async () => {
    if (ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
      const cfg = configStore.get();
      await antigravityBridge.resetSession();
      await antigravityBridge.warmUp(cfg.agyModel);
    }
    return getStateSnapshot();
  });

  ipcMain.handle('overlay:install-agy', async () => {
    const res = await installAgyCli();
    if (res.ok && ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
      await antigravityBridge.warmUp(configStore.get().agyModel);
    }
    broadcastState();
    return { ...res, snapshot: getStateSnapshot() };
  });

  ipcMain.handle('overlay:set-agy-model', async (_event, modelId: string) => {
    if (typeof modelId === 'string' && modelId.trim()) {
      const updated = configStore.update({
        agyModel: modelId.trim(),
        visionModel: ACTIVE_FLAVOR.id,
      });
      if (ACTIVE_FLAVOR.usesAntigravityCli && antigravityBridge) {
        void antigravityBridge.resetSession(updated.agyModel);
      }
      broadcastState();
    }
    return getStateSnapshot();
  });

  ipcMain.handle('overlay:open-capture-folder', async () => {
    const dir = resolveCaptureSaveDir(configStore.get());
    fs.mkdirSync(dir, { recursive: true });
    await shell.openPath(dir);
    return dir;
  });

  ipcMain.handle('overlay:copy-text', (_event, text: string) => {
    if (typeof text === 'string' && text) {
      clipboard.writeText(text);
    }
  });

  ipcMain.handle('overlay:toggle-click-through', () => {
    return setClickThroughMode(!isClickThrough);
  });

  ipcMain.handle('overlay:set-compact', (_event, compact: boolean) => {
    return setCompactMode(Boolean(compact));
  });

  ipcMain.handle('overlay:hide', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.hide();
      broadcastState();
    }
  });

  ipcMain.handle('overlay:quit', () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle('overlay:get-meta', () => latestMeta);

  ipcMain.handle('overlay:sync-meta', async () => {
    return refreshMetaInBackground();
  });

  ipcMain.handle('overlay:refresh-external-status', async () => {
    await refreshExternalStatuses(true);
    return getStateSnapshot();
  });

  ipcMain.handle('overlay:launch-program-b', async () => {
    const exePath = findProgramBExecutable();
    if (!exePath) {
      return {
        ok: false,
        message: 'PC에서 TFT-Program-B 실행 파일을 찾지 못했습니다. GitHub에서 프로그램 ㄴ v1.1.0을 실행해 주세요.',
      };
    }
    const errStr = await shell.openPath(exePath);
    if (errStr) {
      return { ok: false, message: `프로그램 ㄴ 실행 실패: ${errStr}` };
    }
    setTimeout(() => void refreshExternalStatuses(false), 2500);
    return { ok: true, message: `프로그램 ㄴ 실행 요청됨 (${path.basename(exePath)})` };
  });
}

function setupTray(): void {
  tray = new Tray(createTrayIcon());
  tray.setToolTip(`${ACTIVE_FLAVOR.displayNameKo} v${getAppVersion()} (${configStore.get().hotkeyCapture}: 화면 캡처)`);
  tray.on('click', () => {
    toggleOverlayVisibility();
  });
  updateTrayMenu();
}

const isSmokeTest = process.env.TFT_OVERLAY_SMOKE_TEST === '1';
// 4개 독립 프로그램마다 별도의 앱 이름과 userData 폴더 분리 (서로 충돌 없이 독립 실행 가능)
app.setName(ACTIVE_FLAVOR.productName);
const isolatedUserDataDir = path.join(app.getPath('appData'), ACTIVE_FLAVOR.userDataDirName);
app.setPath('userData', isolatedUserDataDir);

const gotSingleInstanceLock = isSmokeTest ? true : app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const appDataRoot = app.getPath('appData');
    const userDataDir = app.getPath('userData');
    migrateLegacyConfigIfNeeded(appDataRoot, userDataDir, ACTIVE_FLAVOR);

    configStore = new ConfigStore(userDataDir);
    if (configStore.get().visionModel !== ACTIVE_FLAVOR.id) {
      configStore.update({ visionModel: ACTIVE_FLAVOR.id });
    }
    metaStorageDir = path.join(userDataDir, 'meta');
    defaultCaptureSaveDir = path.join(app.getPath('pictures'), 'TFT-Captures');
    latestMeta = loadSavedMetaSnapshot(PROJECT_ROOT, metaStorageDir);
    setLookup = loadSavedSetLookup(PROJECT_ROOT, metaStorageDir);
    set19Intel = loadSet19Intel(PROJECT_ROOT, metaStorageDir);

    if (ACTIVE_FLAVOR.usesAntigravityCli) {
      const initCfg = configStore.get();
      antigravityBridge = new AntigravityCliBridge({
        storageDir: userDataDir,
        captureDirProvider: () => resolveCaptureSaveDir(configStore.get()),
        defaultModel: initCfg.agyModel,
        customPath: initCfg.agyPath,
        onStatusChange: () => broadcastState(),
      });
      if (!isSmokeTest) {
        void antigravityBridge.warmUp(initCfg.agyModel);
      }
    }

    setupIpcHandlers();
    createOverlayWindow();
    createSubtitleWindow();
    setupTray();
    registerGlobalHotkeys();

    const cfg = configStore.get();
    if (process.env.TFT_OVERLAY_SMOKE_TEST !== '1') {
      void refreshExternalStatuses(true);
      externalPollTimer = setInterval(() => {
        void refreshExternalStatuses(false);
      }, 8000);
    }
    if (process.env.TFT_OVERLAY_SMOKE_TEST !== '1' && cfg.autoSyncMetaOnStartup) {
      const generatedTs = latestMeta?.generatedAt ? Date.parse(latestMeta.generatedAt) : 0;
      const isStale =
        !latestMeta ||
        Number.isNaN(generatedTs) ||
        Date.now() - generatedTs > META_AUTO_REFRESH_TTL_MS;
      if (isStale) {
        void refreshMetaInBackground();
      }
    }

    if (process.env.TFT_OVERLAY_SMOKE_TEST === '1' && mainWindow) {
      let rendererErrors = 0;
      mainWindow.webContents.on('console-message', (_e, level, message) => {
        if (level >= 2) {
          rendererErrors += 1;
          console.error('[RENDERER_ERROR]', message);
        }
      });
      mainWindow.webContents.once('did-finish-load', () => {
        setTimeout(() => {
          console.log(
            JSON.stringify({
              smoke: 'TFT_OVERLAY_SMOKE_OK',
              flavor: ACTIVE_FLAVOR.id,
              appName: ACTIVE_FLAVOR.displayNameKo,
              appVersion: getAppVersion(),
              rendererErrors,
              apiFree: true,
              usesAntigravityCli: ACTIVE_FLAVOR.usesAntigravityCli,
              antigravityInstalled: getAntigravityStatus().installed,
              hotkeysRegistered,
            })
          );
          isQuitting = true;
          tray?.destroy();
          subtitleWindow?.destroy();
          app.exit(rendererErrors > 0 ? 1 : 0);
        }, 800);
      });
    }
  });

  app.on('will-quit', () => {
    if (externalPollTimer) {
      clearInterval(externalPollTimer);
      externalPollTimer = null;
    }
    globalShortcut.unregisterAll();
    void antigravityBridge?.stop();
    tray?.destroy();
    if (subtitleWindow && !subtitleWindow.isDestroyed()) {
      subtitleWindow.destroy();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
