import { useState } from 'react'
import { Button, Modal } from '@/components/ui'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'

function IconDownload(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
      <polyline points="7 10 12 15 17 10" />
      <line x1="12" y1="15" x2="12" y2="3" />
    </svg>
  )
}

export function InstallAppButton() {
  const { installed, canPromptInstall, isIOS, promptInstall } = useInstallPrompt()
  const [showIOSInstructions, setShowIOSInstructions] = useState(false)

  if (installed || (!canPromptInstall && !isIOS)) return null

  function handleClick() {
    if (canPromptInstall) {
      promptInstall()
    } else if (isIOS) {
      setShowIOSInstructions(true)
    }
  }

  return (
    <>
      <Button variant="secondary" fullWidth onClick={handleClick}>
        <IconDownload className="w-5 h-5" />
        Installer l'application sur l'écran d'accueil
      </Button>

      <Modal
        isOpen={showIOSInstructions}
        onClose={() => setShowIOSInstructions(false)}
        title="Installer l'application"
        cancelLabel="Fermer"
      >
        <ol className="list-decimal pl-5 flex flex-col gap-2">
          <li>Appuyez sur l'icône Partager en bas de l'écran Safari</li>
          <li>Faites défiler et sélectionnez « Sur l'écran d'accueil »</li>
          <li>Appuyez sur « Ajouter »</li>
        </ol>
      </Modal>
    </>
  )
}
