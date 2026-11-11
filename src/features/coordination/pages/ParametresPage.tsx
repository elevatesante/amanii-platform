import { useState, useEffect } from 'react'
import { Button, Skeleton } from '@/components/ui'
import { NotificationsToggle } from '@/components/NotificationsToggle'
import { useConfig } from '../hooks/useConfig'
import { useUpdateConfig } from '../hooks/useUpdateConfig'
import { useConfigAttribution } from '../hooks/useConfigAttribution'
import { useUpdateConfigAttribution } from '../hooks/useUpdateConfigAttribution'

interface ModeleMessageEditorProps {
  title: string
  hint?: string
  value: string | undefined
  isLoading: boolean
  isPending: boolean
  placeholder: string
  onSave: (valeur: string) => void
}

function ModeleMessageEditor({ title, hint, value, isLoading, isPending, placeholder, onSave }: ModeleMessageEditorProps) {
  const [draft, setDraft] = useState('')

  useEffect(() => {
    if (value !== undefined) setDraft(value)
  }, [value])

  const saveDisabled = draft === value || isPending

  return (
    <section aria-label={title} className="mb-8">
      <h2 className="font-display font-bold text-scale-md text-text-primary mb-1">{title}</h2>
      {hint && <p className="font-body text-scale-xs text-text-hint mb-3">{hint}</p>}

      {isLoading ? (
        <Skeleton className="h-32 rounded-lg" />
      ) : (
        <div className="flex flex-col gap-3">
          <textarea
            className="w-full px-4 py-3 rounded-lg border border-border bg-surface-base font-body text-scale-sm text-text-secondary resize-none focus:outline-none focus:ring-2 focus:ring-brand-primary"
            rows={6}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={placeholder}
          />
          <div>
            <Button
              variant="primary"
              disabled={saveDisabled}
              loading={isPending}
              onClick={() => onSave(draft)}
            >
              Enregistrer
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

export function ParametresPage() {
  const { data: modeleMessage, isLoading: isLoadingSatisfaction } = useConfig()
  const { mutate: updateConfig, isPending: isPendingSatisfaction } = useUpdateConfig()

  const { data: modeleAttribution, isLoading: isLoadingAttribution } = useConfigAttribution()
  const { mutate: updateConfigAttribution, isPending: isPendingAttribution } = useUpdateConfigAttribution()

  return (
    <div>
      <h1 className="font-display font-bold text-scale-xl text-text-primary mb-6">Paramètres</h1>

      <section aria-label="Notifications" className="mb-8">
        <h2 className="font-display font-bold text-scale-md text-text-primary mb-1">Notifications</h2>
        <p className="font-body text-scale-xs text-text-hint mb-3">
          Reçois une alerte dès qu'une nouvelle demande arrive.
        </p>
        <NotificationsToggle />
      </section>

      <ModeleMessageEditor
        title="Modèle du message de satisfaction"
        value={modeleMessage}
        isLoading={isLoadingSatisfaction}
        isPending={isPendingSatisfaction}
        placeholder="Saisir le modèle de message de satisfaction…"
        onSave={(valeur) => updateConfig({ valeur })}
      />

      <ModeleMessageEditor
        title="Modèle du message d'attribution"
        hint="Envoyé à la sage-femme quand une consultation lui est attribuée ou réassignée. Utilise {prenom} pour insérer automatiquement son prénom — le numéro de consultation, le contact et le motif sont ajoutés automatiquement en dessous."
        value={modeleAttribution}
        isLoading={isLoadingAttribution}
        isPending={isPendingAttribution}
        placeholder="Saisir le modèle de message d'attribution…"
        onSave={(valeur) => updateConfigAttribution({ valeur })}
      />
    </div>
  )
}
