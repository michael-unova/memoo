import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type React from 'react';
import { Icon } from './Icon';
import { Bubbles } from './Loader';
import { cropFor, makePreview, PHOTO_ACCEPT, snapshotFiles, type Crop } from '../lib/media';

export type Aspect = 'portrait' | 'square' | 'original';
const ASPECTS: { id: Aspect; label: string; ratio: number | null }[] = [
  { id: 'portrait', label: '4:5', ratio: 0.8 },
  { id: 'square', label: '1:1', ratio: 1 },
  { id: 'original', label: 'Original', ratio: null },
];

/** One photo in a post being prepared. */
export interface EditablePhoto {
  id: string;
  file: File;
  preview: string;
  width: number;
  height: number;
  zoom: number;
  cx: number;
  cy: number;
}

export function photoCrop(p: EditablePhoto, aspect: Aspect): Crop | null {
  const ratio = ASPECTS.find((a) => a.id === aspect)?.ratio;
  if (!ratio) return null;
  return cropFor(p.width / p.height, ratio, p.zoom, p.cx, p.cy);
}

/** Reads picked files into editable photos. Files that cannot be opened are reported, not added. */
export async function loadPhotos(files: File[]): Promise<{ photos: EditablePhoto[]; failed: number; reason: string }> {
  const photos: EditablePhoto[] = [];
  let failed = 0;
  let reason = '';
  for (const file of files) {
    try {
      const p = await makePreview(file);
      photos.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, file, preview: p.url, width: p.width, height: p.height, zoom: 1, cx: 0.5, cy: 0.5 });
    } catch (e) {
      failed++;
      if (!reason) reason = e instanceof Error ? e.message : String(e);
    }
  }
  return { photos, failed, reason };
}

function useViewport() {
  const [v, setV] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setV({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return v;
}

interface Props {
  photos: EditablePhoto[];
  aspect: Aspect;
  max: number;
  onChange: (photos: EditablePhoto[], aspect: Aspect) => void;
  onAdd: (files: File[]) => Promise<void>;
  onClose: () => void;
}

/** Full-screen photo editor like Instagram: choose the shape, pinch or drag to frame, reorder, remove, add more. */
export function PhotoEditor({ photos, aspect, max, onChange, onAdd, onClose }: Props) {
  const [index, setIndex] = useState(0);
  const [adding, setAdding] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const vp = useViewport();
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ zoom: number; cx: number; cy: number; dist: number; mx: number; my: number } | null>(null);

  const current = photos[Math.min(index, photos.length - 1)];
  useEffect(() => {
    if (index > photos.length - 1) setIndex(Math.max(0, photos.length - 1));
  }, [photos.length, index]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  if (!current) return null;

  const ratio = ASPECTS.find((a) => a.id === aspect)?.ratio ?? current.width / current.height;
  const maxW = Math.min(vp.w - 24, 560);
  const maxH = vp.h - 290;
  let fw = maxW;
  let fh = fw / ratio;
  if (fh > maxH) {
    fh = Math.max(160, maxH);
    fw = fh * ratio;
  }
  const crop = photoCrop(current, aspect) ?? { x: 0, y: 0, w: 1, h: 1 };
  const dispW = fw / crop.w;
  const dispH = fh / crop.h;
  const editable = aspect !== 'original';

  const update = (id: string, next: Partial<EditablePhoto>) => onChange(photos.map((p) => (p.id === id ? { ...p, ...next } : p)), aspect);

  /** Keeps the centre so the frame never shows outside the photo. */
  const settle = (p: EditablePhoto, zoom: number, cx: number, cy: number) => {
    const z = Math.min(4, Math.max(1, zoom));
    const c = cropFor(p.width / p.height, ratio, z, cx, cy);
    update(p.id, { zoom: z, cx: c.x + c.w / 2, cy: c.y + c.h / 2 });
  };

  const onDown = (e: React.PointerEvent) => {
    if (!editable) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const dist = pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
    gesture.current = { zoom: current.zoom, cx: current.cx, cy: current.cy, dist, mx, my };
  };
  const onMove = (e: React.PointerEvent) => {
    if (!editable || !pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const zoom = pts.length > 1 && g.dist > 0 ? g.zoom * (Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) / g.dist) : g.zoom;
    const base = cropFor(current.width / current.height, ratio, zoom, 0.5, 0.5);
    const w = fw / base.w;
    const h = fh / base.h;
    settle(current, zoom, g.cx - (mx - g.mx) / w, g.cy - (my - g.my) / h);
  };
  const onUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) gesture.current = null;
    else {
      const pts = [...pointers.current.values()];
      gesture.current = { zoom: current.zoom, cx: current.cx, cy: current.cy, dist: 0, mx: pts[0].x, my: pts[0].y };
    }
  };
  const onWheel = (e: React.WheelEvent) => {
    if (!editable) return;
    settle(current, current.zoom * (1 - e.deltaY * 0.0015), current.cx, current.cy);
  };

  const move = (from: number, to: number) => {
    if (to < 0 || to >= photos.length) return;
    const next = [...photos];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    onChange(next, aspect);
    setIndex(to);
  };
  const remove = (i: number) => {
    URL.revokeObjectURL(photos[i].preview);
    const next = photos.filter((_, j) => j !== i);
    onChange(next, aspect);
    if (next.length === 0) onClose();
  };

  return createPortal(
    <div className="photo-editor" role="dialog" aria-modal="true" aria-label="Edit photos" data-noswipe>
      <header className="row" style={{ padding: '10px 12px', gap: 8 }}>
        <button className="icon-btn" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff' }} onClick={onClose} aria-label="Back">
          <Icon name="back" />
        </button>
        <strong className="grow" style={{ color: '#fff', fontSize: 16 }}>
          {photos.length > 1 ? `Photo ${index + 1} of ${photos.length}` : 'Your photo'}
        </strong>
        <button className="btn btn-primary" style={{ height: 40 }} onClick={onClose}>
          Done
        </button>
      </header>

      <div className="grow" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 0 }}>
        <div
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onWheel={onWheel}
          onDoubleClick={() => editable && settle(current, current.zoom > 1.2 ? 1 : 2, current.cx, current.cy)}
          style={{ position: 'relative', width: fw, height: fh, overflow: 'hidden', borderRadius: 6, touchAction: 'none', cursor: editable ? 'grab' : 'default', background: '#000' }}
        >
          <img
            src={current.preview}
            alt=""
            draggable={false}
            style={{ position: 'absolute', left: -crop.x * dispW, top: -crop.y * dispH, width: dispW, height: dispH, maxWidth: 'none', userSelect: 'none', pointerEvents: 'none' }}
          />
          {editable && <div className="photo-grid" aria-hidden />}
        </div>
      </div>

      <div className="stack" style={{ padding: '10px 12px calc(12px + env(safe-area-inset-bottom))', gap: 10 }}>
        <div className="row" style={{ justifyContent: 'center', gap: 8 }} role="radiogroup" aria-label="Photo shape">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              role="radio"
              aria-checked={aspect === a.id}
              className="chip"
              onClick={() => onChange(photos.map((p) => ({ ...p, zoom: 1, cx: 0.5, cy: 0.5 })), a.id)}
              style={aspect === a.id ? { background: '#fff', color: '#12101A' } : { background: 'rgba(255,255,255,0.12)', color: '#fff' }}
            >
              {a.label}
            </button>
          ))}
        </div>
        <div className="small" style={{ color: 'rgba(255,255,255,0.7)', textAlign: 'center' }}>
          {editable ? 'Drag to frame. Pinch or double-tap to zoom.' : 'Photos keep their own shape.'}
        </div>

        <div className="row" style={{ gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
          {photos.map((p, i) => (
            <div key={p.id} style={{ position: 'relative', flexShrink: 0 }}>
              <button
                onClick={() => setIndex(i)}
                aria-label={`Photo ${i + 1}`}
                aria-current={i === index}
                style={{ width: 64, height: 64, padding: 0, border: `2.5px solid ${i === index ? '#F0743E' : 'transparent'}`, borderRadius: 10, overflow: 'hidden', background: '#222' }}
              >
                <img src={p.preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </button>
              <span style={{ position: 'absolute', top: 3, left: 3, width: 18, height: 18, borderRadius: 9, background: 'rgba(0,0,0,0.6)', color: '#fff', fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{i + 1}</span>
            </div>
          ))}
          {photos.length < max && (
            <button
              onClick={() => input.current?.click()}
              disabled={adding}
              aria-label="Add more photos"
              style={{ width: 64, height: 64, flexShrink: 0, borderRadius: 10, border: '2px dashed rgba(255,255,255,0.4)', background: 'transparent', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              {adding ? <Bubbles size={26} a="#fff" b="#F0743E" /> : <Icon name="plus" />}
            </button>
          )}
        </div>

        <div className="row" style={{ gap: 8 }}>
          <button className="btn grow editor-btn" onClick={() => move(index, index - 1)} disabled={index === 0} aria-label="Move photo left">
            <Icon name="back" size={18} /> Move
          </button>
          <button className="btn grow editor-btn" onClick={() => move(index, index + 1)} disabled={index >= photos.length - 1} aria-label="Move photo right">
            Move <Icon name="back" size={18} style={{ transform: 'scaleX(-1)' }} />
          </button>
          <button className="btn grow editor-btn" onClick={() => remove(index)} style={{ color: '#FCA5A5' }}>
            <Icon name="trash" size={18} /> Remove
          </button>
        </div>
      </div>

      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        hidden
        onChange={async (e) => {
          const input = e.target;
          const list = await snapshotFiles(input.files);
          input.value = '';
          if (!list.length) return;
          setAdding(true);
          await onAdd(list);
          setAdding(false);
        }}
      />
    </div>,
    document.body,
  );
}
