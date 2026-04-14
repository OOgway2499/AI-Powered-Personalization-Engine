import type { AdSignals, PatchChange, ZoneMatch } from './types'

// ─── Input hashing for reproducibility ─────────────────────────

/**
 * Produce a deterministic hash of the ad signals + zone map so that
 * identical inputs always generate the same Claude prompt parameters.
 */
export async function hashInputs(signals: AdSignals, zones: ZoneMatch[]): Promise<string> {
  const payload = JSON.stringify({ signals, zones })
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

// ─── Hallucination check ───────────────────────────────────────

/**
 * Check that each patched value only contains claims present in the ad brief.
 * Returns a list of issues (empty = all good).
 */
export function validatePatchAgainstBrief(
  changes: PatchChange[],
  signals: AdSignals,
): string[] {
  const issues: string[] = []
  const briefCorpus = [
    signals.rawText,
    signals.headline,
    signals.offer,
    signals.cta,
    signals.tone,
    signals.audience,
    signals.visualTheme,
    signals.brandColorHint,
  ]
    .join(' ')
    .toLowerCase()

  // Check for numbers/percentages/dollar amounts in the patch that aren't in the brief
  for (const c of changes) {
    const newNumbers = c.after.match(/\d+%?|\$\d+/g) ?? []
    for (const n of newNumbers) {
      if (!briefCorpus.includes(n.toLowerCase())) {
        issues.push(`Zone "${c.zone}": patch contains "${n}" which is not in the ad brief.`)
      }
    }
  }

  return issues
}

// ─── Structural safety check ───────────────────────────────────

/**
 * After patching, verify that no safe zone selector now returns empty content.
 * Returns zones that need reverting.
 */
export function structuralCheck(
  doc: Document,
  zones: ZoneMatch[],
): ZoneMatch[] {
  const broken: ZoneMatch[] = []
  for (const z of zones) {
    const el = doc.querySelector(z.selector)
    if (!el) {
      broken.push(z)
      continue
    }
    const text = (el.textContent ?? '').trim()
    if (!text) {
      broken.push(z)
    }
  }
  return broken
}

/**
 * Revert a single zone to its original text.
 */
export function revertZone(doc: Document, zone: ZoneMatch): boolean {
  const el = doc.querySelector(zone.selector)
  if (!el) return false
  el.textContent = zone.currentText
  el.classList.remove('__lp_changed')
  return true
}
