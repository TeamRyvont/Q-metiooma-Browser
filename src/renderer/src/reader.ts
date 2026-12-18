import { Readability } from '@mozilla/readability'
import DOMPurify from 'dompurify'
import type { ReaderDoc } from './types'

/**
 * Turns a page's HTML into a clean article for reader mode.
 *
 * The HTML comes from the page, so it is untrusted: it is parsed with DOMParser
 * (an inert document, so nothing in it runs or loads) and the extracted article
 * is sanitized before the UI ever renders it. Loaded on demand, so the
 * libraries cost nothing until reader mode is first used.
 */
export function extractArticle(html: string, url: string): ReaderDoc | null {
  const doc = new DOMParser().parseFromString(html, 'text/html')

  // Resolve the page's relative links and images against its own address.
  const existing = doc.querySelector('base[href]')
  let baseHref = url
  try {
    if (existing) baseHref = new URL(existing.getAttribute('href') ?? '', url).href
  } catch {
    /* malformed base: fall back to the page URL */
  }
  existing?.remove()
  const base = doc.createElement('base')
  base.href = baseHref
  doc.head.prepend(base)

  const article = new Readability(doc, { charThreshold: 400 }).parse()
  const text = article?.textContent?.trim() ?? ''
  if (!article?.content || text.length < 300) return null

  const html2 = DOMPurify.sanitize(article.content, {
    FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'iframe', 'frame', 'object', 'embed', 'link', 'meta', 'base'],
    FORBID_ATTR: ['style', 'class', 'id', 'srcset', 'sizes', 'target', 'ping'],
    ALLOW_DATA_ATTR: false
  })

  const words = text.split(/\s+/).length
  return {
    url,
    title: (article.title || doc.title || '').trim(),
    byline: article.byline?.trim() || undefined,
    siteName: article.siteName?.trim() || undefined,
    html: html2,
    minutes: Math.max(1, Math.round(words / 230))
  }
}
