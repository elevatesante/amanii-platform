import { useState } from 'react'
import { useAuth } from '@/features/auth/hooks/useAuth'

const KEYPAD = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'] as const
const PIN_LENGTH = 4

export function LoginForm({ expirationMessage }: { expirationMessage?: string }) {
  const { signIn } = useAuth()
  const [mode, setMode] = useState<'sf' | 'coord'>('sf')

  // Mode SF (téléphone + PIN)
  const [phone, setPhone] = useState('')
  const [pin, setPin] = useState('')

  // Mode coordinatrice (email + mot de passe)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const phoneDigits = phone.replace(/\D/g, '')
  const canSubmitSf = phoneDigits.length >= 8 && pin.length === PIN_LENGTH
  const canSubmitCoord = email.trim() !== '' && password.trim() !== ''

  async function submitSf(currentPhone: string, currentPin: string) {
    setError('')
    setLoading(true)
    const loginEmail = `${currentPhone.replace(/\D/g, '')}@amanii.app`
    try {
      await signIn(loginEmail, currentPin)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Une erreur est survenue.')
      setPin('')
    } finally {
      setLoading(false)
    }
  }

  async function submitCoord() {
    setError('')
    setLoading(true)
    try {
      await signIn(email.trim(), password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Identifiants incorrects.')
    } finally {
      setLoading(false)
    }
  }

  const handleKey = (key: string) => {
    if (loading) return
    if (key === '⌫') {
      setPin((p) => p.slice(0, -1))
      return
    }
    if (pin.length >= PIN_LENGTH) return
    const newPin = pin + key
    setPin(newPin)
    if (newPin.length === PIN_LENGTH && phoneDigits.length >= 8) {
      submitSf(phone, newPin)
    }
  }

  function switchMode(next: 'sf' | 'coord') {
    setMode(next)
    setError('')
    setPin('')
    setPhone('')
    setEmail('')
    setPassword('')
  }

  return (
    <div className="flex flex-col gap-6 w-full max-w-sm">
      {expirationMessage && (
        <div className="rounded-md bg-warning-light border border-warning px-4 py-3 text-scale-sm text-warning">
          {expirationMessage}
        </div>
      )}

      {mode === 'sf' ? (
        <>
          {/* Numéro de téléphone */}
          <div className="flex flex-col gap-2">
            <label htmlFor="phone" className="text-scale-sm font-medium text-text-primary">
              Numéro de téléphone
            </label>
            <input
              id="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/[^0-9+\s()-]/g, ''))}
              disabled={loading}
              placeholder="07 00 00 00 00"
              className="h-12 rounded-xl border border-border px-4 text-scale-base text-text-primary bg-surface-base focus:outline-none focus:border-brand-primary disabled:opacity-40 text-center tracking-widest"
            />
          </div>

          {/* Affichage du PIN */}
          <div className="flex flex-col gap-3 items-center">
            <label className="text-scale-sm font-medium text-text-primary self-start">
              Code PIN
            </label>
            <div className="flex gap-5">
              {Array.from({ length: PIN_LENGTH }).map((_, i) => (
                <div
                  key={i}
                  className={`w-5 h-5 rounded-full border-2 transition-all duration-150 ${
                    i < pin.length
                      ? 'bg-brand-primary border-brand-primary scale-110'
                      : 'border-border'
                  }`}
                />
              ))}
            </div>
          </div>

          {/* Clavier numérique */}
          <div className="grid grid-cols-3 gap-3">
            {KEYPAD.map((key, i) =>
              key === '' ? (
                <div key={i} />
              ) : (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleKey(key)}
                  disabled={loading}
                  className={`h-14 rounded-2xl font-display font-bold text-scale-lg transition-colors select-none flex items-center justify-center disabled:opacity-40
                    ${
                      key === '⌫'
                        ? 'bg-transparent text-text-secondary hover:text-brand-primary active:text-brand-primary'
                        : 'bg-surface-soft text-text-primary hover:bg-surface-lavender active:bg-brand-primary active:text-white'
                    }`}
                >
                  {key}
                </button>
              ),
            )}
          </div>

          {error && (
            <p className="text-scale-sm text-error text-center" role="alert">{error}</p>
          )}

          <button
            type="button"
            onClick={() => submitSf(phone, pin)}
            disabled={!canSubmitSf || loading}
            className="h-11 rounded-full bg-brand-primary text-text-on-primary font-display font-bold text-scale-base disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Connexion...
              </>
            ) : (
              'Se connecter'
            )}
          </button>

          <button
            type="button"
            onClick={() => switchMode('coord')}
            className="text-scale-sm text-text-hint text-center hover:text-brand-primary transition-colors"
          >
            Espace coordinatrice / admin
          </button>
        </>
      ) : (
        <>
          {/* Email */}
          <div className="flex flex-col gap-2">
            <label htmlFor="email" className="text-scale-sm font-medium text-text-primary">
              Adresse e-mail
            </label>
            <input
              id="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={loading}
              placeholder="prenom@amanii.app"
              className="h-12 rounded-xl border border-border px-4 text-scale-base text-text-primary bg-surface-base focus:outline-none focus:border-brand-primary disabled:opacity-40"
            />
          </div>

          {/* Mot de passe */}
          <div className="flex flex-col gap-2">
            <label htmlFor="password" className="text-scale-sm font-medium text-text-primary">
              Mot de passe
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && canSubmitCoord) submitCoord() }}
              disabled={loading}
              placeholder="••••••••"
              className="h-12 rounded-xl border border-border px-4 text-scale-base text-text-primary bg-surface-base focus:outline-none focus:border-brand-primary disabled:opacity-40"
            />
          </div>

          {error && (
            <p className="text-scale-sm text-error text-center" role="alert">{error}</p>
          )}

          <button
            type="button"
            onClick={submitCoord}
            disabled={!canSubmitCoord || loading}
            className="h-11 rounded-full bg-brand-primary text-text-on-primary font-display font-bold text-scale-base disabled:opacity-40 flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                Connexion...
              </>
            ) : (
              'Se connecter'
            )}
          </button>

          <button
            type="button"
            onClick={() => switchMode('sf')}
            className="text-scale-sm text-text-hint text-center hover:text-brand-primary transition-colors"
          >
            ← Retour connexion sage-femme
          </button>
        </>
      )}
    </div>
  )
}
