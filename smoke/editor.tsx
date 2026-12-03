import { useEffect, useState } from 'react';
import { PhotoEditor, loadPhotos, type Aspect, type EditablePhoto } from '../src/components/PhotoEditor';
import { TrimPanel } from '../src/components/Music';
import { DialogProvider } from '../src/components/Dialog';

async function sample(w: number, h: number, hue: number): Promise<File> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, `hsl(${hue},70%,55%)`);
  grad.addColorStop(1, `hsl(${hue + 60},70%,35%)`);
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff';
  g.font = 'bold 120px sans-serif';
  g.fillText('Memoo', 60, h / 2);
  const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
  return new File([blob], 'x.png', { type: 'image/png' });
}

export function EditorSmoke() {
  const mode = new URLSearchParams(location.search).get('m') ?? 'editor';
  const [photos, setPhotos] = useState<EditablePhoto[]>([]);
  const [aspect, setAspect] = useState<Aspect>('portrait');
  useEffect(() => {
    if (mode !== 'editor') return;
    Promise.all([sample(1600, 1000, 160), sample(900, 1400, 20)]).then(async (f) => setPhotos((await loadPhotos(f)).photos));
  }, [mode]);
  if (mode === 'trim') {
    return (
      <DialogProvider>
        <div className="pad">
          <TrimPanel sound={{ id: 's', title: 'Night Owls', artist: 'Rovaniaina Michael', url: '', path: '', seconds: 214, kind: 'team', source: '', uploadedBy: 'me' } as never} onBack={() => undefined} onDone={(m) => console.log('trim', JSON.stringify(m))} />
        </div>
      </DialogProvider>
    );
  }
  if (!photos.length) return <div>loading photos</div>;
  return <PhotoEditor photos={photos} aspect={aspect} max={10} onChange={(p, a) => { setPhotos(p); setAspect(a); }} onAdd={async () => undefined} onClose={() => console.log('closed')} />;
}
