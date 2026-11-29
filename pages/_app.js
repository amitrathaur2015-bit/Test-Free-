import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import '../styles/globals.css';
import '../styles/dark.css';
import { loadFromSupabase } from '../lib/supabase-loader';

export default function App({ Component, pageProps }) {
  const [ready, setReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    loadFromSupabase().finally(() => setReady(true));
  }, []);

  useEffect(() => {
    let dark = false;
    try { dark = localStorage.getItem('testfree_theme') === 'dark'; } catch (e) {}
    const isAdmin = router.pathname.startsWith('/admin');
    document.documentElement.classList.toggle('dark', dark && !isAdmin);
  }, [router.pathname]);

  if (!ready) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif', color: '#64748b' }}>
        Loading...
      </div>
    );
  }

  return <Component {...pageProps} />;
}
