import { useState, useEffect } from 'react';
import AdminLayout from '../../components/admin/AdminLayout';
import { getRooms } from '../../lib/store-extended';
import { logAdminAction } from '../../lib/admin-store';
import { supabase } from '../../lib/supabase';
import { MessageSquare, Trash2, Ban, Search, CheckCircle, RefreshCw, Power } from 'lucide-react';

const S = {
  card: { background: '#13161f', border: '1px solid #1e2433' },
  input: { background: '#0f1117', border: '1px solid #2a3040', color: '#e2e8f0' },
};

const STAT_COLORS = {
  indigo: 'text-indigo-400',
  green: 'text-green-400',
  amber: 'text-amber-400',
  red: 'text-red-400',
};

function timeAgo(ts) {
  const d = Date.now() - ts;
  if (d < 60000) return 'just now';
  if (d < 3600000) return `${Math.floor(d / 60000)}m ago`;
  if (d < 86400000) return `${Math.floor(d / 3600000)}h ago`;
  return new Date(ts).toLocaleString();
}

export default function AdminChat() {
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState('general');
  const [messages, setMessages] = useState([]);
  const [meta, setMeta] = useState([]);
  const [bans, setBans] = useState([]);
  const [names, setNames] = useState({});
  const [chatOn, setChatOn] = useState(true);
  const [adminId, setAdminId] = useState(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState('messages');
  const [filterType, setFilterType] = useState('all');

  const showToast = (m) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  const load = async () => {
    if (!supabase) return;
    setRooms(getRooms());
    const { data: sess } = await supabase.auth.getSession();
    if (sess && sess.session) setAdminId(sess.session.user.id);

    const [m, all, b, st, pf] = await Promise.all([
      supabase.from('messages').select('*').eq('room_id', activeRoom).order('id', { ascending: false }).limit(300),
      supabase.from('messages').select('id,room_id,is_doubt'),
      supabase.from('blocked_users').select('*').order('blocked_at', { ascending: false }),
      supabase.from('settings').select('value').eq('key', 'chat_enabled').maybeSingle(),
      supabase.from('profiles').select('id,name'),
    ]);

    if (m.data) setMessages(m.data);
    if (all.data) setMeta(all.data);
    if (b.data) setBans(b.data);
    setChatOn(!(st && st.data && st.data.value === 'false'));
    if (pf.data) {
      const map = {};
      pf.data.forEach(p => { map[p.id] = p.name; });
      setNames(map);
    }
  };

  useEffect(() => { load(); }, [activeRoom]);

  const toggleChat = async () => {
    const next = !chatOn;
    const { error } = await supabase.from('settings').upsert({ key: 'chat_enabled', value: next ? 'true' : 'false' });
    if (error) { showToast('❌ Save nahi hua: ' + error.message); return; }
    setChatOn(next);
    logAdminAction(1, next ? 'CHAT_ON' : 'CHAT_OFF', `Chat turned ${next ? 'ON' : 'OFF'}`);
    showToast(next ? '✅ Chat chalu ho gaya' : '⏸️ Chat band ho gaya');
  };

  const handleDelete = async (id) => {
    const { error } = await supabase.from('messages').delete().eq('id', id);
    if (error) { showToast('❌ ' + error.message); return; }
    logAdminAction(1, 'DELETE_MESSAGE', `Deleted message ${id} from #${activeRoom}`);
    showToast('🗑️ Message deleted');
    load();
  };

  const handleDeleteAll = async () => {
    if (!confirm(`Delete ALL messages in #${activeRoom}?`)) return;
    const { error } = await supabase.from('messages').delete().eq('room_id', activeRoom);
    if (error) { showToast('❌ ' + error.message); return; }
    logAdminAction(1, 'CLEAR_ROOM', `Cleared all messages in #${activeRoom}`);
    showToast('🗑️ Room cleared');
    load();
  };

  const isBanned = (uid) => bans.some(b => b.user_id === uid);

  const handleBanToggle = async (uid, name) => {
    if (uid === adminId) { showToast('Apne aap ko block nahi kar sakte'); return; }
    if (isBanned(uid)) {
      const { error } = await supabase.from('blocked_users').delete().eq('user_id', uid);
      if (error) { showToast('❌ ' + error.message); return; }
      logAdminAction(1, 'UNBAN_CHAT_USER', `Unbanned ${name} from chat`);
      showToast(`✅ ${name} unblock ho gaya`);
    } else {
      const reason = window.prompt('Block karne ka karan:', 'Galat link / spam');
      if (reason === null) return;
      const { error } = await supabase.from('blocked_users').upsert({ user_id: uid, reason: reason || 'No reason' });
      if (error) { showToast('❌ ' + error.message); return; }
      logAdminAction(1, 'BAN_CHAT_USER', `Banned ${name} from chat. Reason: ${reason}`);
      showToast(`🚫 ${name} block ho gaya`);
    }
    load();
  };

  const filtered = messages.filter(m => {
    const matchSearch = !search || m.body.toLowerCase().includes(search.toLowerCase()) || (m.name || '').toLowerCase().includes(search.toLowerCase());
    const matchType = filterType === 'all' || (filterType === 'doubt' && m.is_doubt) || (filterType === 'regular' && !m.is_doubt);
    return matchSearch && matchType;
  });

  const totalMessages = meta.length;
  const totalDoubts = meta.filter(x => x.is_doubt).length;
  const roomCount = (rid) => meta.filter(x => x.room_id === rid).length;
  const roomDoubts = (rid) => meta.filter(x => x.room_id === rid && x.is_doubt).length;

  return (
    <AdminLayout title="Chat Moderation">
      {toast && <div className="fixed top-20 right-4 z-50 px-4 py-2.5 rounded-xl text-sm font-medium text-white bg-indigo-600 shadow-xl">{toast}</div>}

      {/* Chat ON/OFF */}
      <div className="rounded-2xl p-4 mb-6 flex items-center justify-between gap-3" style={S.card}>
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${chatOn ? 'bg-green-500/15 text-green-400' : 'bg-red-500/15 text-red-400'}`}>
            <Power size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Community Chat: {chatOn ? 'ON' : 'OFF'}</p>
            <p className="text-xs text-gray-500">
              {chatOn ? 'Students message bhej sakte hain.' : 'Students sirf padh sakte hain, message nahi bhej sakte.'}
            </p>
          </div>
        </div>
        <button onClick={toggleChat}
          className={`shrink-0 px-4 py-2 rounded-xl text-sm font-semibold text-white transition-colors ${chatOn ? 'bg-red-600 hover:bg-red-500' : 'bg-green-600 hover:bg-green-500'}`}>
          {chatOn ? 'Chat band karo' : 'Chat chalu karo'}
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total Messages', value: totalMessages, color: 'indigo' },
          { label: 'Active Rooms', value: rooms.length, color: 'green' },
          { label: 'Doubts Posted', value: totalDoubts, color: 'amber' },
          { label: 'Blocked Users', value: bans.length, color: 'red' },
        ].map(({ label, value, color }) => (
          <div key={label} className="rounded-2xl p-4" style={S.card}>
            <div className={`text-2xl font-bold ${STAT_COLORS[color]}`}>{value}</div>
            <div className="text-xs text-gray-500 mt-1">{label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 rounded-xl mb-5 w-fit" style={{ background: '#13161f', border: '1px solid #1e2433' }}>
        {['messages', 'bans'].map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`px-5 py-2 rounded-lg text-sm font-medium transition-all capitalize ${tab === t ? 'bg-indigo-600 text-white' : 'text-gray-400 hover:text-gray-200'}`}>
            {t === 'bans' ? `🚫 Blocked (${bans.length})` : '💬 Messages'}
          </button>
        ))}
      </div>

      {tab === 'messages' && (
        <div className="grid lg:grid-cols-4 gap-4">
          {/* Room list */}
          <div className="rounded-2xl overflow-hidden" style={S.card}>
            <div className="px-4 py-3 border-b text-xs font-semibold text-gray-500 uppercase" style={{ borderColor: '#1e2433' }}>Rooms</div>
            <div className="divide-y" style={{ borderColor: '#1e2433' }}>
              {rooms.map(r => {
                const isActive = activeRoom === r.id;
                const total = roomCount(r.id);
                const doubts = roomDoubts(r.id);
                return (
                  <button key={r.id} onClick={() => setActiveRoom(r.id)}
                    className={`w-full text-left px-4 py-3 transition-colors flex items-start gap-3 hover:bg-white/5
                      ${isActive ? 'bg-indigo-600/15 border-l-2 border-indigo-500' : ''}`}>
                    <span className="text-lg shrink-0">{r.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex justify-between items-center">
                        <p className={`text-xs font-semibold ${isActive ? 'text-indigo-300' : 'text-gray-300'}`}>{r.name}</p>
                        <span className={`text-xs px-1.5 py-0.5 rounded-full ${total > 0 ? 'bg-indigo-500/20 text-indigo-400' : 'bg-gray-700/50 text-gray-600'}`}>{total}</span>
                      </div>
                      {doubts > 0 && <p className="text-xs text-amber-400 mt-0.5">❓ {doubts} doubts</p>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Messages panel */}
          <div className="lg:col-span-3 rounded-2xl overflow-hidden" style={S.card}>
            <div className="px-4 py-3 border-b flex items-center gap-2 flex-wrap" style={{ borderColor: '#1e2433' }}>
              <div className="relative flex-1 min-w-32">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
                <input value={search} onChange={e => setSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs focus:outline-none" style={S.input} placeholder="Search messages..." />
              </div>
              <select value={filterType} onChange={e => setFilterType(e.target.value)}
                className="px-2 py-1.5 rounded-lg text-xs focus:outline-none" style={S.input}>
                <option value="all">All types</option>
                <option value="doubt">Doubts only</option>
                <option value="regular">Regular only</option>
              </select>
              <button onClick={() => load()} className="p-1.5 text-gray-400 hover:text-white rounded-lg transition-colors" title="Refresh" style={{ background: '#1e2433' }}>
                <RefreshCw size={13} />
              </button>
              <button onClick={handleDeleteAll} className="px-2 py-1.5 rounded-lg text-xs text-red-400 hover:bg-red-500/10 transition-colors font-medium" style={{ background: '#1e2433' }}>
                Clear Room
              </button>
            </div>

            <div className="max-h-[560px] overflow-y-auto divide-y" style={{ borderColor: '#1e2433' }}>
              {filtered.length === 0 ? (
                <div className="py-16 text-center text-gray-600">
                  <MessageSquare size={32} className="mx-auto mb-3 opacity-30" />
                  <p>{search ? 'No messages match search' : 'No messages in this room'}</p>
                </div>
              ) : (
                filtered.map(m => {
                  const banned = isBanned(m.user_id);
                  return (
                    <div key={m.id} className="flex items-start gap-3 px-4 py-3.5 hover:bg-white/5 group transition-colors">
                      <div className={`w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0 ${banned ? 'bg-red-600 opacity-60' : 'bg-indigo-600'}`}>
                        {m.avatar || 'U'}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                          <span className="font-semibold text-xs text-gray-200">{m.name || 'User'}</span>
                          {m.is_doubt && <span className="text-xs bg-amber-500/15 text-amber-400 border border-amber-500/20 px-1.5 py-0.5 rounded-full">❓ Doubt</span>}
                          {banned && <span className="text-xs bg-red-500/10 text-red-400 border border-red-500/20 px-1.5 py-0.5 rounded-full">🚫 Blocked</span>}
                          <span className="text-xs text-gray-600">{timeAgo(new Date(m.created_at).getTime())}</span>
                        </div>
                        <p className="text-sm text-gray-300 leading-relaxed break-words">{m.body}</p>
                      </div>
                      <div className="flex gap-1 shrink-0">
                        {m.user_id !== adminId && (
                          <button onClick={() => handleBanToggle(m.user_id, m.name || 'User')}
                            className={`p-1.5 rounded-lg transition-colors ${banned ? 'text-green-400 hover:bg-green-500/10' : 'text-amber-400 hover:bg-amber-500/10'}`}
                            title={banned ? 'Unblock user' : 'Block user'}>
                            <Ban size={14} />
                          </button>
                        )}
                        <button onClick={() => handleDelete(m.id)}
                          className="p-1.5 rounded-lg text-red-400 hover:bg-red-500/10 transition-colors" title="Delete message">
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <div className="px-5 py-2 border-t text-xs text-gray-600 flex justify-between" style={{ borderColor: '#1e2433' }}>
              <span>{filtered.length} messages</span>
              <span>#{activeRoom}</span>
            </div>
          </div>
        </div>
      )}

      {tab === 'bans' && (
        <div className="rounded-2xl overflow-hidden" style={S.card}>
          <div className="px-5 py-4 border-b" style={{ borderColor: '#1e2433' }}>
            <h2 className="font-display font-semibold text-white">Blocked Users</h2>
            <p className="text-xs text-gray-500 mt-0.5">Yeh users padh sakte hain, par message nahi bhej sakte</p>
          </div>
          {bans.length === 0 ? (
            <div className="py-16 text-center text-gray-600">
              <CheckCircle size={32} className="mx-auto mb-3 text-green-600 opacity-40" />
              <p>Abhi koi user block nahi hai</p>
            </div>
          ) : (
            <div className="divide-y" style={{ borderColor: '#1e2433' }}>
              {bans.map(ban => (
                <div key={ban.user_id} className="flex items-center gap-4 px-5 py-4">
                  <div className="w-9 h-9 rounded-full bg-red-600 flex items-center justify-center text-white text-sm font-bold shrink-0">🚫</div>
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-gray-200 text-sm truncate">{names[ban.user_id] || ban.user_id.slice(0, 8)}</p>
                    <p className="text-xs text-gray-500">Karan: {ban.reason}</p>
                    <p className="text-xs text-gray-600">Blocked: {new Date(ban.blocked_at).toLocaleString()}</p>
                  </div>
                  <button onClick={() => handleBanToggle(ban.user_id, names[ban.user_id] || 'User')}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-green-400 hover:bg-green-500/10 transition-colors shrink-0" style={{ background: '#1e2433' }}>
                    <CheckCircle size={13} /> Unblock
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </AdminLayout>
  );
}
