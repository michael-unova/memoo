import type { EventKind, Mood, PostType, ReactionKind } from '../lib/catalog';

export type Role = 'member' | 'lead' | 'admin';
import type { TitleKey } from '../lib/catalog';
export type { TitleKey };

export interface Member {
  uid: string;
  preferredName: string;
  nickname: string;
  handleLower: string;
  photoURL: string | null;
  bio: string;
  role: Role;
  /** Job at work, set by admins (Agent, Team Lead, Sup...). */
  title: TitleKey;
  /** Team or campaign, set by admins. */
  team: string;
  status: 'active' | 'suspended' | 'removed';
  statusReason: string;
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

export interface MusicRef {
  soundId: string;
  title: string;
  artist: string;
  url: string;
  start: number;
  /** End of the chosen part in seconds (at most start + 60). */
  end: number;
}

export interface Sound {
  id: string;
  title: string;
  artist: string;
  url: string;
  path: string;
  seconds: number;
  kind: 'team' | 'library';
  uploadedBy: string;
  source: string;
  createdAt: number | null;
}

export interface StoryVideo {
  url: string;
  path: string;
  /** Seconds to play: start and end inside the file (0 and duration once made lighter). */
  start: number;
  end: number;
  width: number;
  height: number;
  size: number;
}

export interface Story {
  id: string;
  authorId: string;
  /** The picture, or the cover picture of a video. */
  image: ImageRef;
  video: StoryVideo | null;
  caption: string;
  music: MusicRef | null;
  createdAt: number | null;
  expiresAt: number;
  viewCount: number;
}

export interface Album {
  id: string;
  title: string;
  eventDate: string | null;
  createdBy: string;
  cover: ImageRef | null;
  previews: ImageRef[];
  photoCount: number;
  contributorCount: number;
  updatedAt: number | null;
  createdAt: number | null;
}

export interface AlbumPhoto {
  id: string;
  image: ImageRef;
  uploadedBy: string;
  createdAt: number | null;
}

export type IdeaField = 'events' | 'work' | 'office' | 'fun';
export type IdeaStatus = 'open' | 'planned' | 'done' | 'declined';

export interface Idea {
  id: string;
  field: IdeaField;
  title: string;
  details: string;
  authorId: string;
  status: IdeaStatus;
  closesOn: string | null;
  up: number;
  down: number;
  score: number;
  commentCount: number;
  createdAt: number | null;
}

export type GameType = 'chess' | 'loto' | 'morpion' | 'ludo' | 'fanorona' | 'dominoes';
export type GameStatus = 'waiting' | 'playing' | 'finished';

export interface Game {
  id: string;
  type: GameType;
  title: string;
  status: GameStatus;
  hostId: string;
  players: string[];
  invited: string[];
  maxPlayers: number;
  state: Record<string, unknown>;
  winners: string[];
  result: string;
  createdAt: number | null;
  updatedAt: number | null;
}

export interface GameChatMessage {
  id: string;
  senderId: string;
  text: string;
  createdAt: number | null;
}

export interface Post {
  id: string;
  authorId: string;
  type: PostType;
  text: string;
  images: ImageRef[];
  voice: VoiceRef | null;
  music: MusicRef | null;
  musicLink: string | null;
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
  /** Top-level comment this one answers (one level of replies), or null. */
  parentId: string | null;
  reactions: Record<string, ReactionKind>;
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
  /** Per person: when they deleted the chat from their inbox. Older messages stay hidden for them. */
  cleared: Record<string, number | null>;
  /** Per person: messages they have not read yet (counted by the server). */
  unread: Record<string, number>;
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
  replyTo: MessageQuote | null;
  reactions: Record<string, ReactionKind>;
  deleted: boolean;
  hiddenFor: string[];
  story: StoryRef | null;
}

/** A short copy of the message being answered. */
export interface MessageQuote {
  id: string;
  senderId: string;
  kind: MessageKind;
  text: string;
}

/** The story a message answers or reacts to. */
export interface StoryRef {
  storyId: string;
  authorId: string;
  url: string;
  reaction: ReactionKind | null;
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
