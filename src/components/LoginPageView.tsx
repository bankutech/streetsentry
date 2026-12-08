import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, CheckCircle2, LogOut, ShieldCheck } from './icons';
import { useStreetSentry } from '../context/StreetSentryContext';

type DestinationTab = 'landing' | 'overview' | 'operations' | 'geospatial' | 'corridor3d' | 'research' | 'admin';

export const LoginPageView: React.FC<{
  redirectTab?: DestinationTab;
  onNavigateTab: (tab: DestinationTab) => void;
}> = ({ redirectTab = 'overview', onNavigateTab }) => {
  const { user, profile, authReady, isOperator, signIn, signInDemo, logout } = useStreetSentry();
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signIn();
      onNavigateTab(redirectTab === 'admin' ? 'admin' : redirectTab);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      if (msg.includes('popup-closed-by-user')) {
        setAuthError('The sign-in window was closed before completing authentication.');
      } else if (msg.includes('popup-blocked')) {
        setAuthError('Your browser blocked the sign-in popup. Please allow popups for this site and try again.');
      } else {
        setAuthError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    setAuthError(null);
    setSigningOut(true);
    try {
      await logout();
    } catch (err: unknown) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sign out.');
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <button
          type="button"
          onClick={() => onNavigateTab('landing')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-600 hover:text-stone-900 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Overview
        </button>
      </div>

      <div className="canva-docket overflow-hidden grid grid-cols-1 lg:grid-cols-12 relative shadow-md">
        <div className="canva-folder-tab">OFFICIAL CREDENTIAL &middot; FORM BBMP-AUTH-2024</div>
        <div className="canva-tape" aria-hidden="true" />
        <div className="canva-tape-ochre" aria-hidden="true" />

        {/* Left: Editorial Field Portrait */}
        <div className="lg:col-span-5 bg-stone-900 relative min-h-[280px] lg:min-h-[540px]">
          {!imgFailed ? (
            <img
              src="/src/assets/images/login_editorial_roadway_1794998005789.jpg"
              alt="Field civil engineer reviewing road resurfacing data on a tablet at dawn"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-8 text-stone-300 bg-stone-800">
              <Camera className="w-8 h-8 mb-2 text-stone-400" />
              <span className="text-sm font-medium">StreetSentry Field Access</span>
            </div>
          )}
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-stone-950/90 via-stone-950/45 to-transparent p-6">
            <p className="text-xs text-stone-200 leading-relaxed">
              Accountable road maintenance starts with verified observations and role-protected review logs.
            </p>
          </div>
        </div>

        {/* Right: Authentication Panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-between space-y-8 bg-white">
          {!authReady ? (
            <div className="space-y-4 py-12">
              <div className="h-6 w-48 bg-stone-200/70 rounded animate-pulse" />
              <div className="h-4 w-72 bg-stone-100 rounded animate-pulse" />
              <div className="h-11 w-full bg-stone-100 rounded animate-pulse mt-6" />
            </div>
          ) : user ? (
            <div className="space-y-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-mono font-bold text-emerald-800">
                  <span className="w-2 h-2 rounded-none bg-emerald-600" />
                  AUTHENTICATED WITH GOOGLE
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-medium text-stone-900">
                  Welcome back, {profile?.displayName || user.displayName || 'Contributor'}
                </h1>
                <p className="text-sm text-stone-600 font-sans">
                  Your StreetSentry session is active and synced with Firebase Firestore.
                </p>
              </div>

              <div className="studio-subcard p-4 space-y-2 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-stone-500">Account Email</span>
                  <span className="font-mono text-stone-900">{user.email}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-stone-500">Assigned Role</span>
                  <span className="font-mono font-semibold text-blue-700">
                    {profile?.role || 'citizen'}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-stone-500">Division</span>
                  <span className="text-stone-800">{profile?.department || 'Public Contributor'}</span>
                </div>
              </div>

              {authError && (
                <div className="p-3 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateTab('overview')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm studio-btn-accent"
                >
                  Open Citizen Portal
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab(isOperator ? 'admin' : 'operations')}
                  className="px-4 py-2.5 text-sm studio-btn-secondary"
                >
                  {isOperator ? 'Open Admin Console' : 'View Dispatch Queue'}
                </button>
              </div>

              <div className="pt-4 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  disabled={signingOut}
                  className="inline-flex items-center gap-2 text-xs font-medium text-stone-600 hover:text-stone-900 disabled:opacity-50"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {signingOut ? 'Signing out...' : 'Sign out of this account'}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="canva-stamp border-stone-400 text-stone-700 bg-[#f7f4ec] text-[10px]">
                    ★ Civic Contributor Access
                  </div>
                  <span className="text-[10px] font-mono text-stone-500 uppercase tracking-wider">
                    Official Identity Portal
                  </span>
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-stone-900 leading-tight">
                  Sign in to StreetSentry
                </h1>
                <p className="text-sm text-stone-600 leading-relaxed font-sans">
                  Authenticate with your Google account to log geotagged road damage reports, track your submissions, or access operator verification tools.
                </p>
              </div>

              {authError && (
                <div className="p-3.5 rounded-none bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={() => void handleGoogleSignIn()}
                disabled={signingIn}
                className="w-full py-3 px-5 rounded-none border border-stone-300 bg-white hover:bg-stone-50 hover:border-stone-400 text-stone-900 font-semibold text-sm flex items-center justify-center gap-3 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 focus-visible:ring-offset-2 disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{signingIn ? 'Opening Google Sign-In...' : 'Continue with Google'}</span>
              </button>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="studio-subcard p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-stone-900">Citizen Contributors</div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Upload pavement photos, run RDD2022 detection, and track report status.
                  </p>
                </div>
                <div className="studio-subcard p-3.5 space-y-1">
                  <div className="text-xs font-semibold text-stone-900">Operations &amp; Admin</div>
                  <p className="text-xs text-stone-600 leading-relaxed">
                    Verify defects, dispatch repairs, and tune prioritization weights via RBAC.
                  </p>
                </div>
              </div>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-stone-200 text-xs">
                <button
                  type="button"
                  onClick={() => onNavigateTab('overview')}
                  className="font-medium text-blue-700 hover:text-blue-800"
                >
                  Browse public incidents without signing in &rarr;
                </button>
              </div>

              {/* Evaluation & Audit Demonstration Access */}
              <div className="pt-3 border-t border-stone-200/90 space-y-2">
                <div className="flex items-center gap-2">
                  <span className="canva-stamp border-stone-300 text-stone-600 bg-[#f7f3ea] text-[9px] py-0.5 px-1.5">
                    Evaluation Sandbox
                  </span>
                  <span className="text-[11px] font-mono text-stone-500">
                    One-click audit role activation (bypasses OAuth popups):
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      signInDemo('admin');
                      onNavigateTab('admin');
                    }}
                    className="px-3 py-1.5 text-xs font-mono bg-[#f7f4ec] hover:bg-[#ede6d6] border border-[#dcd5c7] rounded text-stone-900 font-semibold transition-colors"
                  >
                    ★ Demo: Municipal Admin
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      signInDemo('operator');
                      onNavigateTab('admin');
                    }}
                    className="px-3 py-1.5 text-xs font-mono bg-[#f7f4ec] hover:bg-[#ede6d6] border border-[#dcd5c7] rounded text-stone-800 transition-colors"
                  >
                    ★ Demo: Field Engineer
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      signInDemo('citizen');
                      onNavigateTab('overview');
                    }}
                    className="px-3 py-1.5 text-xs font-mono bg-[#f7f4ec] hover:bg-[#ede6d6] border border-[#dcd5c7] rounded text-stone-700 transition-colors"
                  >
                    ★ Demo: Citizen
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-stone-200 flex items-start gap-2.5 text-xs text-stone-500">
            <ShieldCheck className="w-4 h-4 text-stone-500 shrink-0 mt-0.5" />
            <span>
              Protected by Firebase Authentication and Firestore Security Rules. Email addresses are stored privately and excluded from public incident views.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
