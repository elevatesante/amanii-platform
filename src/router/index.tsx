import { createBrowserRouter, Navigate } from 'react-router-dom'
import { AuthGuard } from './AuthGuard'
import { LoginPage } from '@/features/auth/pages/LoginPage'
import { UnauthorizedPage } from '@/features/auth/pages/UnauthorizedPage'
import { SFLayout } from '@/features/sf/pages/SFLayout'
import { TeleconseilsPage } from '@/features/sf/pages/TeleconseilsPage'
import { ProfilPage } from '@/features/sf/pages/ProfilPage'
import { GainsPage } from '@/features/sf/pages/GainsPage'
import { SFFormationsPage } from '@/features/sf/pages/SFFormationsPage'
import { SFCentresPage } from '@/features/sf/pages/SFCentresPage'
import { MonContratPage } from '@/features/sf/pages/MonContratPage'
import { MonImpactPage } from '@/features/sf/pages/MonImpactPage'
import { ContratsEquipePage } from '@/features/contrats/ContratsEquipePage'
import { RapportPage } from '@/features/sf/pages/RapportPage'
import { CoordLayout } from '@/features/coordination/pages/CoordLayout'
import { FileAttentePage } from '@/features/coordination/pages/FileAttentePage'
import { TeleconseilsCoordPage } from '@/features/coordination/pages/TeleconseilsCoordPage'
import { ParametresPage } from '@/features/coordination/pages/ParametresPage'
import { SuiviPage } from '@/features/coordination/pages/SuiviPage'
import { StatistiquesPage } from '@/features/coordination/pages/StatistiquesPage'
import { BilanCentresPage } from '@/features/coordination/pages/BilanCentresPage'
import { SagesFemmesPage } from '@/features/coordination/pages/SagesFemmesPage'
import { DisponibilitesPage } from '@/features/coordination/pages/DisponibilitesPage'
import { FormationsPage } from '@/features/coordination/pages/FormationsPage'
import { CentresCoordPage } from '@/features/coordination/pages/CentresCoordPage'
import { AdminLayout } from '@/features/admin/pages/AdminLayout'
import { DashboardPage } from '@/features/admin/pages/DashboardPage'
import { PatientesPage } from '@/features/admin/pages/PatientesPage'
import { ConsultationsPage } from '@/features/admin/pages/ConsultationsPage'
import { SuiviCycleAdminPage } from '@/features/admin/pages/SuiviCycleAdminPage'
import { TunnelPage } from '@/features/admin/pages/TunnelPage'
import { PaiementsAdminPage } from '@/features/admin/pages/PaiementsAdminPage'
import { RevenusAdminPage } from '@/features/admin/pages/RevenusAdminPage'
import { PaiementsPatientesPage } from '@/features/admin/pages/PaiementsPatientesPage'
import { WhatsappConversationsPage } from '@/features/admin/pages/WhatsappConversationsPage'
import { AvisPatientesPage } from '@/features/admin/pages/AvisPatientesPage'
import { SiteVitrinePage } from '@/features/admin/pages/SiteVitrinePage'
import { VeilleFacebookPage } from '@/features/admin/pages/VeilleFacebookPage'
import { PaiementsAVerifierPage } from '@/features/admin/pages/PaiementsAVerifierPage'
import { PucesDotationsPage } from '@/features/coordination/pages/PucesDotationsPage'
import { CentresAdminPage } from '@/features/admin/pages/CentresAdminPage'
import { AdminUsersPage } from '@/features/admin/pages/AdminUsersPage'
import { RootRedirect } from './RootRedirect'
import { PaiementRetourPage } from '@/features/paiement/pages/PaiementRetourPage'
import { RedirectionWhatsappPage } from '@/features/sources/RedirectionWhatsappPage'
import { SourcesPage } from '@/features/sources/SourcesPage'

const router = createBrowserRouter([
  { path: '/login', element: <LoginPage /> },
  { path: '/unauthorized', element: <UnauthorizedPage /> },
  { path: '/paiement/succes', element: <PaiementRetourPage succes /> },
  { path: '/paiement/echec', element: <PaiementRetourPage succes={false} /> },
  { path: '/w/:code', element: <RedirectionWhatsappPage campagne="sage_femme" /> },
  { path: '/w/:code/cycle', element: <RedirectionWhatsappPage campagne="cycle" /> },
  { path: '/', element: <RootRedirect /> },

  {
    element: <AuthGuard role="sage_femme" />,
    children: [
      {
        path: '/sf',
        element: <SFLayout />,
        children: [
          { index: true, element: <Navigate to="teleconseils" replace /> },
          { path: 'accueil', element: <Navigate to="/sf/teleconseils" replace /> },
          { path: 'teleconseils', element: <TeleconseilsPage /> },
          { path: 'gains', element: <GainsPage /> },
          { path: 'formations', element: <SFFormationsPage /> },
          { path: 'centres', element: <SFCentresPage /> },
          { path: 'profil', element: <ProfilPage /> },
          { path: 'contrat', element: <MonContratPage /> },
          { path: 'impact', element: <MonImpactPage /> },
          { path: 'rapport/:teleconseilId', element: <RapportPage /> },
        ],
      },
    ],
  },
  {
    element: <AuthGuard role="coordinatrice" />,
    children: [
      {
        path: '/coordination',
        element: <CoordLayout />,
        children: [
          { index: true, element: <Navigate to="file-attente" replace /> },
          { path: 'file-attente', element: <FileAttentePage /> },
          { path: 'teleconseils', element: <TeleconseilsCoordPage /> },
          { path: 'suivi', element: <SuiviPage /> },
          { path: 'sages-femmes', element: <SagesFemmesPage /> },
          { path: 'disponibilites', element: <DisponibilitesPage /> },
          { path: 'formations', element: <FormationsPage /> },
          { path: 'contrats', element: <ContratsEquipePage /> },
          { path: 'statistiques', element: <StatistiquesPage /> },
          { path: 'bilan-centres', element: <BilanCentresPage /> },
          { path: 'centres', element: <CentresCoordPage /> },
          { path: 'whatsapp', element: <WhatsappConversationsPage /> },
          { path: 'avis', element: <AvisPatientesPage /> },
          { path: 'veille-facebook', element: <VeilleFacebookPage /> },
          { path: 'paiements-a-verifier', element: <PaiementsAVerifierPage /> },
          { path: 'paiements-sf', element: <PaiementsAdminPage /> },
          { path: 'puces', element: <PucesDotationsPage /> },
          { path: 'sources', element: <SourcesPage /> },
          { path: 'parametres', element: <ParametresPage /> },
        ],
      },
    ],
  },
  {
    element: <AuthGuard role="admin" />,
    children: [
      {
        path: '/admin',
        element: <AdminLayout />,
        children: [
          { index: true, element: <Navigate to="dashboard" replace /> },
          { path: 'dashboard', element: <DashboardPage /> },
          { path: 'statistiques', element: <StatistiquesPage /> },
          { path: 'bilan-centres', element: <BilanCentresPage /> },
          { path: 'tunnel', element: <TunnelPage /> },
          { path: 'patientes', element: <PatientesPage /> },
          { path: 'consultations', element: <ConsultationsPage /> },
          { path: 'paiements', element: <PaiementsAdminPage /> },
          { path: 'revenus', element: <RevenusAdminPage /> },
          { path: 'puces', element: <PucesDotationsPage /> },
          { path: 'paiements-patientes', element: <PaiementsPatientesPage /> },
          { path: 'whatsapp', element: <WhatsappConversationsPage /> },
          { path: 'avis', element: <AvisPatientesPage /> },
          { path: 'veille-facebook', element: <VeilleFacebookPage /> },
          { path: 'paiements-a-verifier', element: <PaiementsAVerifierPage /> },
          { path: 'sources', element: <SourcesPage /> },
          { path: 'site', element: <SiteVitrinePage /> },
          { path: 'formations', element: <FormationsPage /> },
          { path: 'contrats', element: <ContratsEquipePage /> },
          { path: 'sages-femmes', element: <SagesFemmesPage /> },
          { path: 'disponibilites', element: <DisponibilitesPage /> },
          { path: 'suivi', element: <SuiviPage /> },
          { path: 'compagnon-cycle', element: <SuiviCycleAdminPage /> },
          { path: 'centres', element: <CentresAdminPage /> },
          { path: 'file-attente', element: <FileAttentePage /> },
          { path: 'utilisateurs', element: <AdminUsersPage /> },
          { path: 'parametres', element: <ParametresPage /> },
          { path: '*', element: <Navigate to="dashboard" replace /> },
        ],
      },
    ],
  },

  { path: '*', element: <Navigate to="/login" replace /> },
])

export default router
