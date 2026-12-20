const MAX_PHOTOS = 20;
const palettes = ['rose', 'ice', 'gold', 'sky', 'mint'];
const allowedOrigins = new Set(['https://duanwenwem-spec.github.io', 'http://127.0.0.1:5186', 'http://127.0.0.1:5187', 'http://localhost:5186']);
const encoder = new TextEncoder();
class ApiError extends Error { constructor(status, message) { super(message); this.status = status; } }
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const token = () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(24)))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256));
}
function equal(a, b) { let difference = a.length ^ b.length; for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return difference === 0; }
function checkPassword(value) { if (typeof value !== 'string' || value.length < 10 || value.length > 128) throw new ApiError(400, '房间口令需为 10～128 位。'); }
async function body(request, maximum = 4_600_000) {
  if (!request.body) throw new ApiError(400, '缺少请求内容。');
  const reader = request.body.getReader(); const decoder = new TextDecoder(); let text = '', size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > maximum) { await reader.cancel(); throw new ApiError(413, '照片或请求内容过大。'); } text += decoder.decode(value, { stream: true }); }
  try { return JSON.parse(text + decoder.decode()); } catch { throw new ApiError(400, '请求格式无效。'); }
}
async function limit(env, request, action, maximum, seconds) {
  const ip = request.headers.get('CF-Connecting-IP') || 'local';
  const key = action + ':' + await digest(ip);
  const window = Math.floor(Date.now() / (seconds * 1000));
  const row = await env.DB.prepare('INSERT INTO rate_limits(key, window, count) VALUES (?, ?, 1) ON CONFLICT(key) DO UPDATE SET count = CASE WHEN window = excluded.window THEN count + 1 ELSE 1 END, window = excluded.window RETURNING count').bind(key, window).first();
  if (row.count > maximum) throw new ApiError(429, '操作过于频繁，请稍后再试。');
}
async function getRoom(env, id) {
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new ApiError(404, '房间不存在。');
  const room = await env.DB.prepare('SELECT * FROM rooms WHERE id = ?').bind(id).first();
  if (!room) throw new ApiError(404, '房间不存在。');
  return room;
}
async function authorize(env, request, room, write = false) {
  const bearer = request.headers.get('Authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
  if (!bearer) throw new ApiError(401, '需要有效的房间邀请或编辑授权。');
  const hash = await digest(bearer);
  if (!write && equal(hash, room.read_hash)) return 'viewer';
  const editor = await env.DB.prepare('SELECT expires_at FROM room_tokens WHERE room_id = ? AND token_hash = ? AND expires_at > ?').bind(room.id, hash, Date.now()).first();
  if (!editor) throw new ApiError(403, write ? '编辑授权无效或已过期，请重新输入房间口令。' : '邀请链接无效。');
  return 'editor';
}
async function issueEditor(env, id) {
  const writeToken = token();
  await env.DB.prepare('INSERT INTO room_tokens(room_id, token_hash, expires_at) VALUES (?, ?, ?)').bind(id, await digest(writeToken), Date.now() + 30 * 86400000).run();
  await env.DB.prepare('DELETE FROM room_tokens WHERE room_id = ? AND expires_at < ?').bind(id, Date.now()).run();
  return writeToken;
}
const snapshot = room => ({ id: room.id, title: room.title, revision: room.revision, ...JSON.parse(room.state) });
function photoInput(photo) {
  const image = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
  if (!photo || typeof photo.id !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(photo.id) || typeof photo.name !== 'string' || photo.name.length > 200) throw new ApiError(400, '照片信息无效。');
  if (typeof photo.src !== 'string' || photo.src.length > 4_000_000 || !image.test(photo.src) || typeof photo.thumb !== 'string' || photo.thumb.length > 500_000 || !image.test(photo.thumb)) throw new ApiError(400, '图片格式无效或过大。');
  const crop = photo.crop;
  if (!crop || !Number.isFinite(crop.x) || crop.x < 0 || crop.x > 100 || !Number.isFinite(crop.y) || crop.y < 0 || crop.y > 100 || !Number.isFinite(crop.zoom) || crop.zoom < 1 || crop.zoom > 3) throw new ApiError(400, '裁剪参数无效。');
}

// Compare-and-swap and the previous snapshot commit in one D1 transaction.
// Different-photo edits rebase automatically; stale edits to the same photo fail explicitly.
async function mutate(env, id, label, update) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const room = await getRoom(env, id), current = JSON.parse(room.state), revision = room.revision + 1;
    const next = update(current, revision, room.revision);
    if (next.photos.length > MAX_PHOTOS) throw new ApiError(409, '这棵树最多可挂 20 张照片，请先移除一些照片。');
    const operation = crypto.randomUUID();
    const result = await env.DB.batch([
      env.DB.prepare('UPDATE rooms SET state = ?, revision = ?, operation = ? WHERE id = ? AND revision = ?').bind(JSON.stringify(next), revision, operation, id, room.revision),
      env.DB.prepare('INSERT INTO room_history(id, room_id, revision, state, label, created_at) SELECT ?, ?, ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM rooms WHERE id = ? AND operation = ?)').bind(crypto.randomUUID(), id, room.revision, room.state, label, new Date().toISOString(), id, operation),
      env.DB.prepare('DELETE FROM room_history WHERE room_id = ? AND id NOT IN (SELECT id FROM room_history WHERE room_id = ? ORDER BY revision DESC LIMIT 20)').bind(id, id),
    ]);
    if (result[0].meta.changes === 1) return { ...snapshot(room), ...next, revision };
  }
  throw new ApiError(409, '房间更新较多，请稍后重试。');
}

function events(env, room, request) {
  let stopped = false, timer, release;
  const sleep = () => new Promise(resolve => { release = resolve; timer = setTimeout(resolve, 1500); });
  const stop = () => { stopped = true; clearTimeout(timer); release?.(); };
  request.signal.addEventListener('abort', stop, { once: true });
  const stream = new ReadableStream({
    async start(controller) {
      let revision = -1;
      try {
        // Short streams reconnect automatically, keeping D1 requests under per-request limits.
        for (let i = 0; i < 12 && !stopped; i++) {
          const row = await env.DB.prepare('SELECT revision FROM rooms WHERE id = ?').bind(room.id).first();
          if (stopped) break;
          if (row.revision !== revision) { revision = row.revision; controller.enqueue(encoder.encode(`data: ${JSON.stringify({ revision })}\n\n`)); }
          else controller.enqueue(encoder.encode(': heartbeat\n\n'));
          await sleep();
        }
        if (!stopped) controller.close();
      } catch { if (!stopped) controller.error(new Error('同步连接中断。')); }
      finally { stop(); request.signal.removeEventListener('abort', stop); }
    },
    cancel() { stop(); },
  });
  return new Response(stream, { headers: { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
}

export async function route(request, env) {
  const url = new URL(request.url), parts = url.pathname.split('/').filter(Boolean);
  if (url.pathname === '/health') return json({ ok: true, service: 'noel-sync', maxPhotos: MAX_PHOTOS });
  if (parts[0] !== 'v1' || parts[1] !== 'rooms') throw new ApiError(404, '接口不存在。');
  if (parts.length === 2 && request.method === 'POST') {
    await limit(env, request, 'create', 5, 3600);
    const data = await body(request, 4096); checkPassword(data.password);
    if (!palettes.includes(data.palette)) throw new ApiError(400, '配色无效。');
    const id = crypto.randomUUID(), readToken = token(), salt = token();
    const title = typeof data.title === 'string' ? data.title.trim().slice(0, 40) : '我们的圣诞树';
    await env.DB.prepare('INSERT INTO rooms(id, title, read_hash, password_salt, password_hash, state, revision, operation, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)').bind(id, title || '我们的圣诞树', await digest(readToken), salt, await passwordHash(data.password, salt), JSON.stringify({ palette: data.palette, photos: [] }), crypto.randomUUID(), new Date().toISOString()).run();
    return json({ id, readToken, writeToken: await issueEditor(env, id) }, 201);
  }
  const id = parts[2], room = await getRoom(env, id);
  if (parts[3] === 'unlock' && request.method === 'POST') {
    await authorize(env, request, room);
    await limit(env, request, 'unlock:' + id, 8, 600);
    const data = await body(request, 2048); checkPassword(data.password);
    if (!equal(await passwordHash(data.password, room.password_salt), room.password_hash)) throw new ApiError(403, '房间口令不正确。');
    return json({ writeToken: await issueEditor(env, id) });
  }
  const write = request.method !== 'GET' || parts[3] === 'history';
  const role = await authorize(env, request, room, write);
  if (request.method === 'GET' && parts.length === 3) return json(snapshot(room));
  if (request.method === 'GET' && parts[3] === 'events') return events(env, room, request);
  if (request.method === 'GET' && parts[3] === 'assets' && /^[a-f0-9-]{36}$/.test(parts[4] || '')) {
    const asset = parts[4], state = JSON.parse(room.state);
    let readable = state.photos.some(photo => photo.asset === asset);
    if (!readable && role === 'editor') { const history = await env.DB.prepare('SELECT state FROM room_history WHERE room_id = ?').bind(id).all(); readable = history.results.some(row => JSON.parse(row.state).photos.some(photo => photo.asset === asset)); }
    if (!readable) throw new ApiError(404, '照片不存在。');
    const file = await env.BUCKET.get(`${id}/${asset}.json`);
    if (!file) throw new ApiError(404, '照片文件不存在。');
    return new Response(file.body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff' } });
  }
  if (request.method === 'GET' && parts[3] === 'history') {
    const rows = await env.DB.prepare('SELECT id, revision, label, created_at FROM room_history WHERE room_id = ? ORDER BY revision DESC LIMIT 20').bind(id).all(); return json(rows.results);
  }
  await limit(env, request, 'write:' + id, 120, 60);
  if (request.method === 'PUT' && parts[3] === 'photos') {
    const data = await body(request); photoInput(data.photo);
    if (!Number.isInteger(data.expectedVersion) || data.expectedVersion < 0) throw new ApiError(400, '照片版本无效。');
    const photo = data.photo, asset = crypto.randomUUID();
    await env.BUCKET.put(`${id}/${asset}.json`, JSON.stringify({ src: photo.src, thumb: photo.thumb }), { httpMetadata: { contentType: 'application/json' } });
    return json(await mutate(env, id, '更新照片', (state, revision) => {
      const index = state.photos.findIndex(value => value.id === photo.id);
      if ((index < 0 ? 0 : state.photos[index].version) !== data.expectedVersion) throw new ApiError(409, '这张照片已被其他人修改，请刷新后重试。');
      const next = { id: photo.id, name: photo.name, crop: photo.crop, version: revision, asset };
      if (index < 0) state.photos.push(next); else state.photos[index] = next;
      return state;
    }));
  }
  if (request.method === 'DELETE' && parts[3] === 'photos') {
    const data = await body(request, 2048);
    return json(await mutate(env, id, '移除照片', state => {
      const existing = state.photos.find(value => value.id === data.id);
      if (!existing || existing.version !== data.expectedVersion) throw new ApiError(409, '这张照片已被其他人修改，请刷新后重试。');
      state.photos = state.photos.filter(value => value.id !== data.id); return state;
    }));
  }
  if (request.method === 'PUT' && parts[3] === 'palette') {
    const data = await body(request, 2048);
    if (!palettes.includes(data.palette) || !palettes.includes(data.expectedPalette)) throw new ApiError(400, '配色无效。');
    return json(await mutate(env, id, '更换配色', state => { if (state.palette !== data.expectedPalette) throw new ApiError(409, '配色已被其他人更换，请重试。'); state.palette = data.palette; return state; }));
  }
  if (request.method === 'POST' && parts[3] === 'restore') {
    const data = await body(request, 2048);
    const item = await env.DB.prepare('SELECT state FROM room_history WHERE room_id = ? AND id = ?').bind(id, data.historyId).first();
    if (!item) throw new ApiError(404, '历史版本不存在。');
    return json(await mutate(env, id, '恢复历史版本', (_, revision, previous) => {
      if (previous !== data.expectedRevision) throw new ApiError(409, '房间已有新更新，请重新选择历史版本。');
      const state = JSON.parse(item.state); state.photos = state.photos.map(photo => ({ ...photo, version: revision })); return state;
    }));
  }
  throw new ApiError(404, '接口不存在。');
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin');
    const permitted = !origin || allowedOrigins.has(origin) || origin === new URL(request.url).origin;
    if (!permitted) return json({ error: '不允许的访问来源。' }, 403);
    let response;
    if (request.method === 'OPTIONS') response = new Response(null, { status: 204 });
    else try { response = await route(request, env); } catch (error) { response = json({ error: error instanceof ApiError ? error.message : '同步服务暂时不可用，请稍后再试。' }, error instanceof ApiError ? error.status : 500); }
    const headers = new Headers(response.headers);
    if (origin) { headers.set('Access-Control-Allow-Origin', origin); headers.set('Vary', 'Origin'); }
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
    headers.set('Access-Control-Max-Age', '600');
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { status: response.status, headers });
  },
};
