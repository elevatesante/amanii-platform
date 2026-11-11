// PDF du contrat, généré dans le navigateur à partir de la ligne contrats_sf (rien de stocké).
import {
  CONTRAT_BLOCS, PARTIE_AMANII, PERIODE_LIBELLE, partieSageFemme, mentionSignature,
  formatDateSignature, type InfosSignataire,
} from './texteContrat'

const VIOLET: [number, number, number] = [91, 42, 134]
const ROSE: [number, number, number] = [214, 64, 138]
const NOIR: [number, number, number] = [34, 34, 34]

async function chargerLogo(): Promise<{ data: string; ratio: number } | null> {
  try {
    const blob = await (await fetch('/amanii-logo.png')).blob()
    const data = await new Promise<string>((res, rej) => {
      const r = new FileReader()
      r.onload = () => res(r.result as string)
      r.onerror = rej
      r.readAsDataURL(blob)
    })
    const ratio = await new Promise<number>((res) => {
      const img = new Image()
      img.onload = () => res(img.height / img.width)
      img.onerror = () => res(0.5)
      img.src = data
    })
    return { data, ratio }
  } catch {
    return null
  }
}

export async function telechargerContratPdf(infos: InfosSignataire, nomFichier: string) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const MARGE = 18
  const LARGEUR = 210 - 2 * MARGE
  const BAS = 297 - 20
  let y = 18

  const sautSiBesoin = (h: number) => {
    if (y + h > BAS) { doc.addPage(); y = 20 }
  }

  // Texte avec segments **gras**, renvoyé à la ligne mot par mot.
  const paragraphe = (texte: string, opts: { taille?: number; x?: number; largeur?: number; couleur?: [number, number, number]; interligne?: number } = {}) => {
    const taille = opts.taille ?? 10.5
    const x0 = opts.x ?? MARGE
    const largeur = opts.largeur ?? LARGEUR
    const interligne = opts.interligne ?? taille * 0.48
    doc.setFontSize(taille)
    doc.setTextColor(...(opts.couleur ?? NOIR))
    const mots: { t: string; gras: boolean }[] = []
    texte.split('**').forEach((morceau, i) => {
      morceau.split(/(\s+)/).filter((m) => m.length > 0).forEach((m) => mots.push({ t: m, gras: i % 2 === 1 }))
    })
    // Chaque ligne = suite de morceaux de même style, dessinés d'un bloc (espaces compris).
    // Largeur sans crénage : c'est ainsi que les lecteurs PDF affichent le texte (avec le
    // crénage, getTextWidth sous-estime et les mots en gras chevauchent le mot d'avant).
    const largeurDe = (t: string, gras: boolean) => {
      doc.setFont('helvetica', gras ? 'bold' : 'normal')
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (doc as any).getStringUnitWidth(t, { kerning: {} }) * doc.getFontSize() / doc.internal.scaleFactor
    }
    const dessinerLigne = (runs: { t: string; gras: boolean }[]) => {
      sautSiBesoin(interligne)
      let x = x0
      for (const r of runs) {
        const debut = largeurDe(r.t.slice(0, r.t.length - r.t.trimStart().length), r.gras)
        doc.text(r.t.trim(), x + debut, y)
        x += largeurDe(r.t, r.gras)
        // Petite marge quand un mot gras suit (ou précède) un espace : évite qu'ils se touchent.
        if (/\s$/.test(r.t)) x += 0.7
      }
    }
    let ligne: { t: string; gras: boolean }[] = []
    let largeurLigne = 0
    for (let i = 0; i < mots.length; i++) {
      const { t, gras } = mots[i]
      const espace = /^\s+$/.test(t)
      if (espace && ligne.length === 0) continue
      const w = largeurDe(t, gras)
      // La ponctuation collée au mot précédent ne passe jamais seule à la ligne.
      const colle = /^[,.;:)»]/.test(t) && i > 0 && !/^\s+$/.test(mots[i - 1].t)
      if (!espace && !colle && largeurLigne + w > largeur && ligne.length > 0) {
        while (ligne.length && /^\s+$/.test(ligne[ligne.length - 1].t)) ligne.pop()
        dessinerLigne(ligne)
        y += interligne
        ligne = []
        largeurLigne = 0
      }
      const dernier = ligne[ligne.length - 1]
      if (dernier && dernier.gras === gras) dernier.t += t
      else ligne.push({ t, gras })
      largeurLigne += w
    }
    if (ligne.length) dessinerLigne(ligne)
    y += interligne + 1.8
  }

  const logo = await chargerLogo()
  if (logo) {
    const w = 45
    doc.addImage(logo.data, 'PNG', (210 - w) / 2, y, w, w * logo.ratio)
    y += w * logo.ratio + 6
  }
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.setTextColor(...VIOLET)
  doc.text('CONTRAT DE PARTENARIAT', 105, y, { align: 'center' })
  y += 7
  doc.setFontSize(13)
  doc.text('SAGE-FEMME - AMANII', 105, y, { align: 'center' })
  y += 6
  doc.setFont('helvetica', 'italic')
  doc.setFontSize(10.5)
  doc.setTextColor(...ROSE)
  doc.text(PERIODE_LIBELLE.charAt(0).toUpperCase() + PERIODE_LIBELLE.slice(1), 105, y, { align: 'center' })
  y += 10

  const titre = (t: string) => {
    sautSiBesoin(14)
    y += 2
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(12)
    doc.setTextColor(...VIOLET)
    doc.text(t, MARGE, y)
    y += 2
    doc.setDrawColor(231, 214, 242)
    doc.line(MARGE, y, MARGE + LARGEUR, y)
    y += 5.5
  }

  titre('Entre les soussignées')
  paragraphe(PARTIE_AMANII)
  paragraphe('Et :')
  partieSageFemme(infos).forEach((l) => paragraphe(l, { interligne: 5 }))

  for (const bloc of CONTRAT_BLOCS) {
    if (bloc.type === 'titre') titre(bloc.texte)
    else if (bloc.type === 'p') paragraphe(bloc.texte)
    else if (bloc.type === 'puce') {
      sautSiBesoin(6)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10.5)
      doc.setTextColor(...ROSE)
      doc.text('•', MARGE + 2, y)
      paragraphe(bloc.texte, { x: MARGE + 6, largeur: LARGEUR - 6 })
    } else {
      const colW = LARGEUR / bloc.lignes[0].length
      bloc.lignes.forEach((ligne, r) => {
        sautSiBesoin(8)
        if (r === 0) {
          doc.setFillColor(243, 234, 249)
          doc.rect(MARGE, y - 5, LARGEUR, 7.5, 'F')
        }
        doc.setDrawColor(217, 199, 232)
        doc.rect(MARGE, y - 5, LARGEUR, 7.5)
        ligne.forEach((cell, c) => {
          doc.setFont('helvetica', r === 0 ? 'bold' : 'normal')
          doc.setFontSize(10)
          doc.setTextColor(...(r === 0 ? VIOLET : NOIR))
          doc.text(cell, MARGE + c * colW + 3, y)
        })
        y += 7.5
      })
      y += 3
    }
  }

  titre('12. Acceptation')
  paragraphe(`Fait à Abidjan, le **${infos.signe_le ? formatDateSignature(infos.signe_le).split(' à ')[0] : '..............................'}**`)
  paragraphe(`**Pour Amanii :** Sophie Tall, Directrice`)
  paragraphe(`**La Sage-femme :** ${infos.nom_complet ?? ''}`)
  y += 2
  paragraphe(mentionSignature(infos), { taille: 9.5, couleur: ROSE })

  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(8.5)
    doc.setTextColor(150, 150, 150)
    doc.text(`Contrat de partenariat Sage-femme - Amanii · page ${i}/${pages}`, 105, 290, { align: 'center' })
  }

  doc.save(nomFichier)
}

export function nomFichierContrat(nom: string | null) {
  const base = (nom ?? 'sage-femme').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_')
  return `Contrat_Amanii_${base}.pdf`
}
