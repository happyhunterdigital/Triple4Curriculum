import { ChatMessage, UserRole } from '../../types';

/** A chat pane can be a channel room or a 1:1 direct-message thread. */
export type ChatTarget =
  | { kind: 'channel'; id: string; name: string; description?: string; memberCount?: number }
  | { kind: 'dm'; peerId: string; peerName: string; peerRole?: UserRole };

/** Stable key used for read marks and for highlighting the active pane. */
export function targetKey(target: ChatTarget): string {
  return target.kind === 'channel' ? `channel_${target.id}` : `dm_${target.peerId}`;
}

export function formatChatTime(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

export function dayLabel(iso?: string): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const today = startOfDay(new Date());
  const day = startOfDay(date);
  if (day === today) return 'Today';
  if (day === today - 24 * 60 * 60 * 1000) return 'Yesterday';
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export interface MessageDayGroup {
  key: string;
  label: string;
  messages: ChatMessage[];
}

/** Split a chronological feed into day sections for the separator headers. */
export function groupMessagesByDay(messages: ChatMessage[]): MessageDayGroup[] {
  const groups: MessageDayGroup[] = [];
  for (const message of messages) {
    const key = (message.createdAt || '').slice(0, 10) || 'unknown';
    const last = groups[groups.length - 1];
    if (last && last.key === key) {
      last.messages.push(message);
    } else {
      groups.push({ key, label: dayLabel(message.createdAt), messages: [message] });
    }
  }
  return groups;
}

/** How many messages arrived after the user's last read mark. */
export function unreadCount(messages: ChatMessage[], lastReadAt?: string): number {
  if (!lastReadAt) return messages.length;
  const mark = new Date(lastReadAt).getTime();
  if (Number.isNaN(mark)) return messages.length;
  return messages.filter(m => {
    const at = new Date(m.createdAt || '').getTime();
    return !Number.isNaN(at) && at > mark;
  }).length;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function roleLabel(role?: UserRole): string {
  if (role === 'lecturer') return 'Faculty';
  if (role === 'admin') return 'Admin';
  return 'Learner';
}

/** Keep localStorage-persisted histories bounded. */
export function trimHistory<T>(items: T[], max: number): T[] {
  return items.length <= max ? items : items.slice(items.length - max);
}
