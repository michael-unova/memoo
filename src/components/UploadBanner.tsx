import { discardUpload, retryUpload, useUploads } from '../data/uploads';
import { Icon } from './Icon';
import { Bubbles } from './Loader';

/** Shows posts being sent in the background, with retry when the connection failed. */
export function UploadBanner() {
  const jobs = useUploads();
  if (jobs.length === 0) return null;
  return (
    <>
      {jobs.map((j) => (
        <div key={j.id} className="upload-banner" role="status" aria-live="polite">
          {j.thumb ? (
            <img src={j.thumb} alt="" style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }} />
          ) : (
            <span className="icon-btn" style={{ width: 44, height: 44, background: 'var(--teal-soft)', color: 'var(--teal)' }}>
              <Icon name="edit" size={18} />
            </span>
          )}
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 700, fontSize: 14 }}>{j.status === 'failed' ? 'Your post was not sent' : j.status === 'done' ? 'Posted' : 'Posting'}</div>
            <div className="small muted ellipsis">{j.status === 'failed' ? j.error : j.status === 'done' ? 'Everyone can see it now' : `${j.label} · ${Math.round(j.progress * 100)}%`}</div>
          </div>
          {j.status === 'sending' && <Bubbles size={28} />}
          {j.status === 'done' && (
            <span className="icon-btn" style={{ width: 32, height: 32, background: 'var(--teal)', color: '#fff' }}>
              <Icon name="check" size={16} />
            </span>
          )}
          {j.status === 'failed' && (
            <>
              <button className="btn btn-primary" style={{ height: 36, fontSize: 13 }} onClick={() => retryUpload(j.id)}>
                Retry
              </button>
              <button className="icon-btn plain" style={{ width: 34, height: 34 }} onClick={() => discardUpload(j.id)} aria-label="Discard post">
                <Icon name="close" size={16} />
              </button>
            </>
          )}
          {j.status !== 'failed' && <span className="bar" style={{ width: `${Math.max(4, j.progress * 100)}%` }} />}
        </div>
      ))}
    </>
  );
}
