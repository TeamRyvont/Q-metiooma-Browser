import { useStore, updateTab, navigate, newTab, updateSettings } from '../store'
import { Icon } from '../icons'
import { hostOf } from '../url'
import type { Tab } from '../types'

const MIN_SIZE = 14
const MAX_SIZE = 28

/** Reader mode: the extracted article drawn over the page. The article HTML is sanitized in reader.ts. */
export function ReaderLayer({ tab }: { tab: Tab }): React.JSX.Element | null {
  const font = useStore((s) => s.settings.readerFont)
  const size = useStore((s) => s.settings.readerSize)
  const doc = tab.reader
  if (!doc) return null

  // Links open as normal navigations (which leave reader mode), or in a new tab.
  const onLink = (e: React.MouseEvent): void => {
    const a = (e.target as HTMLElement).closest('a')
    if (!a) return
    e.preventDefault()
    const href = a.href
    if (!/^https?:/i.test(href)) return
    if (e.ctrlKey || e.metaKey || e.button === 1) newTab(href, { background: true, openerId: tab.id })
    else if (e.button === 0) navigate(tab.id, href)
  }
  const resize = (d: number): void => {
    updateSettings({ readerSize: Math.max(MIN_SIZE, Math.min(MAX_SIZE, size + d)) })
  }

  return (
    <div className={`reader-layer font-${font}`} style={{ ['--reader-size' as string]: `${size}px` }}>
      <div className="reader-bar">
        <button className="btn" onClick={() => updateTab(tab.id, { reader: undefined })} title="Exit reader mode (F9)">
          <Icon name="close" size={16} /> Exit reader
        </button>
        <div className="reader-tools">
          <div className="seg">
            <button className={font === 'sans' ? 'on' : ''} onClick={() => updateSettings({ readerFont: 'sans' })}>Sans</button>
            <button className={`serif ${font === 'serif' ? 'on' : ''}`} onClick={() => updateSettings({ readerFont: 'serif' })}>Serif</button>
          </div>
          <div className="seg">
            <button title="Smaller text" disabled={size <= MIN_SIZE} onClick={() => resize(-1)}><Icon name="text" size={13} /></button>
            <button title="Larger text" disabled={size >= MAX_SIZE} onClick={() => resize(1)}><Icon name="text" size={18} /></button>
          </div>
        </div>
      </div>
      <article className="reader-article" onClick={onLink} onAuxClick={onLink}>
        <div className="reader-meta">
          {doc.siteName || hostOf(doc.url)} · {doc.minutes} min read
        </div>
        <h1>{doc.title}</h1>
        {doc.byline && <div className="reader-byline">{doc.byline}</div>}
        <div className="reader-body" dangerouslySetInnerHTML={{ __html: doc.html }} />
      </article>
    </div>
  )
}
