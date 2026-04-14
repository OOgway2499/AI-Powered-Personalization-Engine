import { useCallback, useMemo, useRef, useState } from 'react'
import './App.css'

import type { AdCreativeInput, AdSignals, LandingInput, PatchResult, PipelineStage } from './lib/types'
import { analyzeAdCreative } from './lib/ad'
import { fetchLandingHtml } from './lib/landing'
import { personalizeLandingHtml } from './lib/personalize'

// ─── Sample landing HTML ───────────────────────────────────────

const SAMPLE_LANDING_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Sample Landing</title>
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 0; padding: 40px; background: #fafafa; }
      .hero { max-width: 840px; margin: 0 auto; padding: 48px; background: white; border-radius: 16px; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
      .kicker { font-size: 13px; letter-spacing: .12em; text-transform: uppercase; color: #6b7280; margin: 0 0 10px; }
      h1 { font-size: 44px; line-height: 1.05; margin: 0 0 14px; color: #111827; }
      .sub { font-size: 18px; color: #374151; margin: 0 0 20px; line-height: 1.5; }
      .cta { display: inline-block; background: #111827; color: white; padding: 14px 28px; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 16px; }
      .support { font-size: 14px; color: #6b7280; margin: 20px 0 0; }
    </style>
  </head>
  <body>
    <main class="hero">
      <p class="kicker">New release</p>
      <h1>Build landing pages faster</h1>
      <p class="sub">A clean starting point you can customize in minutes.</p>
      <a class="cta" href="#get-started">Get started</a>
      <p class="support">No credit card required. Cancel anytime.</p>
    </main>
  </body>
</html>`

// ─── Pipeline stages ───────────────────────────────────────────

const STAGES: { key: PipelineStage; label: string; num: string }[] = [
  { key: 'extracting-ad', label: 'Extract Ad', num: '1' },
  { key: 'extracting-page', label: 'Extract Page', num: '2' },
  { key: 'personalizing', label: 'Personalize', num: '3' },
]

function stageIndex(s: PipelineStage): number {
  return STAGES.findIndex((st) => st.key === s)
}

// ─── App ───────────────────────────────────────────────────────

function App() {
  // Ad inputs
  const [adMode, setAdMode] = useState<'upload' | 'url'>('upload')
  const [adUrl, setAdUrl] = useState('')
  const [adFile, setAdFile] = useState<File | null>(null)
  const [adPreview, setAdPreview] = useState<string | null>(null)

  // Landing inputs
  const [landingMode, setLandingMode] = useState<'url' | 'html'>('url')
  const [landingUrl, setLandingUrl] = useState('')
  const [landingHtml, setLandingHtml] = useState(SAMPLE_LANDING_HTML)

  // Pipeline state
  const [stage, setStage] = useState<PipelineStage>('idle')
  const [error, setError] = useState<string | null>(null)
  const [adSignals, setAdSignals] = useState<AdSignals | null>(null)
  const [patch, setPatch] = useState<PatchResult | null>(null)
  const [showDiff, setShowDiff] = useState(true)

  // Drag state
  const [dragOver, setDragOver] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // ── Derived ──
  const isRunning = stage !== 'idle' && stage !== 'done' && stage !== 'error'

  const landingInput: LandingInput = useMemo(() => {
    return landingMode === 'url' ? { kind: 'url', url: landingUrl } : { kind: 'html', html: landingHtml }
  }, [landingMode, landingUrl, landingHtml])

  const adInput: AdCreativeInput = useMemo(() => {
    if (adMode === 'url') return { kind: 'url', url: adUrl }
    return { kind: 'file', file: adFile }
  }, [adMode, adUrl, adFile])

  // ── File handling ──
  const handleFile = useCallback((file: File | null) => {
    setAdFile(file)
    if (file) {
      const url = URL.createObjectURL(file)
      setAdPreview(url)
    } else {
      setAdPreview(null)
    }
  }, [])

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setDragOver(false)
      const file = e.dataTransfer.files[0]
      if (file && file.type.startsWith('image/')) handleFile(file)
    },
    [handleFile],
  )

  // ── Main pipeline ──
  async function run() {
    setError(null)
    setAdSignals(null)
    setPatch(null)

    try {
      // Stage 1a: Extract ad
      setStage('extracting-ad')
      const signals = await analyzeAdCreative(adInput)
      setAdSignals(signals)

      // Stage 1b: Fetch landing page
      setStage('extracting-page')
      const { html, source } = await fetchLandingHtml(landingInput)
      if (source === 'url_failed') {
        setLandingMode('html')
        if (!landingHtml.trim() || landingHtml === SAMPLE_LANDING_HTML) setLandingHtml('')
        setStage('idle')
        setError('Could not fetch that URL (CORS blocked). Please paste the landing page HTML, then click Generate again.')
        return
      }

      // Stage 2: Personalize
      setStage('personalizing')
      const result = await personalizeLandingHtml(html, signals)
      setPatch(result)
      setStage('done')
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong.'
      setError(message)
      setStage('error')
    }
  }

  // ── Personalized HTML — strip highlights when diff is off ──
  const displayPersonalizedHtml = useMemo(() => {
    if (!patch) return ''
    if (showDiff) return patch.personalizedHtml
    return patch.personalizedHtml
      .replace(/<style data-personalizer="highlight">[\s\S]*?<\/style>/g, '')
      .replace(/class="([^"]*)__lp_changed([^"]*)"/g, 'class="$1$2"')
  }, [patch, showDiff])

  // ── Render ──
  return (
    <div className="page">
      {/* ── Header ── */}
      <header className="top">
        <div className="badge">AI-Powered Personalization Engine</div>
        <h1 className="title">Match your ad message to your landing page.</h1>
        <p className="subtitle">
          Upload an ad creative and provide a landing page. Our AI analyzes both, then surgically rewrites
          only the safe zones — H1, hero subheadline, CTA, and supporting copy — grounded strictly in your ad's claims.
        </p>
      </header>

      {/* ── Pipeline progress (visible during run) ── */}
      {isRunning && (
        <div className="pipeline">
          {STAGES.map((s, i) => {
            const current = stageIndex(stage)
            const isDone = i < current
            const isActive = i === current
            return (
              <div key={s.key} style={{ display: 'flex', alignItems: 'center' }}>
                {i > 0 && <div className={`pipelineConnector${isDone ? ' done' : ''}`} />}
                <div className={`pipelineStep${isActive ? ' active' : ''}${isDone ? ' done' : ''}`}>
                  <div className="pipelineDot">
                    {isDone ? '✓' : isActive ? <span className="spinner" /> : s.num}
                  </div>
                  {s.label}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* ── Input panels ── */}
      <section className="inputs">
        {/* Ad creative */}
        <div className="card">
          <div className="cardHeader">
            <h2>Ad Creative</h2>
            <div className="segmented" role="tablist" aria-label="Ad creative input mode">
              <button type="button" className={adMode === 'upload' ? 'seg active' : 'seg'} onClick={() => setAdMode('upload')}>
                Image
              </button>
              <button type="button" className={adMode === 'url' ? 'seg active' : 'seg'} onClick={() => setAdMode('url')}>
                URL
              </button>
            </div>
          </div>

          {adMode === 'upload' ? (
            <div className="field">
              <label className="label">Upload ad image</label>
              <div
                className={`dropZone${dragOver ? ' dragOver' : ''}`}
                onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
                onDragLeave={() => setDragOver(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
              >
                <input
                  ref={fileInputRef}
                  className="dropZoneInput"
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleFile(e.currentTarget.files?.[0] ?? null)}
                  tabIndex={-1}
                />
                <div className="dropZoneIcon">📎</div>
                <div className="dropZoneText">
                  {adFile ? <strong>{adFile.name}</strong> : <><strong>Drop image here</strong> or click to browse</>}
                </div>
              </div>
              {adPreview && (
                <div className="imagePreview">
                  <img src={adPreview} alt="Ad preview" />
                </div>
              )}
              <div className="hint">Gemma 3 Vision will analyze the image to extract a structured ad brief.</div>
            </div>
          ) : (
            <div className="field">
              <label className="label">Ad image URL</label>
              <input
                className="input"
                type="url"
                placeholder="https://example.com/ad-banner.jpg"
                value={adUrl}
                onChange={(e) => setAdUrl(e.target.value)}
              />
              <div className="hint">Direct link to an ad image (JPG, PNG, WebP).</div>
            </div>
          )}
        </div>

        {/* Landing page */}
        <div className="card">
          <div className="cardHeader">
            <h2>Landing Page</h2>
            <div className="segmented" role="tablist" aria-label="Landing page input mode">
              <button type="button" className={landingMode === 'url' ? 'seg active' : 'seg'} onClick={() => setLandingMode('url')}>
                URL
              </button>
              <button type="button" className={landingMode === 'html' ? 'seg active' : 'seg'} onClick={() => setLandingMode('html')}>
                Paste HTML
              </button>
            </div>
          </div>

          {landingMode === 'url' ? (
            <div className="field">
              <label className="label">Landing page URL</label>
              <input
                className="input"
                type="url"
                placeholder="https://example.com/landing"
                value={landingUrl}
                onChange={(e) => setLandingUrl(e.target.value)}
              />
              <div className="hint">We'll fetch via CORS proxy. If blocked, we'll automatically switch to HTML paste.</div>
            </div>
          ) : (
            <div className="field">
              <label className="label">Landing page HTML</label>
              <textarea
                className="textarea"
                spellCheck={false}
                placeholder="Paste your landing page HTML here…"
                value={landingHtml}
                onChange={(e) => setLandingHtml(e.target.value)}
              />
              <div className="hint">Only safe zones are modified — layout and structure are never touched.</div>
            </div>
          )}
        </div>
      </section>

      {/* ── Generate button ── */}
      <section className="actions">
        <button className="primary" type="button" onClick={run} disabled={isRunning} id="generate-btn">
          {isRunning
            ? <><span className="spinner" style={{ marginRight: 8, verticalAlign: 'middle' }} />Processing…</>
            : 'Generate Personalized Landing Page'
          }
        </button>
        {error && (
          <div className="error" role="alert">
            {error}
            {stage === 'error' && (
              <button className="modalBtn" type="button" onClick={run} style={{ marginLeft: 'auto', flexShrink: 0 }}>
                Retry
              </button>
            )}
          </div>
        )}
      </section>

      {/* ── Results ── */}
      {patch && (
        <section className="output">
          {patch.warning && <div className="warning">⚠ {patch.warning}</div>}

          {/* Side-by-side preview */}
          <div className="previewGrid">
            <div className="previewCard">
              <div className="previewHeader">
                <span className="previewLabel previewLabelOriginal">Original</span>
              </div>
              <iframe
                className="frame"
                title="Original landing page"
                srcDoc={patch.originalHtml}
                sandbox="allow-same-origin"
              />
            </div>
            <div className="previewCard">
              <div className="previewHeader">
                <span className="previewLabel previewLabelPersonalized">Personalized</span>
                <button
                  className={`diffToggle${showDiff ? ' active' : ''}`}
                  type="button"
                  onClick={() => setShowDiff((v) => !v)}
                >
                  {showDiff ? 'Hide highlights' : 'Show highlights'}
                </button>
              </div>
              <iframe
                className="frame"
                title="Personalized landing page"
                srcDoc={displayPersonalizedHtml}
                sandbox="allow-same-origin"
              />
            </div>
          </div>

          {/* Rationale card */}
          <div className="rationale">
            <h2>Rationale</h2>
            <p className="rationaleTop">
              Every change is grounded strictly in the ad creative. Only safe zones were modified.
            </p>

            <div className="rationaleGrid">
              {/* Ad signals panel */}
              <div className="rationaleCard">
                <h3>Detected Ad Signals</h3>
                <dl className="dl">
                  {(
                    [
                      ['Headline', adSignals?.headline],
                      ['Offer', adSignals?.offer],
                      ['CTA', adSignals?.cta],
                      ['Tone', adSignals?.tone],
                      ['Audience', adSignals?.audience],
                      ['Theme', adSignals?.visualTheme],
                    ] as [string, string | undefined][]
                  ).map(([label, val]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{val || '—'}</dd>
                    </div>
                  ))}
                  <div>
                    <dt>Brand Color</dt>
                    <dd>
                      {adSignals?.brandColorHint ? (
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ width: 12, height: 12, borderRadius: 3, background: adSignals.brandColorHint, border: '1px solid rgba(255,255,255,0.15)', flexShrink: 0 }} />
                          {adSignals.brandColorHint}
                        </span>
                      ) : '—'}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Changes panel */}
              <div className="rationaleCard">
                <h3>What Changed</h3>
                {patch.changes.length ? (
                  <ul className="changes">
                    {patch.changes.map((c) => (
                      <li key={c.zone}>
                        <div className="changeZone">{c.zone}</div>
                        <div className="changeRow">
                          <span className="pill pillBefore">Before</span>
                          <span className="mono">{c.before || '—'}</span>
                        </div>
                        <div className="changeRow">
                          <span className="pill pillAfter">After</span>
                          <span className="mono">{c.after || '—'}</span>
                        </div>
                        <div className="why">{c.why}</div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="muted">No safe zones were confidently matched for rewriting.</p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}

export default App
