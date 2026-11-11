// Détection du pays d'une patiente à partir de son numéro de téléphone — utilisé pour
// pré-remplir (sans jamais imposer) le champ Pays de l'étape "La patiente" du rapport SF.
//
// Format de stockage (cf. api/_lib/whatsapp.ts normalizeWhatsappTel) : un numéro ivoirien
// est stocké en LOCAL sans indicatif (ex. "0585233233"), tout autre pays est stocké avec
// un "+<indicatif>" (ex. "+237600000000"). Donc l'absence de "+" signifie Côte d'Ivoire ;
// sinon on cherche l'indicatif après le "+".
const CALLING_CODES: Array<{ code: string; pays: string }> = [
  // Côte d'Ivoire et voisins / Afrique de l'Ouest
  { code: '225', pays: "Côte d'Ivoire" },
  { code: '226', pays: 'Burkina Faso' },
  { code: '227', pays: 'Niger' },
  { code: '228', pays: 'Togo' },
  { code: '229', pays: 'Bénin' },
  { code: '220', pays: 'Gambie' },
  { code: '221', pays: 'Sénégal' },
  { code: '222', pays: 'Mauritanie' },
  { code: '223', pays: 'Mali' },
  { code: '224', pays: 'Guinée' },
  { code: '231', pays: 'Liberia' },
  { code: '232', pays: 'Sierra Leone' },
  { code: '233', pays: 'Ghana' },
  { code: '234', pays: 'Nigeria' },
  { code: '238', pays: 'Cap-Vert' },
  // Afrique centrale
  { code: '235', pays: 'Tchad' },
  { code: '236', pays: 'République centrafricaine' },
  { code: '237', pays: 'Cameroun' },
  { code: '239', pays: 'Sao Tomé-et-Principe' },
  { code: '240', pays: 'Guinée équatoriale' },
  { code: '241', pays: 'Gabon' },
  { code: '242', pays: 'Congo-Brazzaville' },
  { code: '243', pays: 'RD Congo' },
  { code: '244', pays: 'Angola' },
  // Destinations diaspora courantes
  { code: '33', pays: 'France' },
  { code: '44', pays: 'Royaume-Uni' },
  { code: '1', pays: 'États-Unis / Canada' },
].sort((a, b) => b.code.length - a.code.length) // indicatifs les plus longs testés en premier

export function detectCountryFromPhone(tel: string | null | undefined): string | null {
  if (!tel) return null
  const trimmed = tel.trim()
  if (!trimmed) return null
  if (!trimmed.startsWith('+')) return "Côte d'Ivoire"

  const digits = trimmed.slice(1).replace(/\D/g, '')
  const match = CALLING_CODES.find(({ code }) => digits.startsWith(code))
  return match?.pays ?? null
}
