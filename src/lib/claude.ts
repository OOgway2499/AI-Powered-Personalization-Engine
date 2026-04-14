// ─── NVIDIA NIM API Client ─────────────────────────────────────
// Zero setup: API key is hardcoded. Uses OpenAI-compatible endpoint.
// All calls go through NVIDIA's free NIM API.

// ─── Types ─────────────────────────────────────────────────────

type TextContent = { type: 'text'; text: string }
type ImageUrlContent = {
  type: 'image_url'
  image_url: { url: string }
}
type ContentPart = TextContent | ImageUrlContent

export type NimMessage = {
  role: 'user' | 'assistant' | 'system'
  content: string | ContentPart[]
}

export interface NimOptions {
  model?: string
  maxTokens?: number
  temperature?: number
  timeoutMs?: number
}

export class NimTimeoutError extends Error {
  constructor() {
    super('AI call timed out (60 s). The page or image is very large and took too long to process. Please try again.')
    this.name = 'NimTimeoutError'
  }
}

export class NimApiError extends Error {
  status: number
  constructor(status: number, body: string) {
    super(`AI API error ${status}: ${body}`)
    this.name = 'NimApiError'
    this.status = status
  }
}

// ─── Config ────────────────────────────────────────────────────

const BASE_URL = '/api/nvidia/v1'
const API_KEY = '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'

// Models
export const VISION_MODEL = 'meta/llama-3.2-90b-vision-instruct' // Robust vision support
export const TEXT_MODEL = 'meta/llama-3.3-70b-instruct'            // Powerful robust text model

// ─── Core call ─────────────────────────────────────────────────

async function rawCall(
  messages: NimMessage[],
  opts: NimOptions = {},
): Promise<string> {
  const timeout = opts.timeoutMs ?? 60_000
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  try {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${API_KEY}`,
      },
      body: JSON.stringify({
        model: opts.model ?? TEXT_MODEL,
        messages,
        max_tokens: opts.maxTokens ?? 1000,
        temperature: opts.temperature ?? 0.2,
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '(no body)')
      throw new NimApiError(res.status, body)
    }

    const json = await res.json()
    return json.choices?.[0]?.message?.content ?? ''
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new NimTimeoutError()
    }
    throw err
  } finally {
    clearTimeout(timer)
  }
}

// ─── JSON call with retry ──────────────────────────────────────

/**
 * Call the AI and parse the response as JSON.
 * If JSON parsing fails, retries once. If it fails again, throws.
 */
export async function callNimJSON<T = unknown>(
  messages: NimMessage[],
  opts: NimOptions = {},
): Promise<{ data: T; raw: string }> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await rawCall(messages, opts)
    try {
      // Models sometimes wrap JSON in ```json ... ``` — strip it
      const cleaned = raw.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim()
      const data = JSON.parse(cleaned) as T
      return { data, raw }
    } catch {
      if (attempt === 0) continue // retry once
      throw new Error(`AI returned invalid JSON after 2 attempts. Raw output: ${raw.slice(0, 300)}`)
    }
  }
  throw new Error('Unexpected state in callNimJSON')
}

// ─── Vision helper ─────────────────────────────────────────────

/**
 * Create a data-URL for a base64-encoded image.
 * NVIDIA NIM expects `data:image/jpeg;base64,...` format.
 */
export function makeImageDataUrl(base64: string, mediaType: string): string {
  return `data:${mediaType};base64,${base64}`
}
