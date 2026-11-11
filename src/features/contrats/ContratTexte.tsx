import { CONTRAT_BLOCS, PARTIE_AMANII, PERIODE_LIBELLE, partieSageFemme, type InfosSignataire } from './texteContrat'

export function TexteRiche({ texte }: { texte: string }) {
  return (
    <>
      {texte.split('**').map((m, i) => (i % 2 === 1 ? <strong key={i}>{m}</strong> : <span key={i}>{m}</span>))}
    </>
  )
}

// Le contrat complet, lisible dans l'appli (même texte que le PDF).
export function ContratTexte({ infos }: { infos: InfosSignataire }) {
  return (
    <div className="font-body text-scale-sm text-text-primary leading-relaxed">
      <p className="font-display font-bold text-scale-md text-brand-primary text-center">Contrat de partenariat Sage-femme – Amanii</p>
      <p className="text-center italic text-text-secondary mb-4">{PERIODE_LIBELLE.charAt(0).toUpperCase() + PERIODE_LIBELLE.slice(1)}</p>

      <h3 className="font-display font-bold text-brand-primary mt-4 mb-1.5">Entre les soussignées</h3>
      <p className="mb-2"><TexteRiche texte={PARTIE_AMANII} /></p>
      <p className="mb-1">Et :</p>
      {partieSageFemme(infos).map((l, i) => <p key={i}><TexteRiche texte={l} /></p>)}

      {CONTRAT_BLOCS.map((b, i) => {
        if (b.type === 'titre') return <h3 key={i} className="font-display font-bold text-brand-primary mt-4 mb-1.5">{b.texte}</h3>
        if (b.type === 'p') return <p key={i} className="mb-2"><TexteRiche texte={b.texte} /></p>
        if (b.type === 'puce') return <p key={i} className="mb-1 pl-4 -indent-3">• <TexteRiche texte={b.texte} /></p>
        return (
          <table key={i} className="w-full my-2 text-scale-xs border border-border">
            <tbody>
              {b.lignes.map((l, r) => (
                <tr key={r} className={r === 0 ? 'bg-surface-lavender font-bold text-brand-primary' : ''}>
                  {l.map((c, k) => <td key={k} className="border border-border px-2 py-1">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
    </div>
  )
}
