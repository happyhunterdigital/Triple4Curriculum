import React, { useMemo, useState } from 'react';
import { Hash, MessageSquarePlus, Plus, Search, Users, X } from 'lucide-react';
import { ChatChannel, DirectoryMember, UserRole } from '../../types';
import { ChatTarget, initials, roleLabel } from './chatUtils';

export interface DmThread {
  peerId: string;
  peerName: string;
  peerRole?: UserRole;
  lastMessage: string;
  lastAt?: string;
  unread: number;
}

interface ChatSidebarProps {
  channels: ChatChannel[];
  channelUnread: Record<string, number>;
  dmThreads: DmThread[];
  activeKey?: string;
  onSelect: (target: ChatTarget) => void;
  canCreateChannel: boolean;
  onCreateChannel: (name: string, description: string) => Promise<void>;
  canStartDm: boolean;
  directory: DirectoryMember[];
  onStartDm: (member: DirectoryMember) => void;
}

/**
 * Left rail for the chat page: channel directory, DM inbox and the staff-only
 * creation tools. On small screens the parent hides it once a conversation is
 * open, so it doubles as the mobile "list" view.
 */
export const ChatSidebar: React.FC<ChatSidebarProps> = ({
  channels,
  channelUnread,
  dmThreads,
  activeKey,
  onSelect,
  canCreateChannel,
  onCreateChannel,
  canStartDm,
  directory,
  onStartDm,
}) => {
  const [showChannelForm, setShowChannelForm] = useState(false);
  const [channelName, setChannelName] = useState('');
  const [channelDesc, setChannelDesc] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const [showDirectory, setShowDirectory] = useState(false);
  const [search, setSearch] = useState('');

  const filteredDirectory = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = directory;
    if (!q) return list.slice(0, 12);
    return list
      .filter(u => u.name.toLowerCase().includes(q))
      .slice(0, 12);
  }, [directory, search]);

  const submitChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!channelName.trim() || creating) return;
    setCreating(true);
    setError('');
    try {
      await onCreateChannel(channelName, channelDesc);
      setChannelName('');
      setChannelDesc('');
      setShowChannelForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Channel could not be created.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <aside className="w-full lg:w-72 flex-shrink-0 border-r border-neutral-100 bg-[#fbfcf8] flex flex-col min-h-0">
      <div className="p-4 pb-2">
        <h2 className="text-sm font-black text-neutral-900">Messages</h2>
        <p className="text-[11px] text-neutral-500">Cohort channels & direct messages</p>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-5">
        {/* Channels */}
        <section>
          <div className="flex items-center justify-between px-2 pt-2 pb-1">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Channels
            </h3>
            {canCreateChannel && (
              <button
                type="button"
                onClick={() => setShowChannelForm(v => !v)}
                className="p-1 rounded hover:bg-neutral-200 text-neutral-500"
                title="New channel"
                aria-label="New channel"
              >
                {showChannelForm ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showChannelForm && (
            <form onSubmit={submitChannel} className="mb-2 p-2 rounded-xl bg-white border border-neutral-200 space-y-1.5">
              <input
                value={channelName}
                onChange={e => setChannelName(e.target.value)}
                placeholder="Channel name"
                maxLength={80}
                className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-neutral-300 focus:outline-hidden focus:ring-1 focus:ring-emerald-600"
              />
              <input
                value={channelDesc}
                onChange={e => setChannelDesc(e.target.value)}
                placeholder="Description (optional)"
                maxLength={200}
                className="w-full px-2 py-1.5 text-[11px] rounded-lg border border-neutral-300 focus:outline-hidden focus:ring-1 focus:ring-emerald-600"
              />
              {error && <p className="text-[10px] text-rose-700 font-semibold">{error}</p>}
              <button
                type="submit"
                disabled={!channelName.trim() || creating}
                className="w-full py-1.5 rounded-lg bg-emerald-800 text-yellow-300 text-[11px] font-bold disabled:opacity-50"
              >
                {creating ? 'Creating…' : 'Create channel'}
              </button>
            </form>
          )}

          <div className="space-y-0.5">
            {channels.length === 0 && (
              <p className="px-2 py-1 text-[11px] text-neutral-400">No channels yet.</p>
            )}
            {channels.map(ch => {
              const unread = channelUnread[ch.id] || 0;
              const active = activeKey === `channel_${ch.id}`;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    onSelect({
                      kind: 'channel',
                      id: ch.id,
                      name: ch.name,
                      description: ch.description,
                      memberCount: ch.memberCount,
                    })
                  }
                  className={`w-full text-left px-2.5 py-2 rounded-xl text-xs transition flex items-center gap-2 ${
                    active
                      ? 'bg-emerald-800 text-yellow-300 font-bold'
                      : 'text-neutral-700 hover:bg-emerald-50'
                  }`}
                >
                  <Hash className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="truncate flex-1">{ch.name}</span>
                  {unread > 0 && !active && (
                    <span className="min-w-4 h-4 px-1 rounded-full bg-achievement-gold text-deep-onyx text-[9px] font-black flex items-center justify-center">
                      {unread > 9 ? '9+' : unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Direct messages */}
        <section>
          <div className="flex items-center justify-between px-2 pt-1 pb-1">
            <h3 className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
              Direct messages
            </h3>
            {canStartDm && (
              <button
                type="button"
                onClick={() => setShowDirectory(v => !v)}
                className="p-1 rounded hover:bg-neutral-200 text-neutral-500"
                title="New direct message"
                aria-label="New direct message"
              >
                {showDirectory ? <X className="w-3.5 h-3.5" /> : <MessageSquarePlus className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showDirectory && canStartDm && (
            <div className="mb-2 p-2 rounded-xl bg-white border border-neutral-200 space-y-1.5">
              <div className="flex items-center gap-1.5 px-1.5 py-1 rounded-lg border border-neutral-300">
                <Search className="w-3 h-3 text-neutral-400" />
                <input
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Find a person…"
                  className="w-full text-[11px] focus:outline-hidden bg-transparent"
                />
              </div>
              <div className="max-h-48 overflow-y-auto space-y-0.5">
                {filteredDirectory.length === 0 && (
                  <p className="px-1.5 py-1 text-[11px] text-neutral-400">No matches.</p>
                )}
                {filteredDirectory.map(u => (
                  <button
                    key={u.id}
                    type="button"
                    onClick={() => {
                      onStartDm(u);
                      setShowDirectory(false);
                      setSearch('');
                    }}
                    className="w-full text-left px-1.5 py-1.5 rounded-lg hover:bg-emerald-50 flex items-center gap-2"
                  >
                    <span className="w-6 h-6 rounded-full bg-neutral-200 text-neutral-700 text-[9px] font-black flex items-center justify-center flex-shrink-0">
                      {initials(u.name)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-bold text-neutral-800 truncate">{u.name}</span>
                      <span className="block text-[9px] text-neutral-500 truncate">
                        {roleLabel(u.role)}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            {dmThreads.length === 0 && (
              <p className="px-2 py-1 text-[11px] text-neutral-400">
                No direct messages yet.
              </p>
            )}
            {dmThreads.map(thread => {
              const active = activeKey === `dm_${thread.peerId}`;
              return (
                <button
                  key={thread.peerId}
                  type="button"
                  onClick={() =>
                    onSelect({
                      kind: 'dm',
                      peerId: thread.peerId,
                      peerName: thread.peerName,
                      peerRole: thread.peerRole,
                    })
                  }
                  className={`w-full text-left px-2 py-1.5 rounded-xl transition flex items-center gap-2 ${
                    active ? 'bg-emerald-800 text-yellow-300' : 'hover:bg-emerald-50'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full text-[10px] font-black flex items-center justify-center flex-shrink-0 ${
                      active ? 'bg-emerald-900 text-yellow-300' : 'bg-neutral-200 text-neutral-700'
                    }`}
                  >
                    {initials(thread.peerName)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block text-[11px] font-bold truncate ${active ? 'text-yellow-300' : 'text-neutral-800'}`}>
                      {thread.peerName}
                    </span>
                    <span className={`block text-[10px] truncate ${active ? 'text-yellow-300/80' : 'text-neutral-500'}`}>
                      {thread.lastMessage}
                    </span>
                  </span>
                  {thread.unread > 0 && !active && (
                    <span className="min-w-4 h-4 px-1 rounded-full bg-achievement-gold text-deep-onyx text-[9px] font-black flex items-center justify-center">
                      {thread.unread > 9 ? '9+' : thread.unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        <p className="px-2 flex items-center gap-1.5 text-[10px] text-neutral-400">
          <Users className="w-3 h-3" />
          Messages are visible to participants; staff can moderate.
        </p>
      </div>
    </aside>
  );
};
