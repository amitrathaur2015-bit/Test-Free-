import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { getSession, clearSession, getNotifications, getLiveOnlineCount } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { Menu, X, LogOut, Shield, Bell, ChevronDown, Moon, Sun } from 'lucide-react';

const SEEN_KEY = 'testfree_notif_seen';
const THEME_KEY = 'testfree_theme';
const MAIN = [['/', '🏠 Home'], ['/jobs', '💼 Naukri'], ['/topics', '📚 Topics'], ['/leaderboard', '🏆 Rank'], ['/community', '💬 Community']];
const EXTRA = [['/premium', '⭐ Premium & Referral'], ['/analytics', '📈 Analytics'], ['/history', '🕐 Quiz History'], ['/profile', '👤 Profile']];
const row = 'flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-indigo-50 rounded-lg';
const icon = 'relative p-2 rounded-lg text-gray-500 hover:bg-indigo-50';

export default function Navbar() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [notifs, setNotifs] = useState([]);
  const [news, setNews] = useState([]);
  const [seen, setSeen] = useState(0);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showMore, setShowMore] = useState(false);
  const [online, setOnline] = useState(0);
  const [dark, setDark] = useState(false);
  const notifRef = useRef(null);
  const moreRef = useRef(null);

  const loadNews = async (s) => {
    if (!supabase || !s) { setNews([]); return; }
    const { data } = await supabase.from('announcements').select('*').order('id', { ascending: false }).limit(30);
    const role = s.role === 'admin' ? 'admin' : 'user';
    if (data) setNews(data.filter(a => a.target_role === 'all' || a.target_role === role));
  };

  useEffect(() => {
    const s = getSession();
    setSession(s);
    try {
      setSeen(Number(localStorage.getItem(SEEN_KEY)) || 0);
      setDark(localStorage.getItem(THEME_KEY) === 'dark');
    } catch (e) {}
    setNotifs(s ? (getNotifications(s.id) || []).filter(n => n.type !== 'info') : []);
    loadNews(s);
    setOnline(getLiveOnlineCount());
    const a = setInterval(() => setOnline(getLiveOnlineCount()), 20000);
    const b = setInterval(() => loadNews(s), 60000);
    return () => { clearInterval(a); clearInterval(b); };
  }, [router.pathname]);

  useEffect(() => {
    const close = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) setShowNotifs(false);
      if (moreRef.current && !moreRef.current.contains(e.target)) setShowMore(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const unread = news.filter(a => a.id > seen).length;

  const toggleTheme = () => {
    const next = !dark;
    setDark(next);
    try { localStorage.setItem(THEME_KEY, next ? 'dark' : 'light'); } catch (e) {}
    document.documentElement.classList.toggle('dark', next);
  };

  const toggleBell = () => {
    setShowNotifs(!showNotifs);
    const max = news.reduce((m, a) => Math.max(m, a.id), 0);
    try { localStorage.setItem(SEEN_KEY, String(max)); } catch (e) {}
    setSeen(max);
  };

  const logout = async () => {
    if (supabase) { try { await supabase.auth.signOut(); } catch (e) {} }
    clearSession();
    setSession(null);
    setMenuOpen(false);
    router.push('/');
  };

  const active = (p) => (p === '/' ? router.pathname === '/' : router.pathname.startsWith(p));
  const linkClass = (p) => `px-3 py-2 text-sm font-medium rounded-lg ${active(p) ? 'text-indigo-600 bg-indigo-50' : 'text-gray-600 hover:text-indigo-600 hover:bg-indigo-50'}`;
  const themeBtn = (
    <button onClick={toggleTheme} className={icon} title={dark ? 'Day mode' : 'Night mode'}>
      {dark ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  );

  return (
    <nav className="bg-white border-b border-gray-100 sticky top-0 z-50 shadow-sm">
      <div className="max-w-7xl mx-auto px-4">
        <div className="flex items-center h-14 gap-1">
          <Link href="/" className="flex items-center gap-2 mr-3 flex-shrink-0">
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-lg flex items-center justify-center">
              <span className="text-white font-black text-sm">T</span>
            </div>
            <span className="font-black text-lg"><span className="text-indigo-600">Test</span><span className="text-purple-600">Free</span></span>
          </Link>

          <div className="hidden md:flex items-center gap-0.5 flex-1">
            {MAIN.map(([href, label]) => <Link key={href} href={href} className={linkClass(href)}>{label}</Link>)}
            {session && (
              <>
                <Link href="/dashboard" className={linkClass('/dashboard')}>Dashboard</Link>
                <div className="relative" ref={moreRef}>
                  <button onClick={() => setShowMore(!showMore)} className="px-3 py-2 text-sm font-medium text-gray-600 flex items-center gap-1">
                    More <ChevronDown size={13} />
                  </button>
                  {showMore && (
                    <div className="absolute left-0 top-10 w-52 bg-white border border-gray-100 rounded-xl shadow-xl z-50 py-1">
                      {EXTRA.map(([href, label]) => <Link key={href} href={href} onClick={() => setShowMore(false)} className={row}>{label}</Link>)}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2 ml-auto">
            <span className="text-xs text-green-700 bg-green-50 px-2.5 py-1 rounded-full">{online} online</span>
            {themeBtn}
            {session ? (
              <>
                {session.role === 'admin' && (
                  <Link href="/admin2" className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 text-white text-xs font-bold">
                    <Shield size={13} /> Admin Panel
                  </Link>
                )}
                <div className="relative" ref={notifRef}>
                  <button onClick={toggleBell} className={icon}>
                    <Bell size={16} />
                    {unread > 0 && (
                      <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-xs rounded-full flex items-center justify-center">{unread > 9 ? '9+' : unread}</span>
                    )}
                  </button>
                  {showNotifs && (
                    <div className="absolute right-0 top-10 w-72 max-h-72 overflow-y-auto bg-white border border-gray-100 rounded-2xl shadow-xl z-50">
                      <Link href="/notifications" className="block px-4 py-3 text-xs font-semibold text-indigo-600 border-b border-gray-100">View all</Link>
                      {news.map(a => (
                        <div key={a.id} className="px-4 py-3 border-b border-gray-50">
                          <p className="text-sm font-semibold text-gray-900">📢 {a.title}</p>
                          <p className="text-xs text-gray-600">{a.body}</p>
                        </div>
                      ))}
                      {notifs.map(n => <p key={`n${n.id}`} className="px-4 py-3 text-sm text-gray-800 border-b border-gray-50">{n.msg}</p>)}
                      {!news.length && !notifs.length && <p className="px-4 py-6 text-sm text-gray-400 text-center">Abhi koi notification nahi</p>}
                    </div>
                  )}
                </div>
                <Link href="/profile" className="px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-sm font-medium">
                  {session.name.split(' ')[0]}
                </Link>
                <button onClick={logout} className={icon} title="Logout"><LogOut size={15} /></button>
              </>
            ) : (
              <>
                <Link href="/auth/login" className="px-3 py-1.5 text-sm font-medium text-gray-700 border border-gray-200 rounded-lg">Login</Link>
                <Link href="/auth/register" className="px-3 py-1.5 text-sm font-medium text-white bg-indigo-600 rounded-lg">Sign Up</Link>
              </>
            )}
          </div>

          <div className="md:hidden ml-auto flex items-center gap-1">
            {themeBtn}
            <button onClick={() => setMenuOpen(!menuOpen)} className={icon}>
              {menuOpen ? <X size={20} /> : <Menu size={20} />}
              {!menuOpen && unread > 0 && <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-red-500 rounded-full" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="md:hidden border-t border-gray-100 py-2 space-y-0.5">
            {MAIN.map(([href, label]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={row}>{label}</Link>)}
            <div className="h-px bg-gray-100 my-1" />
            {session ? (
              <>
                <Link href="/notifications" onClick={() => setMenuOpen(false)} className={row}>
                  🔔 Notifications
                  {unread > 0 && <span className="ml-auto px-2 bg-red-500 text-white text-xs rounded-full">{unread}</span>}
                </Link>
                <Link href="/dashboard" onClick={() => setMenuOpen(false)} className={row}>📊 Dashboard</Link>
                {EXTRA.map(([href, label]) => <Link key={href} href={href} onClick={() => setMenuOpen(false)} className={row}>{label}</Link>)}
                {session.role === 'admin' && <Link href="/admin2" onClick={() => setMenuOpen(false)} className={row}>🛡️ Admin Panel</Link>}
                <button onClick={logout} className={`${row} w-full !text-red-600`}>🚪 Logout</button>
              </>
            ) : (
              <>
                <Link href="/auth/login" onClick={() => setMenuOpen(false)} className={row}>Login</Link>
                <Link href="/auth/register" onClick={() => setMenuOpen(false)} className={`${row} !text-indigo-600 font-bold`}>Sign Up Free</Link>
              </>
            )}
          </div>
        )}
      </div>
    </nav>
  );
}
