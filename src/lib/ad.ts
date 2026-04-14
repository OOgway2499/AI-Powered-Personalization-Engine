import type { AdCreativeInput, AdSignals } from './types'
import { callNimJSON, makeImageDataUrl, VISION_MODEL } from './claude'
import type { NimMessage } from './claude'

// ─── Helpers ───────────────────────────────────────────────────

function fileToBase64(file: File): Promise<{ base64: string; mediaType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = reader.result as string
      const [header, data] = dataUrl.split(',')
      const mediaType = header.match(/:(.*?);/)?.[1] ?? 'image/png'
      resolve({ base64: data, mediaType })
    }
    reader.onerror = () => reject(new Error('Failed to read the image file.'))
    reader.readAsDataURL(file)
  })
}

async function fetchImageAsBase64(url: string): Promise<{ base64: string; mediaType: string }> {
  // Try CORS proxies in order
  const proxies = [
    `https://api.allorigins.win/raw?url=${encodeURIComponent(url)}`,
    `https://corsproxy.io/?${encodeURIComponent(url)}`,
    url, // direct as last resort
  ]

  let lastError: Error | null = null
  for (const proxyUrl of proxies) {
    try {
      const res = await fetch(proxyUrl, { redirect: 'follow' })
      if (!res.ok) continue
      const blob = await res.blob()
      const mediaType = blob.type || 'image/png'

      return new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const dataUrl = reader.result as string
          const data = dataUrl.split(',')[1]
          resolve({ base64: data, mediaType })
        }
        reader.onerror = () => reject(new Error('Failed to read fetched image.'))
        reader.readAsDataURL(blob)
      })
    } catch (e) {
      lastError = e instanceof Error ? e : new Error(String(e))
    }
  }
  throw lastError ?? new Error('Failed to fetch ad image from URL.')
}

// ─── System prompt ─────────────────────────────────────────────

const AD_EXTRACTION_PROMPT = `You are an ad creative analysis engine. You receive an ad image and must extract a structured JSON brief from it.

Extract ONLY what is visually present in the ad. Do NOT invent, assume, or embellish any claims.

Return a JSON object with exactly these fields:
{
  "headline": "The primary headline text visible in the ad",
  "offer": "Any discount, deal, or promotional offer shown (empty string if none)",
  "cta": "The call-to-action button or text (empty string if none)",
  "tone": "The emotional tone: urgent | premium | simple | professional | playful | neutral",
  "audience": "Target audience signal if detectable (empty string if unclear)",
  "visualTheme": "Brief description of the visual style (e.g. 'minimal dark', 'vibrant gradient')",
  "brandColorHint": "Primary brand color as a hex code if detectable (empty string if unclear)"
}

Rules:
- Return ONLY the JSON object. No markdown, no explanation, no prose.
- Every field value must come directly from what is visible in the ad image.
- If a field cannot be determined, use an empty string "".
- Do not guess or fabricate any offers, prices, percentages, or deadlines.`

// ─── Main export ───────────────────────────────────────────────

export async function analyzeAdCreative(input: AdCreativeInput): Promise<AdSignals> {
  let base64: string
  let mediaType: string

  if (input.kind === 'file') {
    if (!input.file) throw new Error('Please upload an ad image (or switch to URL mode).')
    const result = await fileToBase64(input.file)
    base64 = result.base64
    mediaType = result.mediaType
  } else {
    const url = input.url.trim()
    if (!url) throw new Error('Please provide an ad URL (or switch to image upload).')
    const result = await fetchImageAsBase64(url)
    base64 = result.base64
    mediaType = result.mediaType
  }

  // Build the data URL for NVIDIA NIM vision
  const imageDataUrl = makeImageDataUrl(base64, mediaType)

  const messages: NimMessage[] = [
    {
      role: 'user',
      content: [
        { type: 'text', text: AD_EXTRACTION_PROMPT + '\n\nAnalyze this ad creative and extract a structured JSON brief. Return only valid JSON.' },
        { type: 'image_url', image_url: { url: imageDataUrl } },
      ],
    },
  ]

  const { data } = await callNimJSON<Omit<AdSignals, 'rawText'>>(
    messages,
    { model: VISION_MODEL },
  )

  return {
    rawText: `${data.headline} ${data.offer} ${data.cta}`.trim(),
    headline: data.headline ?? '',
    offer: data.offer ?? '',
    cta: data.cta ?? '',
    tone: data.tone ?? 'neutral',
    audience: data.audience ?? '',
    visualTheme: data.visualTheme ?? '',
    brandColorHint: data.brandColorHint ?? '',
  }
}
