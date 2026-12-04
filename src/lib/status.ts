import type { Conversation } from '../data/types';
export type DeliveryStatus = 'sending' | 'sent' | 'delivered' | 'seen';

/**
 * Status of one of my messages in a direct chat.
 * createdAt is null while the write is still pending on this device.
 * peerDelivered / peerRead are the peer's pointers (ms) from the conversation document.
 */
export function directStatus(
  createdAt: number | null,
  pending: boolean,
  peerDelivered: number | null | undefined,
  peerRead: number | null | undefined,
): DeliveryStatus {
  if (pending || createdAt == null) return 'sending';
  if (peerRead != null && peerRead >= createdAt) return 'seen';
  if (peerDelivered != null && peerDelivered >= createdAt) return 'delivered';
  return 'sent';
}

/** Members (other than the sender) whose read pointer is at or after the message time. */
export function seenByMembers(
  createdAt: number | null,
  senderId: string,
  reads: Record<string, number | null | undefined>,
): string[] {
  if (createdAt == null) return [];
  return Object.entries(reads)
    .filter(([uid, at]) => uid !== senderId && at != null && at >= createdAt)
    .map(([uid]) => uid);
}

/** True when the conversation has a message from someone else newer than my read pointer. */
export function isUnread(
  lastAt: number | null | undefined,
  lastSender: string | null | undefined,
  myRead: number | null | undefined,
  me: string,
): boolean {
  if (lastAt == null || !lastSender || lastSender === me) return false;
  return myRead == null || myRead < lastAt;
}

/** "Seen by Nirina, Fanja, Toky and 21 others" */
export function seenSummary(names: string[], total: number): string {
  if (total <= 0) return 'Not seen yet';
  const shown = names.slice(0, 3);
  const rest = total - shown.length;
  if (shown.length === 0) return `Seen by ${total}`;
  if (rest <= 0) {
    if (shown.length === 1) return `Seen by ${shown[0]}`;
    return `Seen by ${shown.slice(0, -1).join(', ')} and ${shown[shown.length - 1]}`;
  }
  return `Seen by ${shown.join(', ')} and ${rest} ${rest === 1 ? 'other' : 'others'}`;
}

/** Whether a chat should show in my inbox (not deleted by me since its last message). */
export function visibleFor(c: Conversation, me: string): boolean {
  const cleared = c.cleared[me];
  if (!cleared) return true;
  const last = c.lastMessage?.at ?? c.updatedAt ?? 0;
  return last > cleared;
}

/** New messages for me in a chat: the server count, and at least 1 when the chat is unread. */
export function unreadCount(c: Conversation, me: string): number {
  if (!visibleFor(c, me)) return 0;
  const last = c.lastMessage;
  if (!last || last.senderId === me || last.kind === 'system') return 0;
  const read = c.reads[me];
  if (read != null && last.at != null && read >= last.at) return 0;
  return Math.max(1, c.unread[me] ?? 0);
}
