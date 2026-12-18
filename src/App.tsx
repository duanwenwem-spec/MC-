import { useEffect, useMemo, useState } from 'react';
import TreeScene from './TreeScene';
import PhotoManager, { Modal } from './PhotoManager';
import { readAlbum, saveAlbum } from './album';
import type { Album, Photo } from './album';

export type Palette = 'ice' | 'rose' | 'gold' | 'sky' | 'mint';
const palettes: { id: Palette; label: string }[] = [
  { id: 'rose', label: '梦幻粉' }, { id: 'ice', label: '冰雪银' }, { id: 'gold', label: '香槟金' },
  { id: 'sky', label: '晴空蓝' }, { id: 'mint', label: '薄荷绿' },
];

function Icon({ name }: { name: 'rotate' | 'reset' | 'help' | 'photo' }) {
  const paths = {
    rotate: <><path d="M20 8a8 8 0 1 0 .2 7M20 3v5h-5" /></>,
    reset: <><path d="M4 8a8 8 0 1 1-.2 7M4 3v5h5M12 8v5l3 2" /></>,
    help: <><circle cx="12" cy="12" r="9" /><path d="M9.5 9a2.5 2.5 0 0 1 5 .2c0 1.6-2.5 1.8-2.5 3.8M12 17h.01" /></>,
    photo: <><rect x="3" y="3" width="18" height="18" rx="4" /><circle cx="8" cy="8" r="1.5" /><path d="m3 17 5-5 4 4 4-6 5 7" /></>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

export default function App() {
  const [palette, setPalette] = useState<Palette>('rose');
  const [rotating, setRotating] = useState(true);
  const [revision, setRevision] = useState(0);
  const [help, setHelp] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [managerOpen, setManagerOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [storageAvailable, setStorageAvailable] = useState(false);
  const [saveStatus, setSaveStatus] = useState('正在读取…');
  const album = useMemo<Album>(() => ({ version: 1, app: 'noel', createdAt: new Date().toISOString(), photos, settings: { palette, snow: true, rotating } }), [photos, palette, rotating]);
  const selected = photos.find(photo => photo.id === selectedId);
  useEffect(() => {
    let active = true;
    readAlbum().then(value => {
      if (!active) return;
      if (value) { setPhotos(value.photos); setPalette(value.settings.palette); setRotating(value.settings.rotating); }
      setStorageAvailable(true); setReady(true); setSaveStatus('已在本机保存');
    }).catch(() => { if (active) { setReady(true); setSaveStatus('无法读取本地相册，请先导出备份'); } });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!ready || !storageAvailable) return;
    let active = true;
    setSaveStatus('正在保存…');
    const timer = window.setTimeout(() => {
      saveAlbum(album).then(() => { if (active) setSaveStatus('已在本机保存'); }).catch(() => { if (active) setSaveStatus('保存失败，请导出备份'); });
    }, 250);
    return () => { active = false; window.clearTimeout(timer); };
  }, [album, ready, storageAvailable]);
  const restore = async (next: Album) => {
    const normalized = { ...next, settings: { ...next.settings, snow: true } };
    await saveAlbum(normalized, album);
    setPhotos(next.photos); setPalette(next.settings.palette); setRotating(next.settings.rotating);
    setStorageAvailable(true); setSaveStatus('已在本机保存');
  };
  const reset = () => {
    setPalette('rose'); setRotating(true);
    setRevision(value => value + 1);
  };
  return (
    <main className="app" data-theme={palette}>
      <section className="stage" aria-label="冰雪圣诞树">
        <TreeScene key={revision} formed snow palette={palette} rotating={rotating && !managerOpen && !selected} photos={photos} onPhotoClick={setSelectedId} />
        <button className="help-button" title="操作说明" aria-label="操作说明" aria-expanded={help} onClick={() => setHelp(value => !value)}><Icon name="help" /></button>
        {help && <div className="help-popover" role="status">拖动旋转 · 滚轮缩放<br />键盘方向键也可以控制视角</div>}
        {saveStatus.includes('失败') || saveStatus.includes('无法') ? <button className="storage-warning" onClick={() => setManagerOpen(true)}>{saveStatus}</button> : null}
      </section>
      <div className="controls-wrap">
        <div className="controls" role="toolbar" aria-label="圣诞树调整">
          <div className="palettes" role="group" aria-label="配色">
            {palettes.map(item => <button key={item.id} title={item.label} className={`palette ${palette === item.id ? 'selected' : ''}`} onClick={() => setPalette(item.id)} aria-pressed={palette === item.id}><span className={`swatch ${item.id}`} /><span>{item.label}</span></button>)}
          </div>
          <span className="control-divider" />
          <div className="ambience" role="group" aria-label="氛围">
            <button className={`toggle-button ${rotating ? 'active' : ''}`} aria-label="自动旋转" aria-pressed={rotating} onClick={() => setRotating(value => !value)}><Icon name="rotate" /><span>旋转</span><i /></button>
          </div>
          <span className="control-divider" />
          <div className="actions">
            <button className="photos-button" title="添加照片、管理与备份" onClick={() => setManagerOpen(true)}><Icon name="photo" /><span>照片{photos.length ? ` ${photos.length}` : ''}</span></button>
            <button className="reset-button" title="重置" aria-label="重置" onClick={reset}><Icon name="reset" /></button>
          </div>
        </div>
      </div>
      {managerOpen && <PhotoManager album={album} ready={ready} saveStatus={saveStatus} onPhotos={setPhotos} onRestore={restore} onView={setSelectedId} onClose={() => setManagerOpen(false)} />}
      {selected && <Modal title="照片回忆" onClose={() => setSelectedId(null)} className="photo-viewer"><img className="photo-full" src={selected.src} alt={selected.name} /><p className="photo-filename">{selected.name}</p><button className="photo-secondary" onClick={() => { setSelectedId(null); setManagerOpen(true); }}>管理照片</button></Modal>}
    </main>
  );
}
