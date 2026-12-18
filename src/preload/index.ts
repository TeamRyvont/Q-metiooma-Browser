import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'

const invokeChannels = new Set([
  'app:init', 'settings:set', 'bookmarks:toggle', 'bookmarks:update',
  'history:add', 'history:update', 'history:list', 'history:top', 'history:remove', 'history:clear',
  'data:clear', 'session:save', 'suggest', 'window:new', 'window:action', 'downloads:action',
  'tab:screenshot', 'tab:devtools', 'tab:print', 'tab:save', 'tab:pdf',
  'shell:open', 'shell:show', 'app:set-default', 'app:is-default', 'app:show-menu',
  'shields:set', 'site:permissions', 'site:set-permission', 'site:clear-data', 'import:sources', 'import:run',
  'tor:status', 'tor:start', 'tor:stop', 'tor:restart', 'tor:logs', 'tor:circuits', 'tor:check', 'tor:new-identity', 'tor:validate-bridges',
  'guard:list', 'guard:revoke', 'guard:revoke-temporary', 'network:tab', 'dashboard:data', 'ghost:destroy', 'panic:run', 'https-only:allow', 'doh:validate', 'data:export'
])

const eventChannels = new Set([
  'shortcut', 'open-tab', 'downloads:update', 'downloads:started', 'adblock:blocked',
  'settings:changed', 'bookmarks:changed', 'window:fullscreen', 'window:maximized', 'window:focus',
  'shields:changed', 'shields:popup-blocked', 'tor:status', 'tor:new-identity', 'tor:onion-blocked', 'guard:changed', 'panic:ghost', 'panic:done', 'panic:muted', 'https-only:failed'
])

const api = {
  invoke: (channel: string, ...args: unknown[]): Promise<any> => {
    if (!invokeChannels.has(channel)) return Promise.reject(new Error(`Blocked channel ${channel}`))
    return ipcRenderer.invoke(channel, ...args)
  },
  on: (channel: string, cb: (...args: any[]) => void): (() => void) => {
    if (!eventChannels.has(channel)) return () => {}
    const listener = (_e: IpcRendererEvent, ...args: unknown[]): void => cb(...args)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  }
}

contextBridge.exposeInMainWorld('qou', api)
export type QouApi = typeof api
