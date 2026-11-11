// Extraction très simple de mots-clés (fréquence, sans lemmatisation) pour le nuage de
// mots de l'écran admin "Conversations WhatsApp". Même logique que api/_lib/motsCles.ts
// (dupliqué volontairement — api/ et src/ ont des résolutions de module séparées sur
// Vercel) : ici pour les conversations pas encore archivées (calcul à la volée côté
// client), là-bas pour figer les mots-clés dans l'archive anonymisée avant suppression.

const STOPWORDS = new Set([
  'je', 'tu', 'il', 'elle', 'nous', 'vous', 'ils', 'elles', 'le', 'la', 'les', 'un', 'une', 'des', 'de', 'du',
  'et', 'ou', 'mais', 'donc', 'car', 'ni', 'que', 'qui', 'quoi', 'ce', 'cette', 'ces', 'mon', 'ma', 'mes',
  'ton', 'ta', 'tes', 'son', 'sa', 'ses', 'notre', 'votre', 'leur', 'leurs', 'pas', 'ne', 'plus', 'très',
  'bien', 'oui', 'non', 'avec', 'sans', 'pour', 'sur', 'dans', 'par', 'au', 'aux', 'est', 'suis', 'es',
  'sommes', 'êtes', 'sont', 'ai', 'as', 'avons', 'avez', 'ont', 'être', 'avoir', 'fait', 'faire', 'ça', 'cc',
  'bonjour', 'bonsoir', 'salut', 'merci', 'svp', 'stp', 'voila', 'voilà', 'aussi', 'comme', 'alors', 'encore',
  'déjà', 'ici', 'là', 'tout', 'toute', 'tous', 'toutes', 'peux', 'peut', 'veux', 'veut', 'sais', 'sait',
  'suis', 'moi', 'toi', 'lui', 'chez', 'depuis', 'quand', 'comment', 'pourquoi', 'donc',
])

export function extraireMotsCles(textes: string[], top = 8): string[] {
  const freq = new Map<string, number>()
  for (const texte of textes) {
    const mots = texte
      .toLowerCase()
      .replace(/[^a-zàâäéèêëïîôöùûüçœ\s]/g, ' ')
      .split(/\s+/)
      .filter(w => w.length >= 4 && !STOPWORDS.has(w))
    for (const mot of mots) freq.set(mot, (freq.get(mot) ?? 0) + 1)
  }
  return [...freq.entries()].sort((a, b) => b[1] - a[1]).slice(0, top).map(([mot]) => mot)
}
