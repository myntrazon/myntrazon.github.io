import React, { useEffect, useRef, useState } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { useStore } from '../context/StoreContext';
import { ChatMessage, ChatRoom } from '../types';
import { extractErrorMessage } from '../lib/media';

export const LiveChatWidget: React.FC = () => {
  const { user, authReady, storeSettings, openAuthModal, showToast } = useStore();
  const [open, setOpen] = useState(false);
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  // Real-time room listener for signed-in customer
  useEffect(() => {
    if (!authReady || !user) {
      setRoom(null);
      setMessages([]);
      return;
    }

    const roomRef = doc(db, 'chats', user.uid);
    const unsubRoom = onSnapshot(
      roomRef,
      (snap) => {
        if (snap.exists()) {
          setRoom({ id: snap.id, ...(snap.data() as Omit<ChatRoom, 'id'>) });
        } else {
          setRoom(null);
        }
      },
      (error) => {
        // Ignore expected denial only when room doesn't exist yet if rules check existing()
        if (!String(error).includes('permission-denied')) {
          handleFirestoreError(error, OperationType.GET, `chats/${user.uid}`);
        }
      }
    );

    return unsubRoom;
  }, [authReady, user]);

  // Real-time messages listener when chat window is open and room exists
  useEffect(() => {
    if (!authReady || !user || !open || !room) return;

    const msgQuery = query(
      collection(db, 'chats', user.uid, 'messages'),
      orderBy('createdAt', 'asc'),
      limit(100)
    );
    const unsub = onSnapshot(
      msgQuery,
      (snap) => {
        setMessages(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
        );
        window.setTimeout(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, `chats/${user.uid}/messages`);
      }
    );

    // Clear unread count for customer when viewing (only when > 0 to save writes)
    if ((room.unreadForCustomer || 0) > 0) {
      void updateDoc(doc(db, 'chats', user.uid), {
        unreadForCustomer: 0,
        lastSender: 'customer',
        status: 'open',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    }

    return unsub;
  }, [authReady, user, open, room?.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal('Please sign in to start a live chat with Myntrazon support.');
      return;
    }
    const text = draft.trim().slice(0, 1500);
    if (!text) return;

    setSending(true);
    setDraft('');

    const roomRef = doc(db, 'chats', user.uid);
    const customerName = (user.displayName || user.email?.split('@')[0] || 'Customer').slice(0, 100);
    const customerEmail = (user.email || '').slice(0, 150);

    try {
      const snap = await getDoc(roomRef);
      if (!snap.exists()) {
        await setDoc(roomRef, {
          userId: user.uid,
          customerName,
          customerEmail,
          status: 'open',
          lastMessage: text.slice(0, 500),
          lastSender: 'customer',
          unreadForAdmin: 1,
          unreadForCustomer: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(roomRef, {
          status: 'open',
          lastMessage: text.slice(0, 500),
          lastSender: 'customer',
          unreadForAdmin: increment(1),
          unreadForCustomer: 0,
          updatedAt: serverTimestamp(),
        });
      }

      await addDoc(collection(db, 'chats', user.uid, 'messages'), {
        senderId: user.uid,
        senderRole: 'customer',
        senderName: customerName,
        text,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      setDraft(text);
      showToast(extractErrorMessage(err), 'error');
    } finally {
      setSending(false);
    }
  };

  const unread = room?.unreadForCustomer || 0;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40">
      {open ? (
        <div className="w-[calc(100vw-2rem)] sm:w-96 h-[470px] max-h-[80vh] bg-white border border-zinc-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3.5 bg-zinc-900 text-white flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold leading-tight">Myntrazon Live Support</p>
              <p className="text-[11px] text-zinc-300 mt-0.5 flex items-center gap-1.5">
                <span
                  className={`inline-block w-2 h-2 rounded-full ${
                    storeSettings.adminOnline ? 'bg-emerald-400' : 'bg-zinc-400'
                  }`}
                  aria-hidden="true"
                />
                {storeSettings.adminOnline ? 'Admin Online' : 'Admin Offline · Reply shortly'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close live chat"
              className="p-1 text-zinc-300 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50">
            {!user ? (
              <div className="h-full flex flex-col items-center justify-center text-center px-4">
                <MessageCircle className="w-8 h-8 text-zinc-400 mb-3" />
                <p className="text-sm font-semibold text-zinc-900">Chat with our team</p>
                <p className="text-xs text-zinc-600 mt-1 mb-4">
                  Sign in to send messages and receive real-time replies regarding orders or payment verification.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal('Sign in to chat with Myntrazon support.')}
                  className="px-5 py-2 bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  Sign In to Chat
                </button>
              </div>
            ) : messages.length === 0 ? (
              <div className="text-center py-8 px-3">
                <p className="text-xs font-semibold text-zinc-900">Welcome to Myntrazon Support</p>
                <p className="text-xs text-zinc-600 mt-1">
                  Send a message below with your question or Order ID and our team will reply here in real time.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const mine = msg.senderRole === 'customer';
                return (
                  <div key={msg.id} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
                    <span className="text-[10px] text-zinc-500 mb-0.5 px-1">
                      {mine ? 'You' : msg.senderName || 'Support Admin'}
                    </span>
                    <div
                      className={`max-w-[82%] px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                        mine
                          ? 'bg-rose-600 text-white'
                          : 'bg-white text-zinc-900 border border-zinc-200'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={endRef} />
          </div>

          {/* Input */}
          <form onSubmit={handleSend} className="p-3 bg-white border-t border-zinc-200 flex items-center gap-2">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              disabled={!user || sending}
              placeholder={user ? 'Type your message...' : 'Sign in to chat'}
              maxLength={1500}
              className="flex-1 h-10 px-3 bg-zinc-100 text-sm text-zinc-900 focus:bg-white focus:border focus:border-zinc-300 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              disabled={!user || sending || !draft.trim()}
              aria-label="Send message"
              className="w-10 h-10 bg-zinc-900 hover:bg-zinc-800 text-white flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open live customer chat"
          className="relative h-12 px-4 sm:px-5 bg-zinc-900 hover:bg-rose-600 text-white shadow-lg flex items-center gap-2 text-sm font-semibold transition-colors cursor-pointer"
        >
          <MessageCircle className="w-4.5 h-4.5" />
          <span className="hidden sm:inline">Live Chat</span>
          {unread > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1.5 bg-rose-600 text-white text-[11px] font-bold flex items-center justify-center tabular-nums">
              {unread}
            </span>
          )}
        </button>
      )}
    </div>
  );
};
