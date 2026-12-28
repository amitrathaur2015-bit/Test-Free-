import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Navbar from '../components/layout/Navbar';
import { supabase } from '../lib/supabase';

const PLANS = [['m1', '1 mahina'], ['m6', '6 mahine'], ['y1', '1 saal']];
const ERRORS = {
  BAD_UTR: 'UTR sirf akshar aur number ho (6 se 30).',
  PENDING: 'Aapki ek request pehle se jaanch mein hai.',
  UTR_USED: 'Yeh UTR pehle use ho chuka hai.',
};

export default function Premium() {
  const router = useRouter();
  const [info, setInfo] = useState(null);
  const [plan, setPlan] = useState('m1');
  const [utr, setUtr] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const load = async () => {
    const { data: auth } = await supabase.auth.getSession();
    const user = auth && auth.session ? auth.session.user : null;
    if (!user) { router.push('/auth/login?next=/premium'); return; }
    const [s, m, f, p, c] = await Promise.all([
      supabase.from('settings').select('*'),
      supabase.from('memberships').select('premium_until').eq('user_id', user.id).maybeSingle(),
      supabase.from('free_attempts').select('quiz_id').eq('user_id', user.id),
      supabase.from('payment_requests').select('*').eq('user_id', user.id).order('id', { ascending: false }).limit(1),
      supabase.rpc('my_referral_code'),
    ]);
    setInfo({
      uid: user.id,
      set: Object.fromEntries((s.data || []).map(x => [x.key, x.value])),
      until: m.data && new Date(m.data.premium_until) > new Date() ? new Date(m.data.premium_until) : null,
      used: (f.data || []).length,
      last: p.data && p.data[0],
      code: c.data,
    });
  };

  useEffect(() => { if (supabase) load(); }, []);

  const send = async () => {
    setMsg('');
    if (!utr.trim() || !file) { setMsg('UTR aur screenshot dono daaliye.'); return; }
    if (file.size > 5 * 1024 * 1024) { setMsg('Screenshot 5 MB se chhota ho.'); return; }
    setBusy(true);
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `${info.uid}/${Date.now()}.${ext}`;
    const up = await supabase.storage.from('payment-proofs').upload(path, file);
    if (up.error) { setBusy(false); setMsg('Upload nahi hua: ' + up.error.message); return; }
    const { data, error } = await supabase.rpc('submit_payment', { p_plan: plan, p_utr: utr.trim(), p_path: path });
    setBusy(false);
    if (error || data !== 'OK') { setMsg(ERRORS[data] || 'Request nahi gayi. Dobara try karein.'); return; }
    setUtr(''); setFile(null);
    setMsg('Request bhej di gayi. 24 ghante mein jaanch hogi.');
    load();
  };

  const link = info && info.code ? `${window.location.origin}/auth/register?ref=${info.code}` : '';

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="max-w-md mx-auto px-4 py-6 space-y-4">
        {!info ? <p className="text-gray-400">Loading...</p> : (
          <>
            <div className="card">
              <p className="font-bold text-gray-900">{info.until ? `⭐ Premium: ${info.until.toLocaleDateString()} tak` : 'Free account'}</p>
              {!info.until && <p className="text-sm text-gray-500">Free quiz: {info.used} / {info.set.free_quiz_limit} use hue</p>}
              {info.last && <p className="text-sm text-gray-500 mt-1">Pichli payment request: {{ pending: 'jaanch mein', approved: 'approve ho gayi', rejected: 'reject hui' }[info.last.status]}</p>}
            </div>

            <div className="card space-y-3">
              <h2 className="font-bold text-gray-900">Premium lein</h2>
              {PLANS.map(([key, label]) => (
                <button key={key} onClick={() => setPlan(key)}
                  className={`w-full flex justify-between px-4 py-3 rounded-xl border-2 text-sm font-semibold ${plan === key ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-gray-100 text-gray-700'}`}>
                  <span>{label}</span><span>₹{info.set['price_' + key]}</span>
                </button>
              ))}
              {info.set.qr_url ? (
                <>
                  <p className="text-sm text-gray-600">1. Is QR par ₹{info.set['price_' + plan]} pay karein.</p>
                  <img src={info.set.qr_url} alt="Payment QR" className="w-56 mx-auto rounded-xl bg-white p-2" />
                  <p className="text-sm text-gray-600">2. UTR number aur screenshot bhejein.</p>
                  <input value={utr} onChange={e => setUtr(e.target.value)} placeholder="UTR / Transaction ID" className="input-field" />
                  <input type="file" accept="image/jpeg,image/png,image/webp" onChange={e => setFile(e.target.files[0])} className="text-sm w-full" />
                  <button onClick={send} disabled={busy} className="btn-primary w-full">{busy ? 'Bhej rahe hain...' : 'Request bhejein'}</button>
                </>
              ) : <p className="text-sm text-gray-500">Payment abhi shuru nahi hua hai.</p>}
              {msg && <p className="text-sm text-indigo-600">{msg}</p>}
            </div>

            {link && (
              <div className="card space-y-2">
                <h2 className="font-bold text-gray-900">Dost jodein, free din paayein</h2>
                <p className="text-sm text-gray-600">Aapke link se signup karke dost ek quiz poora kare, to aapko {info.set.referral_days} din saare quiz free.</p>
                <p className="text-sm font-mono break-all text-indigo-600">{link}</p>
                <a href={`https://wa.me/?text=${encodeURIComponent('TestFree par quiz practice karein: ' + link)}`} target="_blank" rel="noreferrer" className="btn-primary block text-center">WhatsApp par bhejein</a>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
