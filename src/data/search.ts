import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../firebase';
import { toAlbum } from './albums';
import { toIdea } from './ideas';
import { toPost } from './posts';
import type { Album, Idea, Post } from './types';

export interface SearchIndex {
  posts: Post[];
  albums: Album[];
  ideas: Idea[];
}

/** Loads recent posts, albums and ideas once; searching then happens on the phone, instantly. */
export async function loadSearchIndex(): Promise<SearchIndex> {
  const [p, a, i] = await Promise.all([
    getDocs(query(collection(db, 'posts'), orderBy('createdAt', 'desc'), limit(400))),
    getDocs(query(collection(db, 'albums'), orderBy('updatedAt', 'desc'), limit(150))),
    getDocs(query(collection(db, 'ideas'), orderBy('createdAt', 'desc'), limit(200))),
  ]);
  return {
    posts: p.docs.map((d) => toPost(d.id, d.data({ serverTimestamps: 'estimate' }))),
    albums: a.docs.map((d) => toAlbum(d.id, d.data({ serverTimestamps: 'estimate' }))),
    ideas: i.docs.map((d) => toIdea(d.id, d.data({ serverTimestamps: 'estimate' }))),
  };
}
