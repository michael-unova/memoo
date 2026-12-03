import { useEffect, useMemo, useRef, useState } from 'react';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { Sheet } from './ui';
import { Icon } from './Icon';
import { Bubbles } from './Loader';
import { MusicBar, MusicPicker } from './Music';
import { useApp, useMe } from '../AppContext';
import { createStory } from '../data/stories';
import { errorText } from '../data/util';
import type { MusicRef } from '../data/types';

export function NewStorySheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const me = useMe();
  const { toast } = useApp();
  const [file, setFile] = useState<File | null>(null);
  const [caption, setCaption] = useState('');
  const [music, setMusic] = useState<MusicRef | null>(null);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (preview ? URL.revokeObjectURL(preview) : undefined), [preview]);

  const close = () => {
    if (busy) return;
    setFile(null);
    setCaption('');
    setMusic(null);
    onClose();
  };

  const share = async () => {
    if (!file) return toast('Choose a photo for your story');
    setBusy(true);
    try {
      await createStory(me.uid, file, caption, music);
      toast('Story shared for 24 hours');
      setBusy(false);
      close();
    } catch (e) {
      toast(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Sheet open={open} onClose={close} title="New story">
      <div className="stack">
        <input ref={input} type="file" accept={PHOTO_ACCEPT} hidden onChange={async (e) => setFile((await snapshotFiles(e.target.files))[0] ?? null)} />
        <button
          onClick={() => input.current?.click()}
          style={{ position: 'relative', border: 0, padding: 0, borderRadius: 20, overflow: 'hidden', background: '#241A35', aspectRatio: '9 / 14', maxHeight: '52dvh', width: '100%', color: '#D9D0EA', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          aria-label={file ? 'Change photo' : 'Choose a photo'}
        >
          {preview ? (
            <img src={preview} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <span className="stack" style={{ alignItems: 'center', gap: 8 }}>
              <Icon name="camera" size={36} />
              Choose a photo
            </span>
          )}
          {caption && preview && (
            <span style={{ position: 'absolute', left: 14, right: 14, top: 18, color: '#fff', fontWeight: 700, fontSize: 20, textShadow: '0 1px 6px rgba(0,0,0,0.6)', textAlign: 'center' }}>{caption}</span>
          )}
          {music && preview && (
            <span style={{ position: 'absolute', left: 12, right: 12, bottom: 12 }} onClick={(e) => e.stopPropagation()}>
              <MusicBar music={music} />
            </span>
          )}
        </button>
        <input className="input" maxLength={200} placeholder="Write something on your story (optional)" value={caption} onChange={(e) => setCaption(e.target.value)} aria-label="Story text" />
        <div className="row">
          <button className="btn btn-soft grow" onClick={() => setPicking(true)} style={{ color: 'var(--clay-dark)' }}>
            <Icon name="music" size={18} /> {music ? 'Change song' : 'Add a song'}
          </button>
          {music && (
            <button className="btn btn-ghost" onClick={() => setMusic(null)}>
              Remove
            </button>
          )}
        </div>
        <button className="btn btn-primary btn-lg btn-block" onClick={share} disabled={busy || !file}>
          {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Share story'}
        </button>
        <span className="hint">Stories disappear after 24 hours. You can see who viewed yours.</span>
      </div>
      <MusicPicker open={picking} onClose={() => setPicking(false)} onPick={setMusic} />
    </Sheet>
  );
}
