import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X, Send, RefreshCw, Maximize2, Minimize2,
  Copy, Check, RotateCcw, ArrowUpRight,
} from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import {
  emptyMemory, replyTo,
  type ChatLink, type ChatMemory, type ChatTurn,
} from '../../lib/chatbotBrain';

interface AIFloatingChatbotProps {
  initialOpen?: boolean;
}

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  timestamp: string;
  link?: ChatLink;
  suggestions?: string[];
}

const STORAGE_KEY = 't4c-chatbot-v2';
const MAX_SAVED_MESSAGES = 40;
const CHATBOT_ICON = 'https://res.cloudinary.com/dkyg07qvv/image/upload/f_auto,q_auto,w_128/T4C_chatbot_icon_ub695z.png';

const now = () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function greetingMessage(firstName?: string): Message {
  return {
    id: 'msg_init',
    sender: 'ai',
    text: `${firstName ? `Hi ${firstName}` : 'Hi there'}! 👋 I'm the T4C assistant. Ask me anything about the school - fees, admissions, curriculum, classes or your account - and I'll keep up with the conversation.`,
    timestamp: 'Just now',
    suggestions: ['What are the fees?', 'How do I apply?', 'What is the 4-4-4 model?'],
  };
}

function loadSaved(): { messages: Message[]; memory: ChatMemory } | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { messages?: Message[]; memory?: ChatMemory };
    if (!Array.isArray(parsed.messages) || parsed.messages.length === 0) return null;
    return { messages: parsed.messages, memory: parsed.memory ?? emptyMemory() };
  } catch {
    return null;
  }
}

export const AIFloatingChatbot: React.FC<AIFloatingChatbotProps> = ({ initialOpen = false }) => {
  const { currentUser } = useAuth();
  const firstName = currentUser?.name ? currentUser.name.split(' ')[0] : undefined;
  const [saved] = useState(loadSaved);
  const [isOpen, setIsOpen] = useState(initialOpen);
  const [isExpanded, setIsExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>(() =>
    saved?.messages?.length ? saved.messages : [greetingMessage(firstName)],
  );
  const memoryRef = useRef<ChatMemory>(saved?.memory ?? emptyMemory());
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const idRef = useRef(0);

  // ── Entrance animation on scroll + gentle scroll-reactive tilt ──
  const [revealed, setRevealed] = useState(false);
  const [tilt, setTilt] = useState(0);
  const reducedMotionRef = useRef(false);

  useEffect(() => {
    reducedMotionRef.current =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotionRef.current) {
      setRevealed(true);
      return;
    }
    let raf = 0;
    let lastY = window.scrollY;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        if (y > 180) setRevealed(true);
        const delta = y - lastY;
        lastY = y;
        setTilt(Math.max(-7, Math.min(7, delta * 0.3)));
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    // Short pages may never scroll: reveal anyway after a moment.
    const fallback = window.setTimeout(() => setRevealed(true), 1600);
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, isOpen]);

  // Persist the conversation so reopening (or navigating) keeps the flow.
  useEffect(() => {
    try {
      sessionStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ messages: messages.slice(-MAX_SAVED_MESSAGES), memory: memoryRef.current }),
      );
    } catch {
      /* private mode / storage full - conversation still works in memory */
    }
  }, [messages]);

  // Global shortcut (Alt + / or Cmd/Ctrl + Shift + J).
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.altKey && e.key === '/') || (e.metaKey && e.shiftKey && e.key.toLowerCase() === 'j')) {
        e.preventDefault();
        setIsOpen(prev => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const nextId = (prefix: string) => {
    idRef.current += 1;
    return `${prefix}_${Date.now()}_${idRef.current}`;
  };

  const handleSend = useCallback(async (customPrompt?: string) => {
    const query = (customPrompt ?? input).trim();
    if (!query || loading) return;

    const userMsg: Message = {
      id: nextId('usr'),
      sender: 'user',
      text: query,
      timestamp: now(),
    };
    const history: ChatTurn[] = messages.map((m) => ({
      role: m.sender === 'ai' ? 'assistant' : 'user',
      text: m.text,
    }));

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      // Small human-feeling pause proportional to the question length.
      await new Promise(r => setTimeout(r, 320 + Math.min(620, query.length * 6)));
      const { reply, memory } = replyTo(query, history, memoryRef.current);
      memoryRef.current = memory;

      if (reply.action === 'reset') {
        memoryRef.current = { ...emptyMemory(), name: memory.name };
        setMessages([{ ...greetingMessage(firstName), text: reply.text, suggestions: reply.suggestions }]);
        return;
      }

      setMessages(prev => [
        ...prev,
        {
          id: nextId('ai'),
          sender: 'ai',
          text: reply.text,
          timestamp: now(),
          link: reply.link,
          suggestions: reply.suggestions,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }, [input, loading, messages, firstName]);

  const resetChat = () => {
    try { sessionStorage.removeItem(STORAGE_KEY); } catch { /* ignore */ }
    memoryRef.current = { ...emptyMemory(), name: memoryRef.current.name };
    setMessages([greetingMessage(firstName)]);
    setIsExpanded(false);
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const quickPills = useMemo(() => [
    'What are the fees?',
    'How do I apply?',
    'Do you follow Cambridge?',
    'What is the 4-4-4 model?',
    'I forgot my password',
  ], []);

  return (
    <>
      {/* Floating trigger - animates in on scroll, tilts gently while scrolling */}
      <div
        className={`fixed bottom-6 right-6 z-40 flex items-center gap-3 transition-all duration-300 ease-out ${
          revealed ? 'chat-launcher-enter opacity-100' : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        {!isOpen && (
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 bg-[var(--color-t4c-black)] text-[var(--color-t4c-yellow)] text-xs font-mono tracking-wider uppercase rounded-full">
            <span className="w-1.5 h-1.5 bg-[var(--color-t4c-yellow)] rounded-full animate-pulse" />
            <span>Ask T4C</span>
            <span className="px-1 py-0.2 bg-white/20 text-[9px] text-white font-mono rounded">Alt + /</span>
          </div>
        )}

        <button
          id="btn-floating-ai-tutor"
          onClick={() => setIsOpen(prev => !prev)}
          style={reducedMotionRef.current ? undefined : { transform: `rotate(${tilt}deg)` }}
          className={`w-16 h-16 sm:w-20 sm:h-20 border-0 transition-[transform,background-color] duration-200 ease-out cursor-pointer flex items-center justify-center rounded-full shadow-lg overflow-hidden ${
            isOpen ? 'bg-[var(--color-t4c-black)]' : 'bg-[var(--color-t4c-black)] hover:bg-[var(--color-t4c-green)]'
          }`}
          title="Toggle T4C Assistant (Alt + /)"
          aria-label="Toggle T4C website assistant"
        >
          {isOpen ? (
            <X className="w-7 h-7 text-[var(--color-t4c-yellow)]" />
          ) : (
            <img
              src={CHATBOT_ICON}
              alt="T4C Assistant"
              loading="lazy"
              decoding="async"
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
          )}
        </button>
      </div>

      {/* Chat window */}
      {isOpen && (
        <div
          id="ai-chatbot-window"
          role="dialog"
          aria-label="T4C website assistant"
          className={`fixed z-50 flex flex-col overflow-hidden bg-white border border-neutral-300 rounded-none shadow-2xl chat-window-in ${
            isExpanded
              ? 'inset-4 sm:inset-10'
              : 'bottom-20 right-4 sm:right-6 w-[calc(100vw-2rem)] sm:w-[460px] h-[560px] max-h-[calc(100vh-6rem)]'
          }`}
        >
          {/* Header */}
          <div className="p-3.5 bg-[#FAF9F5] text-[var(--color-t4c-black)] flex items-center justify-between border-b border-neutral-300 flex-shrink-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 bg-white border border-neutral-300 flex items-center justify-center flex-shrink-0 p-1">
                <img src={CHATBOT_ICON} alt="T4C Assistant" loading="lazy" decoding="async" className="w-full h-full object-contain" referrerPolicy="no-referrer" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-mono font-bold uppercase tracking-wider">T4C Assistant</h3>
                  <span className="px-1 py-0.2 text-[9px] font-mono bg-[var(--color-t4c-green)] text-white">ONLINE</span>
                </div>
                <p className="text-[10px] font-mono text-neutral-500 uppercase tracking-widest">Fees · Admissions · Classes · Account</p>
              </div>
            </div>

            <div className="flex items-center gap-1">
              <button onClick={resetChat} className="p-1 text-neutral-600 hover:text-[var(--color-t4c-black)] cursor-pointer" title="Start a new chat">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => setIsExpanded(prev => !prev)} className="p-1 text-neutral-600 hover:text-[var(--color-t4c-black)] cursor-pointer" title={isExpanded ? 'Minimize' : 'Maximize'}>
                {isExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button onClick={() => setIsOpen(false)} className="p-1 text-neutral-600 hover:text-[var(--color-t4c-black)] cursor-pointer" title="Close">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Quick suggestion pills */}
          <div className="px-3 py-1.5 bg-[#FAF9F5] border-b border-neutral-300 flex items-center gap-1.5 overflow-x-auto hide-scrollbar flex-shrink-0">
            {quickPills.map((pill) => (
              <button
                key={pill}
                onClick={() => handleSend(pill)}
                disabled={loading}
                className="px-2 py-0.5 bg-white border border-neutral-300 hover:border-[var(--color-t4c-black)] text-[10px] font-mono text-[var(--color-t4c-black)] whitespace-nowrap transition flex-shrink-0 cursor-pointer rounded-none disabled:opacity-50"
              >
                {pill}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs bg-[#FAF9F5]" role="log" aria-live="polite">
            {messages.map(msg => (
              <div key={msg.id} className={`flex gap-2.5 chat-bubble-in ${msg.sender === 'user' ? 'justify-end' : 'justify-start'}`}>
                {msg.sender === 'ai' && (
                  <div className="w-7 h-7 bg-white border border-neutral-300 flex items-center justify-center flex-shrink-0 mt-0.5 overflow-hidden rounded-none shadow-2xs">
                    <img src={CHATBOT_ICON} alt="AI" loading="lazy" decoding="async" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                  </div>
                )}

                <div className={`max-w-[85%] p-3.5 space-y-2 leading-relaxed border rounded-none ${
                  msg.sender === 'user'
                    ? 'bg-[var(--color-t4c-black)] text-white border-[var(--color-t4c-black)]'
                    : 'bg-white text-[var(--color-t4c-black)] border-neutral-300'
                }`}>
                  <div className="whitespace-pre-line text-xs font-sans">{msg.text}</div>

                  {msg.link && (
                    <Link
                      to={msg.link.to}
                      onClick={() => setIsOpen(false)}
                      className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--color-t4c-green)] underline decoration-[var(--color-t4c-yellow)] decoration-2 underline-offset-4 hover:text-[var(--color-t4c-black)]"
                    >
                      {msg.link.label} <ArrowUpRight className="w-3 h-3" />
                    </Link>
                  )}

                  {msg.suggestions && msg.suggestions.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {msg.suggestions.slice(0, 3).map(s => (
                        <button
                          key={s}
                          onClick={() => handleSend(s)}
                          disabled={loading}
                          className="px-2 py-1 bg-[#FAF9F5] border border-neutral-300 hover:border-[var(--color-t4c-green)] text-[10px] font-mono text-neutral-700 transition cursor-pointer rounded-none disabled:opacity-50"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-1 font-mono text-[9px] text-neutral-400">
                    <button onClick={() => handleCopyText(msg.id, msg.text)} className="hover:text-[var(--color-t4c-black)] flex items-center gap-1 cursor-pointer">
                      {copiedId === msg.id ? (
                        <><Check className="w-2.5 h-2.5 text-[var(--color-t4c-green)]" /><span className="text-[var(--color-t4c-green)]">COPIED</span></>
                      ) : (
                        <><Copy className="w-2.5 h-2.5" /><span>COPY</span></>
                      )}
                    </button>
                    <span>{msg.timestamp}</span>
                  </div>
                </div>

                {msg.sender === 'user' && (
                  <div className="w-6 h-6 bg-[var(--color-t4c-green)] text-white flex items-center justify-center flex-shrink-0 mt-0.5 font-mono text-[9px] font-bold rounded-none">
                    {currentUser?.name?.charAt(0) || 'V'}
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-2 items-center text-neutral-600 font-mono text-xs">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[var(--color-t4c-green)]" />
                <span className="flex items-center gap-1">
                  Typing
                  <span className="chat-typing-dot" /><span className="chat-typing-dot" /><span className="chat-typing-dot" />
                </span>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input */}
          <div className="p-3 bg-white border-t border-neutral-300 flex-shrink-0">
            <form
              onSubmit={e => { e.preventDefault(); handleSend(); }}
              className="flex items-center gap-2"
            >
              <input
                id="ai-chatbot-input"
                type="text"
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Ask about fees, admissions, classes or your account..."
                aria-label="Message the T4C assistant"
                className="flex-1 px-3 py-2 border border-neutral-300 bg-[#FAF9F5] focus:outline-none focus:border-[var(--color-t4c-black)] font-sans text-xs text-[var(--color-t4c-black)] rounded-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || loading}
                className="p-2 bg-[var(--color-t4c-green)] hover:bg-[var(--color-t4c-green)]/90 disabled:opacity-50 text-white transition cursor-pointer rounded-none border border-[var(--color-t4c-green)]"
                title="Send"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
