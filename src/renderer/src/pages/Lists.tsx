import { useEffect, useState } from 'react'
import { useStore, getState, newTab, navigate, toast } from '../store'
import { Icon, QouLogo } from '../icons'
import { faviconFallback, hostOf } from '../url'
import { DownloadRow } from '../components/Overlays'
import type { HistoryEntry } from '../types'

function Header({ title, query, setQuery, placeholder, action }: { title: string; query: string; setQuery: (v: string) => void; placeholder: string; action?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="list-header">
      <div className="page-brand"><QouLogo size={28} /><span>{title}</span></div>
      <div className="page-search">
        <Icon name="search" size={18} />
        <input placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)} autoFocus />
      </div>
      <div className="list-actions">{action}</div>
    </div>
  )
}

function dayLabel(ts: number): string {
  const d = new Date(ts)
  const today = new Date()
  const y = new Date()
  y.setDate(today.getDate() - 1)
  const same = (a: Date, b: Date): boolean => a.toDateString() === b.toDateString()
  if (same(d, today)) return 'Today'
  if (same(d, y)) return 'Yesterday'
  return d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
}

const open = (url: string, e?: React.MouseEvent): void => {
  if (e && (e.ctrlKey || e.metaKey || e.button === 1)) newTab(url, { background: true })
  else navigate(getState().activeId, url)
}

export function HistoryPage(): React.JSX.Element {
  const [q, setQ] = useState('')
  const [items, setItems] = useState<HistoryEntry[]>([])
  const [tick, setTick] = useState(0)
  useEffect(() => {
    window.qou.invoke('history:list', q, 500).then(setItems)
  }, [q, tick])

  let lastDay = ''
  return (
    <div className="page list-page">
      <Header title="History" query={q} setQuery={setQ} placeholder="Search history"
        action={<button className="btn" onClick={async () => { await window.qou.invoke('history:clear'); setTick(tick + 1); toast('History cleared') }}><Icon name="trash" size={16} /> Clear history</button>} />
      <div className="list-body">
        {items.length === 0 && <div className="empty big">{q ? 'No results' : 'Pages you visit will appear here'}</div>}
        {items.map((h) => {
          const day = dayLabel(h.lastVisit)
          const head = day !== lastDay
          lastDay = day
          return (
            <div key={h.url}>
              {head && <div className="list-day">{day}</div>}
              <div className="list-row" onClick={(e) => open(h.url, e)} onAuxClick={(e) => open(h.url, e)}>
                <span className="lr-time">{new Date(h.lastVisit).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <img src={h.favicon || faviconFallback(h.url)} onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
                <span className="lr-title">{h.title || h.url}</span>
                <span className="lr-host">{hostOf(h.url)}</span>
                {h.visits > 1 && <span className="lr-badge">{h.visits}×</span>}
                <button className="lr-del" title="Remove" onClick={async (e) => { e.stopPropagation(); await window.qou.invoke('history:remove', h.url); setTick(tick + 1) }}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function BookmarksPage(): React.JSX.Element {
  const bookmarks = useStore((s) => s.bookmarks)
  const [q, setQ] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const list = bookmarks.filter((b) => !q || b.title.toLowerCase().includes(q.toLowerCase()) || b.url.toLowerCase().includes(q.toLowerCase()))
  const save = (id: string, patch: { title?: string; url?: string }): void => {
    window.qou.invoke('bookmarks:update', getState().bookmarks.map((b) => (b.id === id ? { ...b, ...patch } : b)))
  }
  return (
    <div className="page list-page">
      <Header title="Bookmarks" query={q} setQuery={setQ} placeholder="Search bookmarks"
        action={<button className="btn" onClick={() => list.forEach((b) => newTab(b.url, { background: true }))} disabled={!list.length}><Icon name="openNew" size={16} /> Open all</button>} />
      <div className="list-body">
        {list.length === 0 && <div className="empty big">{q ? 'No results' : 'No bookmarks yet. Click the ☆ in the address bar to add one.'}</div>}
        {list.map((b) => (
          <div key={b.id} className="list-row" onClick={(e) => editing !== b.id && open(b.url, e)}>
            <img src={b.favicon || faviconFallback(b.url)} onError={(e) => ((e.target as HTMLImageElement).style.visibility = 'hidden')} />
            {editing === b.id ? (
              <div className="lr-edit" onClick={(e) => e.stopPropagation()}>
                <input defaultValue={b.title} autoFocus onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} onBlur={(e) => { save(b.id, { title: e.target.value || b.title }); setEditing(null) }} />
              </div>
            ) : (
              <span className="lr-title">{b.title}</span>
            )}
            <span className="lr-host">{hostOf(b.url)}</span>
            <button className="lr-del" title="Rename" onClick={(e) => { e.stopPropagation(); setEditing(b.id) }}><Icon name="tune" size={16} /></button>
            <button className="lr-del" title="Delete" onClick={(e) => { e.stopPropagation(); window.qou.invoke('bookmarks:update', getState().bookmarks.filter((x) => x.id !== b.id)) }}>
              <Icon name="trash" size={16} />
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

export function DownloadsPage(): React.JSX.Element {
  const downloads = useStore((s) => s.downloads)
  const [q, setQ] = useState('')
  const list = downloads.filter((d) => !q || d.filename.toLowerCase().includes(q.toLowerCase()) || d.url.includes(q))
  return (
    <div className="page list-page">
      <Header title="Downloads" query={q} setQuery={setQ} placeholder="Search downloads"
        action={<button className="btn" onClick={() => window.qou.invoke('downloads:action', 0, 'clear')}><Icon name="trash" size={16} /> Clear all</button>} />
      <div className="list-body narrow">
        {list.length === 0 && <div className="empty big">Files you download appear here</div>}
        {list.map((d) => <DownloadRow key={d.id} d={d} />)}
      </div>
    </div>
  )
}
