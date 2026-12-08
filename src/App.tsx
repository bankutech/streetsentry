import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { IncidentDetailModal } from './components/IncidentDetailModal';
import { LandingPageView } from './components/LandingPageView';
import { LegalModal } from './components/LegalModals';
import { OperationsView } from './components/OperationsView';
import { OverviewCitizenView } from './components/OverviewCitizenView';
import { StreetSentryAssistantDrawer } from './components/StreetSentryAssistantDrawer';
import { StreetSentryProvider, useStreetSentry } from './context/StreetSentryContext';
import { IncidentRecord } from './types/streetsentry';

// Route-level Dynamic Code Splitting for optimal web performance
const AdminView = lazy(() => import('./components/AdminView').then(m => ({ default: m.AdminView })));
const Corridor3DView = lazy(() => import('./components/Corridor3DView').then(m => ({ default: m.Corridor3DView })));
const SrmCampusDigitalTwin = lazy(() => import('./components/SrmCampusDigitalTwin').then(m => ({ default: m.SrmCampusDigitalTwin })));
const GeospatialView = lazy(() => import('./components/GeospatialView').then(m => ({ default: m.GeospatialView })));
const LoginPageView = lazy(() => import('./components/LoginPageView').then(m => ({ default: m.LoginPageView })));
const ResearchLabView = lazy(() => import('./components/ResearchLabView').then(m => ({ default: m.ResearchLabView })));

type WorkspaceTab = 'landing' | 'overview' | 'operations' | 'geospatial' | 'corridor3d' | 'research' | 'admin';
type AppTab = WorkspaceTab | 'login';

const SuspenseLoader: React.FC<{ label: string }> = ({ label }) => (
  <div className="canva-docket p-6 sm:p-12 text-center max-w-md mx-auto my-8 sm:my-12 animate-pulse overflow-hidden">
    <span className="canva-stamp border-stone-300 text-stone-600 bg-[#f7f3ea] text-[10px] mb-3">
      Loading Module
    </span>
    <h3 className="font-editorial text-lg font-bold text-stone-900 mt-2">{label}</h3>
    <p className="text-xs text-stone-500 font-mono mt-1 break-words">Hydrating telemetry and visualization components...</p>
  </div>
);

const StreetSentryShell: React.FC = () => {
  const { incidents, user, profile, logout, dbError } = useStreetSentry();
  const [activeTab, setActiveTab] = useState<AppTab>('landing');
  const [activeTwin, setActiveTwin] = useState<'srm_ktr' | 'mg_corridor'>('srm_ktr');
  const [loginRedirectTab, setLoginRedirectTab] = useState<WorkspaceTab>('overview');
  const [selectedIncident, setSelectedIncident] = useState<IncidentRecord | null>(null);
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);
  const [showLicensesModal, setShowLicensesModal] = useState(false);
  const [showRulesModal, setShowRulesModal] = useState(false);
  const [legalModalType, setLegalModalType] = useState<'tos' | 'privacy' | null>(null);
  const [rulesActiveTab, setRulesActiveTab] = useState<'conduct' | 'privacy' | 'engineering' | 'algorithm' | 'licensing'>('conduct');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Synchronize initial deep-link parameters on load and popstate
  useEffect(() => {
    const handleUrlSync = () => {
      const params = new URLSearchParams(window.location.search);
      const incId = params.get('incident');
      if (incId && incidents.length > 0) {
        const found = incidents.find((i) => i.id === incId);
        if (found) setSelectedIncident(found);
      }
      const tabParam = params.get('tab') as AppTab | null;
      if (tabParam && ['landing', 'overview', 'operations', 'geospatial', 'corridor3d', 'research', 'admin', 'login'].includes(tabParam)) {
        setActiveTab(tabParam);
      }
      const twinParam = params.get('twin');
      if (twinParam === 'srm_ktr' || twinParam === 'mg_corridor') {
        setActiveTwin(twinParam);
      }
    };

    handleUrlSync();
    window.addEventListener('popstate', handleUrlSync);
    return () => window.removeEventListener('popstate', handleUrlSync);
  }, [incidents]);

  // Global ESC key listener to dismiss active modals
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowRulesModal(false);
        setShowLicensesModal(false);
        setSelectedIncident(null);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    const onQuota = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const navItems: Array<{ id: WorkspaceTab; label: string }> = [
    { id: 'overview', label: 'Citizen Portal' },
    { id: 'operations', label: 'Operations' },
    { id: 'geospatial', label: 'Geospatial Intelligence' },
    { id: 'corridor3d', label: '3D Digital Twin' },
    { id: 'research', label: 'Research Lab' },
    { id: 'admin', label: 'Admin & Audit' },
  ];

  const handleNavigate = (tab: AppTab) => {
    setActiveTab(tab);
    const url = new URL(window.location.href);
    if (tab === 'landing') {
      url.searchParams.delete('tab');
    } else {
      url.searchParams.set('tab', tab);
    }
    window.history.replaceState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectIncident = (incident: IncidentRecord | null) => {
    setSelectedIncident(incident);
    const url = new URL(window.location.href);
    if (incident) {
      url.searchParams.set('incident', incident.id);
    } else {
      url.searchParams.delete('incident');
    }
    window.history.replaceState({}, '', url.toString());
  };

  const openLoginPage = (redirectTo?: WorkspaceTab) => {
    const target: WorkspaceTab =
      redirectTo ?? (activeTab === 'login' || activeTab === 'landing' ? 'overview' : activeTab);
    setLoginRedirectTab(target);
    handleNavigate('login');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#fcfbf8] text-stone-900">
      {/* Tier 2 Google Maps Demo Key Quota Warning Banner (only shown if quota exceeded) */}
      {mapsQuotaExceeded && (
        <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-950 hover:text-amber-800"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}

      {/* Strict 3-Zone Top Bar Contract (omitted in full-screen 3D Corridor Digital Twin) */}
      {activeTab !== 'corridor3d' && (
        <header className="bg-[#fcfbf8]/95 backdrop-blur-sm border-b border-[#e5dec0] sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
            {/* Zone 1: Single-line Brand Wordmark -> navigates to Landing Page */}
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                handleNavigate('landing');
              }}
              className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
            >
              <span className="font-editorial text-xl font-bold tracking-tight text-stone-900 group-hover:text-blue-700 transition-colors">
                StreetSentry
              </span>
              <span className="canva-stamp border-stone-300 text-stone-600 bg-[#f7f3ea] text-[10px] py-0.5 px-1.5 hidden sm:inline-flex">
                Civic Lab
              </span>
            </a>

            {/* Zone 2: Navigation Links */}
            <nav className="hidden lg:flex items-center gap-6 text-sm font-medium" aria-label="Primary navigation">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigate(item.id)}
                  className={`py-5 transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-none ${
                    activeTab === item.id
                      ? 'text-stone-950 border-stone-900 font-semibold'
                      : 'text-stone-600 border-transparent hover:text-stone-900'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </nav>

            {/* Zone 3: Direct Actions & Authentication */}
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => {
                  handleNavigate('overview');
                  setTimeout(() => {
                    document.getElementById('citizen-report-workbench')?.scrollIntoView({ behavior: 'smooth' });
                  }, 100);
                }}
                className="hidden sm:inline-flex px-3.5 py-1.5 text-xs studio-btn-accent whitespace-nowrap items-center gap-1.5 shadow-2xs"
              >
                Report Damage
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="px-3.5 py-1.5 text-xs studio-btn-secondary whitespace-nowrap shrink-0"
                >
                  Sign Out ({profile?.displayName?.split(' ')[0] || 'User'})
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => openLoginPage()}
                  className="px-3.5 py-1.5 text-xs studio-btn-primary whitespace-nowrap shrink-0"
                >
                  Sign In
                </button>
              )}

              {/* Mobile Hamburger Menu Toggle */}
              <button
                type="button"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="lg:hidden p-2 text-stone-600 hover:text-stone-900 rounded-none border border-stone-200"
                aria-label="Toggle mobile navigation menu"
              >
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  {mobileMenuOpen ? (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  ) : (
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  )}
                </svg>
              </button>
            </div>
          </div>

          {/* Mobile Navigation Drawer */}
          {mobileMenuOpen && (
            <div className="lg:hidden border-t border-stone-200/90 bg-[#fbf9f4] px-4 py-4 space-y-2 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  handleNavigate('landing');
                  setMobileMenuOpen(false);
                }}
                className={`w-full text-left py-2 px-3 rounded text-xs font-semibold ${
                  activeTab === 'landing' ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-200/50'
                }`}
              >
                Overview / Home
              </button>
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    handleNavigate(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full text-left py-2 px-3 rounded text-xs font-semibold ${
                    activeTab === item.id ? 'bg-stone-900 text-white' : 'text-stone-700 hover:bg-stone-200/50'
                  }`}
                >
                  {item.label}
                </button>
              ))}
              <div className="pt-2 border-t border-stone-200 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleNavigate('overview');
                    setMobileMenuOpen(false);
                  }}
                  className="w-full py-2.5 px-3 text-xs studio-btn-accent text-center font-semibold"
                >
                  Report Road Damage
                </button>
              </div>
            </div>
          )}
        </header>
      )}

      {/* Main Content */}
      <main className={activeTab === 'corridor3d' ? '' : 'flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8'}>
        {dbError && (
          <div className="mb-6 p-3.5 rounded-none bg-amber-50 border border-amber-200 text-xs text-amber-900">
            Firestore notice: {dbError}
          </div>
        )}

        {activeTab === 'landing' && (
          <LandingPageView
            onNavigateTab={(tab) => {
              if (tab === 'login') {
                openLoginPage('overview');
              } else {
                handleNavigate(tab);
              }
            }}
          />
        )}
        {activeTab === 'login' && (
          <Suspense fallback={<SuspenseLoader label="Authentication & Contributor Access" />}>
            <LoginPageView
              redirectTab={loginRedirectTab}
              onNavigateTab={(tab) => handleNavigate(tab)}
            />
          </Suspense>
        )}
        {activeTab === 'overview' && (
          <OverviewCitizenView
            onSelectIncident={handleSelectIncident}
            onNavigateTab={handleNavigate}
          />
        )}
        {activeTab === 'operations' && (
          <OperationsView onSelectIncident={handleSelectIncident} />
        )}
        {activeTab === 'geospatial' && (
          <Suspense fallback={<SuspenseLoader label="Module B · Geospatial Intelligence & DBSCAN" />}>
            <GeospatialView onSelectIncident={handleSelectIncident} />
          </Suspense>
        )}
        {activeTab === 'corridor3d' && (
          <Suspense
            fallback={
              <SuspenseLoader
                label={
                  activeTwin === 'srm_ktr'
                    ? 'SRM KTR 3D Smart Campus Digital Twin'
                    : 'Module B · 3D Corridor Digital Twin'
                }
              />
            }
          >
            {activeTwin === 'srm_ktr' ? (
              <SrmCampusDigitalTwin
                onExit={() => handleNavigate('geospatial')}
                onSwitchToMgCorridor={() => {
                  setActiveTwin('mg_corridor');
                  const url = new URL(window.location.href);
                  url.searchParams.set('twin', 'mg_corridor');
                  window.history.replaceState({}, '', url.toString());
                }}
              />
            ) : (
              <Corridor3DView
                onExit={() => handleNavigate('geospatial')}
                onSelectIncident={handleSelectIncident}
                onSwitchToSrmCampus={() => {
                  setActiveTwin('srm_ktr');
                  const url = new URL(window.location.href);
                  url.searchParams.set('twin', 'srm_ktr');
                  window.history.replaceState({}, '', url.toString());
                }}
              />
            )}
          </Suspense>
        )}
        {activeTab === 'research' && (
          <Suspense fallback={<SuspenseLoader label="Unit 1–3 Syllabus · Computational Notebook" />}>
            <ResearchLabView />
          </Suspense>
        )}
        {activeTab === 'admin' && (
          <Suspense fallback={<SuspenseLoader label="Role-Based Administration & Audit Trail" />}>
            <AdminView
              onSelectIncident={handleSelectIncident}
              onOpenLogin={() => openLoginPage('admin')}
            />
          </Suspense>
        )}
      </main>

      {/* Quiet Footer (omitted in full-screen 3D Corridor Digital Twin) */}
      {activeTab !== 'corridor3d' && (
        <footer className="bg-[#f6f5f0] border-t border-stone-200 mt-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-7 flex flex-wrap items-center justify-between gap-4 text-xs text-stone-600">
            <span>StreetSentry · Municipal Pavement Damage Intelligence Platform</span>
            <div className="flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => handleNavigate('landing')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('corridor3d')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                3D Corridor Twin
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('research')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                RDD2022 Methodology
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('geospatial')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                DBSCAN Clustering
              </button>
              <button
                type="button"
                onClick={() => handleNavigate('operations')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                Dispatch Queue
              </button>
              <button
                type="button"
                onClick={() => setLegalModalType('tos')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap text-stone-700 font-semibold underline decoration-stone-400"
              >
                Terms of Service
              </button>
              <button
                type="button"
                onClick={() => setLegalModalType('privacy')}
                className="hover:text-stone-900 transition-colors whitespace-nowrap text-stone-700 font-semibold underline decoration-stone-400"
              >
                Privacy Policy
              </button>
              <button
                type="button"
                onClick={() => setShowRulesModal(true)}
                className="hover:text-stone-900 transition-colors whitespace-nowrap text-stone-700 font-semibold underline decoration-stone-400"
              >
                Rules &amp; Regulations · Civic Charter
              </button>
              <button
                type="button"
                onClick={() => setShowLicensesModal(true)}
                className="hover:text-stone-900 transition-colors whitespace-nowrap text-stone-500 underline"
              >
                Open Source Licenses
              </button>
              <button
                type="button"
                onClick={() => openLoginPage()}
                className="hover:text-stone-900 transition-colors whitespace-nowrap"
              >
                {user ? 'Account' : 'Sign In'}
              </button>
            </div>
          </div>
        </footer>
      )}

{/* Rules & Regulations Civic Charter Modal */}
      {showRulesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/60 backdrop-blur-xs p-4">
          <div className="canva-docket max-w-3xl w-full p-6 sm:p-7 bg-[#fcfbf8] border border-[#e4dcce] max-h-[90vh] flex flex-col shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#e4dcce] pb-3 mb-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="canva-stamp border-emerald-700/60 text-emerald-800 bg-emerald-50 text-[10px] py-0.5 px-1.5">
                    Municipal Regulatory Framework
                  </span>
                  <span className="text-xs font-mono text-stone-500">BBMP / PWD STANDARDS</span>
                </div>
                <h3 className="font-editorial text-xl font-bold text-stone-900">
                  StreetSentry Platform Rules, Regulations &amp; Civic Governance Charter
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="px-3 py-1.5 text-xs font-mono border border-stone-300 rounded hover:bg-stone-200 transition-colors"
              >
                Close (ESC)
              </button>
            </div>

            {/* Modal Navigation Tabs */}
            <div className="flex flex-wrap gap-2 border-b border-[#e5dec0] pb-2 mb-4 text-xs font-mono">
              <button
                type="button"
                onClick={() => setRulesActiveTab('conduct')}
                className={`px-3 py-1.5 rounded transition-all ${
                  rulesActiveTab === 'conduct'
                    ? 'bg-stone-900 text-white font-bold'
                    : 'bg-[#f7f3ea] text-stone-700 hover:bg-stone-200 border border-[#e2d8c3]'
                }`}
              >
                1. Citizen Conduct
              </button>
              <button
                type="button"
                onClick={() => setRulesActiveTab('privacy')}
                className={`px-3 py-1.5 rounded transition-all ${
                  rulesActiveTab === 'privacy'
                    ? 'bg-stone-900 text-white font-bold'
                    : 'bg-[#f7f3ea] text-stone-700 hover:bg-stone-200 border border-[#e2d8c3]'
                }`}
              >
                2. Privacy &amp; Data Rights
              </button>
              <button
                type="button"
                onClick={() => setRulesActiveTab('engineering')}
                className={`px-3 py-1.5 rounded transition-all ${
                  rulesActiveTab === 'engineering'
                    ? 'bg-stone-900 text-white font-bold'
                    : 'bg-[#f7f3ea] text-stone-700 hover:bg-stone-200 border border-[#e2d8c3]'
                }`}
              >
                3. Engineering Standards
              </button>
              <button
                type="button"
                onClick={() => setRulesActiveTab('algorithm')}
                className={`px-3 py-1.5 rounded transition-all ${
                  rulesActiveTab === 'algorithm'
                    ? 'bg-stone-900 text-white font-bold'
                    : 'bg-[#f7f3ea] text-stone-700 hover:bg-stone-200 border border-[#e2d8c3]'
                }`}
              >
                4. Algorithmic Invariants
              </button>
              <button
                type="button"
                onClick={() => setRulesActiveTab('licensing')}
                className={`px-3 py-1.5 rounded transition-all ${
                  rulesActiveTab === 'licensing'
                    ? 'bg-stone-900 text-white font-bold'
                    : 'bg-[#f7f3ea] text-stone-700 hover:bg-stone-200 border border-[#e2d8c3]'
                }`}
              >
                5. Open Data &amp; Legal
              </button>
            </div>

            {/* Tab Contents */}
            <div className="overflow-y-auto space-y-4 text-xs text-stone-700 pr-1 leading-relaxed">
              {rulesActiveTab === 'conduct' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Rule 1.1: Authentic Public Pavement Reports Only
                    </h4>
                    <p>
                      Submissions must represent genuine distress (potholes, cracks, rutting, subsidence) located on publicly gazetted roads, municipal streets, or pedestrian pathways. Submissions depicting private driveways, residential interiors, or non-infrastructure property will be flagged and purged during automated validation.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Rule 1.2: Prohibition of Malicious Flooding &amp; Duplicate Spam
                    </h4>
                    <p>
                      Submitting fabricated images, stock photography, or duplicate incident reports within the same corridor is strictly prohibited. StreetSentry applies automated perceptual image hashing, duplicate spatial distance checks (&lt; 15m), and API rate-limiting (maximum 10 submissions per IP per hour) to safeguard civic infrastructure queues.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Rule 1.3: Safe Capture Directive
                    </h4>
                    <p>
                      Citizens must prioritize personal safety when photographing road hazards. Never stop in active traffic lanes or capture photos while operating a motor vehicle. Utilize pedestrian sidewalks or designated safe shoulders.
                    </p>
                  </div>
                </div>
              )}

              {rulesActiveTab === 'privacy' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Regulation 2.1: Zero PII Public Disclosure
                    </h4>
                    <p>
                      In compliance with the Digital Personal Data Protection (DPDP) Act and international privacy frameworks, citizen phone numbers, email addresses, and vehicle registration numbers are never published on public dashboards, geospatial maps, or exported datasets. Only the incident ID, timestamp, and road defect metrics are visible.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Regulation 2.2: Residential Coordinate Snapping
                    </h4>
                    <p>
                      GPS telemetry captured by mobile devices is snapped to OpenStreetMap centerline geometry and truncated to 4 decimal places (~11 meters) on public views to prevent pinpoint tracking of residential origins or private citizen movements.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Regulation 2.3: Anonymized Reporting &amp; Right to Rectification
                    </h4>
                    <p>
                      Citizens may submit road damage reports anonymously without creating an account. Any registered contributor retains the statutory right to request docket correction, retraction, or deletion by referencing their unique docket tracking code.
                    </p>
                  </div>
                </div>
              )}

              {rulesActiveTab === 'engineering' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Standard 3.1: IRC:82-2015 &amp; IRC:SP:84-2014 Compliance
                    </h4>
                    <p>
                      All pavement maintenance recommendations, patch boundary definitions, and sealant specifications strictly adhere to Indian Roads Congress (IRC) codes: Clause 4.3 for rectangular saw-cut pothole excavation with 150mm overlap, Clause 3.2 for elastomeric hot-pour crack sealing, and Clause 8.2 for full-depth milling of alligator fatigue failures.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Standard 3.2: International RDD2022 Distress Standard
                    </h4>
                    <p>
                      Visual inspection models classify road distress into standardized categories: D00 (longitudinal crack), D10 (transverse crack), D20 (alligator fatigue network), D40 (cavity pothole), and D44 (crosswalk/lane blur), ensuring cross-jurisdictional benchmarking against Tokyo, India, Japan, Czech, and USA subsets.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Standard 3.3: Metric Coordinate DBSCAN Clustering (ε = 220m)
                    </h4>
                    <p>
                      Spatial clustering utilizes physical metric projections (meters) rather than naive degrees, applying Haversine equirectangular conversion ($dx = \Delta\lambda \cos\phi_m \cdot R$, $dy = \Delta\phi \cdot R$) to prevent longitudinal distortion at non-equatorial latitudes.
                    </p>
                  </div>
                </div>
              )}

              {rulesActiveTab === 'algorithm' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Invariant 4.1: Open, Non-Discriminatory Prioritization Equation
                    </h4>
                    <p>
                      Municipal dispatch order is determined exclusively by the transparent 5-factor mathematical formula:
                    </p>
                    <div className="p-2 my-1 font-mono bg-white border border-stone-300 rounded text-stone-900 text-[11px]">
                      Priority = 0.35·Severity + 0.25·TrafficDensity + 0.15·UrbanClass + 0.15·VulnerableUsers + 0.10·WeatherRisk
                    </div>
                    <p>
                      Zero political, socioeconomic, or ward-budget bias is permitted in the sorting algorithm. High-severity hazards adjacent to schools and hospitals automatically receive maximum weighting.
                    </p>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      Invariant 4.2: Human-in-the-Loop Operational Safeguard
                    </h4>
                    <p>
                      Computer vision inference and digital twin telemetry provide preliminary triage guidance. No civic contractor is dispatched and no public expenditure is committed without formal field validation by an authorized PWD/BBMP Junior Engineer.
                    </p>
                  </div>
                </div>
              )}

              {rulesActiveTab === 'licensing' && (
                <div className="space-y-3">
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      License 5.1: Research &amp; Benchmark Data Licenses
                    </h4>
                    <ul className="list-disc pl-4 space-y-1 text-[11px]">
                      <li><strong>RDD2022 India:</strong> CC BY-SA 4.0 (Creative Commons Attribution-ShareAlike 4.0). Sekimoto Lab, University of Tokyo.</li>
                      <li><strong>OpenStreetMap Geometry:</strong> Open Database License (ODbL) © OpenStreetMap contributors.</li>
                      <li><strong>PaveDistress Dataset:</strong> Open Academic Research License (OARL) for reproducible infrastructure benchmarking.</li>
                      <li><strong>BBMP Ward Boundaries:</strong> Open Government Data (OGD) Platform India / BBMP GIS Directorate.</li>
                    </ul>
                  </div>
                  <div className="p-3.5 bg-[#f7f4ec] border border-[#e4dcce] rounded-md">
                    <h4 className="font-bold text-stone-900 text-sm font-editorial mb-1">
                      License 5.2 — Reproducible Open Science Engine
                    </h4>
                    <p>
                      All client data science components (NDArray, DataFrame, DBSCAN, IQR filters, and confusion matrices) are published under the MIT Open Source license to promote transparent academic audit and cross-institutional civic collaboration.
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="border-t border-[#e5dec0] pt-3 mt-4 flex items-center justify-between text-[11px] font-mono text-stone-500">
              <span>StreetSentry Civic Infrastructure Intelligence Platform · Version 1.0.0</span>
              <button
                type="button"
                onClick={() => setShowRulesModal(false)}
                className="px-4 py-1.5 bg-stone-900 text-white rounded hover:bg-stone-800 transition-colors font-sans text-xs font-semibold"
              >
                Acknowledge &amp; Return
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Open Source Licenses Attribution Modal */}

{/* Open Source Licenses Attribution Modal */}
      {showLicensesModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-stone-900/50 backdrop-blur-xs p-4">
          <div className="canva-docket max-w-xl w-full p-6 bg-[#fcfbf8] border border-[#e4dcce] max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[#e4dcce] pb-3 mb-4">
              <div>
                <span className="canva-stamp border-stone-300 text-stone-600 bg-[#f7f3ea] text-[10px] mb-1">
                  Legal Compliance · Third-Party Software
                </span>
                <h3 className="font-editorial text-lg font-bold text-stone-900">Open Source Software Attributions</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLicensesModal(false)}
                className="px-2.5 py-1 text-xs border border-stone-300 rounded hover:bg-stone-200 transition-colors"
              >
                Close
              </button>
            </div>
            <div className="overflow-y-auto space-y-4 text-xs text-stone-700 pr-1 font-mono">
              <div className="p-3 bg-[#f7f4ec] border border-[#e4dcce] rounded">
                <div className="font-bold text-stone-900 font-sans">React 19 &amp; React-DOM</div>
                <div className="text-[11px] text-stone-500">MIT License · Copyright (c) Meta Platforms, Inc.</div>
              </div>
              <div className="p-3 bg-[#f7f4ec] border border-[#e4dcce] rounded">
                <div className="font-bold text-stone-900 font-sans">Three.js WebGL Engine</div>
                <div className="text-[11px] text-stone-500">MIT License · Copyright (c) 2010-2024 Three.js Authors</div>
              </div>
              <div className="p-3 bg-[#f7f4ec] border border-[#e4dcce] rounded">
                <div className="font-bold text-stone-900 font-sans">Lucide React Icons</div>
                <div className="text-[11px] text-stone-500">ISC License · Copyright (c) Lucide Contributors</div>
              </div>
              <div className="p-3 bg-[#f7f4ec] border border-[#e4dcce] rounded">
                <div className="font-bold text-stone-900 font-sans">Tailwind CSS v4 &amp; Vite 8</div>
                <div className="text-[11px] text-stone-500">MIT License · Copyright (c) Tailwind Labs, Inc. &amp; VoidZero Inc.</div>
              </div>
            </div>
          </div>
        </div>
      )}


      <StreetSentryAssistantDrawer hideLauncher={activeTab === 'corridor3d'} />

      <IncidentDetailModal
        incident={selectedIncident}
        onClose={() => handleSelectIncident(null)}
      />

      <LegalModal
        isOpen={legalModalType !== null}
        onClose={() => setLegalModalType(null)}
        type={legalModalType || 'tos'}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <StreetSentryProvider>
        <StreetSentryShell />
      </StreetSentryProvider>
    </ErrorBoundary>
  );
}