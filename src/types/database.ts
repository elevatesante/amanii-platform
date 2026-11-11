// @generated — exécuter `npm run gen:types` pour régénérer depuis le VPS
// Stub temporaire pour débloquer la compilation TypeScript
export type Database = {
  public: {
    Tables: Record<string, {
      Row: Record<string, unknown>
      Insert: Record<string, unknown>
      Update: Record<string, unknown>
    }>
    Enums: {
      role_utilisateur: 'sage_femme' | 'coordinatrice' | 'admin'
      statut_teleconseil: 'a_faire' | 'en_attente_sf' | 'accepte' | 'realise' | 'non_realise' | 'annule' | 'timeout_sf'
      type_demande: 'nouvelle_demande' | 'suivi'
      statut_suivi: 'a_attribuer' | 'attribue' | 'realise'
      canal_contact: 'whatsapp' | 'messenger' | 'appel_telephonique'
      resultat_rapport: 'conseil_donne' | 'orientation_centre' | 'sans_suite'
    }
  }
}
