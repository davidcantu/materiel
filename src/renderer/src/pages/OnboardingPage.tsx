import { useState } from 'react'
import type { AppMode } from '../../../shared/app-mode'
import { PLATFORMS, PLATFORM_LABELS, type Platform } from '../../../shared/platforms'
import { BrandLogo } from '../components/BrandLogo'

type OnboardingPageProps = {
  onComplete: () => void
}

export function OnboardingPage({ onComplete }: OnboardingPageProps): React.JSX.Element {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [appMode, setAppMode] = useState<AppMode>('simple')
  const [platforms, setPlatforms] = useState<Platform[]>([...PLATFORMS])
  const [trackAmmo, setTrackAmmo] = useState(true)
  const [trackLoads, setTrackLoads] = useState(false)
  const [trackValue, setTrackValue] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function togglePlatform(platform: Platform): void {
    setPlatforms((prev) => {
      if (prev.includes(platform)) {
        if (prev.length === 1) return prev
        return prev.filter((p) => p !== platform)
      }
      return [...prev, platform]
    })
  }

  function chooseMode(mode: AppMode): void {
    setAppMode(mode)
    if (mode === 'simple') {
      setTrackLoads(false)
    }
    setStep(2)
  }

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault()
    setError(null)
    if (platforms.length === 0) {
      setError('Select at least one firearm type.')
      return
    }

    setBusy(true)
    try {
      await window.api.updateProfile({
        appMode,
        trackedPlatforms: platforms,
        trackAmmo,
        trackLoads: appMode === 'advanced' ? trackLoads : false,
        trackValue,
        onboardingComplete: true
      })
      onComplete()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save preferences')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="welcome-gate">
      <div className="welcome-panel onboarding-panel">
        <div className="welcome-brand welcome-brand-with-logo">
          <BrandLogo className="brand-logo-welcome" alt="" />
          <h1 className="welcome-title">Set Up Materiel</h1>
          <p className="welcome-tagline">
            {step === 1
              ? 'What do you want Materiel for first?'
              : step === 2
                ? 'Which platforms?'
                : 'A few tracking preferences'}
          </p>
        </div>

        {step === 1 ? (
          <div className="onboarding-form">
            <div className="chip-row" role="group" aria-label="App mode">
              <button type="button" className="chip" onClick={() => chooseMode('simple')}>
                Track wear simply
              </button>
              <button type="button" className="chip" onClick={() => chooseMode('advanced')}>
                Full builds &amp; inventory
              </button>
            </div>
            <p className="welcome-hint">
              Simple hides Builds and focuses on barrels and firearms. You can switch later in
              Settings — data is kept either way.
            </p>
          </div>
        ) : null}

        {step === 2 ? (
          <form
            className="welcome-form onboarding-form"
            onSubmit={(e) => {
              e.preventDefault()
              setStep(3)
            }}
          >
            <fieldset className="type-picker">
              <legend className="field-label">
                {appMode === 'simple'
                  ? 'Barrel / Bolt rifle / Pistol / AR'
                  : 'Which firearm types do you want to track?'}
              </legend>
              <div className="chip-row">
                {PLATFORMS.map((platform) => (
                  <button
                    key={platform}
                    type="button"
                    className={`chip${platforms.includes(platform) ? ' active' : ''}`}
                    onClick={() => togglePlatform(platform)}
                  >
                    {PLATFORM_LABELS[platform]}
                  </button>
                ))}
              </div>
            </fieldset>
            <div className="welcome-actions">
              <button type="button" className="btn-ghost" onClick={() => setStep(1)}>
                Back
              </button>
              <button type="submit" className="btn-primary">
                Continue
              </button>
            </div>
          </form>
        ) : null}

        {step === 3 ? (
          <form className="welcome-form onboarding-form" onSubmit={(e) => void handleSubmit(e)}>
            <label className="toggle-row onboarding-toggle">
              <input
                type="checkbox"
                checked={trackAmmo}
                onChange={(e) => setTrackAmmo(e.target.checked)}
              />
              <span>Track ammo lots?</span>
            </label>

            {appMode === 'advanced' ? (
              <label className="toggle-row onboarding-toggle">
                <input
                  type="checkbox"
                  checked={trackLoads}
                  onChange={(e) => setTrackLoads(e.target.checked)}
                />
                <span>Track load details (reloaders)</span>
              </label>
            ) : (
              <p className="welcome-hint">Load recipes stay in Advanced mode.</p>
            )}

            <label className="toggle-row onboarding-toggle">
              <input
                type="checkbox"
                checked={trackValue}
                onChange={(e) => setTrackValue(e.target.checked)}
              />
              <span>Track inventory values?</span>
            </label>

            <p className="welcome-hint">
              You can change mode and tracking anytime in Settings. Simple only hides Builds.
            </p>

            <div className="welcome-actions">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setStep(2)}
                disabled={busy}
              >
                Back
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                {busy ? 'Saving…' : 'Continue'}
              </button>
            </div>
          </form>
        ) : null}

        {error ? <p className="form-error welcome-error">{error}</p> : null}
      </div>
    </div>
  )
}
