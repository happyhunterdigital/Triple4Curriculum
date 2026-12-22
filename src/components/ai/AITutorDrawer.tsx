import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '../../lib/authContext';
import { useTutorChat } from './useTutorChat';
import { TutorConversation, TutorInput, TUTOR_QUICK_PROMPTS } from './TutorConversation';

interface AITutorDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialTopic?: string;
}

/**
 * Right-hand AI tutor drawer. All chat state lives in useTutorChat so this
 * shell and the floating chatbot behave identically.
 */
export const AITutorDrawer: React.FC<AITutorDrawerProps> = ({ isOpen, onClose, initialTopic }) => {
  const { currentUser } = useAuth();
  const firstName = currentUser?.name?.split(' ')[0];
  const { messages, loading, send, retry } = useTutorChat({
    welcome: `Hello ${firstName || 'there'}! I am your 444 Academic Copilot. Ask me anything about your syllabus, assignments, rubric criteria, or request a customised practice quiz.`,
  });
  const sentTopic = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen || !initialTopic || sentTopic.current === initialTopic) return;
    sentTopic.current = initialTopic;
    void send(`Explain key concepts and examination focus points for: ${initialTopic}`);
  }, [initialTopic, isOpen, send]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="relative w-full max-w-lg bg-white h-full shadow-2xl flex flex-col overflow-hidden animate-in slide-in-from-right duration-200 border-l border-neutral-200"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-deep-onyx text-white flex items-center justify-between border-b border-achievement-gold/30">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white border border-neutral-300 flex items-center justify-center overflow-hidden shadow-xs">
              <img
                src="https://res.cloudinary.com/dkyg07qvv/image/upload/f_auto,q_auto,w_128/T4C_chatbot_icon_ub695z.png"
                alt="444 Chatbot Icon"
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover scale-105"
                referrerPolicy="no-referrer"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-black text-white">444 Academic Copilot</h2>
                <span className="px-1.5 py-0.5 text-[10px] font-bold bg-achievement-gold text-deep-onyx">
                  AI
                </span>
              </div>
              <p className="text-xs text-white/70">Syllabus, rubrics &amp; study help</p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 text-white/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
            aria-label="Close AI tutor"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <TutorConversation messages={messages} loading={loading} onRetry={retry} />

        {/* Quick suggestion chips */}
        <div className="px-4 py-2 bg-neutral-50 border-t border-neutral-200 flex items-center gap-2 overflow-x-auto hide-scrollbar">
          {TUTOR_QUICK_PROMPTS.map(prompt => (
            <button
              key={prompt}
              type="button"
              onClick={() => void send(prompt)}
              disabled={loading}
              className="px-2.5 py-1 rounded-full bg-white border border-neutral-300 hover:border-emerald-700 text-[11px] font-bold text-neutral-700 whitespace-nowrap transition shadow-2xs hover:text-emerald-800 disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Input bar */}
        <div className="p-4 bg-white border-t border-neutral-200">
          <TutorInput onSend={text => void send(text)} loading={loading} />
        </div>
      </div>
    </div>
  );
};
