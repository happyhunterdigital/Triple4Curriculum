import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import confetti from 'canvas-confetti';
import { BookOpen, Check, CheckCircle2, Copy, HelpCircle, RefreshCw, Send } from 'lucide-react';
import { TutorMessage } from '../../types';
import { useAuth } from '../../lib/authContext';

export const TUTOR_QUICK_PROMPTS = [
  'Explain Raft Consensus Algorithm',
  'Generate Practice Quiz',
  'Rubric Tips',
  'POPIA Student Privacy Rules',
  'What is the 4-4-4 Matrix?',
];

const AI_ICON =
  'https://res.cloudinary.com/dkyg07qvv/image/upload/f_auto,q_auto,w_128/T4C_chatbot_icon_ub695z.png';

const mdComponents: Components = {
  p: ({ node: _node, ...props }) => <p className="mb-2 last:mb-0 leading-relaxed" {...props} />,
  strong: ({ node: _node, ...props }) => <strong className="font-bold" {...props} />,
  em: ({ node: _node, ...props }) => <em className="italic" {...props} />,
  ul: ({ node: _node, ...props }) => <ul className="list-disc pl-4 space-y-1 my-2" {...props} />,
  ol: ({ node: _node, ...props }) => <ol className="list-decimal pl-4 space-y-1 my-2" {...props} />,
  li: ({ node: _node, ...props }) => <li className="leading-relaxed" {...props} />,
  h1: ({ node: _node, ...props }) => <h1 className="text-sm font-black mb-2 mt-3 first:mt-0" {...props} />,
  h2: ({ node: _node, ...props }) => <h2 className="text-xs font-black mb-1.5 mt-3 first:mt-0" {...props} />,
  h3: ({ node: _node, ...props }) => <h3 className="text-xs font-bold mb-1 mt-2 first:mt-0" {...props} />,
  a: ({ node: _node, ...props }) => (
    <a className="underline font-semibold" target="_blank" rel="noreferrer" {...props} />
  ),
  blockquote: ({ node: _node, ...props }) => (
    <blockquote className="border-l-2 border-emerald-700 pl-2.5 my-2 italic text-neutral-600" {...props} />
  ),
  code: ({ node: _node, className, ...props }) =>
    className ? (
      <code
        className="block whitespace-pre-wrap font-mono text-[11px] bg-neutral-900 text-neutral-100 p-2.5 rounded-lg my-2 overflow-x-auto"
        {...props}
      />
    ) : (
      <code className="px-1 py-0.5 rounded bg-neutral-200/70 font-mono text-[11px]" {...props} />
    ),
  pre: ({ node: _node, ...props }) => <pre className="my-1" {...props} />,
  table: ({ node: _node, ...props }) => (
    <div className="overflow-x-auto my-2">
      <table className="text-[11px] border-collapse w-full" {...props} />
    </div>
  ),
  th: ({ node: _node, ...props }) => <th className="border border-neutral-300 px-2 py-1 text-left font-bold" {...props} />,
  td: ({ node: _node, ...props }) => <td className="border border-neutral-300 px-2 py-1" {...props} />,
};

interface TutorConversationProps {
  messages: TutorMessage[];
  loading: boolean;
  onRetry?: () => void;
}

/**
 * Shared chat transcript for both AI shells: markdown answers, the interactive
 * quiz card, copy-to-clipboard, source badges and a retry action on failures.
 */
export const TutorConversation: React.FC<TutorConversationProps> = ({
  messages,
  loading,
  onRetry,
}) => {
  const { currentUser, triggerToast } = useAuth();
  const endRef = useRef<HTMLDivElement>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const answerQuiz = (messageId: string, quiz: NonNullable<TutorMessage['quiz']>, optionIdx: number) => {
    setQuizAnswers(prev => ({ ...prev, [messageId]: optionIdx }));
    if (optionIdx !== quiz.correctIndex) return;
    confetti({
      particleCount: 50,
      spread: 60,
      origin: { y: 0.7 },
      colors: ['#006D44', '#C59B27', '#111315'],
    });
    triggerToast({
      id: `toast_quiz_${Date.now()}`,
      title: 'Diagnostic Quiz Passed',
      message: `+${quiz.xpReward} XP credited to Scholar Standing.`,
      category: 'academic',
      timestamp: 'Just now',
      read: false,
      priority: 'high',
    });
  };

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
      {messages.map(msg => {
        const isUser = msg.sender === 'user';
        return (
          <div key={msg.id} className={`flex gap-2.5 ${isUser ? 'justify-end' : 'justify-start'}`}>
            {!isUser && (
              <div className="w-7 h-7 bg-white border border-neutral-300 flex items-center justify-center flex-shrink-0 mt-0.5 overflow-hidden shadow-2xs">
                <img
                  src={AI_ICON}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover"
                  referrerPolicy="no-referrer"
                />
              </div>
            )}

            <div
              className={`max-w-[85%] p-3.5 space-y-2 leading-relaxed border rounded-2xl ${
                isUser
                  ? 'bg-emerald-800 text-white border-emerald-800 rounded-tr-none font-medium'
                  : msg.error
                    ? 'bg-rose-50 text-rose-900 border-rose-200 rounded-tl-none'
                    : 'bg-white text-neutral-800 border-neutral-200 rounded-tl-none'
              }`}
            >
              {isUser ? (
                <div className="whitespace-pre-line">{msg.text}</div>
              ) : (
                <div className="text-xs">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>
                    {msg.text}
                  </ReactMarkdown>
                </div>
              )}

              {msg.quiz && (
                <div className="mt-2 p-3 bg-[#FAF9F5] border border-neutral-300 space-y-2 rounded-xl">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[9px] font-mono uppercase tracking-widest text-emerald-800 font-bold flex items-center gap-1">
                      <HelpCircle className="w-3 h-3" />
                      Diagnostic quiz
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.5 bg-neutral-900 text-yellow-300">
                      +{msg.quiz.xpReward} XP
                    </span>
                  </div>

                  <p className="font-bold text-neutral-900 text-xs">{msg.quiz.question}</p>

                  <div className="space-y-1">
                    {msg.quiz.options.map((option, idx) => {
                      const selected = quizAnswers[msg.id];
                      const answered = selected !== undefined;
                      const correct = idx === msg.quiz!.correctIndex;
                      let style = 'border-neutral-300 bg-white text-neutral-900 hover:border-neutral-900';
                      if (answered) {
                        if (correct) style = 'border-emerald-700 bg-emerald-700 text-white font-bold';
                        else if (selected === idx) style = 'border-rose-600 bg-rose-50 text-rose-800 font-bold';
                        else style = 'border-neutral-200 opacity-50 bg-neutral-100 text-neutral-500';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={answered}
                          onClick={() => answerQuiz(msg.id, msg.quiz!, idx)}
                          className={`w-full text-left p-2 border text-[11px] transition flex items-center justify-between gap-2 rounded-lg ${style}`}
                        >
                          <span>
                            {String.fromCharCode(65 + idx)}. {option}
                          </span>
                          {answered && correct && <CheckCircle2 className="w-3 h-3 text-yellow-300 flex-shrink-0" />}
                        </button>
                      );
                    })}
                  </div>

                  {quizAnswers[msg.id] !== undefined && (
                    <div className="pt-2 border-t border-neutral-200 text-[10px] text-neutral-700">
                      <strong>WHY:</strong> {msg.quiz.explanation}
                    </div>
                  )}
                </div>
              )}

              {!isUser && !msg.error && (
                <div className="flex items-center justify-between gap-3 pt-1 text-[9px] text-neutral-400 font-mono">
                  <button
                    type="button"
                    onClick={() => copyText(msg.id, msg.text)}
                    className="hover:text-neutral-900 flex items-center gap-1"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="w-2.5 h-2.5 text-emerald-700" />
                        <span className="text-emerald-700">COPIED</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-2.5 h-2.5" />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                  <span className="flex items-center gap-1.5">
                    {msg.source === 'fallback' && (
                      <span className="px-1 py-0.5 bg-neutral-100 border border-neutral-200 text-neutral-500 font-bold uppercase">
                        Study guide
                      </span>
                    )}
                    {msg.source === 'gemini' && (
                      <span className="px-1 py-0.5 bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold uppercase flex items-center gap-0.5">
                        <BookOpen className="w-2.5 h-2.5" /> Gemini
                      </span>
                    )}
                    {msg.timestamp}
                  </span>
                </div>
              )}

              {msg.error && onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex items-center gap-1 text-[10px] font-bold text-rose-800 underline"
                >
                  <RefreshCw className="w-3 h-3" /> Retry
                </button>
              )}
            </div>

            {isUser && (
              <div className="w-7 h-7 rounded-full bg-neutral-900 text-yellow-300 flex items-center justify-center flex-shrink-0 mt-0.5 font-bold text-[10px]">
                {(currentUser?.name || 'You').charAt(0).toUpperCase()}
              </div>
            )}
          </div>
        );
      })}

      {loading && (
        <div className="flex gap-2.5 items-center text-neutral-500 text-xs italic">
          <div className="w-7 h-7 bg-white border border-neutral-300 flex items-center justify-center flex-shrink-0 p-0.5">
            <img
              src={AI_ICON}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-full h-full object-contain animate-pulse"
              referrerPolicy="no-referrer"
            />
          </div>
          <span>Synthesising academic reasoning…</span>
        </div>
      )}

      <div ref={endRef} />
    </div>
  );
};

interface TutorInputProps {
  onSend: (text: string) => void;
  loading: boolean;
  placeholder?: string;
}

/** Shared input bar for the AI shells. */
export const TutorInput: React.FC<TutorInputProps> = ({ onSend, loading, placeholder }) => {
  const [input, setInput] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    onSend(text);
    setInput('');
  };

  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <input
        type="text"
        value={input}
        onChange={e => setInput(e.target.value)}
        placeholder={placeholder || 'Ask about courses, rubrics, exam topics…'}
        aria-label="Ask the AI tutor"
        className="flex-1 px-4 py-2.5 rounded-xl border border-neutral-300 focus:outline-hidden focus:border-emerald-700 text-xs font-medium bg-white"
      />
      <button
        type="submit"
        disabled={!input.trim() || loading}
        className="p-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-white transition shadow-xs"
        aria-label="Send question"
      >
        <Send className="w-4 h-4" />
      </button>
    </form>
  );
};
