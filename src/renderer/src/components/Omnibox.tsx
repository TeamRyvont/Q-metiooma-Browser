import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useStore, getState, navigate, activate, newTab, setUi, toggleBookmark, engineName } from '../store'
import { Icon, IconName } from '../icons'
import { NEWTAB, isInternal, prettyUrl, faviconFallback, searchQueryOf, toUrl, searchUrl, isOnionUrl, keywordSearch } from '../url'
import type { HistoryEntry } from '../types'

interface Suggestion {
  kind: 'search' | 'url' | 'history' | 'bookmark' | 'tab' | 'internal'
  text: string
  url: string
  title?: string
  favicon?: string
  tabId?: string
  /** For a keyword search: the custom engine it goes to. */
  engine?: string
}

const internalPages = [
  { url: 'qou://settings', title: 'Settings' },
  { url: 'qou://history', title: 'History' },
  { url: 'qou://bookmarks', title: 'Bookmarks' },
  { url: 'qou://downloads', title: 'Downloads' },
  { url: 'qou://tor', title: 'Tor Control Center' },
  { url: 'qou://guard', title: 'Q-Guard' },
  { url: 'qou://newtab', title: 'New Tab' }
]

const stripScheme = (u: string): string => u.replace(/^https?:\/\/(www\.)?/i, '')

export function Omnibox({ variant = 'toolbar' }: { variant?: 'toolbar' | 'ntp' }): React.JSX.Element {
  const tab = useStore((s) => s.tabs.find((t) => t.id === s.activeId))
  const focusTick = useStore((s) => s.ui.focusOmnibox)
  const bookmarks = useStore((s) => s.bookmarks)
  const engine = useStore((s) => (s.init.tor ? 'duckduckgo' : s.settings.searchEngine))
  const incognito = useStore((s) => s.init.incognito)
  const siteInfoOpen = useStore((s) => s.ui.siteInfo)
  const inputRef = useRef<HTMLInputElement>(null)
  const [focused, setFocused] = useState(false)
  const [value, setValue] = useState('')
  const [typed, setTyped] = useState('')
  const [items, setItems] = useState<Suggestion[]>([])
  const [sel, setSel] = useState(-1)
  const inline = useRef<{ start: number; end: number } | null>(null)
  const reqId = useRef(0)
  const deleting = useRef(false)

  const url = tab?.url ?? ''
  const bookmarked = !!tab && bookmarks.some((b) => b.url === url)
  const onion = isOnionUrl(url)
  // An onion service is end-to-end encrypted by Tor itself, even over http.
  const secure = url.startsWith('https://') || onion
  const internal = isInternal(url)
  const isNtp = variant === 'ntp'

  // Show the page URL whenever the user isn't editing.
  useEffect(() => {
    if (!focused && !isNtp) setValue(url === NEWTAB ? '' : url)
  }, [url, focused, isNtp])

  useEffect(() => {
    if (!focusTick || isNtp) return
    const t = getState().tabs.find((x) => x.id === getState().activeId)
    if (t?.url === NEWTAB && document.querySelector('.tabview.focused .ntp-search input') && !getState().split) {
      document.querySelector<HTMLInputElement>('.tabview.focused .ntp-search input')?.focus()
      return
    }
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [focusTick, isNtp])

  useLayoutEffect(() => {
    if (inline.current && inputRef.current) {
      inputRef.current.setSelectionRange(inline.current.start, inline.current.end)
      inline.current = null
    }
  })

  const buildSuggestions = async (q: string): Promise<void> => {
    const id = ++reqId.current
    const query = q.trim()
    if (!query) {
      setItems([])
      return
    }
    const lower = query.toLowerCase()
    const s = getState()
    const target = toUrl(query, engine)
    const kw = keywordSearch(query)
    const looksUrl = !kw && target !== searchUrl(engine, query)
    const base: Suggestion[] = [
      kw
        ? { kind: 'search', text: query, url: target, title: kw.query, engine: kw.engine.name }
        : looksUrl
          ? { kind: 'url', text: query, url: target, title: stripScheme(target) }
          : { kind: 'search', text: query, url: target, title: query }
    ]
    const tabs: Suggestion[] = s.tabs
      .filter((t) => !t.closing && t.id !== s.activeId && (t.title.toLowerCase().includes(lower) || t.url.toLowerCase().includes(lower)))
      .slice(0, 2)
      .map((t) => ({ kind: 'tab', text: t.url, url: t.url, title: t.title, favicon: t.favicon, tabId: t.id }))
    const bms: Suggestion[] = s.bookmarks
      .filter((b) => b.title.toLowerCase().includes(lower) || b.url.toLowerCase().includes(lower))
      .slice(0, 2)
      .map((b) => ({ kind: 'bookmark', text: b.url, url: b.url, title: b.title, favicon: b.favicon }))
    const internals: Suggestion[] = internalPages
      .filter((p) => p.url.includes(lower) || p.title.toLowerCase().startsWith(lower))
      .slice(0, 1)
      .map((p) => ({ kind: 'internal', text: p.url, url: p.url, title: p.title }))

    const history: HistoryEntry[] = incognito ? [] : await window.qou.invoke('history:list', query, 6)
    if (id !== reqId.current) return
    const seen = new Set([...base, ...tabs, ...bms].map((x) => x.url))
    const hist: Suggestion[] = history
      .filter((h) => !seen.has(h.url) && !searchQueryOf(h.url))
      .slice(0, 3)
      .map((h) => ({ kind: 'history', text: h.url, url: h.url, title: h.title, favicon: h.favicon }))

    // Inline autocomplete (Chrome-style) from the best history/bookmark match.
    if (!deleting.current && !isNtp) {
      const cand = [...bms, ...hist].map((x) => stripScheme(x.url)).find((u) => u.toLowerCase().startsWith(lower) && u.length > query.length)
      if (cand) {
        const host = cand.split('/')[0]
        const completion = host.toLowerCase().startsWith(lower) && host.length > query.length ? host : cand
        const full = query + completion.slice(query.length)
        setValue(full)
        inline.current = { start: query.length, end: full.length }
        base[0] = { kind: 'url', text: full, url: toUrl(full, engine), title: full }
      }
    }

    const quick = [...base, ...internals, ...tabs, ...bms, ...hist]
    setItems(quick)
    setSel(0)

    const remote: string[] = await window.qou.invoke('suggest', query)
    if (id !== reqId.current) return
    const remoteItems: Suggestion[] = remote
      .filter((r) => r.toLowerCase() !== lower)
      .slice(0, 5)
      .map((r) => ({ kind: 'search', text: r, url: toUrl(r, engine), title: r }))
    const searches = remoteItems.filter((r) => !quick.some((q2) => q2.title === r.title))
    setItems([quick[0], ...searches.slice(0, 4), ...quick.slice(1)].slice(0, 9))
  }

  const go = (sug: Suggestion | null, input: string, opts: { newTab?: boolean } = {}): void => {
    const s = getState()
    if (sug?.kind === 'tab' && sug.tabId) {
      activate(sug.tabId)
    } else {
      const target = sug ? sug.url : toUrl(input, engine)
      if (opts.newTab) newTab(target)
      else navigate(s.activeId, target)
    }
    close()
    inputRef.current?.blur()
  }

  const close = (): void => {
    setItems([])
    setSel(-1)
    reqId.current++
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>): void => {
    deleting.current = e.key === 'Backspace' || e.key === 'Delete'
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!items.length) return
      e.preventDefault()
      const next = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length
      setSel(next)
      const it = items[next]
      setValue(it.kind === 'search' ? it.text : it.kind === 'tab' ? typed : stripScheme(it.url))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      let input = value
      if (e.ctrlKey && !/[.\s/]/.test(input)) input = `www.${input}.com`
      const sug = sel >= 0 && items[sel] && (items[sel].kind !== 'url' || input === items[sel].text) ? items[sel] : null
      go(e.ctrlKey ? null : sug, input, { newTab: e.altKey })
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (items.length) {
        close()
        setValue(typed)
      } else {
        setValue(isNtp ? '' : url === NEWTAB ? '' : url)
        inputRef.current?.blur()
      }
    } else if (e.key === 'Delete' && e.shiftKey && sel >= 0 && items[sel]?.kind === 'history') {
      e.preventDefault()
      window.qou.invoke('history:remove', items[sel].url)
      setItems(items.filter((_, i) => i !== sel))
    }
  }

  const iconFor = (s: Suggestion): React.JSX.Element => {
    if (s.kind === 'search') return <Icon name="search" size={18} />
    if (s.kind === 'internal') return <Icon name="settings" size={18} />
    const fav = s.favicon || faviconFallback(s.url)
    const fallback: IconName = s.kind === 'bookmark' ? 'star' : s.kind === 'tab' ? 'tabs' : s.kind === 'url' ? 'globe' : 'history'
    return fav && s.kind !== 'url' ? <img src={fav} onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} /> : <Icon name={fallback} size={18} />
  }

  const open = focused && items.length > 0
  const zoomLevel = tab?.zoom ?? 0
  const showPretty = !focused && !isNtp && !internal && value === url && !!url && url !== NEWTAB

  return (
    <div className={`omnibox v-${variant} ${focused ? 'focused' : ''} ${open ? 'open' : ''}`}>
      {!isNtp && (
        <button
          className={`omni-chip ${onion ? 'onion' : ''} ${secure ? 'secure' : internal || !url || url === NEWTAB ? 'neutral' : 'insecure'}`}
          title="View site information"
          onClick={() => setUi({ siteInfo: !siteInfoOpen, menu: false, downloads: false, shields: false, workspaces: false })}
        >
          {focused || !url || url === NEWTAB ? (
            <Icon name="search" size={16} />
          ) : internal ? (
            <span className="omni-qou">Q-metiooma</span>
          ) : onion ? (
            <>
              <Icon name="onion" size={16} />
              <span className="omni-onion">Onion</span>
            </>
          ) : secure ? (
            <Icon name="tune" size={16} />
          ) : (
            <>
              <Icon name="info" size={16} />
              <span className="omni-warn">Not secure</span>
            </>
          )}
        </button>
      )}
      {isNtp && <Icon name="search" size={20} className="ntp-search-icon" />}
      <div className="omni-input-wrap">
        <input
          ref={inputRef}
          value={value}
          spellCheck={false}
          placeholder={`Search ${engineName()} or type a URL`}
          onChange={(e) => {
            setValue(e.target.value)
            setTyped(e.target.value)
            buildSuggestions(e.target.value)
          }}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            setFocused(true)
            setTyped(e.target.value)
            requestAnimationFrame(() => e.target.select())
            setUi({ siteInfo: false, menu: false, downloads: false })
          }}
          onBlur={() => {
            setFocused(false)
            setTimeout(close, 120)
          }}
          className={showPretty ? 'hide-text' : ''}
        />
        {showPretty && <PrettyUrl url={url} />}
      </div>
      {!isNtp && zoomLevel !== 0 && !focused && (
        <span className="omni-zoom" title="Zoom">
          {Math.round(Math.pow(1.2, zoomLevel) * 100)}%
        </span>
      )}
      {!isNtp && !internal && url && url !== NEWTAB && (
        <button className={`omni-star ${bookmarked ? 'on' : ''}`} title={bookmarked ? 'Edit bookmark' : 'Bookmark this tab'} onMouseDown={(e) => e.preventDefault()} onClick={() => toggleBookmark()}>
          <Icon name={bookmarked ? 'starFilled' : 'star'} size={18} />
        </button>
      )}
      {open && (
        <div className="omni-dropdown">
          {items.map((s, i) => (
            <div
              key={s.kind + s.url + i}
              className={`omni-item ${i === sel ? 'sel' : ''}`}
              onMouseDown={(e) => {
                e.preventDefault()
                go(s, value)
              }}
              onMouseEnter={() => setSel(i)}
            >
              <span className="omni-item-icon">{iconFor(s)}</span>
              <span className="omni-item-text">
                {s.kind === 'search' ? (
                  <>
                    <b>{s.title}</b>
                    {i === 0 && <span className="dim"> — {s.engine ?? engineName()} Search</span>}
                  </>
                ) : s.kind === 'url' ? (
                  <b>{s.title}</b>
                ) : (
                  <>
                    <span>{s.title || stripScheme(s.url)}</span>
                    <span className="dim url"> — {stripScheme(s.url)}</span>
                  </>
                )}
              </span>
              {s.kind === 'tab' && <span className="omni-switch">Switch to this tab</span>}
              {s.kind === 'bookmark' && <Icon name="starFilled" size={14} className="dim" />}
              {s.kind === 'history' && (
                <button
                  className="omni-remove"
                  title="Remove from history"
                  onMouseDown={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    window.qou.invoke('history:remove', s.url)
                    setItems(items.filter((_, j) => j !== i))
                  }}
                >
                  <Icon name="close" size={14} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function PrettyUrl({ url }: { url: string }): React.JSX.Element {
  const p = prettyUrl(url)
  const slash = p.indexOf('/')
  const host = slash < 0 ? p : p.slice(0, slash)
  const rest = slash < 0 ? '' : p.slice(slash)
  return (
    <div className="pretty-url">
      {!url.startsWith('https://') && /^http:/.test(url) && <span className="dim">http://</span>}
      <span className="host">{host}</span>
      <span className="dim">{rest}</span>
    </div>
  )
}
