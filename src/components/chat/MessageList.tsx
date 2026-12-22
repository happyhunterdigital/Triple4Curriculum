import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { ChatMessage } from '../../types';
import { formatChatTime, groupMessagesByDay, initials, roleLabel } from './chatUtils';

interface MessageListProps {
  messages: ChatMessage[];
  meId?: string;
  emptyTitle?: string;
  emptyHint?: string;
}

/**
 * Scrollable chat feed with day separators, sender grouping and
 * stick-to-bottom behaviour (a "jump to latest" pill appears when the user
 * scrolls up to read history).
 */
export const MessageList: React.FC<MessageListProps> = ({
  messages,
  meId,
  emptyTitle = 'No messages yet',
  emptyHint = 'Say hello and start the conversation.',
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [showJump, setShowJump] = useState(false);

  const scrollToBottom = (behavior: ScrollBehavior = 'smooth') => {
    stickToBottom.current = true;
    setShowJump(false);
    bottomRef.current?.scrollIntoView({ behavior, block: 'end' });
  };

  useEffect(() => {
    if (stickToBottom.current) bottomRef.current?.scrollIntoView({ block: 'end' });
  }, [messages.length]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
    stickToBottom.current = nearBottom;
    setShowJump(!nearBottom);
  };

  const groups = groupMessagesByDay(messages);

  return (
    <div className="relative flex-1 min-h-0">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto px-4 sm:px-5 py-4 space-y-5"
        aria-live="polite"
      >
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center gap-1 py-16">
            <p className="text-sm font-bold text-neutral-700">{emptyTitle}</p>
            <p className="text-xs text-neutral-500 max-w-60">{emptyHint}</p>
          </div>
        )}

        {groups.map(group => (
          <div key={group.key} className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="flex-1 h-px bg-neutral-200" />
              <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                {group.label}
              </span>
              <span className="flex-1 h-px bg-neutral-200" />
            </div>

            {group.messages.map((msg, idx) => {
              const prev = group.messages[idx - 1];
              const isMine = !!meId && msg.senderId === meId;
              const sameSender =
                prev &&
                prev.senderId === msg.senderId &&
                Math.abs(
                  new Date(msg.createdAt || 0).getTime() - new Date(prev.createdAt || 0).getTime(),
                ) < 5 * 60 * 1000;
              const showSender = !sameSender;
              const isFaculty = msg.senderRole === 'lecturer' || msg.senderRole === 'admin';

              return (
                <div key={msg.id} className={`flex gap-2.5 ${isMine ? 'justify-end' : 'justify-start'}`}>
                  {!isMine && (
                    <div
                      className={`w-8 h-8 flex-shrink-0 mt-0.5 rounded-full flex items-center justify-center text-[10px] font-black ${
                        isFaculty ? 'bg-emerald-800 text-yellow-300' : 'bg-neutral-200 text-neutral-700'
                      } ${showSender ? '' : 'invisible'}`}
                      aria-hidden={!showSender}
                    >
                      {initials(msg.senderName)}
                    </div>
                  )}

                  <div className={`flex flex-col max-w-[78%] ${isMine ? 'items-end' : 'items-start'}`}>
                    {showSender && (
                      <div className="flex items-center gap-1.5 mb-1 text-[11px] text-neutral-500">
                        <span
                          className={`font-bold ${isFaculty ? 'text-emerald-800' : 'text-neutral-800'}`}
                        >
                          {isMine ? 'You' : msg.senderName}
                        </span>
                        {!isMine && isFaculty && (
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 font-bold text-[9px] uppercase">
                            {roleLabel(msg.senderRole)}
                          </span>
                        )}
                        <span>· {formatChatTime(msg.createdAt)}</span>
                      </div>
                    )}

                    <div
                      className={`px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                        isMine
                          ? 'bg-emerald-800 text-white rounded-2xl rounded-br-sm'
                          : 'bg-white text-neutral-900 border border-neutral-200 rounded-2xl rounded-bl-sm'
                      }`}
                    >
                      {msg.message}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        <div ref={bottomRef} />
      </div>

      {showJump && (
        <button
          type="button"
          onClick={() => scrollToBottom()}
          className="absolute bottom-3 right-3 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-800 text-yellow-300 text-[11px] font-bold shadow-md hover:bg-emerald-900 transition"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          Latest
        </button>
      )}
    </div>
  );
};
