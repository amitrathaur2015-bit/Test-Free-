import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import Navbar from '../components/layout/Navbar';
import { supabase } from '../lib/supabase';
import { Bell } from 'lucide-react';

const ADMIN_EMAIL = 'amitrathaur2015@gmail.com';
const SEEN_KEY = 'testfree_notif_seen';

export default function Notifications() {
  const router = useRouter();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!supabase) { setLoading(false); return; }
      const { data: s } = await supabase.auth.getSession();
      const user = s && s.session ? s.session.user : null;
      if (cancelled) return;
      if (!user) { router.push('/auth/login?next=/notifications'); return; }

      const role = user.email === ADMIN_EMAIL ? 'admin' : 'user';
      const { data } = await supabase.from('announcements').select('*').order('id', { ascending: false }).limit(50);
      if (cancelled) return;
      const list = (data || []).filter(a => a.target_role === 'all' || a.target_role === role);
      setItems(list);
      setLoading(false);
      const maxId = list.reduce((m, a) => Math.max(m, a.id), 0);
      try { localStorage.setItem(SEEN_KEY, String(maxId)); } catch {}
    })();
    return () => { cancelled = true; };
  }, []);

  const fmt = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />
      <div className="max-w-2xl mx-auto px-4 py-8">
        <h1 className="font-display font-bold text-2xl text-gray-900 flex items-center gap-2 mb-1">
          <Bell className="text-indigo-500" size={24} /> Notifications
        </h1>
        <p className="text-gray-500 text-sm mb-6">Admin ki taraf se announcements</p>

        {loading ? (
          <p className="text-gray-400 text-sm">Loading...</p>
        ) : items.length === 0 ? (
          <div className="card text-center py-14">
            <Bell size={40} className="mx-auto text-gray-200 mb-3" />
            <p className="font-medium text-gray-500">Abhi koi notification nahi hai</p>
          </div>
        ) : (
          <div className="space-y-3">
            {items.map(a => (
              <div key={a.id} className="card">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center text-xl shrink-0">📢</div>
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900 text-sm">{a.title}</p>
                    <p className="text-gray-600 text-sm mt-1 leading-relaxed break-words">{a.body}</p>
                    <p className="text-xs text-gray-400 mt-2">{fmt(a.sent_at)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
