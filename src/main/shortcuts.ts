import type { Input } from 'electron'

const isMac = process.platform === 'darwin'

/**
 * Maps a keyboard input to a browser command. Runs for the UI and for every
 * web page, so shortcuts work even while a page has focus.
 */
export function matchShortcut(input: Input): string | null {
  if (input.type !== 'keyDown') return null
  const mod = isMac ? input.meta : input.control
  const shift = input.shift
  const alt = input.alt
  const key = input.key.length === 1 ? input.key.toLowerCase() : input.key
  const code = input.code

  if (mod && !alt) {
    if (shift) {
      switch (key) {
        case 't': return 'reopen-tab'
        case 'n': return 'new-incognito'
        case 'Tab': return 'prev-tab'
        case 'r': return 'hard-reload'
        case 'b': return 'toggle-bookmarks-bar'
        case 's': return 'screenshot'
        case 'i': return isMac ? null : 'devtools'
        case 'j': return 'devtools'
        case 'Delete': return 'clear-data'
        case 'o': return 'bookmarks'
        case 'a': return 'tab-search'
      }
      if (code === 'Equal') return 'zoom-in'
    }
    switch (key) {
      case 't': return 'new-tab'
      case 'n': return 'new-window'
      case 'w':
      case 'F4': return 'close-tab'
      case 'Tab': return 'next-tab'
      case 'PageDown': return 'next-tab'
      case 'PageUp': return 'prev-tab'
      case 'l': return 'focus-omnibox'
      case 'e': return 'focus-search'
      case 'r': return 'reload'
      case 'F5': return 'hard-reload'
      case 'f': return 'find'
      case 'g': return shift ? 'find-prev' : 'find-next'
      case 'd': return 'bookmark'
      case 'h': return isMac ? null : 'history'
      case 'y': return isMac ? 'history' : null
      case 'j': return 'downloads'
      case 'k': return 'palette'
      case 'p': return 'print'
      case 's': return 'save-page'
      case 'u': return 'view-source'
      case '=':
      case '+': return 'zoom-in'
      case '-': return 'zoom-out'
      case '0': return 'zoom-reset'
      case '9': return 'tab-last'
      case '\\': return 'split-view'
      case ',': return 'settings'
      case '[': return 'back'
      case ']': return 'forward'
      case 'ArrowLeft': return isMac ? 'back' : null
      case 'ArrowRight': return isMac ? 'forward' : null
    }
    if (/^[1-8]$/.test(key)) return `tab-${key}`
  }
  if (isMac && input.meta && input.alt && key === 'i') return 'devtools'
  if (alt && shift && !mod && key === 'n') return 'new-tor-window'
  if (alt && shift && !mod && key === 'g') return 'new-ghost-tab'
  if (mod && alt && shift && key === 'p') return 'panic'
  if (alt && !mod) {
    if (key === 'ArrowLeft') return 'back'
    if (key === 'ArrowRight') return 'forward'
    if (key === 'd') return 'focus-omnibox'
    if (key === 'Home') return 'home'
  }
  if (!mod && !alt) {
    switch (key) {
      case 'F5': return shift ? 'hard-reload' : 'reload'
      case 'F6': return 'focus-omnibox'
      case 'F9': return 'reader'
      case 'F11': return 'fullscreen'
      case 'F12': return 'devtools'
      case 'BrowserBack': return 'back'
      case 'BrowserForward': return 'forward'
    }
  }
  return null
}
