import { lazy, Suspense } from 'react'
import { NewTab } from './NewTab'

// Settings/History/Bookmarks/Downloads are rarely the first thing shown, so they
// load on demand instead of weighing down startup.
const SettingsPage = lazy(() => import('./Settings').then((m) => ({ default: m.SettingsPage })))
const HistoryPage = lazy(() => import('./Lists').then((m) => ({ default: m.HistoryPage })))
const BookmarksPage = lazy(() => import('./Lists').then((m) => ({ default: m.BookmarksPage })))
const GuardPage = lazy(() => import('./GuardPage').then((m) => ({ default: m.GuardPage })))
const TorPage = lazy(() => import('./TorPage').then((m) => ({ default: m.TorPage })))
const DownloadsPage = lazy(() => import('./Lists').then((m) => ({ default: m.DownloadsPage })))

export function InternalPage({ url, tabId }: { url: string; tabId: string }): React.JSX.Element {
  const base = url.replace(/[?#].*$/, '')
  if (base === 'qou://newtab') return <NewTab tabId={tabId} />

  let page: React.JSX.Element
  switch (base) {
    case 'qou://settings': page = <SettingsPage />; break
    case 'qou://history': page = <HistoryPage />; break
    case 'qou://bookmarks': page = <BookmarksPage />; break
    case 'qou://downloads': page = <DownloadsPage />; break
    case 'qou://guard': page = <GuardPage />; break
    case 'qou://tor': page = <TorPage section={url.split('#')[1]} />; break
    default:
      return (
        <div className="page-center">
          <h1>Page not found</h1>
          <p>{url} doesn’t exist.</p>
        </div>
      )
  }
  return <Suspense fallback={<div className="page-center" />}>{page}</Suspense>
}
