"use client";
import { useState } from 'react';
import type { HealthResponse } from '@scholar/shared';
export function ApiStatus() {
  const [message, setMessage] = useState('Connection not checked yet.');
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    try {
      const response = await fetch('/api/health', { signal: AbortSignal.timeout(8000) });
      const data = await response.json() as HealthResponse;
      if (data.service !== 'scholar-api') throw new Error('Unexpected response');
      setMessage(data.database === 'connected' ? 'API and MongoDB are connected.' : 'API is running. MongoDB is disconnected; start MongoDB and restart the API.');
    } catch { setMessage('Could not reach the API. Check that npm run dev is running both services.'); }
    finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-slate-700 p-6">
    <h2 className="text-xl font-semibold">Development connection</h2>
    <p role="status" className="my-4 text-slate-300">{message}</p>
    <button disabled={busy} onClick={check} className="rounded bg-blue-400 px-4 py-2 font-semibold text-slate-950 disabled:opacity-50">{busy ? 'Checking…' : 'Check API and database'}</button>
  </section>;
}
