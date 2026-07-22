'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function AuthForm({ type }: { type: 'login' | 'signup' }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Set when a sign-in fails purely because the address is unconfirmed, so we
  // can offer to resend instead of leaving the user stuck on a dead account.
  const [needsConfirmation, setNeedsConfirmation] = useState(false);
  const router = useRouter();

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setNotice(null);
    setNeedsConfirmation(false);

    try {
      if (type === 'signup') {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;

        // Supabase does not error on a duplicate signup — it returns a user with
        // an empty `identities` array so an attacker can't enumerate addresses.
        if (data.user && data.user.identities?.length === 0) {
          setNotice('That email is already registered. Try logging in instead.');
          return;
        }

        // A session comes back only when email confirmation is disabled.
        if (data.session) {
          router.push('/dashboard');
          return;
        }

        setNeedsConfirmation(true);
        setNotice(`Account created. Check ${email} for a confirmation link, then log in.`);
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push('/dashboard');
      }
    } catch (err: Error | unknown) {
      const authError = err as { message?: string; code?: string };

      if (authError.code === 'email_not_confirmed') {
        setNeedsConfirmation(true);
        setError('This account still needs to be confirmed. Check your inbox for the link.');
      } else {
        setError(authError.message || 'An error occurred');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);

    const { error } = await supabase.auth.resend({ type: 'signup', email });

    if (error) {
      // The default Supabase SMTP allows only a couple of messages per hour.
      setError(error.message);
    } else {
      setNotice(`Confirmation email resent to ${email}.`);
    }
    setLoading(false);
  };

  return (
    <div className="w-full max-w-md mx-auto p-6 bg-white dark:bg-gray-800 rounded-lg shadow-md">
      <h2 className="text-2xl font-bold mb-6 text-center text-gray-900 dark:text-white">
        {type === 'login' ? 'Welcome Back to BootCamp Chat' : 'Join BootCamp Chat'}
      </h2>

      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded mb-4">
          {error}
        </div>
      )}

      {notice && (
        <div className="bg-blue-50 border border-blue-400 text-blue-800 px-4 py-3 rounded mb-4 dark:bg-blue-900/30 dark:text-blue-200">
          {notice}
        </div>
      )}

      {needsConfirmation && (
        <button
          type="button"
          onClick={handleResend}
          disabled={loading || !email}
          className="w-full mb-4 text-sm text-blue-600 hover:underline disabled:opacity-50 dark:text-blue-400"
        >
          Resend confirmation email
        </button>
      )}

      <form onSubmit={handleAuth} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Email Address
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            placeholder="you@example.com"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            Password
          </label>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:border-gray-600 dark:text-white"
            placeholder="••••••••"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 px-4 rounded-md hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 disabled:opacity-50 transition-colors"
        >
          {loading ? 'Processing...' : type === 'login' ? 'Sign In' : 'Sign Up'}
        </button>
      </form>

      <div className="mt-4 text-center text-sm text-gray-600 dark:text-gray-400">
        {type === 'login' ? (
          <p>
            Don&apos;t have an account?{' '}
            <Link href="/signup" className="text-blue-600 hover:underline">
              Sign up
            </Link>
          </p>
        ) : (
          <p>
            Already have an account?{' '}
            <Link href="/login" className="text-blue-600 hover:underline">
              Log in
            </Link>
          </p>
        )}
      </div>
    </div>
  );
}
