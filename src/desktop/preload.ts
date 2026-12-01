import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('gitNextDesktop', {
  isElectron: true,
  platform: process.platform,
  pickLocalFolder: (): Promise<string | null> => ipcRenderer.invoke('gitnext:pickLocalFolder'),
  pickLocalFile: (filters?: { name: string; extensions: string[] }[]): Promise<string | null> =>
    ipcRenderer.invoke('gitnext:pickLocalFile', filters),
  setNativeTheme: (theme: 'system' | 'dark' | 'light'): Promise<void> =>
    ipcRenderer.invoke('gitnext:setNativeTheme', theme),
  setLiquidGlass: (pref: 'auto' | 'on' | 'off'): Promise<void> =>
    ipcRenderer.invoke('gitnext:setLiquidGlass', pref),
  setAppIcon: (opts: { style: string; iconTheme: 'auto' | 'dark' | 'light'; uiTheme?: 'system' | 'dark' | 'light'; persist?: boolean }): Promise<void> =>
    ipcRenderer.invoke('gitnext:setAppIcon', opts),
  closeOrHideWindow: (): Promise<void> => ipcRenderer.invoke('gitnext:closeOrHideWindow'),
  onMenuAction: (callback: (action: string) => void) => {
    ipcRenderer.on('gitnext:menuAction', (_event, action: string) => callback(action));
  },
  onFullscreenChanged: (callback: (isFullScreen: boolean) => void) => {
    ipcRenderer.on('gitnext:fullscreenChanged', (_event, isFullScreen: boolean) => callback(isFullScreen));
  },
  onMainError: (callback: (message: string) => void) => {
    ipcRenderer.on('gitnext:mainError', (_event, message: string) => callback(message));
  },
  /** The local path of a file dropped onto the window (for drag & drop uploads). */
  getPathForFile: (file: File): string => {
    try {
      return webUtils.getPathForFile(file);
    } catch (_) {
      return '';
    }
  }
});
