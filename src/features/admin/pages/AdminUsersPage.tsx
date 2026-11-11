import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import { toast } from '@/components/ui'
import { Modal, Button } from '@/components/ui'

// ── Types ──────────────────────────────────────────────────────────────────────

type RoleUser = 'sage_femme' | 'coordinatrice'

interface UserRow {
  id: string
  nom: string
  prenom: string
  role: RoleUser
  actif: boolean
  contact: string | null
}

const ROLE_LABELS: Record<RoleUser, string> = {
  sage_femme: 'Sage-femme',
  coordinatrice: 'Coordinatrice',
}

// ── Hook — liste des utilisateurs ─────────────────────────────────────────────

function useUsers() {
  return useQuery({
    queryKey: ['admin', 'users'] as const,
    staleTime: 60_000,
    retry: 0,
    queryFn: async (): Promise<UserRow[]> => {
      const { data, error } = await supabase
        .from('users')
        .select('id, nom, prenom, role, actif, contact')
        .in('role', ['sage_femme', 'coordinatrice'])
        .order('nom')
      if (error) throw error
      return (data ?? []).map(u => ({
        id: u.id,
        nom: u.nom,
        prenom: u.prenom,
        role: u.role as RoleUser,
        actif: u.actif ?? true,
        contact: u.contact ?? null,
      }))
    },
  })
}

// ── Création SF via RPC create_sf_user (email = {tel}@amanii.app, password = PIN 4 chiffres) ──

function mapCreateAccountError(message: string): string {
  if (message.includes('TELEPHONE_DEJA_UTILISE')) return 'Ce numéro de téléphone est déjà utilisé.'
  if (message.includes('EMAIL_DEJA_UTILISE')) return 'Cet email est déjà utilisé.'
  if (message.includes('TELEPHONE_INVALIDE')) return 'Numéro invalide (minimum 8 chiffres).'
  if (message.includes('MOT_DE_PASSE_TROP_COURT')) return 'Mot de passe trop court (8 caractères minimum).'
  if (message.includes('UNAUTHORIZED')) return 'Action non autorisée.'
  return message || 'Erreur lors de la création du compte.'
}

async function createSfViaAdminApi(params: {
  nom: string; prenom: string; telephone: string; diplome?: string
}): Promise<{ telephone: string; pin: string }> {
  const { data, error } = await supabase.rpc('create_sf_user', {
    p_nom: params.nom,
    p_prenom: params.prenom,
    p_telephone: params.telephone,
    p_diplome: params.diplome ?? null,
  })
  if (error) throw new Error(mapCreateAccountError(error.message))

  const result = data as { telephone: string; pin: string }
  return { telephone: result.telephone, pin: result.pin }
}

// ── Création CC via RPC create_coord_user ─────────────────────────────────────

async function createCoordViaAdminApi(params: {
  email: string; password: string; nom: string; prenom: string; contact?: string
}): Promise<void> {
  const { error } = await supabase.rpc('create_coord_user', {
    p_nom: params.nom,
    p_prenom: params.prenom,
    p_email: params.email,
    p_password: params.password,
    p_contact: params.contact ?? null,
  })
  if (error) throw new Error(mapCreateAccountError(error.message))
}

// ── Modal création ─────────────────────────────────────────────────────────────

interface SfCreatedResult { telephone: string; pin: string }

function CreateUserModal({
  open,
  defaultRole,
  onClose,
}: {
  open: boolean
  defaultRole?: RoleUser
  onClose: () => void
}) {
  const [role, setRole] = useState<RoleUser>(defaultRole ?? 'sage_femme')
  const [prenom, setPrenom] = useState('')
  const [nom, setNom] = useState('')
  // SF fields
  const [telephone, setTelephone] = useState('')
  const [diplome, setDiplome] = useState('')
  // CC fields
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [contact, setContact] = useState('')

  const [sfCreated, setSfCreated] = useState<SfCreatedResult | null>(null)

  const queryClient = useQueryClient()

  const sfMutation = useMutation({
    mutationFn: createSfViaAdminApi,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      setSfCreated(result)
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Erreur lors de la création du compte.')
    },
  })

  const coordMutation = useMutation({
    mutationFn: createCoordViaAdminApi,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin', 'users'] })
      toast.success('Compte coordinatrice créé avec succès.')
      onClose()
    },
    onError: (err: Error) => {
      toast.error(err.message || 'Erreur lors de la création du compte.')
    },
  })

  useEffect(() => {
    if (!open) {
      setPrenom(''); setNom(''); setTelephone(''); setDiplome('')
      setEmail(''); setPassword(''); setContact('')
      setSfCreated(null)
      setRole(defaultRole ?? 'sage_femme')
    }
  }, [open, defaultRole])

  const isPending = sfMutation.isPending || coordMutation.isPending

  function getSfDisabled() {
    return !prenom.trim() || !nom.trim() || !telephone.trim()
  }

  function getCoordDisabled() {
    return !prenom.trim() || !nom.trim() || !email.trim() || password.length < 8
  }

  const disabled = role === 'sage_femme' ? getSfDisabled() : getCoordDisabled()

  function handleSubmit() {
    if (disabled || isPending) return
    if (role === 'sage_femme') {
      sfMutation.mutate({
        nom: nom.trim(), prenom: prenom.trim(),
        telephone: telephone.trim(), diplome: diplome.trim() || undefined,
      })
    } else {
      coordMutation.mutate({
        email: email.trim(), password,
        nom: nom.trim(), prenom: prenom.trim(),
        contact: contact.trim() || undefined,
      })
    }
  }

  // ── Vue résultat après création SF ──────────────────────────────────────────

  if (sfCreated) {
    return (
      <Modal
        isOpen={open}
        onClose={() => { setSfCreated(null); onClose() }}
        title="Compte sage-femme créé"
        confirmLabel="Fermer"
        onConfirm={() => { setSfCreated(null); onClose() }}
      >
        <div className="flex flex-col gap-4">
          <p className="font-body text-scale-sm text-text-secondary">
            Le compte a été créé avec succès. Communiquez ces identifiants à la sage-femme.
          </p>
          <div className="bg-surface-lavender rounded-lg p-4 space-y-3">
            <div>
              <p className="font-body text-scale-xs text-text-hint mb-0.5">Numéro de téléphone (identifiant de connexion)</p>
              <p className="font-display font-bold text-scale-md text-text-primary">{sfCreated.telephone}</p>
            </div>
            <div>
              <p className="font-body text-scale-xs text-text-hint mb-0.5">Code PIN à 4 chiffres</p>
              <p className="font-display font-bold text-scale-xl text-brand-primary tracking-[0.3em]">{sfCreated.pin}</p>
            </div>
          </div>
          <p className="font-body text-scale-xs text-amber-600">
            Notez ce PIN — il ne sera plus visible après la fermeture de cette fenêtre.
          </p>
        </div>
      </Modal>
    )
  }

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title="Créer un compte"
      confirmLabel={isPending ? 'En cours...' : 'Créer le compte'}
      cancelLabel="Annuler"
      onConfirm={handleSubmit}
      loading={isPending}
      confirmDisabled={disabled}
    >
      <div className="flex flex-col gap-4">
        {/* Rôle */}
        <div>
          <label className="block font-body text-scale-sm text-text-primary mb-2">Rôle</label>
          <div className="flex gap-2">
            {(['sage_femme', 'coordinatrice'] as RoleUser[]).map(r => (
              <button
                key={r}
                type="button"
                onClick={() => setRole(r)}
                className={`flex-1 h-10 rounded-full font-body text-scale-sm font-medium transition-colors ${
                  role === r ? 'bg-brand-primary text-white' : 'border border-border text-text-primary bg-surface-base'
                }`}
              >
                {ROLE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>

        {/* Prénom + Nom */}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block font-body text-scale-sm text-text-primary mb-1">
              Prénom <span className="text-red-500">*</span>
            </label>
            <input
              type="text" value={prenom} onChange={e => setPrenom(e.target.value)}
              className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
              style={{ height: 44 }} placeholder="Aminata"
            />
          </div>
          <div>
            <label className="block font-body text-scale-sm text-text-primary mb-1">
              Nom <span className="text-red-500">*</span>
            </label>
            <input
              type="text" value={nom} onChange={e => setNom(e.target.value)}
              className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
              style={{ height: 44 }} placeholder="Koné"
            />
          </div>
        </div>

        {/* Champs SF */}
        {role === 'sage_femme' && (
          <>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Numéro de téléphone <span className="text-red-500">*</span>
              </label>
              <input
                type="tel" value={telephone} onChange={e => setTelephone(e.target.value)}
                className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
                style={{ height: 44 }} placeholder="07 XX XX XX XX"
              />
              <p className="mt-1 font-body text-scale-xs text-text-hint">
                Identifiant de connexion — un code PIN à 4 chiffres sera généré automatiquement.
              </p>
            </div>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Diplôme <span className="text-text-hint">(optionnel)</span>
              </label>
              <input
                type="text" value={diplome} onChange={e => setDiplome(e.target.value)}
                className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
                style={{ height: 44 }} placeholder="Ex : Diplôme d'État de Sage-femme"
              />
            </div>
          </>
        )}

        {/* Champs Coordinatrice */}
        {role === 'coordinatrice' && (
          <>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Email <span className="text-red-500">*</span>
              </label>
              <input
                type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
                style={{ height: 44 }} placeholder="coord@amanii.app"
              />
            </div>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Mot de passe <span className="text-red-500">*</span>
              </label>
              <input
                type="password" value={password} onChange={e => setPassword(e.target.value)}
                className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
                style={{ height: 44 }} placeholder="8 caractères minimum"
              />
            </div>
            <div>
              <label className="block font-body text-scale-sm text-text-primary mb-1">
                Téléphone <span className="text-text-hint">(optionnel)</span>
              </label>
              <input
                type="text" value={contact} onChange={e => setContact(e.target.value)}
                className="w-full px-3 border border-border rounded-lg font-body text-scale-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary bg-surface-base"
                style={{ height: 44 }} placeholder="07 XX XX XX XX"
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}

// ── Badge statut ──────────────────────────────────────────────────────────────

function StatutBadge({ actif }: { actif: boolean }) {
  return (
    <span className={`inline-flex px-2 py-0.5 rounded-full font-body text-scale-xs font-medium ${
      actif ? 'bg-green-100 text-green-700' : 'bg-surface-soft text-text-hint'
    }`}>
      {actif ? 'Actif' : 'Inactif'}
    </span>
  )
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function AdminUsersPage() {
  const { data, isLoading, isError } = useUsers()
  const [createOpen, setCreateOpen] = useState(false)
  const [defaultRole, setDefaultRole] = useState<RoleUser>('sage_femme')
  const [showSkeleton, setShowSkeleton] = useState(false)
  const [filtreRole, setFiltreRole] = useState<'tous' | RoleUser>('tous')
  const [filtreStatut, setFiltreStatut] = useState<'actifs' | 'inactifs' | 'tous'>('actifs')

  useEffect(() => {
    if (!isLoading) { setShowSkeleton(false); return }
    const t = setTimeout(() => setShowSkeleton(true), 300)
    return () => clearTimeout(t)
  }, [isLoading])

  const usersFiltres = (data ?? []).filter(u => {
    if (filtreRole !== 'tous' && u.role !== filtreRole) return false
    if (filtreStatut === 'actifs' && !u.actif) return false
    if (filtreStatut === 'inactifs' && u.actif) return false
    return true
  })
  // Comptés parmi les comptes actifs uniquement — les anciens comptes de test/doublons
  // désactivés (migration 057) ne doivent pas gonfler l'effectif réel affiché ici, quel
  // que soit le filtre de statut choisi pour le tableau.
  const nbSF    = (data ?? []).filter(u => u.role === 'sage_femme' && u.actif).length
  const nbCoord = (data ?? []).filter(u => u.role === 'coordinatrice' && u.actif).length

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-4 mb-6">
        <h1 className="font-display font-bold text-scale-xl text-text-primary">Utilisateurs</h1>
        <Button
          variant="primary"
          onClick={() => { setDefaultRole('sage_femme'); setCreateOpen(true) }}
        >
          Créer un compte
        </Button>
      </div>

      {/* Résumé */}
      <div className="flex gap-3 mb-4">
        <div className="bg-surface-base border border-border rounded-lg px-4 py-3">
          <p className="font-display font-bold text-scale-lg text-brand-primary">{nbSF}</p>
          <p className="font-body text-scale-xs text-text-secondary">Sages-femmes</p>
        </div>
        <div className="bg-surface-base border border-border rounded-lg px-4 py-3">
          <p className="font-display font-bold text-scale-lg text-brand-primary">{nbCoord}</p>
          <p className="font-body text-scale-xs text-text-secondary">Coordinatrices</p>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {(['tous', 'sage_femme', 'coordinatrice'] as const).map(r => (
          <button
            key={r}
            type="button"
            onClick={() => setFiltreRole(r)}
            className={`px-4 h-9 rounded-full font-body text-scale-sm transition-colors ${
              filtreRole === r ? 'bg-brand-primary text-white' : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/70'
            }`}
          >
            {r === 'tous' ? 'Tous' : ROLE_LABELS[r]}
          </button>
        ))}
        <div className="w-px h-6 bg-border mx-1" />
        {([
          ['actifs', 'Actifs'],
          ['inactifs', 'Inactifs'],
          ['tous', 'Tous statuts'],
        ] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFiltreStatut(key)}
            className={`px-4 h-9 rounded-full font-body text-scale-sm transition-colors ${
              filtreStatut === key ? 'bg-brand-primary text-white' : 'bg-surface-lavender text-text-secondary hover:bg-surface-lavender/70'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Tableau */}
      <div className="bg-surface-base border border-border rounded-lg shadow-[0_1px_4px_rgba(100,42,133,0.08)] overflow-x-auto">
        <table className="w-full font-body text-scale-sm">
          <thead>
            <tr className="border-b border-border">
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Nom</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Rôle</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Téléphone</th>
              <th className="text-left px-4 py-3 font-display font-bold text-text-primary">Statut</th>
            </tr>
          </thead>
          <tbody>
            {isError ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-text-secondary">Erreur de chargement.</td></tr>
            ) : showSkeleton ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i} className="border-b border-border last:border-0">
                  {[...Array(4)].map((_, j) => (
                    <td key={j} className="px-4 py-3"><div className="h-4 bg-surface-soft rounded animate-pulse" /></td>
                  ))}
                </tr>
              ))
            ) : usersFiltres.length === 0 ? (
              <tr><td colSpan={4} className="px-4 py-8 text-center text-text-secondary">Aucun utilisateur trouvé.</td></tr>
            ) : (
              usersFiltres.map(u => (
                <tr key={u.id} className="border-b border-border last:border-0 hover:bg-surface-lavender/30">
                  <td className="px-4 py-3 text-text-primary font-medium">{u.prenom} {u.nom}</td>
                  <td className="px-4 py-3 text-text-secondary">{ROLE_LABELS[u.role]}</td>
                  <td className="px-4 py-3 text-text-secondary">{u.contact ?? '—'}</td>
                  <td className="px-4 py-3"><StatutBadge actif={u.actif} /></td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <CreateUserModal
        open={createOpen}
        defaultRole={defaultRole}
        onClose={() => setCreateOpen(false)}
      />
    </div>
  )
}
