import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Hash, MessageSquare, Radio, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { api } from '../../lib/api';
import { ChatChannel, ChatMessage, DirectoryMember } from '../../types';
import { ChatSidebar, DmThread } from '../chat/ChatSidebar';
import { MessageList } from '../chat/MessageList';
import { Composer } from '../chat/Composer';
import { ChatTarget, initials, roleLabel, targetKey, unreadCount } from '../chat/chatUtils';

/**
 * Live chat page: Firestore-backed channels and direct messages for every
 * signed-in role. Subscriptions come from api.ts, so nothing is read once and
 * left stale; read marks keep the unread badges honest across reloads.
 */
export const StudentMessages: React.FC = () => {
  const { currentUser } = useAuth();
  const me = currentUser?.id || '';
  const isStaff = currentUser?.role === 'lecturer' || currentUser?.role === 'admin';

  const [channels, setChannels] = useState<ChatChannel[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inbox, setInbox] = useState<ChatMessage[]>([]);
  const [readMarks, setReadMarks] = useState<Record<string, string>>({});
  const [target, setTarget] = useState<ChatTarget | null>(null);
  const [directory, setDirectory] = useState<DirectoryMember[]>([]);
  const [feedError, setFeedError] = useState('');

  const activeKey = target ? targetKey(target) : undefined;
  const activeKind = target?.kind;
  const activeId = target ? (target.kind === 'channel' ? target.id : target.peerId) : '';

  // Channel directory, plus one lounge for a fresh deployment.
  useEffect(() => {
    return api.subscribeChannels(list => {
      setChannels([...list].sort((a, b) => a.name.localeCompare(b.name)));
      if (list.length === 0) void api.ensureDefaultChannel();
    });
  }, []);

  // Direct-message inbox (also feeds unread counts).
  useEffect(() => {
    if (!me) return;
    return api.subscribeDirectInbox(me, setInbox);
  }, [me]);

  // Read marks and the member directory (any signed-in member can start a DM).
  useEffect(() => {
    if (!me) return;
    void api.getChatReadMarks().then(setReadMarks);
    void api.ensureDirectoryEntry();
    return api.subscribeDirectory(list => setDirectory(list.filter(u => u.id !== me)));
  }, [me]);

  // Live feed for the open channel or conversation.
  useEffect(() => {
    if (!me || !activeKind || !activeId) {
      setMessages([]);
      return;
    }
    setFeedError('');
    const onData = (list: ChatMessage[]) => setMessages(list);
    return activeKind === 'channel'
      ? api.subscribeChannelMessages(activeId, onData)
      : api.subscribeConversation(me, activeId, onData);
  }, [me, activeKind, activeId]);

  // Mark the open thread read up to its newest message.
  useEffect(() => {
    if (!target || messages.length === 0) return;
    const key = targetKey(target);
    const latest = messages[messages.length - 1]?.createdAt;
    if (!latest) return;
    if (readMarks[key] && latest <= readMarks[key]) return;
    setReadMarks(marks => ({ ...marks, [key]: latest }));
    void api.markChatRead(key, latest);
  }, [target, messages, readMarks]);

  const channelUnread = useMemo(() => {
    const out: Record<string, number> = {};
    for (const ch of channels) {
      const mark = readMarks[`channel_${ch.id}`];
      if (ch.lastMessageAt && (!mark || ch.lastMessageAt > mark)) out[ch.id] = 1;
    }
    return out;
  }, [channels, readMarks]);

  const dmThreads = useMemo<DmThread[]>(() => {
    const byPeer = new Map<string, ChatMessage[]>();
    for (const msg of inbox) {
      const peerId = msg.senderId === me ? msg.recipientId : msg.senderId;
      if (!peerId || peerId === me) continue;
      const list = byPeer.get(peerId) || [];
      list.push(msg);
      byPeer.set(peerId, list);
    }
    const threads: DmThread[] = [];
    for (const [peerId, list] of byPeer) {
      const latest = list[0]; // inbox arrives newest-first
      const fromPeer = list.find(m => m.senderId === peerId);
      const peerName =
        (latest.senderId === peerId ? latest.senderName : latest.recipientName) ||
        fromPeer?.senderName ||
        'Member';
      threads.push({
        peerId,
        peerName,
        peerRole: fromPeer?.senderRole,
        lastMessage: latest.message,
        lastAt: latest.createdAt,
        unread: unreadCount(list.filter(m => m.senderId === peerId), readMarks[`dm_${peerId}`]),
      });
    }
    return threads.sort((a, b) => (b.lastAt || '').localeCompare(a.lastAt || ''));
  }, [inbox, me, readMarks]);

  const send = async (text: string) => {
    if (!target) return;
    if (target.kind === 'channel') {
      await api.sendChannelMessage(target.id, text);
    } else {
      await api.sendDirectMessage({ id: target.peerId, name: target.peerName }, text);
    }
  };

  const createChannel = async (name: string, description: string) => {
    const id = await api.createChannel({ name, description });
    if (typeof id !== 'string') throw new Error('Channel could not be created.');
    setTarget({ kind: 'channel', id, name: name.trim(), description: description.trim() });
  };

  return (
    <div className="space-y-5 pb-12">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-200">
              Live messaging
            </span>
            <span className="text-[11px] font-semibold text-neutral-500">
              POPIA-aware direct & cohort communications
            </span>
          </div>
          <h1 className="text-2xl font-black text-neutral-900 mt-1">Messages &amp; Discussions</h1>
          <p className="text-xs text-neutral-500">
            Collaborate with peers, ask faculty questions, and keep 1:1 threads private.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-800">
          <Radio className="w-3.5 h-3.5" />
          Realtime updates on
        </div>
      </header>

      <div className="bg-white rounded-3xl border border-emerald-950/10 shadow-xs overflow-hidden flex h-[70vh] min-h-[540px]">
        <div className={`${target ? 'hidden lg:flex' : 'flex'} min-h-0 flex-1 lg:flex-none`}>
          <ChatSidebar
            channels={channels}
            channelUnread={channelUnread}
            dmThreads={dmThreads}
            activeKey={activeKey}
            onSelect={t => setTarget(t)}
            canCreateChannel={isStaff}
            onCreateChannel={createChannel}
            canStartDm={!!me}
            directory={directory}
            onStartDm={u =>
              setTarget({ kind: 'dm', peerId: u.id, peerName: u.name, peerRole: u.role })
            }
          />
        </div>

        <main className={`${target ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 flex-col min-h-0`}>
          {target ? (
            <>
              <div className="px-4 sm:px-5 py-3 border-b border-neutral-100 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setTarget(null)}
                  className="lg:hidden p-1.5 -ml-1 rounded-lg hover:bg-neutral-100 text-neutral-600"
                  aria-label="Back to conversations"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>

                <div
                  className={`w-9 h-9 rounded-full flex items-center justify-center flex-shrink-0 text-[11px] font-black ${
                    target.kind === 'channel'
                      ? 'bg-emerald-800 text-yellow-300'
                      : 'bg-neutral-200 text-neutral-700'
                  }`}
                >
                  {target.kind === 'channel' ? (
                    <Hash className="w-4 h-4" />
                  ) : (
                    initials(target.peerName)
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h2 className="text-sm font-black text-neutral-900 truncate">
                    {target.kind === 'channel' ? target.name : target.peerName}
                  </h2>
                  <p className="text-[10px] text-neutral-500 truncate">
                    {target.kind === 'channel'
                      ? target.description || 'Cohort channel'
                      : `${roleLabel(target.peerRole)} · private thread`}
                  </p>
                </div>

                <ShieldCheck className="w-4 h-4 text-emerald-700 flex-shrink-0" aria-hidden />
              </div>

              {feedError && (
                <p className="px-5 py-2 text-[11px] font-semibold text-rose-700 bg-rose-50">{feedError}</p>
              )}

              <MessageList
                key={activeKey}
                messages={messages}
                meId={me}
                emptyTitle={
                  target.kind === 'channel' ? `Welcome to ${target.name}` : `Start a thread with ${target.peerName}`
                }
                emptyHint={
                  target.kind === 'channel'
                    ? 'Be the first to post in this channel.'
                    : 'Messages here are only visible to the two of you (and moderating staff).'
                }
              />

              <Composer
                onSend={send}
                placeholder={
                  target.kind === 'channel' ? `Message #${target.name}` : `Message ${target.peerName}`
                }
              />
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-center px-6 gap-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-800 flex items-center justify-center">
                <MessageSquare className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-neutral-800">Pick a conversation</p>
              <p className="text-xs text-neutral-500 max-w-64">
                Choose a channel or a direct message on the left to start chatting.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};
