import { app, BrowserWindow, DownloadItem, Session, shell } from 'electron'
import { join, parse } from 'path'
import fs from 'fs'
import { stores } from './store'

export interface DownloadInfo {
  id: number
  filename: string
  url: string
  path: string
  state: 'progressing' | 'completed' | 'cancelled' | 'interrupted'
  paused: boolean
  received: number
  total: number
  speed: number
  started: number
}

const items = new Map<number, DownloadItem>()
const infos: DownloadInfo[] = []
let nextId = 1
let lastBroadcast = 0
let pending: NodeJS.Timeout | null = null

function uniquePath(dir: string, name: string): string {
  const { name: base, ext } = parse(name)
  let candidate = join(dir, name)
  let i = 1
  while (fs.existsSync(candidate)) candidate = join(dir, `${base} (${i++})${ext}`)
  return candidate
}

function broadcast(force = false): void {
  const now = Date.now()
  const send = (): void => {
    lastBroadcast = Date.now()
    pending = null
    const active = infos.filter((d) => d.state === 'progressing' && d.total > 0)
    const progress = active.length
      ? active.reduce((a, d) => a + d.received, 0) / active.reduce((a, d) => a + d.total, 0)
      : -1
    for (const win of BrowserWindow.getAllWindows()) {
      if (win.isDestroyed()) continue
      win.setProgressBar(progress)
      win.webContents.send('downloads:update', infos)
    }
  }
  if (force || now - lastBroadcast > 250) send()
  else if (!pending) pending = setTimeout(send, 250)
}

export function setupDownloads(ses: Session): void {
  ses.on('will-download', (_e, item) => {
    const id = nextId++
    items.set(id, item)
    if (!stores.settings.data.askDownloadLocation) {
      item.setSavePath(uniquePath(app.getPath('downloads'), item.getFilename()))
    }
    const info: DownloadInfo = {
      id,
      filename: item.getFilename(),
      url: item.getURL(),
      path: item.getSavePath(),
      state: 'progressing',
      paused: false,
      received: 0,
      total: item.getTotalBytes(),
      speed: 0,
      started: Date.now()
    }
    infos.unshift(info)
    let lastBytes = 0
    let lastTime = Date.now()

    item.on('updated', (_ev, state) => {
      const now = Date.now()
      const bytes = item.getReceivedBytes()
      if (now - lastTime >= 500) {
        info.speed = ((bytes - lastBytes) * 1000) / (now - lastTime)
        lastBytes = bytes
        lastTime = now
      }
      info.received = bytes
      info.total = item.getTotalBytes()
      info.path = item.getSavePath()
      info.filename = parse(info.path || item.getFilename()).base || item.getFilename()
      info.paused = item.isPaused()
      info.state = state === 'interrupted' ? 'interrupted' : 'progressing'
      broadcast()
    })
    item.once('done', (_ev, state) => {
      info.state = state
      info.received = item.getReceivedBytes()
      info.path = item.getSavePath()
      info.speed = 0
      items.delete(id)
      if (state === 'completed' && process.platform === 'darwin') app.dock?.downloadFinished(info.path)
      broadcast(true)
    })
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('downloads:started', info)
    broadcast(true)
  })
}

export function listDownloads(): DownloadInfo[] {
  return infos
}

export function downloadAction(id: number, action: string): void {
  const info = infos.find((d) => d.id === id)
  const item = items.get(id)
  switch (action) {
    case 'open':
      if (info) shell.openPath(info.path)
      break
    case 'show':
      if (info) shell.showItemInFolder(info.path)
      break
    case 'pause':
      item?.pause()
      break
    case 'resume':
      if (item?.canResume()) item.resume()
      break
    case 'cancel':
      item?.cancel()
      break
    case 'remove': {
      const i = infos.findIndex((d) => d.id === id)
      if (i >= 0 && infos[i].state !== 'progressing') infos.splice(i, 1)
      break
    }
    case 'clear':
      for (let i = infos.length - 1; i >= 0; i--) if (infos[i].state !== 'progressing') infos.splice(i, 1)
      break
  }
  broadcast(true)
}
