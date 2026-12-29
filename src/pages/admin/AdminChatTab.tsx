import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, MessageCircle, Send } from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { useStore } from '../../context/StoreContext';
import { ChatMessage, ChatRoom } from '../../types';
import { extractErrorMessage } from '../../lib/media';

export const AdminChatTab: React.FC = () => {
  const { user, storeSettings, showToast } = useStore();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [activeId, setActiveId] = useState<string>('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Live listener on all customer chat threads (admin only)
  useEffect(() => {
    const unsub = onSnapshot(
      query(collection(db, 'chats'), limit(60)),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatRoom, 'id'>) }))
          .sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
        setRooms(list);
        if (!activeId && list.length > 0) setActiveId(list[0].id);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'chats');
      }
    );
    return unsub;
  }, [activeId]);

  const activeRoom = rooms.find((r) => r.id === activeId) || null;

  // Live messages listener for selected thread
  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }

    const unsub = onSnapshot(
      query(collection(db, 'chats', activeId, 'messages'), orderBy('createdAt', 'asc'), limit(120)),
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
        );
        window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `chats/${activeId}/messages`);
      }
    );

    const room = rooms.find((r) => r.id === activeId);
    if (room && room.unreadForAdmin > 0) {
      void updateDoc(doc(db, 'chats', activeId), {
        unreadForAdmin: 0,
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    return unsub;
  }, [activeId]);

  const toggleOnlineStatus = async () => {
    try {
      await setDoc(
        doc(db, 'store_settings', 'general'),
        {
          supportEmail: storeSettings.supportEmail,
          adminOnline: !storeSettings.adminOnline,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      showToast(
        storeSettings.adminOnline ? 'You are now shown as Offline.' : 'You are now Online in Live Chat.',
        'success'
      );
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeRoom || !reply.trim()) return;
    const text = reply.trim().slice(0, 1500);
    setSending(true);
    setReply('');
    try {
      await addDoc(collection(db, 'chats', activeRoom.id, 'messages'), {
        senderId: user.uid,
        senderRole: 'admin',
        senderName: 'Myntrazon Admin',
        text,
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'chats', activeRoom.id), {
        lastMessage: text.slice(0, 500),
        lastSender: 'admin',
        status: 'open',
        unreadForAdmin: 0,
        unreadForCustomer: increment(1),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setReply(text);
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const toggleCloseRoom = async () => {
    if (!activeRoom) return;
    const next = activeRoom.status === 'open' ? 'closed' : 'open';
    try {
      await updateDoc(doc(db, 'chats', activeRoom.id), {
        status: next,
        updatedAt: serverTimestamp(),
      });
      showToast(`Conversation marked ${next}.`, 'neutral');
    } catch (err) {
      showToast(extractErrorMessage(err), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-semibold text-zinc-900">Live Customer Chat</h2>
          <p className="text-xs text-zinc-600 mt-0.5">
            Real-time conversations synced directly with the storefront chat widget.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void toggleOnlineStatus()}
          className={`px-4 h-9 text-xs font-semibold border transition-colors cursor-pointer ${
            storeSettings.adminOnline
              ? 'border-emerald-700 bg-emerald-50 text-emerald-800'
              : 'border-zinc-300 bg-white text-zinc-700'
          }`}
        >
          Status: {storeSettings.adminOnline ? 'Online' : 'Offline'} (Click to toggle)
        </button>
      </div>

      {rooms.length === 0 ? (
        <div className="border border-zinc-200 bg-zinc-50 p-10 text-center">
          <MessageCircle className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-zinc-900">No customer conversations yet</p>
          <p className="text-xs text-zinc-600 mt-1">
            When a customer sends a message from the floating chat icon, it will appear here in real time.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 border border-zinc-200 bg-white min-h-[500px]">
          {/* Conversations List */}
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-zinc-200 max-h-60 lg:max-h-[560px] overflow-y-auto divide-y divide-zinc-100">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveId(r.id)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  r.id === activeId ? 'bg-zinc-100' : 'hover:bg-zinc-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-900 truncate">
                    {r.customerName}
                  </span>
                  {r.unreadForAdmin > 0 && (
                    <span className="px-1.5 py-0.5 bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                      {r.unreadForAdmin}
                    </span>
                  )}
                </div>
                <p className="text-xs text-zinc-500 truncate mt-0.5">{r.customerEmail}</p>
                <p className="text-xs text-zinc-700 truncate mt-1">{r.lastMessage}</p>
                <p className="text-[10px] text-zinc-400 mt-1 uppercase tracking-wide">{r.status}</p>
              </button>
            ))}
          </div>

          {/* Active Thread */}
          <div className="lg:col-span-8 flex flex-col h-[500px] lg:h-[560px]">
            {activeRoom ? (
              <>
                <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-zinc-900">{activeRoom.customerName}</p>
                    <p className="text-xs text-zinc-500">{activeRoom.customerEmail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void toggleCloseRoom()}
                    className="inline-flex items-center gap-1.5 px-3 h-8 border border-zinc-300 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {activeRoom.status === 'open' ? 'Close Thread' : 'Reopen'}
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-zinc-50">
                  {messages.map((m) => {
                    const isAdminMsg = m.senderRole === 'admin';
                    return (
                      <div key={m.id} className={`flex flex-col ${isAdminMsg ? 'items-end' : 'items-start'}`}>
                        <span className="text-[10px] text-zinc-500 mb-0.5 px-1">
                          {isAdminMsg ? 'Admin' : m.senderName}
                        </span>
                        <div
                          className={`max-w-[80%] px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                            isAdminMsg
                              ? 'bg-zinc-900 text-white'
                              : 'bg-white border border-zinc-200 text-zinc-900'
                          }`}
                        >
                          {m.text}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={endRef} />
                </div>

                <form onSubmit={handleSendReply} className="p-3 bg-white border-t border-zinc-200 flex gap-2">
                  <input
                    type="text"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    placeholder="Write a real-time reply..."
                    className="flex-1 h-10 px-3 bg-zinc-100 text-sm focus:bg-white focus:border focus:border-zinc-300 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || !reply.trim()}
                    className="px-5 h-10 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-sm text-zinc-500">
                Select a conversation to reply
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
