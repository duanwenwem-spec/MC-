import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { MAX_PHOTOS, cropThumbnail, decodeImage, downloadAlbum, importPhoto, readAlbum, validateAlbum } from './album';
import type { Album, Photo } from './album';

export function Modal({ title, onClose, children, className = '' }: { title: string; onClose: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog ref={ref} className={`photo-dialog ${className}`} aria-label={title} onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === event.currentTarget) { const rect = event.currentTarget.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose(); } }}>
    <div className="dialog-heading"><h2>{title}</h2><button className="dialog-close" onClick={onClose} aria-label="关闭">×</button></div>{children}
  </dialog>;
}

function CropEditor({ photo, onSave, onClose }: { photo: Photo; onSave: (photo: Photo) => void | Promise<void>; onClose: () => void }) {
  const [crop, setCrop] = useState(photo.crop);
  const [thumb, setThumb] = useState(photo.thumb);
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  useEffect(() => { let active = true; cropThumbnail(photo.src, crop).then(value => { if (active) setThumb(value); }).catch(() => { if (active) setError('裁剪失败，请重试。'); }); return () => { active = false; }; }, [photo.src, crop]);
  const save = async () => { setWorking(true); try { await onSave({ ...photo, crop, thumb: await cropThumbnail(photo.src, crop) }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : '裁剪失败，请重试。'); } finally { setWorking(false); } };
  return <Modal title="调整照片裁剪" onClose={onClose} className="crop-dialog"><img className="crop-preview" src={thumb} alt="圆形裁剪预览" />
    <div className="crop-sliders">{(['x', 'y', 'zoom'] as const).map(key => <label key={key}><span>{{ x: '左右位置', y: '上下位置', zoom: '放大' }[key]}</span><input type="range" min={key === 'zoom' ? 1 : 0} max={key === 'zoom' ? 3 : 100} step={key === 'zoom' ? 0.05 : 1} value={crop[key]} onChange={event => setCrop(value => ({ ...value, [key]: Number(event.target.value) }))} /></label>)}</div>
    {error && <p role="alert" className="photo-error">{error}</p>}<button className="photo-primary" disabled={working} onClick={() => { void save(); }}>保存裁剪</button>
  </Modal>;
}

type Props = { album: Album; ready: boolean; saveStatus: string; editable?: boolean; shared?: boolean; onRoom?: () => void; onPhotos: (photos: Photo[], base: Photo[]) => void | Promise<void>; onRestore: (album: Album) => Promise<void>; onView: (id: string) => void; onClose: () => void };
export default function PhotoManager({ album, ready, saveStatus, editable = true, shared = false, onRoom, onPhotos, onRestore, onView, onClose }: Props) {
  const addRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const replacement = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [cropPhoto, setCropPhoto] = useState<Photo | null>(null);
  const [pending, setPending] = useState<Album | null>(null);
  const addPhotos = async (files: FileList | null, replaceId?: string) => {
    if (!files?.length) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (replaceId) { const photo = await importPhoto(files[0]!, replaceId); await onPhotos(album.photos.map(value => value.id === replaceId ? photo : value), album.photos); }
      else {
        const room = MAX_PHOTOS - album.photos.length;
        const chosen = Array.from(files).slice(0, room);
        const result = await Promise.allSettled(chosen.map(file => importPhoto(file)));
        const photos = result.flatMap(item => item.status === 'fulfilled' ? [item.value] : []);
        await onPhotos([...album.photos, ...photos], album.photos);
        const failed = result.filter(item => item.status === 'rejected');
        if (failed.length) setError(failed.map(item => item.reason instanceof Error ? item.reason.message : '有照片未能读取。').join(' '));
        setNotice(`已添加 ${photos.length} 张照片。${files.length > room ? `最多可挂 ${MAX_PHOTOS} 张，多余照片未添加。` : ''}`);
      }
    } catch (err) { setError(err instanceof Error ? err.message : '照片处理失败。'); }
    finally { setBusy(false); if (addRef.current) addRef.current.value = ''; if (replaceRef.current) replaceRef.current.value = ''; }
  };
  const chooseBackup = async (file?: File) => {
    if (!file) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (file.size > 90 * 1024 * 1024) throw new Error('备份文件过大，请选择由本页导出的备份。');
      const parsed = validateAlbum(JSON.parse(await file.text()));
      await Promise.all(parsed.photos.flatMap(photo => [decodeImage(photo.src), decodeImage(photo.thumb)]));
      setPending(parsed);
    } catch (err) { setError(err instanceof SyntaxError ? '备份文件格式错误。' : err instanceof Error ? err.message : '备份读取失败。'); }
    finally { setBusy(false); if (restoreRef.current) restoreRef.current.value = ''; }
  };
  const confirmRestore = async () => { if (!pending) return; setBusy(true); try { await onRestore(pending); setPending(null); setNotice(shared ? '已恢复，可在房间中查看修改历史。' : '已恢复，旧相册已留存快照。'); } catch (err) { setError(err instanceof Error ? err.message : '恢复未完成，请查看当前照片。'); } finally { setBusy(false); } };
  const remove = async (photo: Photo) => { setBusy(true); setError(''); try { await onPhotos(album.photos.filter(p => p.id !== photo.id), album.photos); } catch(e) { setError(e instanceof Error ? e.message : '移除失败'); } finally { setBusy(false); } };
  const previousBackup = async () => { try { const previous = await readAlbum('before-restore'); if (!previous) { setNotice('目前没有恢复前快照。'); return; } downloadAlbum(previous, 'noel-恢复前快照'); } catch { setError('快照读取失败。'); } };

  return <><Modal title="照片" onClose={onClose}>
    {shared && <button className="room-access photo-secondary" onClick={onRoom}>{editable ? '共享相册 · ' + saveStatus : '仅查看 · 输入口令可编辑'}</button>}
    <div className="photo-manager-toolbar"><button className="photo-primary" onClick={() => addRef.current?.click()} disabled={!editable || busy || !ready || album.photos.length >= MAX_PHOTOS}>{busy ? '正在处理…' : '＋ 添加照片'}</button><span>{album.photos.length} / {MAX_PHOTOS} 张</span></div>
    <input hidden ref={addRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" multiple onChange={event => { void addPhotos(event.target.files); }} />
    <input hidden ref={replaceRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => { void addPhotos(event.target.files, replacement.current ?? undefined); }} />
    <div className="photo-grid">{album.photos.map((photo, index) => <article className="photo-card" key={photo.id}>
      <button className="photo-card-image" title="点击放大" onClick={() => onView(photo.id)}><img src={photo.thumb} alt={`照片 ${index + 1}：${photo.name}`} /></button>
      <p title={photo.name}>{photo.name}</p><div className="photo-card-actions"><button disabled={busy || !editable} onClick={() => setCropPhoto(photo)}>裁剪</button><button disabled={busy || !editable} onClick={() => { replacement.current = photo.id; replaceRef.current?.click(); }}>替换</button><button disabled={busy || !editable} onClick={() => { void remove(photo); }}>移除</button></div>
    </article>)}</div>
    {!album.photos.length && <div className="photo-empty"><p>暂无照片</p></div>}
    <div className="backup-tools"><div className="backup-buttons"><button onClick={() => downloadAlbum(album)} disabled={busy || !ready}>↓ 导出备份</button><button onClick={() => restoreRef.current?.click()} disabled={!editable || busy || !ready}>↑ 恢复备份</button>{shared ? <button onClick={onRoom} disabled={busy || !editable}>历史版本</button> : <button onClick={() => { void previousBackup(); }} disabled={busy}>恢复前快照</button>}</div></div>
    <input hidden ref={restoreRef} type="file" accept=".json,application/json" onChange={event => { void chooseBackup(event.target.files?.[0]); }} />
    {pending && <div className="restore-confirm"><p>将恢复 {pending.photos.length} 张照片及配色，替换当前 {album.photos.length} 张照片。{shared ? '共享相册逐张保存，建议先导出备份。' : '确定继续？'}</p><button className="photo-primary" disabled={busy} onClick={() => { void confirmRestore(); }}>{shared ? '确认恢复' : '保留当前快照并恢复'}</button><button disabled={busy} onClick={() => setPending(null)}>取消</button></div>}
    {notice && <p role="status" className="photo-notice">{notice}</p>}{error && <p role="alert" className="photo-error">{error}</p>}
    {(saveStatus.includes('失败') || saveStatus.includes('无法')) && <p role="alert" className="photo-error">{saveStatus}</p>}
  </Modal>{cropPhoto && <CropEditor photo={cropPhoto} onSave={photo => onPhotos(album.photos.some(p => p.id === photo.id) ? album.photos.map(p => p.id === photo.id ? photo : p) : [...album.photos, photo], [...album.photos.filter(p => p.id !== cropPhoto.id), cropPhoto])} onClose={() => setCropPhoto(null)} />}</>;
}
