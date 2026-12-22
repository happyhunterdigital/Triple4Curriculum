import { describe, expect, it } from 'vitest';
import { conversationIdFor } from '../src/lib/chat';
import { isQuizIntent, quizTopic, localTutorAnswer } from '../src/lib/tutorFallback';
import { groupMessagesByDay, trimHistory, unreadCount } from '../src/components/chat/chatUtils';
import { ChatMessage } from '../src/types';

function msg(id: string, createdAt: string, overrides: Partial<ChatMessage> = {}): ChatMessage {
  return {
    id,
    senderId: 'u1',
    senderName: 'Sarah Khumalo',
    senderRole: 'student',
    message: `message ${id}`,
    timestamp: '',
    createdAt,
    ...overrides,
  };
}

describe('conversation ids', () => {
  it('is deterministic and independent of who started the thread', () => {
    expect(conversationIdFor('uidA', 'uidB')).toBe('uidA_uidB');
    expect(conversationIdFor('uidB', 'uidA')).toBe(conversationIdFor('uidA', 'uidB'));
  });

  it('keeps different pairs distinct', () => {
    expect(conversationIdFor('a', 'b')).not.toBe(conversationIdFor('a', 'c'));
  });
});

describe('chat unread counts', () => {
  const messages = [
    msg('1', '2026-01-01T10:00:00Z'),
    msg('2', '2026-01-01T10:05:00Z'),
    msg('3', '2026-01-01T10:09:00Z'),
  ];

  it('counts messages newer than the read mark', () => {
    expect(unreadCount(messages, '2026-01-01T10:02:00Z')).toBe(2);
  });

  it('treats a missing or malformed mark as everything unread', () => {
    expect(unreadCount(messages)).toBe(3);
    expect(unreadCount(messages, 'not-a-date')).toBe(3);
  });

  it('is zero once the mark is at or past the newest message', () => {
    expect(unreadCount(messages, '2026-01-01T10:09:00Z')).toBe(0);
    expect(unreadCount(messages, '2026-01-02T00:00:00Z')).toBe(0);
  });
});

describe('day grouping', () => {
  it('groups consecutive messages by calendar day', () => {
    const groups = groupMessagesByDay([
      msg('1', '2026-01-01T10:00:00Z'),
      msg('2', '2026-01-01T11:00:00Z'),
      msg('3', '2026-01-02T09:00:00Z'),
      msg('4', '2026-01-02T12:00:00Z'),
    ]);
    expect(groups.map(g => g.messages.length)).toEqual([2, 2]);
  });

  it('handles an empty feed', () => {
    expect(groupMessagesByDay([])).toEqual([]);
  });
});

describe('history bounds', () => {
  it('keeps only the newest items', () => {
    expect(trimHistory([1, 2, 3, 4], 2)).toEqual([3, 4]);
    expect(trimHistory([1], 5)).toEqual([1]);
  });
});

describe('AI tutor quiz intents', () => {
  it('detects quiz requests only', () => {
    expect(isQuizIntent('Generate a practice quiz on Raft')).toBe(true);
    expect(isQuizIntent('test me on POPIA')).toBe(true);
    expect(isQuizIntent('Explain Raft consensus')).toBe(false);
  });

  it('extracts a usable topic', () => {
    expect(quizTopic('Generate a practice quiz on Raft')).toBe('Raft');
    expect(quizTopic('quiz me')).toBe('Distributed Consensus');
    expect(quizTopic('practice test about POPIA ethics')).toBe('POPIA ethics');
  });
});

describe('AI tutor fallback', () => {
  it('always returns an answer with no fabricated citation section', () => {
    for (const q of ['Explain Raft', 'POPIA rules', 'what is the 444 matrix', 'hello']) {
      const answer = localTutorAnswer(q);
      expect(answer.length).toBeGreaterThan(40);
      expect(answer).not.toMatch(/sources?:/i);
    }
  });
});
