import { useState, useEffect } from 'react';
import AdminLayout from '../../components/admin/AdminLayout';
import { supabase } from '../../lib/supabase';

const card = { background: '#13161f', border: '1px solid #1e2433' };
const input = { background: '#0f1117', border: '1px solid #2a3040', color: '#e2e8f0' };
const PLANS = { m1: '1 mahina', m6: '6 mahine', y1: '1 saal' };
const FIELDS = [
  ['free_quiz_limit', 'Free quiz limit (signup ke baad)'],
  ['price_m1', '1 mahine ka daam (₹)'],
  ['price_m6', '6 mahine ka daam (₹)'],
  ['price_y1', '1 saal ka daam (₹)'],
  ['referral_days', 'Har referral par free din'],
  ['referral_monthly_cap', 'Mahine mein max referral inaam'],
];
const btn = 'px-3 py-1.5 rounded-lg text-xs font-semibold text-white';

export default function AdminPremium() {
  const [tab, setTab] = useState('payments');
  const [requests, setRequests] = useState([]);
  const [quizzes, setQuizzes] = useState([]);
  const [users, setUsers] = useState([]);
  const [members, setMembers] = useState({});
  const [settings, setSettings] = useState({});
  const [search, setSearch] = useState('');
  const [days, setDays] = useState('30');
  const [msg, setMsg] = useState('');

  const show = (m) => { setMsg(m); setTimeout(() => setMsg(''), 3500); };

  const load = async () => {
    if (!supabase) return;
    const [r, q, u, m, s] = await Promise.all([
      supabase.from('payment_requests').select('*').order('id', { ascending: false }).limit(100),
      supabase.from('quizzes').select('id,title,is_paid,question_count').order('id'),
      supabase.rpc('admin_users'),
      supabase.from('memberships').select('*'),
      supabase.from('settings').select('*'),
    ]);
    const err = r.error || q.error || u.error || m.error || s.error;
    if (err) show('Load error: ' + err.message);
    setRequests(r.data || []);
    setQuizzes(q.data || []);
    setUsers(u.data || []);
    setMembers(Object.fromEntries((m.data || []).map(x => [x.user_id, x.premium_until])));
    setSettings(Object.fromEntries((s.data || []).map(x => [x.key, x.value])));
  };

  useEffect(() => { load(); }, []);

  const userOf = (id) => users.find(u => u.id === id) || {};

  const viewShot = async (path) => {
    const win = window.open('', '_blank');
    const { data, error } = await supabase.storage.from('payment-proofs').createSignedUrl(path, 300);
    if (error) { if (win) win.close(); show(error.message); return; }
    if (win) win.location.href = data.signedUrl;
    else window.location.href = data.signedUrl;
  };

  const review = async (r, approve) => {
    const q = approve ? `₹${r.amount} aapke bank/UPI app mein aa gaya? UTR: ${r.utr}` : 'Is request ko reject karna hai?';
    if (!window.confirm(q)) return;
    const { data, error } = await supabase.rpc('review_payment', { p_id: r.id, p_approve: approve });
    show(error ? error.message : data === 'OK' ? (approve ? 'Approve ho gaya' : 'Reject ho gaya') : data);
    load();
  };

  const togglePaid = async (quiz) => {
    const { error } = await supabase.from('quizzes').update({ is_paid: !quiz.is_paid }).eq('id', quiz.id);
    if (error) { show(error.message); return; }
    load();
  };

  const setPremium = async (user, n) => {
    if (n === 0 && !window.confirm(`${user.email} ka premium hatana hai?`)) return;
    const { data, error } = await supabase.rpc('admin_set_premium', { p_user: user.id, p_days: n });
    show(error ? error.message : data === 'OK' ? 'Ho gaya' : data);
    load();
  };

  const saveSettings = async () => {
    for (const [key, label] of FIELDS) {
      const v = String(settings[key] ?? '').trim();
      if (!/^\d+$/.test(v) || (key.startsWith('price') && Number(v) < 1)) {
        show(label + ': sahi number likhiye'); return;
      }
    }
    const rows = FIELDS.map(([key]) => ({ key, value: String(settings[key]).trim() }));
    const { error } = await supabase.from('settings').upsert(rows);
    show(error ? error.message : 'Settings save ho gayi');
  };

  const uploadQR = async (file) => {
    if (!file) return;
    show('Upload ho raha hai...');
    const ext = (file.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `qr-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from('public-assets').upload(path, file);
    if (error) { show(error.message); return; }
    const { data } = supabase.storage.from('public-assets').getPublicUrl(path);
    const res = await supabase.from('settings').upsert({ key: 'qr_url', value: data.publicUrl });
    show(res.error ? res.error.message : 'QR badal gaya');
    load();
  };

  const pending = requests.filter(r => r.status === 'pending').length;
  const shownUsers = users.filter(u => `${u.name} ${u.email}`.toLowerCase().includes(search.toLowerCase())).slice(0, 50);
  const tabs = [['payments', `Payments (${pending})`], ['quizzes', 'Quizzes'], ['students', 'Students'], ['settings', 'Settings']];

  return (
    <AdminLayout title="Premium & Payments">
      {msg && <div className="fixed top-20 left-4 right-4 sm:left-auto z-50 px-4 py-2.5 rounded-xl text-sm text-white bg-indigo-600">{msg}</div>}

      <div className="flex gap-2 flex-wrap mb-5">
        {tabs.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-4 py-2 rounded-xl text-sm font-medium ${tab === k ? 'bg-indigo-600 text-white' : 'text-gray-400'}`}
            style={tab === k ? {} : card}>{label}</button>
        ))}
      </div>

      {tab === 'payments' && (
        <div className="space-y-3">
          {requests.length === 0 && <p className="text-sm text-gray-500">Abhi koi payment request nahi</p>}
          {requests.map(r => (
            <div key={r.id} className="rounded-2xl p-4" style={card}>
              <p className="text-sm font-semibold text-white">{userOf(r.user_id).name || 'Student'} — ₹{r.amount} ({PLANS[r.plan]})</p>
              <p className="text-xs text-gray-400 break-all">{userOf(r.user_id).email}</p>
              <p className="text-xs text-gray-400 break-all">UTR: {r.utr} • {new Date(r.created_at).toLocaleString()}</p>
              <div className="flex gap-2 mt-3 items-center flex-wrap">
                <button onClick={() => viewShot(r.screenshot_path)} className={`${btn} bg-slate-600`}>Screenshot dekho</button>
                {r.status === 'pending' ? (
                  <>
                    <button onClick={() => review(r, true)} className={`${btn} bg-green-600`}>Approve</button>
                    <button onClick={() => review(r, false)} className={`${btn} bg-red-600`}>Reject</button>
                  </>
                ) : (
                  <span className={`text-xs font-semibold ${r.status === 'approved' ? 'text-green-400' : 'text-red-400'}`}>{r.status}</span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'quizzes' && (
        <div className="space-y-2">
          {quizzes.map(q => (
            <div key={q.id} className="rounded-xl p-3 flex items-center justify-between gap-3" style={card}>
              <div className="min-w-0">
                <p className="text-sm text-white truncate">{q.title}</p>
                <p className="text-xs text-gray-500">{q.question_count} sawal</p>
              </div>
              <button onClick={() => togglePaid(q)} className={`${btn} shrink-0 ${q.is_paid ? 'bg-amber-600' : 'bg-green-600'}`}>
                {q.is_paid ? 'Paid' : 'Free'}
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'students' && (
        <div className="space-y-2">
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Naam ya email dhundho..."
            className="w-full px-3 py-2.5 rounded-xl text-sm" style={input} />
          <div className="flex items-center gap-2">
            <input type="number" min="1" value={days} onChange={e => setDays(e.target.value)}
              className="w-24 px-3 py-2 rounded-xl text-sm" style={input} />
            <span className="text-xs text-gray-400">din ka premium dene ke liye</span>
          </div>
          {shownUsers.map(u => {
            const until = members[u.id];
            const active = until && new Date(until) > new Date();
            return (
              <div key={u.id} className="rounded-xl p-3" style={card}>
                <p className="text-sm text-white">{u.name}</p>
                <p className="text-xs text-gray-500 break-all">{u.email}</p>
                <p className={`text-xs mt-1 ${active ? 'text-green-400' : 'text-gray-500'}`}>
                  {active ? `Premium: ${new Date(until).toLocaleDateString()} tak` : 'Free user'}
                </p>
                <div className="flex gap-2 mt-2">
                  <button onClick={() => Number(days) > 0 && setPremium(u, Math.floor(Number(days)))} className={`${btn} bg-indigo-600`}>+ Premium do</button>
                  {active && <button onClick={() => setPremium(u, 0)} className={`${btn} bg-red-600`}>Hatao</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'settings' && (
        <div className="rounded-2xl p-4 max-w-md space-y-3" style={card}>
          {FIELDS.map(([key, label]) => (
            <div key={key}>
              <label className="block text-xs text-gray-400 mb-1">{label}</label>
              <input type="number" min="0" value={settings[key] ?? ''}
                onChange={e => setSettings(s => ({ ...s, [key]: e.target.value }))}
                className="w-full px-3 py-2 rounded-xl text-sm" style={input} />
            </div>
          ))}
          <button onClick={saveSettings} className={`${btn} bg-indigo-600`}>Save</button>

          <div className="pt-3 border-t" style={{ borderColor: '#1e2433' }}>
            <p className="text-xs text-gray-400 mb-2">Payment QR code</p>
            {settings.qr_url && <img src={settings.qr_url} alt="QR" className="w-48 rounded-xl mb-2 bg-white p-2" />}
            <input type="file" accept="image/jpeg,image/png,image/webp"
              onChange={e => uploadQR(e.target.files[0])} className="text-xs text-gray-400 w-full" />
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
