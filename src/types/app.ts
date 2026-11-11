export type UserRole = 'sage_femme' | 'coordinatrice' | 'admin'

export type TeleconseilStatus =
  | 'a_faire'
  | 'en_attente_sf'
  | 'accepte'
  | 'realise'
  | 'non_realise'
  | 'annule'
  | 'timeout_sf'

export interface AppUser {
  id: string
  role: UserRole
  nom: string
  prenom: string
  actif: boolean
  indisponible?: boolean
}

export interface Centre {
  id: string
  nom: string
  ville: string
  localite?: string // commune (ex: Abobo, Yopougon — surtout pertinent pour Abidjan)
  telephone?: string
  pays?: string
  region?: string
  adresse?: string // repère ou adresse (cartographie des SSSU-SAJ, migration 084)
  carte?: string // lien Google Maps
}

export interface OfflineReport {
  id: string
  teleconseil_id: string
  payload: Record<string, unknown>
  created_at: string
  attempts: number
}
