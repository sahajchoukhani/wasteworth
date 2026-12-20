'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock } from 'lucide-react';
import { WasteWorthWordmark } from '@/components/WasteWorthEmblem';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export default function ResetPasswordPage() {
  const [ready, setReady] = useState(false);
  const [hasSession, setHasSession] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      const id = setTimeout(() => {
        setError('Supabase client is not configured in this environment.');
        setReady(true);
      }, 0);
      return () => clearTimeout(id);
    }

    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setHasSession(Boolean(data?.session));
      setReady(true);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'PASSWORD_RECOVERY' || session) {
        setHasSession(Boolean(session));
        setReady(true);
      }
    });

    return () => {
      active = false;
      listener?.subscription.unsubscribe();
    };
  }, []);

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError('Authentication client unavailable.');
      return;
    }

    setSubmitting(true);
    try {
      const { error: updateErr } = await supabase.auth.updateUser({ password });
      if (updateErr) {
        throw new Error(updateErr.message || 'Recovery session expired or invalid.');
      }
      await supabase.auth.signOut();
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Could not reset password. Request a new recovery link.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-ivory text-ink flex flex-col">
      <header className="border-b border-gold/25 bg-cream px-6 lg:px-10 py-4 flex items-center justify-between">
        <Link href="/" aria-label="WasteWorth Home">
          <WasteWorthWordmark />
        </Link>
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs uppercase tracking-[0.18em] text-teal-deep hover:text-gold-dark"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Admin Login
        </Link>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 py-14">
        <div className="w-full max-w-md border border-teal-deep/20 bg-cream p-8 space-y-6">
          <div className="space-y-1 text-center">
            <Lock className="w-6 h-6 mx-auto text-gold-dark mb-2" />
            <p className="font-mono text-[10px] uppercase tracking-[0.22em] text-gold-dark">
              Administrator Recovery
            </p>
            <h1 className="font-serif text-3xl text-teal-abyss">
              Set a New Password
            </h1>
          </div>

          {!ready ? (
            <p className="text-center font-mono text-xs text-slate">
              Validating recovery session...
            </p>
          ) : done ? (
            <div className="space-y-4 text-center">
              <div className="border border-emerald-700/30 bg-emerald-50 p-4 text-sm text-emerald-900 flex items-center justify-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Password updated. You may now sign in.
              </div>
              <Link
                href="/admin"
                className="inline-block bg-teal-deep text-ivory px-6 py-3 text-xs uppercase tracking-[0.2em] hover:bg-gold hover:text-teal-abyss"
              >
                Go to Admin Login
              </Link>
            </div>
          ) : !hasSession ? (
            <div className="space-y-4 text-center text-xs text-slate">
              <div className="border border-red-700/30 bg-red-50 p-4 text-red-900 flex items-center gap-2 text-left">
                <AlertCircle className="w-4 h-4 shrink-0" />
                This recovery link is invalid or has expired. Please request a fresh recovery link from the admin sign-in page.
              </div>
              <Link
                href="/admin"
                className="inline-block underline text-teal-deep"
              >
                Return to Admin Login
              </Link>
            </div>
          ) : (
            <form onSubmit={handleReset} className="space-y-4">
              <label className="block space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-deep">
                  New Password (min 8 chars)
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-deep"
                />
              </label>
              <label className="block space-y-1">
                <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-teal-deep">
                  Confirm New Password
                </span>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm focus:outline-none focus:border-teal-deep"
                />
              </label>
              {error && (
                <div className="border border-red-700/30 bg-red-50 px-3 py-2 text-xs text-red-900 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full bg-teal-deep text-ivory py-3 text-xs uppercase tracking-[0.2em] hover:bg-gold hover:text-teal-abyss transition-colors disabled:opacity-60"
              >
                {submitting ? 'Updating...' : 'Update Password'}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
