import { useState } from 'react';
import { Modal } from './PhotoManager';
import type { SharedRoom, HistoryItem } from './sharedRoom';
import type { Album } from './album';

export default function RoomDialog({ room, album, onClose }: { room: SharedRoom; album: Album; onClose: () => void }) {
  const [password, setPassword] = useState(''), [title, setTitle] = useState('我们的圣诞树'), [invite, setInvite] = useState('');
  const [withPhotos, setWithPhotos] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const [items, setItems] = useState<HistoryItem[]>([]), [pending, setPending] = useState<{ id: string; revision: number } | null>(null);
  async function act(action: () => Promise<unknown>) { setBusy(true); setMessage(''); try { await action(); } catch(e) { setMessage(e instanceof Error ? e.message : '操作失败，请重试。'); } finally { setBusy(false); } }
  return <Modal title={room.active ? room.state?.title || '共享圣诞树' : '一起装扮'} onClose={onClose} className="room-dialog">
    {!room.configured ? <p className="photo-error">同步服务尚未配置。</p> : room.active ? <>
      <p className="room-status" role="status">{room.status} · {room.editable ? '可共同编辑' : '仅查看'}</p>
      <p className="room-hint">邀请链接可看照片，编辑需口令。</p>
      <label className="room-field">邀请链接<input readOnly value={room.invite} onFocus={e => e.target.select()} /></label>
      <button className="photo-primary" onClick={() => { void act(async () => { await navigator.clipboard.writeText(room.invite); setMessage('链接已复制'); }); }}>复制邀请链接</button>
      <form onSubmit={e => { e.preventDefault(); void act(async () => { await room.unlock(password); setPassword(''); setMessage('已开启共同编辑'); }); }}>
        <label className="room-field">{room.editable ? '重新授权' : '输入口令，一起编辑'}<input type="password" autoComplete="current-password" minLength={10} required value={password} onChange={e => setPassword(e.target.value)} placeholder="房间口令" /></label>
        <button className="photo-secondary" disabled={busy}>开启编辑</button>
      </form>
      {room.editable && <div className="room-history"><button className="photo-secondary" disabled={busy} onClick={() => { void act(async () => setItems(await room.history())); }}>查看历史版本</button>
        {items.map(item => <button key={item.id} className="history-row" disabled={busy} onClick={() => setPending({ id: item.id, revision: room.state!.revision })}><span>{new Date(item.created_at).toLocaleString()} · {item.label}前</span><span>恢复</span></button>)}
        {pending && <div className="restore-confirm"><p>恢复该版本？当前状态会留存快照。</p><button disabled={busy} onClick={() => { void act(async () => { await room.restore(pending.id, pending.revision); setPending(null); setItems(await room.history()); }); }}>确认恢复</button><button onClick={() => setPending(null)}>取消</button></div>}
      </div>}
      <button className="room-leave photo-secondary" disabled={busy} onClick={() => { room.leave(); onClose(); }}>返回个人圣诞树</button>
    </> : <>
      <p className="room-hint">共享照片与配色，最多 20 张。个人相册独立保留。</p>
      <form onSubmit={e => { e.preventDefault(); void act(async () => { await room.createFrom(password, album.settings.palette, title, withPhotos ? album.photos : []); setPassword(''); }); }}>
        <label className="room-field">房间名<input maxLength={40} required value={title} onChange={e => setTitle(e.target.value)} /></label>
        <label className="room-field">编辑口令<input type="password" minLength={10} maxLength={128} required autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} placeholder="至少 10 位，请自行记好" /></label>
        <label className="room-check"><input type="checkbox" checked={withPhotos} onChange={e => setWithPhotos(e.target.checked)} />上传当前 {album.photos.length} 张照片到共享房间</label>
        <button className="photo-primary" disabled={busy}>{busy ? '正在创建 / 上传…' : '创建共享圣诞树'}</button>
      </form>
      <form className="room-join" onSubmit={e => { e.preventDefault(); void act(async () => { await room.join(invite); setInvite(''); }); }}><label className="room-field">已有邀请<input type="url" required value={invite} onChange={e => setInvite(e.target.value)} placeholder="粘贴房间邀请链接" /></label><button className="photo-secondary" disabled={busy}>加入房间</button></form>
    </>}
    {(message || room.error) && <p className="photo-notice" role="status">{message || room.error}</p>}
  </Modal>;
}
