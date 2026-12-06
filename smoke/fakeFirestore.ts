/* In-memory stand-in for firebase/firestore, used only by the local smoke pages. */
/* eslint-disable @typescript-eslint/no-explicit-any */

export type DocumentData = Record<string, any>;
export type Firestore = { fake: true };
type Op = '==' | '!=' | '<' | '<=' | '>' | '>=' | 'in' | 'array-contains';
export type QueryConstraint = { kind: 'where'; f: string; op: Op; v: any } | { kind: 'order'; f: string; dir: 'asc' | 'desc' } | { kind: 'limit'; n: number };

export class Timestamp {
  constructor(private ms: number) {}
  toMillis() {
    return this.ms;
  }
  static now() {
    return new Timestamp(Date.now());
  }
  static fromMillis(ms: number) {
    return new Timestamp(ms);
  }
}

const SENTINEL = Symbol('sentinel');
type Sentinel = { [SENTINEL]: 'ts' | 'delete' | 'union' | 'remove' | 'inc'; v?: any };
export const serverTimestamp = () => ({ [SENTINEL]: 'ts' }) as any;
export const deleteField = () => ({ [SENTINEL]: 'delete' }) as any;
export const arrayUnion = (...v: any[]) => ({ [SENTINEL]: 'union', v }) as any;
export const arrayRemove = (...v: any[]) => ({ [SENTINEL]: 'remove', v }) as any;
export const increment = (v: number) => ({ [SENTINEL]: 'inc', v }) as any;

const store = new Map<string, DocumentData>();
const listeners = new Set<() => void>();
let counter = 0;
const newId = () => `id${Date.now().toString(36)}${(counter++).toString(36)}`;

/** Seeds data for the smoke pages. */
export function __seed(path: string, data: DocumentData) {
  store.set(path, data);
}
(window as any).__fs = { store, seed: __seed };

let scheduled = false;
function notify() {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    listeners.forEach((l) => l());
  });
}

export function initializeFirestore(): Firestore {
  return { fake: true };
}
export const persistentLocalCache = (..._a: any[]) => ({});
export const persistentMultipleTabManager = () => ({});
export const connectFirestoreEmulator = () => undefined;

interface Ref {
  type: 'doc' | 'col' | 'group';
  path: string;
  id: string;
}
interface Q {
  ref: Ref;
  cons: QueryConstraint[];
}

const join = (parts: string[]) => parts.filter(Boolean).join('/');
export function collection(_db: any, ...parts: string[]): Ref {
  const base = typeof _db === 'object' && _db?.path ? [_db.path, ...parts] : parts;
  const path = join(base);
  return { type: 'col', path, id: path.split('/').pop()! };
}
export function collectionGroup(_db: any, id: string): Ref {
  return { type: 'group', path: id, id };
}
export function doc(a: any, ...parts: string[]): Ref {
  if (a?.type === 'col' && parts.length === 0) {
    const id = newId();
    return { type: 'doc', path: `${a.path}/${id}`, id };
  }
  const base = a?.type ? [a.path, ...parts] : parts;
  const path = join(base);
  return { type: 'doc', path, id: path.split('/').pop()! };
}
export const where = (f: string, op: Op, v: any): QueryConstraint => ({ kind: 'where', f, op, v });
export const orderBy = (f: string, dir: 'asc' | 'desc' = 'asc'): QueryConstraint => ({ kind: 'order', f, dir });
export const limit = (n: number): QueryConstraint => ({ kind: 'limit', n });
export const query = (ref: Ref | Q, ...cons: QueryConstraint[]): Q => ('cons' in ref ? { ref: ref.ref, cons: [...ref.cons, ...cons] } : { ref, cons });

function getPath(obj: any, f: string) {
  return f.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);
}
const val = (v: any) => (v instanceof Timestamp ? v.toMillis() : v);

function matches(d: DocumentData, c: QueryConstraint): boolean {
  if (c.kind !== 'where') return true;
  const x = val(getPath(d, c.f));
  const v = val(c.v);
  switch (c.op) {
    case '==':
      return x === v;
    case '!=':
      return x !== v;
    case '<':
      return x != null && x < v;
    case '<=':
      return x != null && x <= v;
    case '>':
      return x != null && x > v;
    case '>=':
      return x != null && x >= v;
    case 'in':
      return (v as any[]).includes(x);
    case 'array-contains':
      return Array.isArray(x) && x.includes(v);
  }
}

function snapDoc(path: string) {
  const data = store.get(path);
  return {
    id: path.split('/').pop()!,
    ref: { type: 'doc', path, id: path.split('/').pop()! } as Ref,
    exists: () => data !== undefined,
    data: () => (data ? structuredCloneTs(data) : undefined),
    get: (f: string) => (data ? getPath(data, f) : undefined),
    metadata: { hasPendingWrites: false, fromCache: false },
  };
}
function structuredCloneTs(d: DocumentData) {
  return d;
}

function runQuery(q: Q) {
  const { ref, cons } = q;
  const depth = ref.path.split('/').length + 1;
  let paths = [...store.keys()].filter((p) => {
    if (ref.type === 'group') {
      const parts = p.split('/');
      return parts.length >= 2 && parts[parts.length - 2] === ref.id;
    }
    return p.startsWith(`${ref.path}/`) && p.split('/').length === depth;
  });
  paths = paths.filter((p) => cons.every((c) => matches(store.get(p)!, c)));
  const orders = cons.filter((c): c is Extract<QueryConstraint, { kind: 'order' }> => c.kind === 'order');
  paths.sort((a, b) => {
    for (const o of orders) {
      const x = val(getPath(store.get(a), o.f));
      const y = val(getPath(store.get(b), o.f));
      if (x === y) continue;
      const r = x == null ? -1 : y == null ? 1 : x < y ? -1 : 1;
      return o.dir === 'desc' ? -r : r;
    }
    return 0;
  });
  const lim = cons.find((c): c is Extract<QueryConstraint, { kind: 'limit' }> => c.kind === 'limit');
  if (lim) paths = paths.slice(0, lim.n);
  const docs = paths.map((p) => ({ ...snapDoc(p), data: (_o?: any) => store.get(p) }));
  return { docs, empty: docs.length === 0, size: docs.length, forEach: (fn: (d: any) => void) => docs.forEach(fn) };
}

export function onSnapshot(target: any, a: any, b?: any, c?: any) {
  const next: (s: any) => void = typeof a === 'function' ? a : b;
  void c;
  const fire = () => {
    if (target.type === 'doc') {
      const s = snapDoc(target.path);
      next({ ...s, data: (_o?: any) => store.get(target.path) });
    } else next(runQuery('cons' in target ? target : { ref: target, cons: [] }));
  };
  listeners.add(fire);
  setTimeout(fire, 30);
  return () => listeners.delete(fire);
}

export async function getDocs(q: any) {
  return runQuery('cons' in q ? q : { ref: q, cons: [] });
}
export async function getDoc(r: Ref) {
  return snapDoc(r.path);
}

function resolve(prev: any, next: any): any {
  if (next && typeof next === 'object' && SENTINEL in next) {
    const s = next as Sentinel;
    if (s[SENTINEL] === 'ts') return new Timestamp(Date.now());
    if (s[SENTINEL] === 'union') return Array.from(new Set([...(Array.isArray(prev) ? prev : []), ...s.v]));
    if (s[SENTINEL] === 'remove') return (Array.isArray(prev) ? prev : []).filter((x: any) => !s.v.includes(x));
    if (s[SENTINEL] === 'inc') return (Number(prev) || 0) + s.v;
  }
  if (next && typeof next === 'object' && !Array.isArray(next) && !(next instanceof Timestamp)) {
    const out: any = { ...(prev && typeof prev === 'object' ? prev : {}) };
    for (const [k, v] of Object.entries(next)) {
      if (v && typeof v === 'object' && SENTINEL in (v as any) && (v as Sentinel)[SENTINEL] === 'delete') delete out[k];
      else out[k] = resolve(out[k], v);
    }
    return out;
  }
  return next;
}

function write(path: string, data: DocumentData, merge: boolean) {
  const prev = merge ? store.get(path) : undefined;
  const fresh: any = {};
  for (const [k, v] of Object.entries(data)) fresh[k] = resolve(undefined, v);
  store.set(path, merge ? resolve(prev, data) : resolve({}, fresh));
  notify();
}
function update(path: string, data: DocumentData) {
  const cur = store.get(path);
  if (!cur) throw Object.assign(new Error('No document to update'), { code: 'not-found' });
  const next: any = { ...cur };
  for (const [k, v] of Object.entries(data)) {
    const keys = k.split('.');
    let o = next;
    for (const key of keys.slice(0, -1)) o = o[key] = { ...(o[key] ?? {}) };
    const last = keys[keys.length - 1];
    if (v && typeof v === 'object' && SENTINEL in (v as any) && (v as Sentinel)[SENTINEL] === 'delete') delete o[last];
    else o[last] = resolve(o[last], v);
  }
  store.set(path, next);
  notify();
}

export async function setDoc(r: Ref, data: DocumentData, opts?: { merge?: boolean }) {
  write(r.path, data, !!opts?.merge);
}
export async function addDoc(c: Ref, data: DocumentData) {
  const r = doc(c);
  write(r.path, data, false);
  return r;
}
export async function updateDoc(r: Ref, data: DocumentData) {
  update(r.path, data);
}
export async function deleteDoc(r: Ref) {
  store.delete(r.path);
  notify();
}
export function writeBatch() {
  const ops: (() => void)[] = [];
  const b = {
    set: (r: Ref, d: DocumentData, o?: { merge?: boolean }) => (ops.push(() => write(r.path, d, !!o?.merge)), b),
    update: (r: Ref, d: DocumentData) => (ops.push(() => update(r.path, d)), b),
    delete: (r: Ref) => (ops.push(() => store.delete(r.path)), b),
    commit: async () => {
      ops.forEach((f) => f());
      notify();
    },
  };
  return b;
}
export async function runTransaction<T>(_db: any, fn: (tx: any) => Promise<T>): Promise<T> {
  const tx = {
    get: async (r: Ref) => snapDoc(r.path),
    set: (r: Ref, d: DocumentData, o?: { merge?: boolean }) => (write(r.path, d, !!o?.merge), tx),
    update: (r: Ref, d: DocumentData) => (update(r.path, d), tx),
    delete: (r: Ref) => (store.delete(r.path), notify(), tx),
  };
  return fn(tx);
}
