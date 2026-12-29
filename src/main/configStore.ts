import * as fs from 'node:fs';
import * as path from 'node:path';
import { AppConfig } from '../shared/types';

export const DEFAULT_CONFIG: AppConfig = {
  visionModel: 'orca',
  agyModel: 'gemini-helium-low',
  agyPath: '',
  programBUrl: 'http://127.0.0.1:51790',
  aliskaEndpoint: 'http://127.0.0.1:11434',
  aliskaModel: 'qwen2.5vl:7b',
  autoSaveTxt: true,
  geminiNewChatOnReset: true,
  persona: 'spicy',
  outputMode: 'voice',
  overlayTextPosition: 'top',
  overlayTextFontSize: 'large',
  overlayTextDurationSec: 15,
  ttsVolume: 0.9,
  ttsSpeed: 1.1,
  overlayOpacity: 0.92,
  captureMode: 'auto',
  autoSaveCaptures: true,
  captureSaveDir: '',
  rememberMatchContext: true,
  excludeOverlayFromCapture: false,
  autoInjectLatestMeta: true,
  autoSyncMetaOnStartup: true,
  customNote: '',
  hotkeyCapture: 'F10',
  hotkeyToggleOutputMode: 'F7',
  hotkeyToggleClickThrough: 'F9',
  hotkeyToggleVisibility: 'F8',
  hotkeyStopSpeech: 'F11',
};

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return fallback;
  }
  return Math.min(max, Math.max(min, value));
}

export function normalizeAccelerator(raw: unknown, fallback: string): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 48) return fallback;
  // Electron Accelerator 허용 문자만 유지
  if (!/^[A-Za-z0-9+`\-=[\]\\;',./ ]+$/.test(trimmed)) return fallback;
  return trimmed;
}

export function sanitizeConfig(raw: Partial<AppConfig> | null | undefined): AppConfig {
  const input = raw ?? {};

  const validVisionModels = new Set(['orca', 'aliska', 'trash', 'gemini_direct']);
  const validPersonas = new Set(['challenger', 'spicy', 'pro']);
  const validOutputModes = new Set(['voice', 'overlay_text', 'both']);
  const validPositions = new Set(['top', 'bottom']);
  const validFontSizes = new Set(['normal', 'large', 'xlarge']);
  const validCaptureModes = new Set(['auto', 'primary', 'cursor']);

  const config: AppConfig = {
    visionModel:
      typeof input.visionModel === 'string' && validVisionModels.has(input.visionModel)
        ? (input.visionModel as AppConfig['visionModel'])
        : DEFAULT_CONFIG.visionModel,
    agyModel:
      typeof input.agyModel === 'string' && input.agyModel.trim()
        ? input.agyModel.trim().slice(0, 80)
        : DEFAULT_CONFIG.agyModel,
    agyPath:
      typeof input.agyPath === 'string' ? input.agyPath.trim().slice(0, 300) : '',
    programBUrl:
      typeof input.programBUrl === 'string' && input.programBUrl.trim()
        ? input.programBUrl.trim().slice(0, 200)
        : DEFAULT_CONFIG.programBUrl,
    aliskaEndpoint:
      typeof input.aliskaEndpoint === 'string' && input.aliskaEndpoint.trim()
        ? input.aliskaEndpoint.trim().slice(0, 200)
        : DEFAULT_CONFIG.aliskaEndpoint,
    aliskaModel:
      typeof input.aliskaModel === 'string' && input.aliskaModel.trim()
        ? input.aliskaModel.trim().slice(0, 120)
        : DEFAULT_CONFIG.aliskaModel,
    autoSaveTxt:
      typeof input.autoSaveTxt === 'boolean' ? input.autoSaveTxt : DEFAULT_CONFIG.autoSaveTxt,
    geminiNewChatOnReset:
      typeof input.geminiNewChatOnReset === 'boolean'
        ? input.geminiNewChatOnReset
        : DEFAULT_CONFIG.geminiNewChatOnReset,
    persona:
      typeof input.persona === 'string' && validPersonas.has(input.persona)
        ? (input.persona as AppConfig['persona'])
        : DEFAULT_CONFIG.persona,
    outputMode:
      typeof input.outputMode === 'string' && validOutputModes.has(input.outputMode)
        ? (input.outputMode as AppConfig['outputMode'])
        : DEFAULT_CONFIG.outputMode,
    overlayTextPosition:
      typeof input.overlayTextPosition === 'string' && validPositions.has(input.overlayTextPosition)
        ? (input.overlayTextPosition as AppConfig['overlayTextPosition'])
        : DEFAULT_CONFIG.overlayTextPosition,
    overlayTextFontSize:
      typeof input.overlayTextFontSize === 'string' && validFontSizes.has(input.overlayTextFontSize)
        ? (input.overlayTextFontSize as AppConfig['overlayTextFontSize'])
        : DEFAULT_CONFIG.overlayTextFontSize,
    overlayTextDurationSec: clamp(
      Number(input.overlayTextDurationSec),
      0,
      60,
      DEFAULT_CONFIG.overlayTextDurationSec
    ),
    ttsVolume: clamp(Number(input.ttsVolume), 0, 1, DEFAULT_CONFIG.ttsVolume),
    ttsSpeed: clamp(Number(input.ttsSpeed), 0.75, 1.5, DEFAULT_CONFIG.ttsSpeed),
    overlayOpacity: clamp(Number(input.overlayOpacity), 0.35, 1, DEFAULT_CONFIG.overlayOpacity),
    captureMode:
      typeof input.captureMode === 'string' && validCaptureModes.has(input.captureMode)
        ? (input.captureMode as AppConfig['captureMode'])
        : DEFAULT_CONFIG.captureMode,
    autoSaveCaptures:
      typeof input.autoSaveCaptures === 'boolean'
        ? input.autoSaveCaptures
        : DEFAULT_CONFIG.autoSaveCaptures,
    captureSaveDir:
      typeof input.captureSaveDir === 'string' ? input.captureSaveDir.trim().slice(0, 300) : '',
    rememberMatchContext:
      typeof input.rememberMatchContext === 'boolean'
        ? input.rememberMatchContext
        : DEFAULT_CONFIG.rememberMatchContext,
    excludeOverlayFromCapture:
      typeof input.excludeOverlayFromCapture === 'boolean'
        ? input.excludeOverlayFromCapture
        : DEFAULT_CONFIG.excludeOverlayFromCapture,
    autoInjectLatestMeta:
      typeof input.autoInjectLatestMeta === 'boolean'
        ? input.autoInjectLatestMeta
        : DEFAULT_CONFIG.autoInjectLatestMeta,
    autoSyncMetaOnStartup:
      typeof input.autoSyncMetaOnStartup === 'boolean'
        ? input.autoSyncMetaOnStartup
        : DEFAULT_CONFIG.autoSyncMetaOnStartup,
    customNote: typeof input.customNote === 'string' ? input.customNote.slice(0, 300) : '',
    hotkeyCapture: normalizeAccelerator(input.hotkeyCapture, DEFAULT_CONFIG.hotkeyCapture),
    hotkeyToggleOutputMode: normalizeAccelerator(
      input.hotkeyToggleOutputMode,
      DEFAULT_CONFIG.hotkeyToggleOutputMode
    ),
    hotkeyToggleClickThrough: normalizeAccelerator(
      input.hotkeyToggleClickThrough,
      DEFAULT_CONFIG.hotkeyToggleClickThrough
    ),
    hotkeyToggleVisibility: normalizeAccelerator(
      input.hotkeyToggleVisibility,
      DEFAULT_CONFIG.hotkeyToggleVisibility
    ),
    hotkeyStopSpeech: normalizeAccelerator(
      input.hotkeyStopSpeech,
      DEFAULT_CONFIG.hotkeyStopSpeech
    ),
  };

  if (
    input.bounds &&
    typeof input.bounds.x === 'number' &&
    typeof input.bounds.y === 'number' &&
    typeof input.bounds.width === 'number' &&
    typeof input.bounds.height === 'number'
  ) {
    config.bounds = {
      x: Math.round(input.bounds.x),
      y: Math.round(input.bounds.y),
      width: Math.max(300, Math.round(input.bounds.width)),
      height: Math.max(120, Math.round(input.bounds.height)),
    };
  }

  return config;
}

export class ConfigStore {
  private readonly filePath: string;
  private cached: AppConfig;

  constructor(storageDir: string) {
    this.filePath = path.join(storageDir, 'config.json');
    this.cached = this.loadFromDisk();
  }

  private loadFromDisk(): AppConfig {
    try {
      if (fs.existsSync(this.filePath)) {
        const rawText = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(rawText) as Partial<AppConfig>;
        return sanitizeConfig(parsed);
      }
    } catch {
      // 손상 시 기본 설정으로 복구
    }
    return sanitizeConfig(DEFAULT_CONFIG);
  }

  get(): AppConfig {
    return { ...this.cached };
  }

  update(partial: Partial<AppConfig>): AppConfig {
    const merged: Partial<AppConfig> = {
      ...this.cached,
      ...partial,
    };
    this.cached = sanitizeConfig(merged);
    this.saveToDisk();
    return this.get();
  }

  private saveToDisk(): void {
    const dir = path.dirname(this.filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(this.filePath, JSON.stringify(this.cached, null, 2), 'utf-8');
  }
}
