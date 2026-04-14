import type { ZoneId, ZoneMatch } from './types'

function isElement(n: Element | null): n is Element {
  return !!n
}

function safeText(el: Element) {
  return (el.textContent ?? '').replace(/\s+/g, ' ').trim()
}

function likelyHeroContainers(doc: Document) {
  const candidates = Array.from(
    doc.querySelectorAll(
      [
        'header',
        'main',
        '[role="banner"]',
        '[id*="hero" i]',
        '[class*="hero" i]',
        '[id*="masthead" i]',
        '[class*="masthead" i]',
        '[id*="header" i]',
        '[class*="header" i]',
      ].join(','),
    ),
  )
  // Prefer higher-up containers.
  return candidates.length ? candidates : [doc.body]
}

function pickHeroRoot(doc: Document): Element | null {
  const candidates = likelyHeroContainers(doc).filter(isElement)
  // Heuristic: choose the first candidate that actually contains an H1.
  for (const c of candidates) {
    if (c.querySelector('h1')) return c
  }
  return doc.body
}

function selectorFor(el: Element) {
  // Use a stable-ish selector without changing the page structure.
  if (el.id) return `#${CSS.escape(el.id)}`
  const tag = el.tagName.toLowerCase()
  const cls = (el.getAttribute('class') ?? '')
    .split(/\s+/g)
    .filter(Boolean)
    .slice(0, 2)
    .map((c) => `.${CSS.escape(c)}`)
    .join('')
  if (cls) return `${tag}${cls}`

  // Fallback to nth-of-type inside parent
  const parent = el.parentElement
  if (!parent) return tag
  const siblings = Array.from(parent.children).filter((c) => c.tagName === el.tagName)
  const idx = siblings.indexOf(el) + 1
  return `${parent.tagName.toLowerCase()} > ${tag}:nth-of-type(${idx})`
}

export function detectEditableZones(html: string): { doc: Document; zones: ZoneMatch[] } {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const heroRoot = pickHeroRoot(doc)
  if (!heroRoot) return { doc, zones: [] }

  const zones: ZoneMatch[] = []

  const h1 = heroRoot.querySelector('h1')
  if (h1) {
    zones.push({ zone: 'H1', selector: selectorFor(h1), currentText: safeText(h1) })
  }

  // Hero subheadline: first meaningful paragraph after H1 within hero root.
  if (h1) {
    // Find next sibling-ish block after H1.
    const blocks = Array.from(heroRoot.querySelectorAll('h1, h2, p, div'))
    const h1Idx = blocks.indexOf(h1)
    for (let i = h1Idx + 1; i < blocks.length; i++) {
      const el = blocks[i]
      if (!(el instanceof Element)) continue
      if (el.matches('p, h2')) {
        const txt = safeText(el)
        if (txt) {
          zones.push({ zone: 'HeroSubheadline', selector: selectorFor(el), currentText: txt })
          break
        }
      }
    }
  }

  // Primary CTA: first button-like element in hero.
  const cta =
    heroRoot.querySelector('a[href].cta, button.cta, button, a[role="button"], a[href].btn, a[href].button') ??
    heroRoot.querySelector('a[href]')
  if (cta) {
    zones.push({ zone: 'PrimaryCTA', selector: selectorFor(cta), currentText: safeText(cta) })
  }

  // Supporting copy: small paragraph after CTA.
  if (cta) {
    const blocks = Array.from(heroRoot.querySelectorAll('h1, h2, p, a, button, small'))
    const idx = blocks.indexOf(cta)
    for (let i = idx + 1; i < blocks.length; i++) {
      const el = blocks[i]
      if (!(el instanceof Element)) continue
      if (el.matches('p, small')) {
        const txt = safeText(el)
        if (txt) {
          zones.push({ zone: 'HeroSupportingCopy', selector: selectorFor(el), currentText: txt })
          break
        }
      }
    }
  }

  // De-dupe by zone (keep first match).
  const byZone = new Map<ZoneId, ZoneMatch>()
  for (const z of zones) if (!byZone.has(z.zone)) byZone.set(z.zone, z)

  return { doc, zones: Array.from(byZone.values()) }
}

