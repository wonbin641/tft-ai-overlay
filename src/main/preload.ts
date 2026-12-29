import { contextBridge, ipcRenderer } from 'electron';
import {
  AppConfig,
  CoachingEntry,
  HotkeyActionKey,
  HotkeyUpdateResult,
  LatestMetaSnapshot,
  OutputMode,
  OverlayStateSnapshot,
  OverlayStatusEvent,
} from '../shared/types';

export interface TftOverlayApi {
  getState: () => Promise<OverlayStateSnapshot>;
  updateConfig: (partial: Partial<AppConfig>) => Promise<OverlayStateSnapshot>;
  setHotkey: (action: HotkeyActionKey, accelerator: string) => Promise<HotkeyUpdateResult>;
  resetHotkeys: () => Promise<HotkeyUpdateResult>;
  setOutputMode: (mode: OutputMode) => Promise<OverlayStateSnapshot>;
  showEntryAsOverlayText: (entry: CoachingEntry) => Promise<void>;
  previewOverlayText: () => Promise<void>;
  hideOverlayText: () => Promise<void>;
  triggerCapture: () => Promise<void>;
  resetMatchContext: () => Promise<OverlayStateSnapshot>;
  toggleClickThrough: () => Promise<boolean>;
  setCompact: (compact: boolean) => Promise<boolean>;
  hideOverlay: () => Promise<void>;
  quitApp: () => Promise<void>;
  getMetaSnapshot: () => Promise<LatestMetaSnapshot | null>;
  syncLatestMeta: () => Promise<{ ok: boolean; snapshot: LatestMetaSnapshot | null; error?: string }>;
  openCaptureFolder: () => Promise<string>;
  refreshExternalStatus: () => Promise<OverlayStateSnapshot>;
  refreshAntigravityStatus: () => Promise<OverlayStateSnapshot>;
  installAgyCli: () => Promise<{ ok: boolean; message: string; snapshot: OverlayStateSnapshot }>;
  setAgyModel: (modelId: string) => Promise<OverlayStateSnapshot>;
  launchProgramB: () => Promise<{ ok: boolean; message: string }>;
  copyTextToClipboard: (text: string) => Promise<void>;
  onStatus: (cb: (event: OverlayStatusEvent) => void) => () => void;
  onCoachingResult: (cb: (entry: CoachingEntry) => void) => () => void;
  onStateChanged: (cb: (snapshot: OverlayStateSnapshot) => void) => () => void;
  onMetaUpdated: (cb: (meta: LatestMetaSnapshot | null) => void) => () => void;
  onStopSpeech: (cb: () => void) => () => void;
}

const api: TftOverlayApi = {
  getState: () => ipcRenderer.invoke('overlay:get-state'),
  updateConfig: (partial) => ipcRenderer.invoke('overlay:update-config', partial),
  setHotkey: (action, accelerator) =>
    ipcRenderer.invoke('overlay:set-hotkey', { action, accelerator }),
  resetHotkeys: () => ipcRenderer.invoke('overlay:reset-hotkeys'),
  setOutputMode: (mode) => ipcRenderer.invoke('overlay:set-output-mode', mode),
  showEntryAsOverlayText: (entry) => ipcRenderer.invoke('overlay:show-subtitle-entry', entry),
  previewOverlayText: () => ipcRenderer.invoke('overlay:preview-subtitle'),
  hideOverlayText: () => ipcRenderer.invoke('overlay:hide-subtitle'),
  triggerCapture: () => ipcRenderer.invoke('overlay:trigger-capture'),
  resetMatchContext: () => ipcRenderer.invoke('overlay:reset-match'),
  toggleClickThrough: () => ipcRenderer.invoke('overlay:toggle-click-through'),
  setCompact: (compact) => ipcRenderer.invoke('overlay:set-compact', compact),
  hideOverlay: () => ipcRenderer.invoke('overlay:hide'),
  quitApp: () => ipcRenderer.invoke('overlay:quit'),
  getMetaSnapshot: () => ipcRenderer.invoke('overlay:get-meta'),
  syncLatestMeta: () => ipcRenderer.invoke('overlay:sync-meta'),
  openCaptureFolder: () => ipcRenderer.invoke('overlay:open-capture-folder'),
  refreshExternalStatus: () => ipcRenderer.invoke('overlay:refresh-external-status'),
  refreshAntigravityStatus: () => ipcRenderer.invoke('overlay:refresh-antigravity'),
  installAgyCli: () => ipcRenderer.invoke('overlay:install-agy'),
  setAgyModel: (modelId) => ipcRenderer.invoke('overlay:set-agy-model', modelId),
  launchProgramB: () => ipcRenderer.invoke('overlay:launch-program-b'),
  copyTextToClipboard: (text) => ipcRenderer.invoke('overlay:copy-text', text),
  onStatus: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, event: OverlayStatusEvent) => cb(event);
    ipcRenderer.on('overlay:status', listener);
    return () => ipcRenderer.removeListener('overlay:status', listener);
  },
  onCoachingResult: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, entry: CoachingEntry) => cb(entry);
    ipcRenderer.on('overlay:coaching-result', listener);
    return () => ipcRenderer.removeListener('overlay:coaching-result', listener);
  },
  onStateChanged: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, snapshot: OverlayStateSnapshot) => cb(snapshot);
    ipcRenderer.on('overlay:state-changed', listener);
    return () => ipcRenderer.removeListener('overlay:state-changed', listener);
  },
  onMetaUpdated: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, meta: LatestMetaSnapshot | null) => cb(meta);
    ipcRenderer.on('overlay:meta-updated', listener);
    return () => ipcRenderer.removeListener('overlay:meta-updated', listener);
  },
  onStopSpeech: (cb) => {
    const listener = () => cb();
    ipcRenderer.on('overlay:stop-speech', listener);
    return () => ipcRenderer.removeListener('overlay:stop-speech', listener);
  },
};

contextBridge.exposeInMainWorld('tftOverlay', api);
