import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/router';
import Navbar from '../../components/layout/Navbar';
import { getSession, setSession as setStoredSession, getDB } from '../../lib/store';
import { getRooms } from '../../lib/store-extended';
import { supabase } from '../../lib/supabase';
import { MessageCircle, Send, HelpCircle, Search, Smile, Lock, MessageSquare, AlertTriangle } from 'lucide-react';

const EMOJI_LIST = ['👍','🎉','🔥','💯','❓','✅','📚','🤔','😊','👏','🙌','💡'];
const ADMIN_EMAIL = 'amitrathaur2015@gmail.com';

function formatTime(ts) {
  const d = new Date(ts);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return 'just now';
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function friendlyError(msg) {
  const m = String(msg || '');
  if (m.includes('CHAT_OFF')) return 'Chat abhi admin ne band kiya hua hai.';
  if (m.includes('BLOCKED')) return 'Aapko chat se block kiya gaya hai.';
  if (m.includes('LINK_NOT_ALLOWED')) return 'Link bhejna allowed nahi hai.';
  if (m.includes('TOO_FAST')) return 'Thoda ruk kar message bhejiye.';
  if (m.includes('BAD_LENGTH')) return 'Message khaali ya 500 akshar se lamba nahi hona chahiye.';
  return 'Message nahi gaya. Dobara try kijiye.';
}

function mapRoomMsg(m) {
  return {
    id: m.id,
    userId: m.user_id,
    userName: m.name || 'User',
    avatar: m.avatar || 'U',
    text: m.body,
    ts: new Date(m.created_at).getTime(),
    isDoubt: !!m.is_doubt,
    roomId: m.room_id,
  };
}

export default function Community() {
  const router = useRouter();
  const [session, setSession] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [activeRoom, setActiveRoom] = useState('general');
  const [privateTarget, setPrivateTarget] = useState(null);
  const [recent, setRecent] = useState([]);
  const [dmMessages, setDmMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isDoubt, setIsDoubt] = useState(false);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [showEmoji, setShowEmoji] = useState(false);
  const [search, setSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [dmSearch, setDmSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [chatEnabled, setChatEnabled] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const loadDMRef = useRef(null);

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });

  // Login check
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let user = null;
      if (supabase) {
        const { data } = await supabase.auth.getSession();
        user = data && data.session ? data.session.user : null;
      }
      if (cancelled) return;
      if (!user) { router.push('/auth/login?next=/community'); return; }

      let s = getSession();
      if (!s || s.id !== user.id) {
        const name = (user.user_metadata && user.user_metadata.name) || (user.email ? user.email.split('@')[0] : 'Student');
        s = {
          id: user.id,
          name,
          email: user.email,
          role: user.email === ADMIN_EMAIL ? 'admin' : 'user',
          avatar: name[0].toUpperCase(),
        };
        setStoredSession(s);
      }
      setSession(s);
      setRooms(getRooms());
      const db = getDB();
      setAllUsers((db.users || []).filter(u => typeof u.id === 'string' && u.id.length > 10 && u.id !== s.id));
    })();
    return () => { cancelled = true; };
  }, []);

  const loadStatus = useCallback(async (uid) => {
    if (!supabase) return;
    const [st, bl] = await Promise.all([
      supabase.from('settings').select('value').eq('key', 'chat_enabled').maybeSingle(),
      supabase.from('blocked_users').select('user_id').eq('user_id', uid).maybeSingle(),
    ]);
    setChatEnabled(!(st && st.data && st.data.value === 'false'));
    setBlocked(!!(bl && bl.data));
  }, []);

  const loadRecent = useCallback(async () => {
    if (!supabase) return;
    const { data, error } = await supabase.from('messages').select('*').order('id', { ascending: false }).limit(300);
    if (error || !data) return;
    setRecent(data.slice().reverse().map(mapRoomMsg));
  }, []);

  const loadDM = useCallback(async () => {
    if (!supabase || !session || !privateTarget) return;
    const a = session.id;
    const b = privateTarget.id;
    const { data, error } = await supabase.from('dm_messages').select('*')
      .or(`and(from_user.eq.${a},to_user.eq.${b}),and(from_user.eq.${b},to_user.eq.${a})`)
      .order('id', { ascending: false }).limit(200);
    if (error || !data) return;
    setDmMessages(data.slice().reverse().map(m => ({
      id: m.id,
      userId: m.from_user,
      userName: m.from_user === a ? session.name : privateTarget.name,
      avatar: m.from_user === a ? session.avatar : privateTarget.avatar,
      text: m.body,
      ts: new Date(m.created_at).getTime(),
      isDoubt: false,
    })));
  }, [session, privateTarget]);

  loadDMRef.current = loadDM;

  // Realtime + presence
  useEffect(() => {
    if (!session || !supabase) return;
    loadRecent();
    loadStatus(session.id);

    const ch = supabase.channel('community-db')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, () => loadRecent())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'dm_messages' }, () => {
        if (loadDMRef.current) loadDMRef.current();
      })
      .subscribe();

    const pc = supabase.channel('community-online', { config: { presence: { key: session.id } } });
    pc.on('presence', { event: 'sync' }, () => {
      const state = pc.presenceState();
      setOnlineUsers(Object.keys(state).map(k => {
        const p = (state[k] && state[k][0]) || {};
        return { userId: k, userName: p.name || 'User', avatar: p.avatar || 'U' };
      }));
    }).subscribe(async (status) => {
      if (status === 'SUBSCRIBED') await pc.track({ name: session.name, avatar: session.avatar });
    });

    const poll = setInterval(() => { loadRecent(); loadStatus(session.id); }, 8000);

    return () => {
      clearInterval(poll);
      supabase.removeChannel(ch);
      supabase.removeChannel(pc);
    };
  }, [session]);

  // DM load
  useEffect(() => {
    if (!session || !privateTarget) { setDmMessages([]); return; }
    loadDM();
    const t = setInterval(loadDM, 5000);
    return () => clearInterval(t);
  }, [session, privateTarget, loadDM]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const messages = privateTarget ? dmMessages : recent.filter(m => m.roomId === activeRoom);

  useEffect(() => { scrollToBottom(); }, [messages.length, activeRoom, privateTarget]);

  const canSend = (chatEnabled || (session && session.role === 'admin')) && !blocked;

  const sendMessage = async () => {
    if (!input.trim() || !session || sending || !supabase || !canSend) return;
    setSending(true);
    setNotice('');
    const text = input.trim();
    let error = null;
    if (privateTarget) {
      const res = await supabase.from('dm_messages').insert({ from_user: session.id, to_user: privateTarget.id, body: text });
      error = res.error;
    } else {
      const res = await supabase.from('messages').insert({ user_id: session.id, room_id: activeRoom, body: text, is_doubt: isDoubt });
      error = res.error;
    }
    setSending(false);
    if (error) { setNotice(friendlyError(error.message)); return; }
    setInput('');
    if (isDoubt) setIsDoubt(false);
    if (privateTarget) loadDM(); else loadRecent();
    setTimeout(scrollToBottom, 100);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  };

  const switchRoom = (roomId) => {
    setActiveRoom(roomId);
    setPrivateTarget(null);
    setSearch('');
  };

  const openDM = (user) => {
    setPrivateTarget(user);
    setSearch('');
  };

  const filteredMessages = search
    ? messages.filter(m => m.text.toLowerCase().includes(search.toLowerCase()) || m.userName.toLowerCase().includes(search.toLowerCase()))
    : messages;

  const currentRoomInfo = privateTarget
    ? { name: `DM: ${privateTarget.name}`, icon: '💬', description: 'Private conversation' }
    : rooms.find(r => r.id === activeRoom);

  const isOnline = (userId) => onlineUsers.some(u => u.userId === userId);
  const doubtCount = recent.filter(m => m.roomId === 'doubts' && m.isDoubt).length;

  return (
    <div className="bg-slate-50 flex flex-col" style={{ height: '100dvh' }}>
      <Navbar />

      <div className="flex-1 min-h-0 flex max-w-7xl mx-auto w-full px-2 sm:px-4 py-3 gap-4">

        {/* Left Sidebar (desktop) */}
        <div className="w-64 flex-shrink-0 hidden md:flex flex-col gap-3 min-h-0">
          <div className="card flex-1 p-0 overflow-hidden flex flex-col min-h-0">
            <div className="px-4 py-3 border-b border-gray-100">
              <h2 className="font-display font-bold text-sm text-gray-900 flex items-center gap-2">
                <MessageCircle size={15} className="text-indigo-500" /> Topic Rooms
              </h2>
            </div>
            <div className="flex-1 overflow-y-auto">
              {rooms.map(room => {
                const roomMsgs = recent.filter(m => m.roomId === room.id);
                const lastMsg = roomMsgs[roomMsgs.length - 1];
                const isActive = activeRoom === room.id && !privateTarget;
                return (
                  <button key={room.id} onClick={() => switchRoom(room.id)}
                    className={`w-full text-left px-4 py-3 border-b border-gray-50 last:border-0 transition-colors flex items-start gap-3 hover:bg-indigo-50
                      ${isActive ? 'bg-indigo-50 border-l-2 border-l-indigo-500' : ''}`}>
                    <span className="text-lg shrink-0">{room.icon}</span>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between">
                        <span className={`text-xs font-semibold ${isActive ? 'text-indigo-700' : 'text-gray-800'}`}>{room.name}</span>
                        {room.pinned && <span className="text-xs text-indigo-400">📌</span>}
                      </div>
                      {lastMsg && <p className="text-xs text-gray-400 truncate mt-0.5">{lastMsg.userName}: {lastMsg.text}</p>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="card p-0 overflow-hidden" style={{ maxHeight: '260px' }}>
            <div className="px-4 py-3 border-b border-gray-100">
              <h2 className="font-display font-bold text-xs text-gray-900 flex items-center gap-1.5">
                <Lock size={13} className="text-indigo-500" /> Direct Messages
              </h2>
            </div>
            <div className="px-3 py-2 border-b border-gray-50">
              <input value={dmSearch} onChange={e => setDmSearch(e.target.value)}
                className="w-full text-xs px-2 py-1.5 border border-gray-200 rounded-lg focus:outline-none focus:border-indigo-300"
                placeholder="Search users..." />
            </div>
            <div className="overflow-y-auto" style={{ maxHeight: '160px' }}>
              {allUsers.filter(u => !dmSearch || u.name.toLowerCase().includes(dmSearch.toLowerCase())).map(user => (
                <button key={user.id} onClick={() => openDM(user)}
                  className={`w-full text-left px-4 py-2.5 border-b border-gray-50 last:border-0 hover:bg-indigo-50 transition-colors flex items-center gap-2.5
                    ${privateTarget?.id === user.id ? 'bg-indigo-50' : ''}`}>
                  <div className="relative">
                    <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xs font-bold">{user.avatar}</div>
                    {isOnline(user.id) && <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-white" />}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-medium text-gray-800 truncate">{user.name}</p>
                    <p className="text-xs text-gray-400">{isOnline(user.id) ? 'Online' : 'Offline'}</p>
                  </div>
                </button>
              ))}
              {allUsers.length === 0 && <p className="text-xs text-gray-400 text-center py-4">Abhi koi aur user nahi</p>}
            </div>
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 gap-2">

          {/* Mobile room / DM picker */}
          <div className="md:hidden flex flex-col gap-2">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {rooms.map(room => {
                const isActive = activeRoom === room.id && !privateTarget;
                return (
                  <button key={room.id} onClick={() => switchRoom(room.id)}
                    className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors
                      ${isActive ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-gray-600 border-gray-200'}`}>
                    {room.icon} {room.name}
                  </button>
                );
              })}
            </div>
            <select value={privateTarget ? privateTarget.id : ''}
              onChange={e => {
                const u = allUsers.find(x => x.id === e.target.value);
                if (u) openDM(u); else switchRoom(activeRoom || 'general');
              }}
              className="border border-gray-200 rounded-xl px-3 py-2 text-xs text-gray-700 bg-white">
              <option value="">💬 Direct message...</option>
              {allUsers.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          </div>

          <div className="card flex-1 min-h-0 flex flex-col p-0 overflow-hidden">

            {/* Header */}
            <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between bg-white gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <span className="text-xl">{currentRoomInfo?.icon || '💬'}</span>
                <div className="min-w-0">
                  <h2 className="font-display font-bold text-base text-gray-900 truncate">{currentRoomInfo?.name}</h2>
                  <p className="text-xs text-gray-400 truncate">{currentRoomInfo?.description}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <div className="relative hidden sm:block">
                  <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2 text-gray-400" />
                  <input value={search} onChange={e => setSearch(e.target.value)}
                    className="pl-7 pr-3 py-1.5 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-indigo-300 w-32"
                    placeholder="Search..." />
                </div>
                <div className="flex items-center gap-1.5 px-3 py-1.5 bg-green-50 border border-green-100 rounded-xl text-xs text-green-700 font-semibold">
                  <span className="w-1.5 h-1.5 bg-green-500 rounded-full animate-pulse" />
                  {onlineUsers.length} online
                </div>
              </div>
            </div>

            {/* Status banners */}
            {blocked && (
              <div className="bg-red-50 border-b border-red-100 text-red-700 text-xs px-4 py-2 flex items-center gap-2">
                <AlertTriangle size={13} /> Aapko chat se block kiya gaya hai. Aap padh sakte hain, message nahi bhej sakte.
              </div>
            )}
            {!blocked && !chatEnabled && (
              <div className="bg-amber-50 border-b border-amber-100 text-amber-800 text-xs px-4 py-2 flex items-center gap-2">
                <AlertTriangle size={13} /> Chat abhi admin ne band kiya hua hai. Aap padh sakte hain, message nahi bhej sakte.
              </div>
            )}

            {/* Messages */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-1" style={{ minHeight: 0 }}>
              {filteredMessages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-gray-400">
                  <MessageSquare size={40} className="mb-3 opacity-30" />
                  <p className="font-medium">{search ? 'No messages match your search' : 'No messages yet'}</p>
                  <p className="text-sm mt-1">{search ? '' : 'Be the first to say something!'}</p>
                </div>
              ) : (
                filteredMessages.map((m, i) => {
                  const isMe = m.userId === session?.id;
                  const showAvatar = i === 0 || filteredMessages[i - 1].userId !== m.userId;
                  return (
                    <div key={m.id} className={`flex items-end gap-2 ${isMe ? 'flex-row-reverse' : ''} ${showAvatar ? 'mt-4' : 'mt-0.5'}`}>
                      {showAvatar && !isMe ? (
                        <div className="w-8 h-8 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xs font-bold shrink-0">
                          {m.avatar}
                        </div>
                      ) : !isMe ? <div className="w-8 shrink-0" /> : null}

                      <div className={`max-w-[80%] md:max-w-md ${isMe ? 'items-end' : 'items-start'} flex flex-col`}>
                        {showAvatar && !isMe && (
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-semibold text-gray-700">{m.userName}</span>
                            {m.isDoubt && <span className="text-xs bg-amber-100 text-amber-700 px-1.5 py-0.5 rounded-full font-medium">❓ Doubt</span>}
                          </div>
                        )}
                        <div className={`px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed break-words
                          ${isMe
                            ? 'bg-indigo-600 text-white rounded-br-md'
                            : m.isDoubt
                              ? 'bg-amber-50 text-gray-900 border border-amber-200 rounded-bl-md'
                              : 'bg-white text-gray-900 border border-gray-100 rounded-bl-md shadow-sm'}`}>
                          {m.text}
                        </div>
                        <span className="text-xs text-gray-400 mt-1 px-1">{formatTime(m.ts)}</span>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input */}
            <div className="border-t border-gray-100 px-3 py-3 bg-white">
              {notice && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-3 py-2 mb-2 text-xs">{notice}</div>
              )}
              {!privateTarget && (
                <div className="flex items-center gap-2 mb-2">
                  <button onClick={() => setIsDoubt(!isDoubt)}
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all
                      ${isDoubt ? 'bg-amber-100 text-amber-700 border border-amber-200' : 'bg-gray-100 text-gray-500 hover:bg-amber-50'}`}>
                    <HelpCircle size={12} /> {isDoubt ? 'Posting as Doubt ✓' : 'Mark as Doubt?'}
                  </button>
                </div>
              )}
              <div className="flex items-end gap-2">
                <div className="flex-1 border border-gray-200 rounded-2xl overflow-hidden focus-within:border-indigo-400 transition-colors bg-white">
                  <textarea
                    ref={inputRef}
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    onKeyDown={handleKeyDown}
                    rows={1}
                    disabled={!canSend}
                    maxLength={500}
                    placeholder={!canSend ? 'Abhi message nahi bhej sakte' : privateTarget ? `Message ${privateTarget.name}...` : `Message ${currentRoomInfo?.name || ''}...`}
                    className="w-full px-4 py-2.5 text-sm focus:outline-none resize-none leading-relaxed disabled:bg-gray-50"
                    style={{ maxHeight: '120px', overflowY: 'auto' }}
                  />
                  <div className="flex items-center gap-1 px-3 pb-2">
                    <div className="relative">
                      <button onClick={() => setShowEmoji(!showEmoji)} className="text-gray-400 hover:text-indigo-500 transition-colors">
                        <Smile size={16} />
                      </button>
                      {showEmoji && (
                        <div className="absolute bottom-8 left-0 bg-white border border-gray-200 rounded-xl shadow-xl p-2 flex flex-wrap gap-1 w-48 z-50">
                          {EMOJI_LIST.map(e => (
                            <button key={e} onClick={() => { setInput(i => i + e); setShowEmoji(false); inputRef.current?.focus(); }}
                              className="text-lg hover:bg-gray-100 rounded-lg p-1 transition-colors">{e}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <button onClick={sendMessage} disabled={!input.trim() || sending || !canSend}
                  className="w-10 h-10 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white flex items-center justify-center transition-all flex-shrink-0">
                  <Send size={16} />
                </button>
              </div>
              <p className="text-xs text-gray-400 mt-1.5 px-1">Links allowed nahi hain • Max 500 akshar</p>
            </div>
          </div>
        </div>

        {/* Right Sidebar — Online Users */}
        <div className="w-52 flex-shrink-0 hidden lg:flex flex-col gap-3 min-h-0">
          <div className="card flex-1 p-0 overflow-hidden flex flex-col min-h-0">
            <div className="px-4 py-3 border-b border-gray-100 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              <h2 className="font-display font-bold text-xs text-gray-900">Online Now ({onlineUsers.length})</h2>
            </div>
            <div className="flex-1 overflow-y-auto">
              {onlineUsers.length === 0 ? (
                <p className="text-xs text-gray-400 text-center py-6">No users online</p>
              ) : (
                onlineUsers.map(u => (
                  <div key={u.userId} className="flex items-center gap-2.5 px-4 py-2.5 border-b border-gray-50 last:border-0 hover:bg-gray-50 transition-colors">
                    <div className="relative">
                      <div className="w-7 h-7 rounded-full bg-indigo-600 flex items-center justify-center text-white text-xs font-bold">{u.avatar}</div>
                      <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 bg-green-500 rounded-full border-2 border-white" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-gray-800 truncate">{u.userId === session?.id ? 'You' : u.userName}</p>
                      <p className="text-xs text-green-600">Active</p>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="border-t border-gray-100 px-4 py-3 bg-amber-50">
              <p className="text-xs font-semibold text-amber-800 mb-1.5 flex items-center gap-1">
                <HelpCircle size={12} /> Doubt Zone
              </p>
              <p className="text-xs text-amber-600">{doubtCount} doubt{doubtCount !== 1 ? 's' : ''} posted</p>
              <button onClick={() => switchRoom('doubts')} className="mt-2 text-xs text-amber-700 font-semibold hover:underline">
                Go to Doubt Zone →
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
