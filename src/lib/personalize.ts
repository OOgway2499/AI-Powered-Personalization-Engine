import type { AdSignals, PatchChange, PatchResult } from './types'
import { detectEditableZones } from './zones'
import { callNimJSON, TEXT_MODEL } from './claude'
import type { NimMessage } from './claude'
import { validatePatchAgainstBrief, structuralCheck, revertZone } from './guardrails'

// ─── System prompt ─────────────────────────────────────────────

const PERSONALIZATION_SYSTEM = `You are a landing page personalization agent. You receive:
1. An ad brief — structured JSON describing an ad creative's content
2. A zone map — a list of safe zones on the landing page with their current text

Your job is to rewrite ONLY the safe zones to achieve message match with the ad.

HARD CONSTRAINTS — VIOLATIONS ARE UNACCEPTABLE:
- Do NOT generate any claim, offer, number, percentage, price, or deadline not present in the ad brief JSON provided below.
- Every word in your output must be grounded in the ad brief. If the ad says "50% off", you may use "50% off". You may NOT write "60% off" or "half price" unless those exact words appear.
- If the ad brief lacks enough signal for a zone, return that zone's original text UNCHANGED.
- Only modify copy. Never suggest layout, structural, or visual changes.
- Each replacement must directly echo language or intent from the ad.

Return a JSON array of patch objects:
[
  {
    "zone": "H1" | "HeroSubheadline" | "PrimaryCTA" | "HeroSupportingCopy",
    "newText": "the replacement text for this zone",
    "rationale": "one-line explanation of why this change was made, grounded in the ad brief"
  }
]

Rules:
- Return ONLY the JSON array. No markdown, no explanation, no prose before or after.
- Include ALL zones from the zone map. If a zone should stay unchanged, set newText to the original text and rationale to "No change needed — ad brief lacks sufficient signal for this zone."
- Keep the same approximate length as original copy. Do not pad or inflate.`

// ─── Patch types ───────────────────────────────────────────────

type AgentPatch = {
  zone: string
  newText: string
  rationale: string
}

// ─── Highlight injection ───────────────────────────────────────

function injectHighlightStyles(doc: Document) {
  const style = doc.createElement('style')
  style.setAttribute('data-personalizer', 'highlight')
  style.textContent = `
    .__lp_changed {
      outline: 3px solid rgba(245, 158, 11, 0.85) !important;
      outline-offset: 2px !important;
      background: rgba(245, 158, 11, 0.08) !important;
      border-radius: 6px !important;
    }
  `
  doc.head?.appendChild(style)
}

function serialize(doc: Document) {
  const doctype = doc.doctype ? `<!doctype ${doc.doctype.name}>` : '<!doctype html>'
  return `${doctype}\n${doc.documentElement.outerHTML}`
}

// ─── Main export ───────────────────────────────────────────────

export async function personalizeLandingHtml(
  originalHtml: string,
  signals: AdSignals,
): Promise<PatchResult> {
  const { doc, zones } = detectEditableZones(originalHtml)

  if (!zones.length) {
    return {
      originalHtml,
      personalizedHtml: originalHtml,
      changes: [],
      zoneMatches: zones,
      warning: 'No safe zones detected in the landing page HTML.',
    }
  }

  const zoneMap = zones.map((z) => ({
    zone: z.zone,
    currentText: z.currentText,
  }))

  const adBrief = {
    headline: signals.headline,
    offer: signals.offer,
    cta: signals.cta,
    tone: signals.tone,
    audience: signals.audience,
    visualTheme: signals.visualTheme,
    brandColorHint: signals.brandColorHint,
  }

  const messages: NimMessage[] = [
    {
      role: 'system',
      content: PERSONALIZATION_SYSTEM,
    },
    {
      role: 'user',
      content: `AD BRIEF:\n${JSON.stringify(adBrief, null, 2)}\n\nZONE MAP:\n${JSON.stringify(zoneMap, null, 2)}\n\nGenerate the patch array. Return only valid JSON, no markdown.`,
    },
  ]

  const { data: patches } = await callNimJSON<AgentPatch[]>(messages, {
    model: TEXT_MODEL,
    maxTokens: 1000,
  })

  // Apply patches
  const changes: PatchChange[] = []

  for (const patch of patches) {
    const zone = zones.find((z) => z.zone === patch.zone)
    if (!zone) continue

    const el = doc.querySelector(zone.selector)
    if (!el) continue

    const currentText = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
    const newText = (patch.newText ?? '').trim()

    if (!newText || newText === currentText) continue

    el.textContent = newText
    el.classList.add('__lp_changed')
    el.setAttribute('data-zone', zone.zone)

    changes.push({
      zone: zone.zone,
      before: currentText,
      after: newText,
      why: patch.rationale || 'Aligned with ad creative messaging.',
    })
  }

  // ── Guardrail: hallucination check ──
  let warning: string | undefined
  const hallucinationIssues = validatePatchAgainstBrief(changes, signals)
  if (hallucinationIssues.length) {
    warning = `Guardrail: ${hallucinationIssues.join(' ')}`
  }

  // ── Guardrail: structural check ──
  const broken = structuralCheck(doc, zones)
  for (const z of broken) {
    revertZone(doc, z)
    const idx = changes.findIndex((c) => c.zone === z.zone)
    if (idx !== -1) changes.splice(idx, 1)
    warning = (warning ? warning + ' ' : '') + `Zone "${z.zone}" reverted due to structural issue.`
  }

  if (changes.length) injectHighlightStyles(doc)

  return {
    originalHtml,
    personalizedHtml: serialize(doc),
    changes,
    zoneMatches: zones,
    warning,
  }
}
