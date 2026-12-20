import { useEffect, useRef, useState } from 'react';
import type { Photo } from './album';
import type { Palette } from './App';

const API = (import.meta.env.VITE_SYNC_API_URL || '').replace(/\/$/, '');
type Access = { id: string; readToken: string; writeToken?: string };
type Meta = { id: string; title: string; revision: number; palette: Palette; photos: (Pick<Photo, 'id' | 'name' | 'crop'> & { version: number; asset: string })[] };
export type SharedState = Omit<Meta, 'photos'> & { photos: Photo[] };
export type HistoryItem = { id: string; revision: number; label: string; created_at: string };
const readInvite = (value: string): Access | null => {
  try { const hash = new URL(value, location.href).hash; const p = new URLSearchParams(hash.slice(1)); const id = p.get('room'), readToken = p.get('key'); return id && /^[a-f\d-]{36}$/.test(id) && readToken && /^[\w-]{32}$/.test(readToken) ? { id, readToken } : null; } catch { return null; }
};
const remember = (access: Access) => { try { if (access.writeToken) localStorage.setItem('noel-editor-' + access.id, access.writeToken); } catch { /* Session editing still works. */ } };
const remembered = (access: Access) => { try { return { ...access, writeToken: localStorage.getItem('noel-editor-' + access.id) || undefined }; } catch { return access; } };
async function api<T>(path: string, access?: Access, method = 'GET', data?: unknown, write = false, signal?: AbortSignal): Promise<T> {
  if (!API) throw new Error('尚未配置同步服务。');
  const response = await fetch(API + path, { method, signal, headers: { ...(access ? { Authorization: 'Bearer ' + (write ? access.writeToken : access.readToken) } : {}), ...(data ? { 'Content-Type': 'application/json' } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) });
  const value = await response.json();
  if (!response.ok) throw new Error(value.error || '同步失败，请重试。');
  return value as T;
}
export function useSharedRoom() {
  const [access, setAccess] = useState<Access | null>(() => { const invite = readInvite(location.href); return invite ? remembered(invite) : null; });
  const [state, setState] = useState<SharedState | null>(null);
  const [status, setStatus] = useState('正在连接…');
  const [error, setError] = useState('');
  const cache = useRef(new Map<string, { src: string; thumb: string }>());
  const current = useRef(access); current.current = access;
  const latest = useRef<SharedState | null>(null);
  const sequence = useRef(0);
  async function hydrate(meta: Meta, a: Access) {
    const seq = ++sequence.current;
    const photos: Photo[] = [];
    // Batch image downloads to bound memory/network pressure on mobile devices.
    for (let i = 0; i < meta.photos.length; i += 4) {
      photos.push(...await Promise.all(meta.photos.slice(i, i + 4).map(async photo => {
        let image = cache.current.get(photo.asset);
        if (!image) { image = await api<{ src: string; thumb: string }>(`/v1/rooms/${a.id}/assets/${photo.asset}`, a); cache.current.set(photo.asset, image); }
        return { id: photo.id, name: photo.name, crop: photo.crop, ...image, cloudVersion: photo.version };
      })));
    }
    if (seq !== sequence.current || current.current?.id !== a.id || (latest.current && latest.current.revision > meta.revision)) return;
    const next = { ...meta, photos }; latest.current = next; setState(next); setStatus('已同步'); setError('');
    const used = new Set(meta.photos.map(p => p.asset)); for (const key of cache.current.keys()) if (!used.has(key)) cache.current.delete(key);
  }
  async function refresh(a: Access) { await hydrate(await api<Meta>(`/v1/rooms/${a.id}`, a), a); }
  useEffect(() => {
    const change = () => { const value = readInvite(location.href); setAccess(value ? remembered(value) : null); };
    addEventListener('hashchange', change); return () => removeEventListener('hashchange', change);
  }, []);
  useEffect(() => {
    sequence.current++; latest.current = null; setState(null); cache.current.clear(); setError('');
    if (!access) return;
    const controller = new AbortController(); let timer: number | undefined;
    const pause = (ms: number) => new Promise<void>(resolve => { timer = window.setTimeout(resolve, ms); controller.signal.addEventListener('abort', () => { clearTimeout(timer); resolve(); }, { once: true }); });
    async function listen() {
      let delay = 800;
      while (!controller.signal.aborted) {
        try {
          setStatus(latest.current ? '正在同步…' : '正在连接…'); await refresh(access!);
          const response = await fetch(`${API}/v1/rooms/${access!.id}/events`, { signal: controller.signal, headers: { Authorization: 'Bearer ' + access!.readToken } });
          if (!response.ok || !response.body) throw new Error('同步连接中断。');
          setStatus('已同步'); delay = 800;
          const reader = response.body.getReader(), decoder = new TextDecoder(); let buffer = '';
          try { while (!controller.signal.aborted) {
            const chunk = await reader.read(); if (chunk.done) break; buffer += decoder.decode(chunk.value, { stream: true });
            let end: number; while ((end = buffer.indexOf('\n\n')) >= 0) { const message = buffer.slice(0, end); buffer = buffer.slice(end + 2); if (message.startsWith('data:')) { const event = JSON.parse(message.slice(5)); if (!latest.current || event.revision > latest.current.revision) await refresh(access!); } }
          } } finally { await reader.cancel().catch(() => {}); }
        } catch (e) { if (!controller.signal.aborted) { setStatus('连接中断，正在重连…'); setError(e instanceof Error ? e.message : '同步失败'); } }
        if (!controller.signal.aborted) { await pause(delay); delay = Math.min(8000, delay * 1.5); }
      }
    }
    void listen(); return () => { controller.abort(); clearTimeout(timer); };
  }, [access]);
  function enter(a: Access) { current.current = a; remember(a); history.replaceState(null, '', '#room=' + a.id + '&key=' + a.readToken); setAccess(a); }
  async function create(password: string, palette: Palette, title: string) { const a = await api<Access>('/v1/rooms', undefined, 'POST', { password, palette, title }); enter(a); return a; }
  async function join(invite: string) { const a = readInvite(invite); if (!a) throw new Error('请输入完整的房间邀请链接。'); await api(`/v1/rooms/${a.id}`, a); enter(remembered(a)); }
  async function unlock(password: string) { if (!access) return; const result = await api<{ writeToken: string }>(`/v1/rooms/${access.id}/unlock`, access, 'POST', { password }); enter({ ...access, ...result }); }
  async function mutate(path: string, method: string, data: unknown, a = access) {
    if (!a?.writeToken) throw new Error('请输入房间口令以编辑照片。');
    setStatus('正在保存…');
    try { await hydrate(await api<Meta>(`/v1/rooms/${a.id}/${path}`, a, method, data, true), a); }
    catch (e) { await refresh(a).catch(() => {}); setError(e instanceof Error ? e.message : '保存失败'); throw e; }
  }
  async function updatePhotos(next: Photo[], base: Photo[], a = access) {
    let saved = 0;
    try {
      for (const p of base) if (!next.some(n => n.id === p.id)) { await mutate('photos', 'DELETE', { id: p.id, expectedVersion: p.cloudVersion ?? 0 }, a); saved++; }
      for (const p of next) {
        const old = base.find(n => n.id === p.id);
        if (!old || old.src !== p.src || old.thumb !== p.thumb || old.name !== p.name || JSON.stringify(old.crop) !== JSON.stringify(p.crop)) { await mutate('photos', 'PUT', { photo: p, expectedVersion: old?.cloudVersion ?? 0 }, a); saved++; }
      }
    } catch(e) { throw new Error((saved ? `已保存 ${saved} 项修改，其余未完成。` : '') + (e instanceof Error ? e.message : '请重试。')); }
  }
  return { configured: !!API, active: !!access, state, status, error, editable: !!access?.writeToken, create, join, unlock, updatePhotos,
    async createFrom(password: string, palette: Palette, title: string, photos: Photo[]) { const a = await create(password, palette, title); await updatePhotos(photos, [], a); },
    async palette(palette: Palette) { if (state) await mutate('palette', 'PUT', { palette, expectedPalette: state.palette }); },
    async history() { if (!access) return []; return api<HistoryItem[]>(`/v1/rooms/${access.id}/history`, access, 'GET', undefined, true); },
    async restore(historyId: string, expectedRevision: number) { if (state) await mutate('restore', 'POST', { historyId, expectedRevision }); },
    invite: access ? `${location.origin}${location.pathname}#room=${access.id}&key=${access.readToken}` : '',
    leave() { sequence.current++; current.current = null; history.replaceState(null, '', location.pathname); setAccess(null); setState(null); latest.current = null; },
  };
}
export type SharedRoom = ReturnType<typeof useSharedRoom>;
