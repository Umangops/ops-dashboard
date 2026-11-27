'use client';
import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { TrendingUp, AlertCircle, ShieldCheck } from 'lucide-react';

function LoginForm() {
  const searchParams = useSearchParams();
  const [error, setError] = useState('');

  useEffect(() => {
    const errorParam = searchParams.get('error');
    if (errorParam === 'unauthorized') {
      setError('Access Denied: Your SalesDost account lacks required permission (OPS_ADMIN or OPS_VIEW). Contact admin.');
    } else if (errorParam === 'token_failed' || errorParam === 'server_error') {
      setError('SalesDost SSO authentication failed. Please try again.');
    } else if (errorParam === 'no_code') {
      setError('No authorization code received from SalesDost.');
    }
  }, [searchParams]);

  function handleSalesdostLogin() {
    window.location.href = '/lookupdost/api/auth/salesdost';
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div
        className="w-full max-w-[420px] rounded-[14px] border border-line bg-surface p-8 text-center"
        style={{ boxShadow: '0 4px 6px rgba(16,24,40,0.05), 0 10px 15px rgba(16,24,40,0.08)' }}
      >
        {/* Logo */}
        <div className="mb-6 flex flex-col items-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-[12px] bg-primary">
            <TrendingUp size={28} className="text-white" />
          </div>
          <h1 className="text-[24px] font-semibold text-ink">LookupDost</h1>
          <p className="mt-1 text-sm text-ink-3">Operations & Warranty Dashboard</p>
        </div>

        {/* Error banner */}
        {error && (
          <div className="mb-6 flex items-start gap-3 rounded-[8px] border border-danger-border bg-danger-soft px-4 py-3 text-left">
            <AlertCircle size={16} className="mt-0.5 shrink-0 text-danger" />
            <p className="text-sm text-danger leading-relaxed">{error}</p>
          </div>
        )}

        {/* SalesDost SSO Only Button */}
        <div className="my-6">
          <button
            type="button"
            onClick={handleSalesdostLogin}
            className="flex w-full items-center justify-center gap-3 rounded-[10px] bg-[#1a56db] px-5 py-3.5 text-sm font-semibold text-white shadow-md transition-all hover:bg-[#1648b8] hover:shadow-lg active:scale-[0.99]"
          >
            <ShieldCheck size={20} />
            <span>Switch Account / Sign in with SalesDost</span>
          </button>
        </div>

        <p className="mt-8 text-xs text-ink-3">
          Protected by Zopper Global SSO · Hitachi · Godrej · Samsung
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
