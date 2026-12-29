import type { FlavorProfile } from './flavor';

export type CoachPersona = 'challenger' | 'spicy' | 'pro';

export type VisionPipelineModel = 'orca' | 'aliska' | 'trash' | 'gemini_direct';

export type OutputMode = 'voice' | 'overlay_text' | 'both';

export type OverlayTextPosition = 'top' | 'bottom';

export type OverlayTextFontSize = 'normal' | 'large' | 'xlarge';

export type CaptureMode = 'auto' | 'primary' | 'cursor';

export type UrgencyLevel = 'high' | 'medium' | 'low';

export type HotkeyActionKey =
  | 'hotkeyCapture'
  | 'hotkeyToggleOutputMode'
  | 'hotkeyToggleClickThrough'
  | 'hotkeyToggleVisibility'
  | 'hotkeyStopSpeech';

export interface OverlayBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AppConfig {
  visionModel: VisionPipelineModel;
  agyModel: string;
  agyPath: string;
  programBUrl: string;
  aliskaEndpoint: string;
  aliskaModel: string;
  autoSaveTxt: boolean;
  geminiNewChatOnReset: boolean;
  persona: CoachPersona;
  outputMode: OutputMode;
  overlayTextPosition: OverlayTextPosition;
  overlayTextFontSize: OverlayTextFontSize;
  overlayTextDurationSec: number; // 0 = 다음 캡처 전까지 유지, 8~30초 자동 숨김
  ttsVolume: number; // 0.0 ~ 1.0
  ttsSpeed: number; // 0.75 ~ 1.5
  overlayOpacity: number; // 0.35 ~ 1.0
  captureMode: CaptureMode;
  autoSaveCaptures: boolean;
  captureSaveDir: string;
  rememberMatchContext: boolean;
  excludeOverlayFromCapture: boolean;
  autoInjectLatestMeta: boolean;
  autoSyncMetaOnStartup: boolean;
  customNote: string;
  hotkeyCapture: string; // 기본값: 'F10' (원하는 키로 변경 가능)
  hotkeyToggleOutputMode: string; // 기본값: 'F7' (음성 ↔ 오버레이 텍스트 전환)
  hotkeyToggleClickThrough: string; // 기본값: 'F9'
  hotkeyToggleVisibility: string; // 기본값: 'F8'
  hotkeyStopSpeech: string; // 기본값: 'F11'
  bounds?: OverlayBounds;
}

export interface CoachingAdvice {
  stageSummary: string;
  headline: string;
  urgency: UrgencyLevel;
  actionItems: string[];
  spokenScript: string;
}

export interface AudioPayload {
  engine: 'system' | 'none';
}

export interface CoachingEntry {
  id: string;
  timestamp: string;
  captureSourceName: string;
  captureWidth?: number;
  captureHeight?: number;
  savedCapturePath?: string;
  extractedTxt?: string;
  savedTxtPath?: string;
  visionModelUsed?: VisionPipelineModel;
  thumbnailDataUrl: string;
  advice: CoachingAdvice;
  audio: AudioPayload;
  outputModeUsed: OutputMode;
  elapsedMs: number;
  turnCount: number;
  engineLabel: string;
}

export interface SubtitlePayload {
  visible: boolean;
  urgency: UrgencyLevel;
  stageSummary: string;
  headline: string;
  spokenScript: string;
  actionItems: string[];
  fontSize: OverlayTextFontSize;
  durationSec: number;
  captureHotkey: string;
  outputMode: OutputMode;
}

export type OverlayStatusPhase =
  | 'idle'
  | 'capturing'
  | 'analyzing'
  | 'speaking'
  | 'error';

export interface OverlayStatusEvent {
  phase: OverlayStatusPhase;
  message: string;
  detail?: string;
}

export interface PatchAnchorInfo {
  setNumber: number;
  setName: string;
  basePatch: string;
  basePatchDate: string;
  effectivePatch: string;
  effectivePatchDate: string;
  midPatchNotes: string[];
  patchHighlights: {
    traits: string[];
    champions: string[];
    itemsAndAugments: string[];
    systemChanges: string[];
  };
  sourceUrl: string;
}

export interface SourceFreshnessAudit {
  sourceId: 'metatft' | 'opgg' | 'lolchess' | 'tacticstools' | 'tftacademy';
  sourceName: string;
  url: string;
  status: 'ok' | 'partial' | 'skipped' | 'error';
  detectedPatch: string | null;
  dataWindowLabel: string;
  strictlyPostPatch: boolean;
  totalFetched: number;
  keptAfterFilter: number;
  excludedStale: number;
  excludedSamples: string[];
  sampleGames?: number;
  errorMessage?: string;
}

export interface CarryBuildInfo {
  champion: string;
  items: string[];
  star?: number;
  role?: string;
}

export interface MetaCompEntry {
  id: string;
  name: string;
  tier: 'S' | 'A' | 'B' | 'C';
  sources: string[];
  sourceCount: number;
  avgPlacement: number | null;
  top4Rate: number | null;
  winRate: number | null;
  sampleGames: number;
  playstyle: string;
  units: string[];
  traits: string[];
  coreBuilds: CarryBuildInfo[];
  augments: string[];
  latestUpdatedAt?: string;
  postPatchVerified: boolean;
}

export interface MetaStatItem {
  name: string;
  apiName: string;
  cost?: number;
  avgPlacement: number;
  top4Rate: number;
  winRate: number;
  games: number;
}

export interface SetLookupDictionary {
  setNumber: number;
  updatedAt: string;
  champions: Array<{ name: string; cost: number; traits: string[] }>;
  traits: string[];
  items: string[];
  augments: string[];
}

export interface Set19CollabGroup {
  id: number;
  champions: string[];
}

export interface Set19GalaxyRule {
  id: string;
  nameKo: string;
  nameEn: string;
  aliases: string[];
  favoredStyles: string[];
  slightStyles: string[];
  favoredUnits: string[];
  favoredEmblems: boolean;
  unplayableHeroAugment: string | null;
  koAdvice: string;
}

export interface Set19ArtifactHolder {
  champion: string;
  priority: string;
  pairItems: string[];
}

export interface Set19ArtifactGuide {
  id: string;
  nameKo: string;
  tier: string;
  krAvgPlacement: number | null;
  krTop4Rate: number | null;
  krGames: number;
  holders: Set19ArtifactHolder[];
}

export interface Set19KrUnitStat {
  apiName: string;
  nameKo: string;
  avgPlacement: number;
  top4Rate: number;
  winRate: number;
  games: number;
  avg3Star: number | null;
}

export interface Set19KrItemStat {
  apiName: string;
  nameKo: string;
  avgPlacement: number;
  top4Rate: number;
  winRate: number;
  games: number;
  topHolders: string[];
}

export interface Set19SimCarryBuild {
  compSlug: string;
  dps20Tank: number;
  bestItemsTank: string[];
  bestItemsBackline: string[];
}

export interface Set19IntelPack {
  generatedAt: string;
  setNumber: number;
  effectivePatch: string;
  ddragonVersion: string;
  sources: Record<string, string>;
  collabSona: string;
  collabGroups: Set19CollabGroup[];
  galaxies: Set19GalaxyRule[];
  artifacts: Set19ArtifactGuide[];
  krChallenger: {
    games: number;
    boards: number;
    units: Record<string, Set19KrUnitStat>;
    emblems: Set19KrItemStat[];
    items: Set19KrItemStat[];
  };
  simBestItems: Record<string, Set19SimCarryBuild>;
}

export interface LatestMetaSnapshot {
  generatedAt: string;
  anchor: PatchAnchorInfo;
  sources: SourceFreshnessAudit[];
  consensusComps: MetaCompEntry[];
  topUnits: MetaStatItem[];
  topItems: MetaStatItem[];
  topTraits: MetaStatItem[];
  coachPromptContext: string;
}

export interface HotkeyUpdateResult {
  ok: boolean;
  message: string;
  snapshot: OverlayStateSnapshot;
}

export interface AntigravityBridgeStatus {
  installed: boolean;
  loggedIn: boolean;
  sessionReady: boolean;
  warmingUp: boolean;
  accountEmail: string;
  cliVersion: string;
  executablePath: string;
  selectedModel: string;
  availableModels: Array<{ id: string; label: string }>;
  error?: string;
}

export interface ProgramBBridgeStatus {
  connected: boolean;
  url: string;
  appVersion: string;
  rendererReady: boolean;
  error?: string;
}

export interface AliskaStatus {
  connected: boolean;
  endpoint: string;
  availableModels: string[];
  selectedModel: string;
  error?: string;
}

export interface OverlayStateSnapshot {
  appVersion: string;
  flavor: FlavorProfile;
  config: AppConfig;
  effectiveOpacity: number;
  clickThrough: boolean;
  compact: boolean;
  visible: boolean;
  subtitleVisible: boolean;
  turnCount: number;
  hotkeysRegistered: {
    capture: boolean;
    toggleOutputMode: boolean;
    clickThrough: boolean;
    visibility: boolean;
    stopSpeech: boolean;
  };
  antigravityStatus: AntigravityBridgeStatus;
  programBStatus: ProgramBBridgeStatus;
  aliskaStatus: AliskaStatus;
  captureSaveDir: string;
  history: CoachingEntry[];
  metaSummary: {
    loaded: boolean;
    syncing: boolean;
    effectivePatch: string;
    effectivePatchDate: string;
    generatedAt: string;
    activeSources: number;
    totalSources: number;
    compCount: number;
    excludedStaleCount: number;
    error?: string;
  };
}
