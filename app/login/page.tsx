'use client';
import { useState, useEffect, Suspense, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, TrendingUp, AlertCircle, ShieldCheck } from 'lucide-react';
import { createClient } from '@/lib/supabase/client';
import Button from '@/components/ui/Button';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [showPwd, setShowPwd]   = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState('');

  useEffect(() => {
    const errorParam = searchParams.get('error');
    if (errorParam === 'unauthorized') {
      setError('Access Denied: Your SalesDost account lacks required permission (OPS_ADMIN or OPS_VIEW). Contact admin.');
    } else if (errorParam === 'token_failed' || errorParam === 'server_error') {
      setError('SalesDost SSO authentication failed. Please try again or use password.');
    } else if (errorParam === 'no_code') {
      setError('No authorization code received from SalesDost.');
    }
  }, [searchParams]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);

    const supabase = createClient();
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });

    if (authError) {
      setLoading(false);
      if (authError.message.toLowerCase().includes('invalid')) {
        setError('Invalid email or password. Please try again.');
      } else if (authError.message.toLowerCase().includes('rate') || authError.message.toLowerCase().includes('too many')) {
        setError('Too many attempts. Please wait 15 minutes and try again.');
      } else {
        setError(authError.message);
      }
      return;
    }

    router.push('/hitachi');
    router.refresh();
  }

  function handleSalesdostLogin() {
    window.location.href = '/lookupdost/api/auth/salesdost';
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div
        className="w-full max-w-[400px] rounded-[12px] border border-line bg-surface p-8"
        style={{ boxShadow: '0 4px 6px rgba(16,24,40,0.05), 0 10px 15px rgba(16,24,40,0.08)' }}
      >
        {/* Logo */}
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[10px] bg-primary">
            <TrendingUp size={24} className="text-white" />
          </div>
          <h1 className="text-[22px] font-semibold text-ink">LookupDost</h1>
          <p className="mt-1 text-sm text-ink-3">Operations & Warranty Dashboard</p>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-5 flex items-start gap-3 rounded-[8px] border border-danger-border bg-danger-soft px-4 py-3">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
            <p className="text-sm text-danger leading-relaxed">{error}</p>
          </div>
        )}

        {/* SalesDost SSO Button */}
        <div className="mb-5">
          <button
            type="button"
            onClick={handleSalesdostLogin}
            className="flex w-full items-center justify-center gap-2.5 rounded-[8px] bg-[#1a56db] px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-all hover:bg-[#1648b8] active:scale-[0.99]"
          >
            <ShieldCheck size={18} />
            <span>Sign in with SalesDost SSO</span>
          </button>
        </div>

        {/* Divider */}
        <div className="mb-5 flex items-center gap-3">
          <div className="h-px flex-1 bg-line" />
          <span className="text-xs font-medium uppercase tracking-wider text-ink-3">or password</span>
          <div className="h-px flex-1 bg-line" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Email */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink" htmlFor="email">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
              className="h-10 w-full rounded-[6px] border border-line bg-surface px-3 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors hover:border-line-strong focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
          </div>

          {/* Password */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-ink" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPwd ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10 w-full rounded-[6px] border border-line bg-surface pl-3 pr-10 text-sm text-ink placeholder:text-ink-3 outline-none transition-colors hover:border-line-strong focus:border-primary focus:ring-2 focus:ring-primary/20"
              />
              <button
                type="button"
                onClick={() => setShowPwd(!showPwd)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors"
                tabIndex={-1}
                aria-label={showPwd ? 'Hide password' : 'Show password'}
              >
                {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {/* Submit */}
          <div className="pt-1">
            <Button
              type="submit"
              variant="primary"
              loading={loading}
              className="w-full"
            >
              {loading ? 'Signing in…' : 'Sign in'}
            </Button>
          </div>
        </form>

        <p className="mt-6 text-center text-xs text-ink-3">
          Hitachi · Godrej · Samsung Operations Dashboard
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-canvas" />}>
      <LoginForm />
    </Suspense>
  );
}
