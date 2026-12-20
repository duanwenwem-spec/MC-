import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import worker from './worker.mjs';
const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./drizzle/0000_rooms.sql', import.meta.url), 'utf8'));
function statement(query, values = []) {
  return { bind(...args) { return statement(query, args); }, async first() { return sql.prepare(query).get(...values) ?? null; }, async all() { return { results: sql.prepare(query).all(...values) }; }, async run() { const r = sql.prepare(query).run(...values); return { meta: { changes: Number(r.changes) } }; } };
}
const objects = new Map();
const env = { DB: { prepare: statement, async batch(items) { sql.exec('BEGIN'); try { const out = []; for (const item of items) out.push(await item.run()); sql.exec('COMMIT'); return out; } catch(e) { sql.exec('ROLLBACK'); throw e; } } }, BUCKET: { async put(k,v) { objects.set(k,v); }, async get(k) { return objects.has(k) ? { body: objects.get(k) } : null; } } };
async function call(path, method = 'GET', data, token) {
  const response = await worker.fetch(new Request('https://test.example' + path, { method, headers: { Origin: 'https://duanwenwem-spec.github.io', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, ...(data ? { body: JSON.stringify(data) } : {}) }), env);
  return { status: response.status, data: await response.json() };
}
const room = (await call('/v1/rooms', 'POST', { password: 'test-password-123', palette: 'rose' })).data;
const path = '/v1/rooms/' + room.id;
assert.equal((await call(path)).status,401);
assert.equal((await call(path,'GET',undefined,room.readToken)).status,200);
assert.equal((await call(path+'/unlock','POST',{password:'wrong-password'},room.readToken)).status,403);
const editor = (await call(path+'/unlock','POST',{password:'test-password-123'},room.readToken)).data.writeToken;
assert.ok(editor);
assert.equal((await call(path+'/palette','PUT',{palette:'sky',expectedPalette:'rose'},room.readToken)).status,403);
const image = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==';
const photo = id => ({id, name:id+'.png',src:image,thumb:image,crop:{x:50,y:50,zoom:1}});
let state;
for(let i=0;i<20;i++){ const r=await call(path+'/photos','PUT',{photo:photo('p'+i),expectedVersion:0},i%2?editor:room.writeToken); assert.equal(r.status,200,JSON.stringify(r)); state=r.data; }
assert.equal(state.photos.length,20);
assert.equal((await call(path+'/photos','PUT',{photo:photo('overflow'),expectedVersion:0},editor)).status,409);
const first=state.photos[0];
assert.equal((await call(path+'/assets/'+first.asset,'GET',undefined,room.readToken)).data.src,image);
assert.equal((await call(path+'/assets/'+first.asset)).status,401);
assert.equal((await call(path+'/photos','PUT',{photo:photo('p0'),expectedVersion:first.version},editor)).status,200);
assert.equal((await call(path+'/photos','PUT',{photo:photo('p0'),expectedVersion:first.version},room.writeToken)).status,409);
assert.equal((await call(path+'/photos','PUT',{photo:photo('p1'),expectedVersion:state.photos[1].version},room.writeToken)).status,200);
assert.equal((await call(path+'/history','GET',undefined,room.readToken)).status,403);
const history=(await call(path+'/history','GET',undefined,editor)).data;
assert.equal(history.length,20);
state=(await call(path,'GET',undefined,room.readToken)).data;
assert.equal((await call(path+'/restore','POST',{historyId:history[0].id,expectedRevision:state.revision-1},editor)).status,409);
assert.equal((await call(path+'/restore','POST',{historyId:history[0].id,expectedRevision:state.revision},editor)).status,200);
const stream=await worker.fetch(new Request('https://test.example'+path+'/events',{headers:{Authorization:'Bearer '+room.readToken}}),env);
const reader=stream.body.getReader();assert.match(new TextDecoder().decode((await reader.read()).value),/revision/);await reader.cancel();
console.log('PASS: permissions, two editors, 20-photo cap, assets, stale-photo conflicts, history and SSE');
