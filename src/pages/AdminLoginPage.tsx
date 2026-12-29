import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { sendPasswordResetEmail, signOut } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db, isPrimaryAdmin } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { BrandLogo } from '../components/BrandLogo';

export const AdminLoginPage: React.FC = () => {
  const { user, authReady, isAdmin, loginWithEmail, signInWithGoogle, navigate, showToast } =
    useStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resetMode, setResetMode] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);

  // If already signed in as an authorized administrator, go straight to dashboard
  useEffect(() => {
    if (authReady && user && isAdmin) {
      navigate({ page: 'admin', tab: 'overview' });
    }
  }, [authReady, user, isAdmin, navigate]);

  const verifyAdminClaim = async (uid: string, userEmail: string | null, emailVerified: boolean) => {
    if (isPrimaryAdmin(userEmail, emailVerified)) return true;
    try {
      const snap = await getDoc(doc(db, 'admins', uid));
      return snap.exists();
    } catch {
      return false;
    }
  };

  const formatAuthError = (err: unknown): string => {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('auth/operation-not-allowed')) {
      return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). You can use the authorized Google sign-in below right now.';
    }
    if (msg.includes('auth/invalid-credential') || msg.includes('auth/wrong-password') || msg.includes('auth/user-not-found')) {
      return 'Invalid administrator email or password.';
    }
    if (msg.includes('auth/too-many-requests')) {
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    }
    if (msg.includes('auth/popup-closed-by-user')) {
      return 'Google sign-in window was closed before completing.';
    }
    if (msg.includes('auth/invalid-email')) {
      return 'Please enter a valid email address.';
    }
    return 'Authentication could not be completed. Please try again.';
  };

  const handleSecureLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setAccessDenied(false);

    if (!email.trim() || !password) {
      setError('Please enter both your administrator email and password.');
      return;
    }

    setBusy(true);
    try {
      const signedIn = await loginWithEmail(email.trim(), password);
      const allowed = await verifyAdminClaim(signedIn.uid, signedIn.email, signedIn.emailVerified);
      if (!allowed) {
        await signOut(auth);
        setAccessDenied(true);
        setPassword('');
        return;
      }
      setEmail('');
      setPassword('');
      navigate({ page: 'admin', tab: 'overview' });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleAdminLogin = async () => {
    setError('');
    setAccessDenied(false);
    setBusy(true);
    try {
      const signedIn = await signInWithGoogle();
      const allowed = await verifyAdminClaim(signedIn.uid, signedIn.email, signedIn.emailVerified);
      if (!allowed) {
        await signOut(auth);
        setAccessDenied(true);
        return;
      }
      navigate({ page: 'admin', tab: 'overview' });
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setResetSent(false);
    if (!email.trim()) {
      setError('Enter your registered administrator email address to receive a reset link.');
      return;
    }
    setBusy(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setResetSent(true);
      showToast('Password reset email sent if the account exists.', 'success');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchAccount = async () => {
    await signOut(auth);
    setAccessDenied(false);
    setError('');
  };

  // Already signed in as a non-admin customer
  if (authReady && user && !isAdmin) {
    return (
      <div className="min-h-screen bg-[#FAFBFC] flex flex-col items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-[#E6DFD3] shadow-[0_8px_30px_rgba(40,44,63,0.06)]">
          <div className="h-[3px] bg-gradient-to-r from-[#C5A059]/30 via-[#C5A059] to-[#C5A059]/30" />
          <div className="p-8 sm:p-10 text-center space-y-5">
            <div className="flex justify-center">
              <BrandLogo />
            </div>
            <div className="w-12 h-12 mx-auto flex items-center justify-center border border-[#E6DFD3] bg-[#FFFBF2] text-[#A6833E]">
              <ShieldAlert className="w-6 h-6 stroke-[1.6]" />
            </div>
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#A6833E]">
                Administrator Access
              </p>
              <h1 className="mt-1.5 text-2xl font-bold text-[#282C3F] tracking-tight">
                Access Denied
              </h1>
              <p className="mt-2 text-[13px] text-[#696B79] leading-relaxed">
                Your currently signed-in account ({user.email}) is not authorized to access the Myntrazon Admin Dashboard.
              </p>
            </div>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigate({ page: 'home' })}
                className="w-full h-11 bg-[#282C3F] hover:bg-[#1B1E2B] text-white text-[12px] font-bold uppercase tracking-[0.1em] transition-colors cursor-pointer"
              >
                Back to Homepage
              </button>
              <button
                type="button"
                onClick={() => void handleSwitchAccount()}
                className="w-full h-10 border border-[#D4D5D9] hover:border-[#282C3F] text-[#282C3F] text-[12px] font-semibold transition-colors cursor-pointer"
              >
                Sign Out &amp; Use Admin Account
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAFBFC] flex flex-col items-center justify-center px-4 py-12">
      <div className="w-full max-w-[430px] bg-white border border-[#E6DFD3] shadow-[0_10px_36px_rgba(40,44,63,0.06)]">
        {/* Subtle gold accent top rule */}
        <div className="h-[3px] bg-gradient-to-r from-[#C5A059]/25 via-[#C5A059] to-[#C5A059]/25" />

        <div className="p-8 sm:p-10">
          {/* Logo */}
          <div className="flex justify-center mb-6">
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="cursor-pointer"
              aria-label="Myntrazon Home"
            >
              <BrandLogo />
            </button>
          </div>

          {/* Heading */}
          <div className="text-center mb-7">
            <div className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.22em] text-[#A6833E]">
              <ShieldCheck className="w-3.5 h-3.5 stroke-[1.9]" />
              <span>Administrator Access</span>
            </div>
            <h1 className="mt-2 text-[24px] font-bold tracking-tight text-[#282C3F]">
              {resetMode ? 'Reset Password' : 'Admin Login'}
            </h1>
            <p className="mt-1 text-[12px] text-[#696B79]">
              {resetMode
                ? 'Enter your authorized email to receive a reset link'
                : 'Authorized Personnel Only'}
            </p>
          </div>

          {/* Access Denied Banner */}
          {accessDenied && (
            <div className="mb-5 p-3.5 border border-[#E6C89E] bg-[#FFF8F1] flex items-start gap-2.5 text-[12px] text-[#282C3F]">
              <ShieldAlert className="w-4 h-4 text-[#A6833E] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Access Denied</p>
                <p className="text-[#696B79] mt-0.5 leading-snug">
                  This account does not have administrator permissions. You have been signed out for security.
                </p>
              </div>
            </div>
          )}

          {/* Error Notice */}
          {error && (
            <div className="mb-5 p-3 border border-rose-200 bg-rose-50 text-rose-700 text-[12px] flex items-start gap-2 leading-snug">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Reset Confirmation */}
          {resetSent && (
            <div className="mb-5 p-3 border border-emerald-200 bg-emerald-50 text-emerald-800 text-[12px] flex items-start gap-2 leading-snug">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                If an authorized account exists for <strong>{email}</strong>, a password reset link has been sent.
              </span>
            </div>
          )}

          {resetMode ? (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-reset-email"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#282C3F] mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="admin-reset-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter administrator email"
                  autoComplete="username"
                  className="w-full h-11 px-3.5 border border-[#D4D5D9] text-[13px] text-[#282C3F] placeholder:text-[#94969F] focus:border-[#C5A059] focus:outline-none transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 bg-[#282C3F] hover:bg-[#1A1D2B] disabled:opacity-60 text-white text-[12px] font-bold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5 text-[#D8B979]" />
                {busy ? 'Sending Link...' : 'Send Reset Link'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setResetMode(false);
                  setError('');
                  setResetSent(false);
                }}
                className="w-full text-[12px] font-medium text-[#696B79] hover:text-[#282C3F] transition-colors cursor-pointer"
              >
                Return to Admin Login
              </button>
            </form>
          ) : (
            <form onSubmit={handleSecureLogin} className="space-y-4">
              <div>
                <label
                  htmlFor="admin-email"
                  className="block text-[11px] font-bold uppercase tracking-wider text-[#282C3F] mb-1.5"
                >
                  Email Address
                </label>
                <input
                  id="admin-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin@example.com"
                  autoComplete="username"
                  className="w-full h-11 px-3.5 border border-[#D4D5D9] text-[13px] text-[#282C3F] placeholder:text-[#94969F] focus:border-[#C5A059] focus:outline-none transition-colors"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label
                    htmlFor="admin-password"
                    className="block text-[11px] font-bold uppercase tracking-wider text-[#282C3F]"
                  >
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setError('');
                    }}
                    className="text-[11px] font-medium text-[#A6833E] hover:text-[#282C3F] transition-colors cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full h-11 pl-3.5 pr-11 border border-[#D4D5D9] text-[13px] text-[#282C3F] placeholder:text-[#94969F] focus:border-[#C5A059] focus:outline-none transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-0 top-0 h-11 w-11 flex items-center justify-center text-[#696B79] hover:text-[#282C3F] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-11 bg-[#282C3F] hover:bg-[#1A1D2B] disabled:opacity-60 text-white text-[12px] font-bold uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer mt-2"
              >
                <Lock className="w-3.5 h-3.5 text-[#D8B979]" />
                {busy ? 'Verifying Credentials...' : 'Secure Login'}
              </button>

              <div className="relative py-2 flex items-center">
                <div className="flex-grow border-t border-[#EAEAEC]" />
                <span className="px-3 text-[10px] font-semibold uppercase tracking-widest text-[#94969F]">
                  or
                </span>
                <div className="flex-grow border-t border-[#EAEAEC]" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleAdminLogin()}
                className="w-full h-10 border border-[#E6DFD3] hover:border-[#C5A059] hover:bg-[#FFFBF2] text-[#282C3F] text-[12px] font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#A6833E]" />
                Sign in with Authorized Google Account
              </button>
            </form>
          )}

          {/* Back to Homepage Link */}
          <div className="mt-7 pt-5 border-t border-[#F0F0F2] text-center">
            <button
              type="button"
              onClick={() => navigate({ page: 'home' })}
              className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#696B79] hover:text-[#282C3F] transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Homepage
            </button>
          </div>
        </div>
      </div>

      <p className="mt-6 text-[10px] uppercase tracking-[0.18em] text-[#94969F]">
        Protected by Role-Based Authentication
      </p>
    </div>
  );
};
