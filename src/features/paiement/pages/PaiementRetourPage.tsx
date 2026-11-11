// Page de redirection après paiement Wave — purement informative. Le webhook Wave
// (api/wave/webhook.ts) reste la SEULE source de vérité pour la confirmation du
// paiement et la création de la demande ; cette page ne fait aucun appel réseau.
interface PaiementRetourPageProps {
  succes: boolean
}

export function PaiementRetourPage({ succes }: PaiementRetourPageProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-soft px-6">
      <div className="max-w-sm w-full bg-surface-base border border-border rounded-lg shadow-level-1 p-8 text-center">
        <div className="text-4xl mb-4">{succes ? '💜' : '😔'}</div>
        <h1 className="font-display font-bold text-scale-lg text-text-primary mb-2">
          {succes ? 'Paiement en cours de confirmation' : "Le paiement n'a pas abouti"}
        </h1>
        <p className="font-body text-scale-sm text-text-secondary">
          {succes
            ? "Retourne sur WhatsApp : dès que ton paiement est confirmé, une sage-femme te contacte."
            : 'Retourne sur WhatsApp pour réessayer quand tu veux.'}
        </p>
      </div>
    </div>
  )
}
