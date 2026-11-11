import { useState } from 'react'
import { Modal, toast } from '@/components/ui'
import { supabase } from '@/lib/supabase'

// Mode « pin » pour les SF (4 chiffres, connexion téléphone + PIN), « mot_de_passe » pour
// coordinatrices et admin. La vérification de l'ancien code et les règles (code trivial,
// longueur) sont faites côté serveur par la RPC changer_mon_code (migration 073).
type Mode = 'pin' | 'mot_de_passe'

const MESSAGES: Record<string, string> = {
  ANCIEN_CODE_INCORRECT: 'Le code actuel est incorrect.',
  NOUVEAU_IDENTIQUE: 'Le nouveau code doit être différent de l’actuel.',
  CODE_INVALIDE: 'Le code doit contenir exactement 4 chiffres.',
  CODE_TROP_SIMPLE: 'Ce code est trop simple (ex. 0000 ou 1234). Choisissez-en un autre.',
  MOT_DE_PASSE_TROP_COURT: 'Le mot de passe doit contenir au moins 8 caractères.',
  NON_CONNECTE: 'Votre session a expiré, reconnectez-vous.',
}

function messageErreur(message: string): string {
  const code = Object.keys(MESSAGES).find(k => message.includes(k))
  return code ? MESSAGES[code] : 'Une erreur est survenue. Veuillez réessayer.'
}

export function ChangerCodeModal({ isOpen, onClose, mode }: { isOpen: boolean; onClose: () => void; mode: Mode }) {
  const [ancien, setAncien] = useState('')
  const [nouveau, setNouveau] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [erreur, setErreur] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  const estPin = mode === 'pin'
  const libelle = estPin ? 'code' : 'mot de passe'
  const valide = estPin
    ? /^\d{4}$/.test(ancien) && /^\d{4}$/.test(nouveau) && nouveau === confirmation
    : ancien.length > 0 && nouveau.length >= 8 && nouveau === confirmation

  function fermer() {
    setAncien(''); setNouveau(''); setConfirmation(''); setErreur(null)
    onClose()
  }

  async function valider() {
    if (nouveau !== confirmation) { setErreur(`Les deux ${libelle}s ne correspondent pas.`); return }
    setEnCours(true)
    setErreur(null)
    const { error } = await supabase.rpc('changer_mon_code', { p_ancien: ancien, p_nouveau: nouveau })
    setEnCours(false)
    if (error) { setErreur(messageErreur(error.message)); return }
    toast.success(estPin ? 'Votre code a été changé.' : 'Votre mot de passe a été changé.')
    fermer()
  }

  const champ = (label: string, value: string, onChange: (v: string) => void, autoComplete: string) => (
    <div>
      <label className="block font-body text-scale-sm text-text-primary mb-1">{label}</label>
      <input
        type="password"
        inputMode={estPin ? 'numeric' : undefined}
        pattern={estPin ? '[0-9]*' : undefined}
        maxLength={estPin ? 4 : undefined}
        autoComplete={autoComplete}
        value={value}
        onChange={e => { onChange(estPin ? e.target.value.replace(/\D/g, '') : e.target.value); setErreur(null) }}
        className="w-full h-12 px-3 bg-surface-soft border border-border rounded-lg font-body text-scale-base text-text-primary tracking-widest focus:outline-none focus:border-brand-primary"
      />
    </div>
  )

  return (
    <Modal
      isOpen={isOpen}
      onClose={fermer}
      title={estPin ? 'Changer mon code' : 'Changer mon mot de passe'}
      confirmLabel="Enregistrer"
      onConfirm={valider}
      loading={enCours}
      confirmDisabled={!valide}
    >
      <div className="flex flex-col gap-4">
        {champ(estPin ? 'Code actuel' : 'Mot de passe actuel', ancien, setAncien, 'current-password')}
        {champ(estPin ? 'Nouveau code (4 chiffres)' : 'Nouveau mot de passe (8 caractères minimum)', nouveau, setNouveau, 'new-password')}
        {champ(estPin ? 'Confirmer le nouveau code' : 'Confirmer le nouveau mot de passe', confirmation, setConfirmation, 'new-password')}
        {erreur && <p className="font-body text-scale-sm text-error" role="alert">{erreur}</p>}
      </div>
    </Modal>
  )
}
