import type { EventKind, Mood, PostType, ReactionKind } from '../lib/catalog';

export type Role = 'member' | 'lead' | 'admin';

export interface Member {
  uid: string;
  preferredName: string;
  nickname: string;
  handleLower: string;
  photoURL: string | null;
  bio: string;
  role: Role;
  status: 'active' | 'removed';
  mood: Mood | null;
  createdAt: number | null;
}

export interface ImageRef {
  url: string;
  path: string;
  width: number;
  height: number;
}

export interface VoiceRef {
  url: string;
  path: string;
  seconds: number;
  contentType: string;
  peaks: number[];
}

export interface Post {
  id: string;
  authorId: string;
  type: PostType;
  text: string;
  images: ImageRef[];
  voice: VoiceRef | null;
  eventDate: string | null;
  createdAt: number | null;
  seenCount: number;
  seenPreview: string[];
  reactionCounts: Partial<Record<ReactionKind, number>>;
  commentCount: number;
}

export interface Comment {
  id: string;
  authorId: string;
  text: string;
  createdAt: number | null;
}

export interface SeenEntry {
  uid: string;
  at: number | null;
}

export type ConversationType = 'dm' | 'group';

export interface LastMessage {
  text: string;
  senderId: string;
  kind: MessageKind;
  at: number | null;
}

export interface Conversation {
  id: string;
  type: ConversationType;
  members: string[];
  admins: string[];
  name: string;
  photoURL: string | null;
  createdBy: string;
  lastMessage: LastMessage | null;
  updatedAt: number | null;
  reads: Record<string, number | null>;
  delivered: Record<string, number | null>;
}

export type MessageKind = 'text' | 'image' | 'voice' | 'system';

export interface Message {
  id: string;
  senderId: string;
  kind: MessageKind;
  text: string;
  image: ImageRef | null;
  voice: VoiceRef | null;
  createdAt: number | null;
  pending: boolean;
}

export interface CalendarEvent {
  id: string;
  title: string;
  date: string;
  start: string;
  end: string;
  kind: EventKind;
  visibility: 'everyone' | 'me';
}
