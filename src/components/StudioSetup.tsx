import { useEffect, useState } from 'react';
import { KeyRound, Database, HardDrive, CheckCircle2, RefreshCw, ArrowRight, Clapperboard } from 'lucide-react';
import { studioApi } from '../lib/api.ts';
import type { AiProviderId, ProviderKeyStatus } from '../shared/types.ts';

type Health = Awaited<ReturnType<typeof studioApi.setupHealth>>;
export function StudioSetup({ onDone, onExit }: { onDone: () => void; onExit: () => void }) {
  const [health, setHealth] = useState<Health | null>(null);
  const [providers, setProviders] = useState<ProviderKeyStatus[]>([]);
  const [provider, setProvider] = useState<AiProviderId>('openrouter');
  const [key, setKey] = useState('');
  const [removeConfirm, setRemoveConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState('');
  async function check() {
    setBusy(true); setMessage(''); setReady(false);
    try {
      const h = await studioApi.setupHealth();
      setHealth(h);
      if (!h.ok) { setMessage(h.configurationErrors.join(' ')); return; }
      const settings = await studioApi.getSettings();
      setProviders(settings.providers);
      await studioApi.listProjects();
      setReady(true);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Connection check failed.'); }
    finally { setBusy(false); }
  }
  useEffect(() => { void check(); }, []);
  async function save(remove = false) {
    setBusy(true); setMessage('');
    try {
      await studioApi.saveLocalProviderKey(provider, remove ? '' : key);
      setKey('');
      setProviders((await studioApi.getSettings()).providers);
      setRemoveConfirm(false);
      setMessage(remove ? 'Saved local key removed.' : 'Key saved on your local server. Test the connection before generating.');
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Unable to save key.'); }
    finally { setKey(''); setBusy(false); }
  }
  async function test() {
    setBusy(true); setMessage('');
    try {
      const result = await studioApi.testProvider(provider);
      setMessage(result.ok ? 'Provider connection verified.' : result.message);
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Connection test failed.'); }
    finally { setBusy(false); }
  }
  const local = health?.mode === 'local';
  return <main className="min-h-screen bg-[#F7F7F9] text-[#18181B] flex items-center justify-center p-5">
    <section className="w-full max-w-2xl bg-white rounded-3xl border border-[#E5E5EA] shadow-xl p-6 sm:p-9 space-y-6">
      <div className="flex items-center gap-3"><div className="rounded-2xl bg-[#18181B] text-[#F58216] p-3"><Clapperboard size={24}/></div><div><h1 className="text-2xl font-bold tracking-tight">Set up Tube Miner</h1><p className="text-sm text-[#6E6E73]">Your video studio. Your infrastructure and API keys.</p></div></div>
      <div className="rounded-2xl border border-[#E5E5EA] p-5 space-y-2">
        <div className="flex items-center gap-2 font-semibold">{local ? <HardDrive size={18}/> : <Database size={18}/>} {health ? (local ? 'Local workspace' : 'Your Supabase workspace') : 'Checking installation'}</div>
        <p className="text-sm text-[#6E6E73]">{local ? 'Projects and media stay in your configured data directory. No database required.' : 'The instance uses the Supabase credentials configured by its operator. Change deployment mode before restarting/rebuilding.'}</p>
        <div className="flex items-center gap-2 text-sm">{ready ? <><CheckCircle2 size={16} className="text-green-600"/>Project storage and settings reachable</> : 'Not verified yet'} <button disabled={busy} onClick={() => void check()} className="ml-auto inline-flex gap-2 items-center rounded-lg border px-3 py-2 text-xs disabled:opacity-50"><RefreshCw size={14}/> Recheck</button></div>
      </div>
      <div className="rounded-2xl border border-[#E5E5EA] p-5 space-y-3">
        <h2 className="flex items-center gap-2 font-semibold"><KeyRound size={18}/> AI providers</h2>
        <p className="text-sm text-[#6E6E73]">{local ? 'Enter a provider key to save it privately on your local server. Environment-managed keys must be changed in your environment.' : 'Add provider keys in your hosting environment (and Edge Function secrets if enabled). Keys cannot be changed through this cloud UI.'}</p>
        <div className="grid grid-cols-2 gap-2">{providers.map(p => <div key={p.id} className="flex items-center justify-between rounded-lg bg-[#F7F7F9] py-2 px-3 text-xs"><span>{p.id}</span><span className={p.configured ? 'text-green-700' : 'text-[#6E6E73]'}>{p.configured ? 'Configured' : 'Not set'}</span></div>)}</div>
        <label className="block text-xs font-semibold">Provider<select value={provider} onChange={e => { setProvider(e.target.value as AiProviderId); setKey(''); setRemoveConfirm(false); }} disabled={busy} className="block w-full border rounded-xl mt-1 p-3 text-sm bg-white">{['openrouter','elevenlabs','gemini','openai','anthropic'].map(p => <option key={p}>{p}</option>)}</select></label>
        {local && <label className="block text-xs font-semibold">API key<input type="password" autoComplete="off" value={key} onChange={e => setKey(e.target.value)} disabled={busy} placeholder="Paste your key" className="block w-full border rounded-xl mt-1 p-3 text-sm"/></label>}
        <div className="flex flex-wrap gap-2">{local && <button disabled={busy || !ready || !key.trim()} onClick={() => void save()} className="rounded-xl bg-[#18181B] text-white px-4 py-2 text-sm disabled:opacity-40">Save key</button>}<button disabled={busy || !ready || !providers.some(p => p.id === provider && p.configured)} onClick={() => void test()} className="rounded-xl border px-4 py-2 text-sm disabled:opacity-40">Test connection</button></div>
        {local && providers.some(p => p.id === provider && p.configured) && <button disabled={busy || !ready} onClick={() => removeConfirm ? void save(true) : setRemoveConfirm(true)} className="text-xs text-red-700 underline disabled:opacity-40">{removeConfirm ? 'Confirm removal of saved key' : 'Remove saved key'}</button>}
        <p className="text-xs text-[#6E6E73]">Connection tests may incur provider charges. They never run automatically.</p>
      </div>
      {message && <p role="status" className="text-sm bg-[#FFF7ED] border border-[#F58216]/30 rounded-xl p-3 break-words">{message}</p>}
      <button disabled={busy || !ready} onClick={onDone} className="w-full bg-[#F58216] hover:bg-[#E4730D] rounded-xl py-3 font-semibold flex items-center justify-center gap-2 disabled:opacity-40">{busy ? 'Checking…' : 'Launch studio'} <ArrowRight size={17}/></button>
      <p className="text-xs text-center text-[#6E6E73]">You can open setup again from Settings. AI keys are optional for manual editing.</p><button onClick={onExit} className="block mx-auto text-xs text-[#6E6E73] underline">Return to sign-in</button>
    </section>
  </main>;
}
