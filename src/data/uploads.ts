import { useEffect, useState } from 'react';
import { createPost, type NewPost } from './posts';
import { errorText } from './util';

/** Posts being sent in the background, so the person can keep using the app (like Instagram). */
export interface UploadJob {
  id: string;
  label: string;
  progress: number;
  status: 'sending' | 'failed' | 'done';
  error: string | null;
  thumb: string | null;
}

interface Internal extends UploadJob {
  uid: string;
  post: NewPost;
}

let jobs: Internal[] = [];
const listeners = new Set<(list: UploadJob[]) => void>();

function view(): UploadJob[] {
  return jobs.map(({ id, label, progress, status, error, thumb }) => ({ id, label, progress, status, error, thumb }));
}

function emit() {
  const v = view();
  listeners.forEach((f) => f(v));
}

function patch(id: string, next: Partial<Internal>) {
  jobs = jobs.map((j) => (j.id === id ? { ...j, ...next } : j));
  emit();
}

function drop(id: string) {
  const j = jobs.find((x) => x.id === id);
  if (j?.thumb) URL.revokeObjectURL(j.thumb);
  jobs = jobs.filter((x) => x.id !== id);
  emit();
}

async function run(id: string) {
  const job = jobs.find((j) => j.id === id);
  if (!job || (job.status === 'sending' && job.progress > 0)) return;
  patch(id, { status: 'sending', error: null, progress: 0, label: 'Preparing' });
  try {
    await createPost(job.uid, job.post, (label, value) => patch(id, { label, progress: Math.max(0.01, value) }));
    patch(id, { status: 'done', progress: 1, label: 'Posted' });
    setTimeout(() => drop(id), 2500);
  } catch (e) {
    patch(id, { status: 'failed', error: errorText(e), label: 'Not posted' });
  }
}

/** Starts sending a post. `thumb` is an object URL the queue now owns and revokes. */
export function queuePost(uid: string, post: NewPost, thumb: string | null): void {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  jobs = [...jobs, { id, uid, post, thumb, label: 'Preparing', progress: 0, status: 'sending', error: null }];
  emit();
  void run(id);
}

export function retryUpload(id: string): void {
  void run(id);
}

export function discardUpload(id: string): void {
  drop(id);
}

export function hasPendingUploads(): boolean {
  return jobs.some((j) => j.status === 'sending');
}

export function useUploads(): UploadJob[] {
  const [list, setList] = useState<UploadJob[]>(view);
  useEffect(() => {
    listeners.add(setList);
    setList(view());
    return () => {
      listeners.delete(setList);
    };
  }, []);
  return list;
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (hasPendingUploads()) e.preventDefault();
  });
}
