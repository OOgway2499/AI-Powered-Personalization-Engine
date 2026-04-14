import type { LandingInput } from './types'

const PROXY_URLS = [
  (url: string) => `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
  (url: string) => `https://corsproxy.io/?${encodeURIComponent(url)}`,
]

async function fetchWithTimeout(url: string, timeoutMs = 10_000): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { redirect: 'follow', signal: controller.signal })
    return res
  } finally {
    clearTimeout(timer)
  }
}

function injectResponsiveFixes(html: string): string {
  // Inject viewport meta tag if missing to ensure responsive behavior
  let cleanHtml = html
  if (!/<meta[^>]*name=["']viewport["']/i.test(cleanHtml)) {
    cleanHtml = cleanHtml.replace(/<head>/i, '<head>\n<meta name="viewport" content="width=device-width, initial-scale=1.0">\n')
  }
  // Inject CSS to hide horizontal overflow completely
  const responsiveCss = `<style>html, body { overflow-x: hidden !important; width: 100% !important; max-width: 100vw !important; box-sizing: border-box !important; } * { box-sizing: inherit !important; }</style>`
  return cleanHtml.replace(/<\/head>/i, `\n${responsiveCss}\n</head>`)
}

export async function fetchLandingHtml(
  input: LandingInput,
): Promise<{ html: string; source: 'url' | 'paste' | 'url_failed' }> {
  if (input.kind === 'html') return { html: injectResponsiveFixes(input.html), source: 'paste' }

  const url = input.url.trim()
  if (!url) throw new Error('Please provide a landing page URL (or paste HTML).')

  // Try each CORS proxy in order
  for (const makeProxy of PROXY_URLS) {
    try {
      const proxyUrl = makeProxy(url)
      const res = await fetchWithTimeout(proxyUrl)
      if (!res.ok) continue
      const html = await res.text()
      // Basic validation — must look like HTML
      if (html.includes('<') && (html.includes('</') || html.includes('/>'))) {
        return { html: injectResponsiveFixes(html), source: 'url' }
      }
    } catch {
      // Proxy failed — try next
    }
  }

  // Direct fetch as last resort
  try {
    const res = await fetchWithTimeout(url)
    if (res.ok) {
      const html = await res.text()
      return { html: injectResponsiveFixes(html), source: 'url' }
    }
  } catch {
    // Expected for most cross-origin pages
  }

  // All fetches failed — fall back to paste
  return {
    html: '',
    source: 'url_failed',
  }
}
