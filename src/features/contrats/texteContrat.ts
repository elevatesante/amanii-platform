// Texte du contrat de partenariat sage-femme (Sophietall, 2026-10-26).
// Repris du contrat pilote de septembre (~/Documents/Amanii - generateur contrats SF/contrat.js),
// nouvelle période du 26 octobre au 15 décembre 2026. Rémunération : 900 F par échange (offre
// unique, migration 080), puis 900 F le Conseil / 1 800 F l'Écoute au retour des deux séances
// (Sophietall, 2026-10-28, migration 083). Sert à la fois à l'affichage dans l'appli et au PDF.

export const PERIODE_CONTRAT = '2026-10-26_2026-12-15'
export const PERIODE_LIBELLE = 'du 26 octobre au 15 décembre 2026'

export interface InfosSignataire {
  nom_complet: string | null
  numero_ordre: string | null
  experience: string | null
  etablissement: string | null
  ville: string | null
  telephone: string | null
  signe_le: string | null
}

// Un segment en gras s'écrit **comme ceci**.
export type BlocContrat =
  | { type: 'titre'; texte: string }
  | { type: 'p'; texte: string }
  | { type: 'puce'; texte: string }
  | { type: 'tableau'; lignes: string[][] }

export const CONTRAT_BLOCS: BlocContrat[] = [
  { type: 'titre', texte: '1. Objet du contrat' },
  { type: 'p', texte: `Ce contrat fixe les règles de la collaboration entre Amanii et la Sage-femme, ${PERIODE_LIBELLE}.` },
  { type: 'p', texte: 'La Sage-femme réalise des téléconseils à distance, par appel, auprès des utilisatrices d\'Amanii. Les demandes lui arrivent par l\'application Amanii.' },

  { type: 'titre', texte: '2. Nature des échanges' },
  { type: 'p', texte: 'Chaque échange est une séance au téléphone, de l\'un de ces deux types :' },
  { type: 'puce', texte: '**Conseil (15 minutes), santé sexuelle et reproductive :** répondre aux questions de santé, donner des informations et des orientations générales, conseiller des produits vendus sans ordonnance.' },
  { type: 'puce', texte: '**Écoute (30 minutes), bien-être mental :** offrir un moment d\'écoute bienveillante et accompagner la patiente dans ce qui la préoccupe.' },
  { type: 'p', texte: '**Cadre à respecter :** aucune ordonnance n\'est délivrée. Les échanges servent uniquement à informer, écouter et orienter. Si la situation le demande, la Sage-femme oriente la patiente vers un centre de santé ou les urgences.' },

  { type: 'titre', texte: '3. Disponibilités : au moins 2 heures par semaine' },
  { type: 'p', texte: 'Chaque semaine, la Sage-femme est disponible **au moins 2 heures au total** (pas 2 heures par jour : 2 heures pour toute la semaine). Elle choisit librement les jours et les heures qui l\'arrangent, **du lundi au dimanche**, en un seul bloc ou en plusieurs petits moments. Pendant ces heures, elle est joignable et prête à accepter les demandes.' },
  { type: 'tableau', lignes: [
    ['Exemple', 'Créneau', 'Durée'],
    ['Lundi', '19 h - 20 h', '1 heure'],
    ['Mercredi', '12 h - 12 h 30', '30 minutes'],
    ['Samedi', '9 h - 9 h 30', '30 minutes'],
    ['Total de la semaine', '', '2 heures'],
  ] },
  { type: 'p', texte: '**Mettre à jour ses disponibilités chaque semaine :** la Sage-femme indique dans l\'application Amanii les créneaux où elle sera disponible la semaine suivante. Si l\'application n\'est pas à jour, elle ne reçoit pas de demandes.' },

  { type: 'titre', texte: '4. Déroulement des appels' },
  { type: 'puce', texte: 'La Sage-femme reçoit les demandes des patientes dans l\'application Amanii.' },
  { type: 'puce', texte: 'Quand elle accepte une demande, elle s\'engage à **appeler la patiente dans les 15 minutes**. La patiente attend cet appel : un retard la fait souvent abandonner.' },
  { type: 'puce', texte: 'Si elle ne peut pas appeler dans les 15 minutes, elle n\'accepte pas la demande : elle sera proposée à une autre sage-femme.' },
  { type: 'puce', texte: 'Les appels se font uniquement par la ligne dédiée (SIM) fournie par Amanii.' },
  { type: 'puce', texte: 'Après chaque appel, elle remplit dans l\'application le compte rendu : âge de la patiente, motif, suite donnée ou accompagnement.' },

  { type: 'titre', texte: '5. Engagements de la Sage-femme' },
  { type: 'puce', texte: 'avoir une attitude bienveillante, professionnelle et sans jugement ;' },
  { type: 'puce', texte: 'représenter Amanii avec sérieux et respect, et respecter les standards Amanii ;' },
  { type: 'puce', texte: 'garantir la confidentialité totale des échanges ;' },
  { type: 'puce', texte: 'ne pas demander d\'informations qui permettent d\'identifier la patiente (nom, prénom, etc.) ;' },
  { type: 'puce', texte: 'ne pas donner son numéro personnel aux patientes ;' },
  { type: 'puce', texte: 'mettre à jour ses disponibilités dans l\'application chaque semaine (au moins 2 heures) ;' },
  { type: 'puce', texte: 'appeler la patiente dans les 15 minutes après avoir accepté une demande.' },

  { type: 'titre', texte: '6. Rémunération' },
  { type: 'p', texte: 'La Sage-femme est payée pour chaque échange réalisé : **900 FCFA pour un Conseil** (15 minutes) et **1 800 FCFA pour une Écoute** (30 minutes).' },
  { type: 'p', texte: '**Date de paiement :** les échanges d\'un mois sont payés **au plus tard le 4 du mois suivant**. Exemple : les échanges de novembre sont payés au plus tard le 4 décembre.' },

  { type: 'titre', texte: '7. Confidentialité' },
  { type: 'puce', texte: 'Aucune donnée personnelle permettant d\'identifier une patiente n\'est collectée.' },
  { type: 'puce', texte: 'Le contenu des échanges reste strictement confidentiel, pendant et après le contrat.' },
  { type: 'puce', texte: 'La Sage-femme respecte les règles d\'éthique de sa profession.' },

  { type: 'titre', texte: '8. Qualité et fin de la collaboration' },
  { type: 'p', texte: 'La Sage-femme respecte les standards Amanii (écoute, clarté, bienveillance) et le cadre non médicalisé décrit à l\'article 2. En cas de manquements répétés à ce contrat, Amanii peut mettre fin à la collaboration.' },

  { type: 'titre', texte: '9. Retours d\'expérience' },
  { type: 'p', texte: 'La Sage-femme partage ses retours sur les échanges, signale les difficultés rencontrées et propose des améliorations. Amanii peut organiser des points de suivi.' },

  { type: 'titre', texte: '10. Durée' },
  { type: 'p', texte: `Le contrat court **${PERIODE_LIBELLE}**. Il pourra être renouvelé d'un commun accord.` },

  { type: 'titre', texte: '11. Nature du partenariat' },
  { type: 'p', texte: 'La Sage-femme intervient en tant que prestataire indépendante. Ce contrat n\'est pas un contrat de travail salarié.' },
]

export const PARTIE_AMANII =
  'AMANII, service de téléconseil en santé digitale, représenté par ELEVATE SANTÉ, dirigée par **Sophie Tall**, immatriculée au RCCM sous le numéro **CI-ABJ-03-2023-B17-00038**, dont le siège est situé à Cocody, Abidjan, ci-après « Amanii ».'

export function partieSageFemme(i: InfosSignataire): string[] {
  const v = (x: string | null) => (x && x.trim() ? `**${x.trim()}**` : '..............................')
  return [
    `Madame ${v(i.nom_complet)}, sage-femme diplômée d'État,`,
    `Numéro d'ordre : ${v(i.numero_ordre)}`,
    `Années d'expérience : ${v(i.experience)}`,
    `Exerçant à : ${v(i.etablissement)}, ${v(i.ville)}`,
    `Téléphone : ${v(i.telephone)}`,
    'ci-après « la Sage-femme ».',
  ]
}

export function formatDateSignature(iso: string): string {
  return new Date(iso).toLocaleString('fr-FR', {
    day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Abidjan',
  })
}

export function mentionSignature(i: InfosSignataire): string {
  return i.signe_le
    ? `Contrat accepté électroniquement par ${i.nom_complet} le ${formatDateSignature(i.signe_le)}, dans l'application Amanii.`
    : 'Contrat pas encore signé.'
}
