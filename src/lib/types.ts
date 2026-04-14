// ─── Input types ───────────────────────────────────────────────

export type AdCreativeInput =
  | { kind: 'file'; file: File | null }
  | { kind: 'url'; url: string }

export type LandingInput =
  | { kind: 'url'; url: string }
  | { kind: 'html'; html: string }

// ─── Ad extraction output ──────────────────────────────────────

export type AdSignals = {
  rawText: string
  headline: string
  offer: string
  cta: string
  tone: string
  audience: string
  visualTheme: string
  brandColorHint: string
}

// ─── Safe zone types ───────────────────────────────────────────

export type ZoneId = 'H1' | 'HeroSubheadline' | 'PrimaryCTA' | 'HeroSupportingCopy'

export type ZoneMatch = {
  zone: ZoneId
  selector: string
  currentText: string
}

// ─── Patch types ───────────────────────────────────────────────

export type PatchChange = {
  zone: ZoneId
  before: string
  after: string
  why: string
}

export type PatchResult = {
  originalHtml: string
  personalizedHtml: string
  changes: PatchChange[]
  zoneMatches: ZoneMatch[]
  warning?: string
}

// ─── Pipeline stage tracking ───────────────────────────────────

export type PipelineStage = 'idle' | 'extracting-ad' | 'extracting-page' | 'personalizing' | 'done' | 'error'
