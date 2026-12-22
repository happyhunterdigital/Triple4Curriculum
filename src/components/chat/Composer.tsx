import React, { useRef, useState } from 'react';
import { AlertCircle, Loader2, Send } from 'lucide-react';

interface ComposerProps {
  onSend: (text: string) => Promise<unknown> | unknown;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
}

/**
 * Chat input: Enter sends, Shift+Enter adds a line, the box grows up to four
 * lines and the send button reports in-flight state. Errors thrown by onSend
 * are shown inline instead of silently swallowed.
 */
export const Composer: React.FC<ComposerProps> = ({
  onSend,
  placeholder = 'Write a message…',
  disabled = false,
  maxLength = 4000,
}) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  };

  const submit = async () => {
    const body = text.trim();
    if (!body || sending || disabled) return;
    setSending(true);
    setError('');
    try {
      await onSend(body);
      setText('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Message could not be sent. Retry.');
    } finally {
      setSending(false);
      textareaRef.current?.focus();
    }
  };

  return (
    <div className="border-t border-neutral-100 bg-white px-4 sm:px-5 py-3">
      {error && (
        <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold text-rose-700">
          <AlertCircle className="w-3.5 h-3.5" />
          {error}
        </p>
      )}
      <form
        onSubmit={e => {
          e.preventDefault();
          void submit();
        }}
        className="flex items-end gap-2"
      >
        <textarea
          ref={textareaRef}
          value={text}
          rows={1}
          maxLength={maxLength}
          disabled={disabled}
          onChange={e => {
            setText(e.target.value);
            resize();
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder={placeholder}
          aria-label="Message"
          className="flex-1 resize-none px-4 py-2.5 text-xs leading-relaxed rounded-xl border border-neutral-300 focus:ring-2 focus:ring-emerald-600 focus:outline-hidden bg-[#fbfcf8] disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!text.trim() || sending || disabled}
          className="p-2.5 rounded-xl bg-emerald-800 hover:bg-emerald-900 disabled:opacity-50 text-yellow-300 transition shadow-sm"
          aria-label="Send message"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
      {text.length > maxLength - 500 && (
        <p className="mt-1 text-right text-[10px] text-neutral-400">
          {text.length}/{maxLength}
        </p>
      )}
    </div>
  );
};
