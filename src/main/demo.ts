/**
 * Dev-only capture harness, used to produce the screenshots and the demo
 * recording in docs/. It drives the real UI with real key events, so what
 * ends up in the README is the browser actually working, not a mockup.
 *
 *   QOU_DEMO=<out-dir> npx electron .
 *
 * Frames land in <out-dir>/frames and named stills in <out-dir> itself;
 * scripts/record.mjs turns the frames into an mp4 and a gif.
 */
import { BrowserWindow, app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'

const FPS = 8

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export async function runDemo(win: BrowserWindow, outDir: string): Promise<void> {
  const frameDir = path.join(outDir, 'frames')
  fs.mkdirSync(frameDir, { recursive: true })

  let frame = 0
  let recording = true
  const pending: Promise<unknown>[] = []

  const capture = async (file: string): Promise<void> => {
    const img = await win.webContents.capturePage()
    pending.push(fs.promises.writeFile(file, img.toPNG()))
  }

  const recorder = (async () => {
    while (recording) {
      const started = Date.now()
      try {
        await capture(path.join(frameDir, `f${String(frame++).padStart(5, '0')}.png`))
      } catch {
        /* window may be mid-resize */
      }
      await sleep(Math.max(0, 1000 / FPS - (Date.now() - started)))
    }
  })()

  /** Save a named still for the README. */
  const still = async (name: string): Promise<void> => {
    await sleep(500)
    await capture(path.join(outDir, `${name}.png`))
  }

  /** Run one of the renderer's commands (the same ones the menu and keys use). */
  const cmd = async (name: string, wait = 900): Promise<void> => {
    win.webContents.send('shortcut', name)
    await sleep(wait)
  }

  const type = async (text: string, perChar = 55): Promise<void> => {
    for (const ch of text) {
      win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
      await sleep(perChar)
    }
  }

  const press = async (keyCode: string, wait = 400): Promise<void> => {
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode })
    await sleep(wait)
  }

  /** Click the first element whose trimmed text matches, by label not position. */
  const click = async (text: string, wait = 900): Promise<void> => {
    await win.webContents.executeJavaScript(
      `(() => { const t = ${JSON.stringify(text)};
        const el = [...document.querySelectorAll('button, a, .side-item')]
          .find((n) => n.textContent.trim() === t);
        if (el) el.click();
      })()`
    )
    await sleep(wait)
  }

  const go = async (url: string, settle = 3200): Promise<void> => {
    await cmd('focus-omnibox', 500)
    await type(url)
    await sleep(700) // let the suggestion list settle
    await press('Return', settle)
  }

  try {
    await sleep(2500)
    await still('newtab')

    // 1. Omnibox: type, see suggestions, open a real page.
    await cmd('focus-omnibox', 500)
    await type('wikipedia.org')
    await sleep(900)
    await still('omnibox')
    await press('Return', 4200)
    await still('page')

    // 2. Find in page.
    await cmd('find', 700)
    await type('encyclopedia')
    await sleep(1200)
    await still('find')
    await press('Escape', 600)

    // 3. A second tab, so the tab strip has something to show.
    await cmd('new-tab', 700)
    await go('github.com', 4200)

    // 4. Command palette.
    await cmd('palette', 700)
    await type('split')
    await sleep(700)
    await still('palette')
    await press('Escape', 500)

    // 5. Split view across the two tabs.
    await cmd('split-view', 3000)
    await still('split')
    await cmd('split-view', 1200)

    // 6. Vertical tabs.
    await cmd('toggle-vertical-tabs', 1500)
    await still('vertical-tabs')
    await cmd('toggle-vertical-tabs', 1000)

    // 7. History and downloads.
    await cmd('history', 1600)
    await still('history')
    await cmd('downloads', 1600)
    await still('downloads')

    // 8. Settings, then the About panel, then the light theme.
    await cmd('settings', 1800)
    await still('settings')
    await click('About Q-metiooma Browser', 1400)
    await still('about')
    await click('Appearance', 1200)
    await cmd('toggle-theme', 1800)
    await still('settings-light')

    // 9. Back to a fresh tab in the light theme.
    await cmd('new-tab', 1800)
    await still('newtab-light')
    await cmd('toggle-theme', 1200)
  } catch (err) {
    console.error('[demo] failed:', err)
  }

  recording = false
  await recorder
  await Promise.all(pending)
  console.log(`[demo] wrote ${frame} frames to ${frameDir}`)
  app.quit()
}

/**
 * Dev-only measurement pass, used for the numbers quoted in the README.
 *
 *   QOU_METRICS=1 npx electron .
 *
 * Reports cold-start time, then resident memory with every tab awake and
 * again after the memory saver puts the background ones to sleep.
 */
export async function runMetrics(win: BrowserWindow, startedAt: number, shownAt: number): Promise<void> {
  const sleepMs = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

  /** Resident set across the browser process and every renderer it owns. */
  const rssMb = (): number =>
    Math.round(app.getAppMetrics().reduce((n, m) => n + (m.memory?.workingSetSize ?? 0), 0) / 1024)

  const procs = (): number => app.getAppMetrics().length

  const open = async (url: string): Promise<void> => {
    win.webContents.send('shortcut', 'new-tab')
    await sleepMs(600)
    win.webContents.send('shortcut', 'focus-omnibox')
    await sleepMs(400)
    for (const ch of url) {
      win.webContents.sendInputEvent({ type: 'char', keyCode: ch })
      await sleepMs(25)
    }
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Return' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Return' })
    await sleepMs(4500)
  }

  const visibleMs = shownAt ? shownAt - startedAt : 0
  const loadedMs = Date.now() - startedAt
  await sleepMs(3000)
  const idle = { rssMb: rssMb(), procs: procs() }

  const sites = ['wikipedia.org', 'github.com', 'bbc.com', 'stackoverflow.com', 'nodejs.org']
  for (const s of sites) await open(s)
  await sleepMs(6000)
  const awake = { rssMb: rssMb(), procs: procs() }

  win.webContents.send('shortcut', 'sleep-tabs')
  await sleepMs(8000)
  const asleep = { rssMb: rssMb(), procs: procs() }

  console.log('QOU_METRICS ' + JSON.stringify({ visibleMs, loadedMs, idle, awake, asleep, tabs: sites.length + 1 }))
  app.quit()
}
