import { useState } from 'react'
import { format, parseISO } from 'date-fns'
import { fr } from 'date-fns/locale'
import { Button, toast } from '@/components/ui'
import { formatCentreLigne, isSsuSaj } from '@/lib/utils'
import type { CentreOriente } from '../types'

interface SatisfactionMessageProps {
  tel: string // @sensitive — ne jamais afficher en clair dans le JSX
  centresOrientes: CentreOriente[] | null
  modeleMessage: string
  suiviRecommande?: boolean
  dateSuiviSuggeree?: string | null
  sfPrenom?: string | null
  sfNom?: string | null
  onAfficher?: () => void
}

function assemblerMessage(
  modele: string,
  centres: CentreOriente[] | null,
  suiviRecommande: boolean,
  dateSuiviSuggeree: string | null,
  sfPrenom: string | null,
  sfNom: string | null,
): string {
  let message = modele
  if (centres && centres.length > 0) {
    const listeCentres = centres
      .map((c) => {
        const ligne = `${isSsuSaj(c.nom) ? '💜 ' : ''}${formatCentreLigne(c)}`
        return `${c.telephone ? `${ligne} — Tél: ${c.telephone}` : ligne}${c.carte ? `\n📍 Position : ${c.carte}` : ''}`
      })
      .join('\n')
    message += `\n\nCentres d'orientation :\n${listeCentres}`
  }
  if (suiviRecommande && dateSuiviSuggeree) {
    const dateFormatee = format(parseISO(dateSuiviSuggeree), 'd MMMM yyyy', { locale: fr })
    message += `\n\nProchain suivi prévu le : ${dateFormatee}`
    const sfNomComplet = [sfPrenom, sfNom].filter(Boolean).join(' ')
    if (sfNomComplet) message += `\n(Suivi prescrit par ${sfNomComplet})`
  }
  return message
}

export function SatisfactionMessage({
  tel,
  centresOrientes,
  modeleMessage,
  suiviRecommande = false,
  dateSuiviSuggeree = null,
  sfPrenom = null,
  sfNom = null,
  onAfficher,
}: SatisfactionMessageProps) {
  const [affiche, setAffiche] = useState(false)
  const messageAssemble = assemblerMessage(modeleMessage, centresOrientes, suiviRecommande, dateSuiviSuggeree, sfPrenom, sfNom)

  function handleAfficher() {
    setAffiche(true)
    onAfficher?.()
  }

  function handleCopierMessage() {
    navigator.clipboard.writeText(messageAssemble).then(() => {
      toast.success('Message copié !')
    }).catch(() => {
      toast.error('Impossible de copier le message.')
    })
  }

  function handleCopierNumero() {
    // @sensitive — uniquement passé à clipboard, jamais affiché ni loggé
    navigator.clipboard.writeText(tel).then(() => {
      toast.success('Numéro copié !')
    }).catch(() => {
      toast.error('Impossible de copier le numéro.')
    })
  }

  if (!affiche) {
    return (
      <div data-testid="satisfaction-message">
        <Button variant="ghost" onClick={handleAfficher} style={{ minHeight: 44 }}>
          Afficher le message de satisfaction
        </Button>
      </div>
    )
  }

  return (
    <div data-testid="satisfaction-message" className="flex flex-col gap-2">
      <pre className="whitespace-pre-wrap font-body text-scale-sm text-text-primary bg-surface-soft border border-border rounded-lg p-3">
        {messageAssemble}
      </pre>
      <div className="flex gap-2 flex-wrap">
        <Button variant="ghost" onClick={handleCopierMessage} style={{ minHeight: 44 }}>
          Copier le message de satisfaction
        </Button>
        <Button variant="ghost" size="sm" onClick={handleCopierNumero} style={{ minHeight: 44 }}>
          Copier le numéro
        </Button>
      </div>
    </div>
  )
}
