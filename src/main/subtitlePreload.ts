import { contextBridge, ipcRenderer } from 'electron';
import { SubtitlePayload } from '../shared/types';

contextBridge.exposeInMainWorld('tftSubtitle', {
  onUpdate: (cb: (payload: SubtitlePayload) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, payload: SubtitlePayload) => cb(payload);
    ipcRenderer.on('subtitle:update', listener);
    return () => ipcRenderer.removeListener('subtitle:update', listener);
  },
});
