import { useEffect, useRef, useState } from 'react';
import { DateField } from '../components/Pickers';
import { useAsk } from '../components/Dialog';
import { PHOTO_ACCEPT, snapshotFiles } from '../lib/media';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useApp, useMe } from '../AppContext';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Bubbles } from '../components/Loader';
import { BackButton, Empty, Lightbox, Sheet, Spinner } from '../components/ui';
import { addAlbumPhotos, createAlbum, deleteAlbum, deleteAlbumPhoto, watchAlbum, watchAlbumPhotos, watchAlbums } from '../data/albums';
import { errorText } from '../data/util';
import { friendlyDate, isoDate } from '../lib/time';
import type { Album, AlbumPhoto } from '../data/types';

const TILE_COLORS = ['#2F6B3A', '#3E5C9A', '#8C5A2B', '#5B3F8C', '#7F1D1D', '#14532D'];

function Cover({ album, height }: { album: Album; height: number }) {
  const imgs = album.previews.length ? album.previews : album.cover ? [album.cover] : [];
  if (imgs.length === 0) {
    return (
      <div style={{ height, borderRadius: 16, background: TILE_COLORS[album.title.length % TILE_COLORS.length], display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.75)' }}>
        <Icon name="image" size={32} />
      </div>
    );
  }
  if (imgs.length < 3) return <img src={imgs[0].url} alt="" style={{ height, width: '100%', objectFit: 'cover', borderRadius: 16 }} loading="lazy" />;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gridTemplateRows: `${height / 2 - 2}px ${height / 2 - 2}px`, gap: 4, borderRadius: 16, overflow: 'hidden' }}>
      <img src={imgs[0].url} alt="" style={{ gridRow: 'span 2', width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
      <img src={imgs[1].url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
      <div style={{ position: 'relative' }}>
        <img src={imgs[2].url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} loading="lazy" />
        {album.photoCount > 3 && (
          <span style={{ position: 'absolute', inset: 0, background: 'rgba(27,31,42,0.55)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'var(--display)', fontWeight: 700, fontSize: 20 }}>
            +{album.photoCount - 3}
          </span>
        )}
      </div>
    </div>
  );
}

export function Albums() {
  const me = useMe();
  const { toast } = useApp();
  const nav = useNavigate();
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(isoDate(new Date()));
  const [busy, setBusy] = useState(false);

  useEffect(() => watchAlbums(setAlbums, () => setAlbums([])), []);

  const create = async () => {
    if (!title.trim()) return toast('Give the album a name, like "Christmas 2026"');
    setBusy(true);
    try {
      const id = await createAlbum(me.uid, title, date || null);
      setCreating(false);
      setTitle('');
      nav(`/albums/${id}`);
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const [first, ...rest] = albums ?? [];

  return (
    <main className="screen">
      <header className="topbar">
        <div className="grow">
          <h1 style={{ flex: 'none' }}>Albums</h1>
          <div className="small muted">Every event, everyone's photos</div>
        </div>
        <button className="btn btn-dark" style={{ height: 42 }} onClick={() => setCreating(true)}>
          <Icon name="plus" size={18} /> New album
        </button>
      </header>
      <div className="pad stack">
        {albums === null && <Spinner text="Opening albums" />}
        {albums?.length === 0 && (
          <Empty title="No albums yet">
            <span>Create one for your next event, like "Christmas 2026", and everyone can add their photos.</span>
          </Empty>
        )}
        {first && (
          <Link to={`/albums/${first.id}`} className="card stack" style={{ padding: 10, textDecoration: 'none', color: 'inherit' }}>
            <Cover album={first} height={220} />
            <div className="row" style={{ padding: '2px 6px 4px' }}>
              <div className="grow">
                <div style={{ fontFamily: 'var(--display)', fontWeight: 700, fontSize: 19 }}>{first.title}</div>
                <div className="small muted">
                  {first.photoCount} photos · by {first.contributorCount} {first.contributorCount === 1 ? 'person' : 'people'}
                  {first.eventDate ? ` · ${friendlyDate(first.eventDate)}` : ''}
                </div>
              </div>
              <span className="icon-btn" style={{ background: 'var(--teal)', color: '#fff' }}>
                <Icon name="plus" />
              </span>
            </div>
          </Link>
        )}
        {rest.length > 0 && (
          <>
            <div className="section-label">All events</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {rest.map((a) => (
                <Link key={a.id} to={`/albums/${a.id}`} style={{ textDecoration: 'none', color: 'inherit', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <Cover album={{ ...a, previews: a.previews.slice(0, 1) }} height={120} />
                  <span style={{ fontWeight: 600, fontSize: 14 }} className="ellipsis">
                    {a.title}
                  </span>
                  <span className="small muted">{a.photoCount} photos</span>
                </Link>
              ))}
            </div>
          </>
        )}
      </div>

      <Sheet open={creating} onClose={() => !busy && setCreating(false)} title="New album">
        <div className="stack">
          <div className="field">
            <label htmlFor="album-title">Event name</label>
            <input id="album-title" className="input" maxLength={60} placeholder="Christmas 2026" value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <DateField id="album-date" label="Event date" value={date || null} optional onChange={(v) => setDate(v ?? '')} />
          <button className="btn btn-primary btn-lg btn-block" onClick={create} disabled={busy}>
            {busy ? <Bubbles size={30} a="#fff" b="#FDE7D3" /> : 'Create album'}
          </button>
        </div>
      </Sheet>
    </main>
  );
}

const PAGE = 60;

export function AlbumDetail() {
  const { id = '' } = useParams();
  const me = useMe();
  const { memberById, toast } = useApp();
  const nav = useNavigate();
  const [album, setAlbum] = useState<Album | null | undefined>(undefined);
  const [photos, setPhotos] = useState<AlbumPhoto[]>([]);
  const [max, setMax] = useState(PAGE);
  const [open, setOpen] = useState<AlbumPhoto | null>(null);
  const ask = useAsk();
  const [progress, setProgress] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => watchAlbum(id, setAlbum, () => setAlbum(null)), [id]);
  useEffect(() => watchAlbumPhotos(id, max, setPhotos), [id, max]);

  if (album === undefined) return <Spinner />;
  if (album === null) {
    return (
      <main className="screen">
        <header className="topbar">
          <BackButton to="/albums" />
          <h1>Album</h1>
        </header>
        <Empty title="This album was deleted" />
      </main>
    );
  }

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    const list = files.slice(0, 50);
    const ok = await addAlbumPhotos(album.id, me.uid, list, (d, t) => setProgress(d < t ? `Adding photo ${d + 1} of ${t}` : null));
    setProgress(null);
    toast(ok === list.length ? `${ok} photo${ok === 1 ? '' : 's'} added` : `${ok} of ${list.length} photos added`);
  };

  const canDeleteAlbum = album.createdBy === me.uid || me.role === 'admin';

  return (
    <main className="screen">
      <header className="topbar">
        <BackButton to="/albums" />
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ flex: 'none' }}>{album.title}</h1>
          <div className="small muted">
            {album.photoCount} photos{album.eventDate ? ` · ${friendlyDate(album.eventDate)}` : ''}
          </div>
        </div>
        {canDeleteAlbum && (
          <button
            className="icon-btn"
            aria-label="Delete album"
            onClick={async () => {
              if (!(await ask(`Delete "${album.title}"?`, 'Delete', 'All its photos are deleted for everyone.'))) return;
              try {
                await deleteAlbum(album.id);
                nav('/albums', { replace: true });
              } catch (e) {
                toast(errorText(e));
              }
            }}
          >
            <Icon name="trash" size={20} />
          </button>
        )}
      </header>
      <div className="pad stack">
        <input ref={input} type="file" accept={PHOTO_ACCEPT} multiple hidden onChange={async (e) => { const input = e.target; const list = await snapshotFiles(input.files); input.value = ''; void add(list); }} />
        <button className="btn btn-primary btn-lg btn-block" onClick={() => input.current?.click()} disabled={!!progress}>
          {progress ? (
            <>
              <Bubbles size={28} a="#fff" b="#FDE7D3" /> {progress}
            </>
          ) : (
            <>
              <Icon name="upload" size={20} /> Add my photos
            </>
          )}
        </button>
        {photos.length === 0 ? (
          <Empty title="No photos yet">Be the first to add yours.</Empty>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 3, borderRadius: 16, overflow: 'hidden' }}>
            {photos.map((p) => (
              <button key={p.id} onClick={() => setOpen(p)} style={{ border: 0, padding: 0, aspectRatio: '1 / 1', background: 'var(--line)' }} aria-label="Open photo">
                <img src={p.image.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </button>
            ))}
          </div>
        )}
        {photos.length >= max && (
          <button className="btn btn-ghost btn-block" onClick={() => setMax((m) => m + PAGE)}>
            Show more photos
          </button>
        )}
      </div>

      <Lightbox src={open?.image.url ?? null} onClose={() => setOpen(null)} />
      {open && (
        <div style={{ position: 'fixed', left: 0, right: 0, bottom: 'calc(var(--safe-bottom) + 16px)', zIndex: 61, display: 'flex', justifyContent: 'center' }}>
          <div className="row" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderRadius: 16, padding: '8px 12px', gap: 10 }}>
            <Avatar member={memberById(open.uploadedBy)} size={30} />
            <span className="small">{memberById(open.uploadedBy)?.preferredName ?? 'Former member'}</span>
            <a className="btn" style={{ height: 34, background: 'rgba(255,255,255,0.16)', color: '#fff', fontSize: 13 }} href={open.image.url} target="_blank" rel="noreferrer" download>
              Save
            </a>
            {(open.uploadedBy === me.uid || me.role === 'admin') && (
              <button
                className="btn"
                style={{ height: 34, background: 'rgba(220,38,38,0.85)', color: '#fff', fontSize: 13 }}
                onClick={async () => {
                  try {
                    await deleteAlbumPhoto(album.id, open);
                    setOpen(null);
                  } catch (e) {
                    toast(errorText(e));
                  }
                }}
              >
                Delete
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
