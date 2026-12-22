import { useCallback, useEffect, useState } from 'react';
import { TutorMessage } from '../../types';
import { useAuth } from '../../lib/authContext';
import { askTutor, generateQuiz, TutorTurn } from '../../lib/functions';
import { isQuizIntent, quizTopic } from '../../lib/tutorFallback';

const MAX_PERSISTED = 60;
const STORAGE_PREFIX = 't4c:tutor:v1:';

function storageKey(uid?: string): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

function timeNow(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function loadHistory(key: string, welcome: TutorMessage): TutorMessage[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [welcome];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return [welcome];
    const valid = parsed.filter(
      (m): m is TutorMessage =>
        !!m &&
        typeof m === 'object' &&
        typeof (m as TutorMessage).text === 'string' &&
        ((m as TutorMessage).sender === 'ai' || (m as TutorMessage).sender === 'user'),
    );
    // Never restore an in-flight or failed bubble as if it were an answer.
    return valid.length
      ? valid.map(m => ({ ...m, pending: false, error: false }))
      : [welcome];
  } catch {
    return [welcome];
  }
}

/**
 * One chat brain shared by the AI tutor drawer and the floating chatbot:
 * per-user persisted history, real `aiTutor` answers (study-guide fallback),
 * real `generateQuiz` quizzes for quiz intents, and a clear/retry API.
 */
export function useTutorChat(options: { welcome: string }) {
  const { currentUser } = useAuth();
  const uid = currentUser?.id;
  const key = storageKey(uid);

  const [messages, setMessages] = useState<TutorMessage[]>(() =>
    loadHistory(key, { id: 'msg_welcome', sender: 'ai', text: options.welcome, timestamp: 'Just now' }),
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const persisted = messages
        .filter(m => !m.pending && !m.error)
        .map(({ pending: _pending, error: _error, ...rest }) => rest);
      localStorage.setItem(key, JSON.stringify(persisted.slice(-MAX_PERSISTED)));
    } catch {
      // Storage can be full or disabled (private mode); chat still works.
    }
  }, [messages, key]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || loading) return;

      const history: TutorTurn[] = messages
        .filter(m => !m.pending && !m.error)
        .slice(-10)
        .map(m => ({ role: m.sender === 'user' ? 'user' : 'assistant', content: m.text }));

      setMessages(prev => [
        ...prev,
        { id: `usr_${Date.now()}`, sender: 'user', text, timestamp: timeNow() },
      ]);
      setLoading(true);

      try {
        if (isQuizIntent(text)) {
          const { quiz } = await generateQuiz(quizTopic(text));
          setMessages(prev => [
            ...prev,
            {
              id: `ai_${Date.now()}`,
              sender: 'ai',
              text: '**Diagnostic quiz** — pick an answer and I will explain it.',
              timestamp: timeNow(),
              quiz,
            },
          ]);
        } else {
          const reply = await askTutor(text, history);
          setMessages(prev => [
            ...prev,
            {
              id: `ai_${Date.now()}`,
              sender: 'ai',
              text: reply.text,
              timestamp: timeNow(),
              source: reply.source,
            },
          ]);
        }
      } catch {
        setMessages(prev => [
          ...prev,
          {
            id: `err_${Date.now()}`,
            sender: 'ai',
            text: 'I could not answer that just now. Please retry.',
            timestamp: timeNow(),
            error: true,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, messages],
  );

  const clear = useCallback(() => {
    setMessages([{ id: 'msg_welcome', sender: 'ai', text: options.welcome, timestamp: 'Just now' }]);
  }, [options.welcome]);

  /** Re-send the last question after a failed reply. */
  const retry = useCallback(() => {
    const lastUser = [...messages].reverse().find(m => m.sender === 'user');
    if (!lastUser) return;
    setMessages(prev => prev.filter(m => !m.error));
    void send(lastUser.text);
  }, [messages, send]);

  return { messages, loading, send, clear, retry };
}
