import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { createServer } from 'node:net';

const edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!edge) throw new Error('Edge not found');
const output = resolve('.runtime-check');
const targetUrl = process.env.NOEL_TEST_URL || 'http://127.0.0.1:5186/';
mkdirSync(output, { recursive: true });
const debugPort = await new Promise((resolve, reject) => { const server = createServer(); server.on('error', reject); server.listen(0, '127.0.0.1', () => { const port = server.address().port; server.close(() => resolve(port)); }); });
const browser = spawn(edge, ['--headless=new', '--no-first-run', '--disable-extensions', `--remote-debugging-port=${debugPort}`, '--remote-debugging-address=127.0.0.1', `--user-data-dir=${resolve(output, `profile-${Date.now()}`)}`, 'about:blank'], { windowsHide: true, stdio: 'ignore' });
const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
let socket;
try {
  let target;
  for (let attempt = 0; attempt < 80; attempt++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json();
      target = targets.find(item => item.type === 'page');
      if (!target) target = await (await fetch(`http://127.0.0.1:${debugPort}/json/new?about:blank`, { method: 'PUT' })).json();
      if (target) break;
    } catch {}
    await sleep(250);
  }
  assert.ok(target, 'Browser debugger available');
  socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  const errors = [];
  const external = [];
  socket.onmessage = event => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const callback = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callback?.reject(new Error(message.error.message));
      else callback?.resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
    if (message.method === 'Network.requestWillBeSent') {
      const url = message.params.request.url;
      if (/^https?:/.test(url) && new URL(url).origin !== new URL(targetUrl).origin) external.push(url);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timed out: ${method}`)); }, 12000);
    pending.set(id, { resolve: value => { clearTimeout(timer); resolve(value); }, reject: error => { clearTimeout(timer); reject(error); } });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const screenshot = async name => {
    const result = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
    writeFileSync(resolve(output, name), Buffer.from(result.data, 'base64'));
  };
  await send('Runtime.enable'); await send('Page.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: targetUrl });
  let loaded = false;
  for (let i = 0; i < 80; i++) {
    loaded = await evaluate('Boolean(document.querySelector("canvas") && document.querySelector(".photos-button"))');
    if (loaded) break;
    await sleep(250);
  }
  assert.ok(loaded, 'React mounted');
  assert.equal(await evaluate('Boolean(document.querySelector(".magic-button") || document.querySelector("button[aria-label=飘雪]"))'), false, 'Snow and disperse controls removed');
  await sleep(500);
  let pixels = 0;
  for (let attempt = 0; attempt < 40; attempt++) {
    pixels = await evaluate('(() => { const c = document.querySelector("canvas"); const data = c.getContext("2d").getImageData(0,0,c.width,c.height).data; let visible=0; for(let i=3;i<data.length;i+=4) if(data[i]>30) visible++; return visible; })()');
    if (pixels > 1000 || errors.length) break;
    await sleep(250);
  }
  assert.ok(pixels > 1000, `Canvas contains visible rendered pixels; errors: ${JSON.stringify(errors)}`);
  await screenshot('desktop.png');
  if (process.argv.includes('--photos') || process.argv.includes('--orbit')) {
    const waitFor = async (expression, label) => {
      for (let attempt = 0; attempt < 100; attempt++) { if (await evaluate(expression)) return; if (errors.length) throw new Error(errors.join('; ')); await sleep(100); }
      throw new Error(`Timed out: ${label}`);
    };
    const seedUpload = async (selector, count, prefix = 'demo') => {
      await evaluate(`(async () => {
        const transfer = new DataTransfer();
        for (let i = 0; i < ${count}; i++) {
          const c = document.createElement('canvas'); c.width = 800; c.height = 600; const g = c.getContext('2d');
          const bg = ['#efd9e9', '#d9e8f5', '#dcebdc'][i % 3];
          g.fillStyle = bg; g.fillRect(0, 0, 800, 600);
          g.fillStyle = '#fff8ef'; g.beginPath(); g.ellipse(400, 310, 210, 210, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = ['#bb7294', '#739cc2', '#7fa58b'][i % 3];
          g.beginPath(); g.moveTo(400, 420); g.bezierCurveTo(130, 220, 360, 120, 400, 240); g.bezierCurveTo(440, 120, 670, 220, 400, 420); g.fill();
          g.font = '24px Georgia'; g.textAlign = 'center'; g.fillText(${JSON.stringify(prefix)} + ' · ' + (i + 1), 400, 495);
          const blob = await new Promise(resolve => c.toBlob(resolve, 'image/jpeg', 0.9));
          transfer.items.add(new File([blob], ${JSON.stringify(prefix)} + '-' + i + '.jpg', { type: 'image/jpeg' }));
        }
        const input = document.querySelector(${JSON.stringify(selector)}); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles: true }));
      })()`);
    };
    const uploadBackup = async text => {
      await evaluate(`(() => { const transfer = new DataTransfer(); transfer.items.add(new File([${JSON.stringify(text)}], 'test-backup.json', {type:'application/json'})); const input = document.querySelector('input[accept=".json,application/json"]'); input.files = transfer.files; input.dispatchEvent(new Event('change', { bubbles:true })); })()`);
    };
    await evaluate('document.querySelector(".photos-button").click()');
    await waitFor('document.querySelector(".photo-manager-toolbar .photo-primary")?.disabled === false', 'local database ready');
    await seedUpload('input[multiple]', 3);
    await waitFor('(async () => { const {readAlbum}=await import("/src/album.ts"); return document.querySelectorAll(".photo-card").length === 3 && (await readAlbum())?.photos.length === 3; })()', 'add photos and save');
    const thumb = await evaluate('document.querySelector(".photo-card-image img").src');
    await evaluate('document.querySelector(".photo-card-actions button").click()');
    await waitFor('Boolean(document.querySelector(".crop-dialog"))', 'crop editor');
    await evaluate('(() => { const input=document.querySelectorAll(".crop-sliders input")[2]; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(input,"1.8"); input.dispatchEvent(new Event("input",{bubbles:true})); })()');
    await evaluate('document.querySelector(".crop-dialog .photo-primary").click()');
    await waitFor('!document.querySelector(".crop-dialog")', 'save crop');
    assert.notEqual(await evaluate('document.querySelector(".photo-card-image img").src'), thumb, 'Crop changes the saved thumbnail');
    await evaluate('document.querySelectorAll(".photo-card-actions button")[1].click()');
    await seedUpload('input[accept="image/jpeg,image/png,image/webp,image/avif"]:not([multiple])', 1, 'replacement');
    await waitFor('(async () => { const {readAlbum}=await import("/src/album.ts"); return document.querySelector(".photo-card p")?.textContent === "replacement-0.jpg" && (await readAlbum())?.photos[0]?.name === "replacement-0.jpg"; })()', 'replace photo');
    await screenshot('photo-manager.png');
    await evaluate('document.querySelector(".dialog-close").click(); document.querySelector(".toggle-button").click()');
    await sleep(600);
    await send('Page.reload');
    await waitFor('document.querySelector(".photos-button")?.textContent.includes("3")', 'photos persist after reload');
    await sleep(700);
    await evaluate(`(() => {
      const prototype = CanvasRenderingContext2D.prototype;
      const clear = prototype.clearRect, draw = prototype.drawImage;
      window.__photoFrame = [];
      prototype.clearRect = function(...args) { if (this.canvas.classList.contains('tree-canvas')) window.__photoFrame = []; return clear.apply(this, args); };
      prototype.drawImage = function(...args) {
        if (this.canvas.classList.contains('tree-canvas') && args[0] instanceof HTMLImageElement) {
          const m = this.getTransform(), dpr = this.canvas.width / this.canvas.getBoundingClientRect().width;
          window.__photoFrame.push({source: args[0].src, x: m.e / dpr, y: m.f / dpr, opacity: this.globalAlpha, widthScale: m.a / m.d});
        }
        return draw.apply(this, args);
      };
    })()`);
    await waitFor('window.__photoFrame.some(photo => photo.opacity > .9) ', 'front photo is visible');
    await screenshot('tree-with-photos.png');
    const clickPoint = await evaluate('(() => { const photo = window.__photoFrame.find(photo => photo.opacity > .9 && photo.widthScale > .7); const r = document.querySelector("canvas").getBoundingClientRect(); return {x:r.left+photo.x, y:r.top+photo.y}; })()');
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...clickPoint, button: 'left', clickCount: 1 });
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...clickPoint, button: 'left', clickCount: 1 });
    await waitFor('Boolean(document.querySelector(".photo-viewer .photo-full"))', 'click tree photo opens original');
    await screenshot('photo-viewer.png');
    await evaluate('document.querySelector(".photo-viewer .dialog-close").click(); document.querySelector(".photos-button").click()');
    const downloads = resolve(output, `downloads-${Date.now()}`); mkdirSync(downloads, { recursive: true });
    await send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
    await evaluate('document.querySelector(".backup-buttons button").click()');
    let exported;
    for (let attempt = 0; attempt < 50; attempt++) { const name = readdirSync(downloads).find(name => name.endsWith('.json')); if (name) { exported = readFileSync(resolve(downloads, name), 'utf8'); break; } await sleep(100); }
    assert.ok(exported, 'UI exports a backup file');
    assert.equal(JSON.parse(exported).photos.length, 3);
    assert.equal(JSON.parse(exported).settings.snow, true, 'Snow is always enabled by default');
    await evaluate('document.querySelectorAll(".photo-card-actions button")[8].click()');
    await waitFor('(async () => { const {readAlbum}=await import("/src/album.ts"); return document.querySelectorAll(".photo-card").length === 2 && (await readAlbum())?.photos.length === 2; })()', 'remove photo');
    const legacyBackup = JSON.parse(exported); legacyBackup.settings.snow = false;
    await uploadBackup(JSON.stringify(legacyBackup));
    await waitFor('Boolean(document.querySelector(".restore-confirm"))', 'restore confirmation');
    await evaluate('document.querySelector(".restore-confirm .photo-primary").click()');
    await waitFor('document.querySelectorAll(".photo-card").length === 3 && !document.querySelector(".restore-confirm")', 'restore album');
    assert.equal(await evaluate('(async () => { const {readAlbum}=await import("/src/album.ts"); return (await readAlbum("before-restore")).photos.length; })()'), 2, 'Pre-restore snapshot preserves prior photos');
    assert.equal(await evaluate('(async () => { const {readAlbum}=await import("/src/album.ts"); return (await readAlbum()).settings.snow; })()'), true, 'Legacy backup cannot turn off default snow');
    await uploadBackup('{"version":999,"app":"noel","photos":[]}');
    await waitFor('Boolean(document.querySelector(".photo-error"))', 'invalid backup error');
    assert.equal(await evaluate('document.querySelectorAll(".photo-card").length'), 3, 'Invalid restore does not replace photos');
    assert.equal(await evaluate('(async () => { const {readAlbum}=await import("/src/album.ts"); return (await readAlbum()).photos.length; })()'), 3);
    await evaluate('document.querySelector(".dialog-close").click()');
    await evaluate('document.querySelector(".reset-button").click()');
    await sleep(200);
    console.log('PHOTO_CHECKS=passed: add, crop, replace, reload persistence, click enlargement, export download, delete, restore, rollback snapshot, invalid backup rejection');
    if (process.argv.includes('--orbit')) {
      await send('Emulation.setEmulatedMedia', { features: [{name: 'prefers-reduced-motion', value: 'reduce'}] });
      await evaluate('if (document.querySelector(".toggle-button").getAttribute("aria-pressed") === "true") document.querySelector(".toggle-button").click(); document.querySelector(".photos-button").click()');
      await seedUpload('input[multiple]', 17, 'orbit');
      await waitFor('document.querySelectorAll(".photo-card").length === 20', 'all twenty photos uploaded');
      await evaluate('document.querySelector(".dialog-close").click()');
      await waitFor('window.__photoFrame.length > 0', 'photo frames ready');
      const revealed = new Set();
      const views = [];
      for (let turn = 0; turn < 8; turn++) {
        await sleep(150);
        const photos = await evaluate('window.__photoFrame.filter(photo => photo.opacity > .3)');
        assert.ok(photos.length > 0 && photos.length < 14, 'Only the facing subset of photos is displayed');
        photos.forEach(photo => revealed.add(photo.source));
        views.push(photos.length);
        if ([0,2,4].includes(turn)) await screenshot(`orbit-view-${turn}.png`);
        const start = await evaluate('({x:innerWidth*.46,y:document.querySelector("canvas").getBoundingClientRect().height*.55})');
        await send('Input.dispatchMouseEvent', {type:'mousePressed',...start,button:'left',clickCount:1});
        for (let step=1;step<=8;step++) await send('Input.dispatchMouseEvent', {type:'mouseMoved',x:start.x+step*20,y:start.y,buttons:1});
        await send('Input.dispatchMouseEvent', {type:'mouseReleased',x:start.x+160,y:start.y,button:'left',clickCount:1});
        assert.equal(await evaluate('Boolean(document.querySelector(".photo-viewer"))'), false, 'Dragging does not trigger a photo click');
      }
      assert.equal(revealed.size, 20, 'A full turn reveals every photo');
      await send('Emulation.setDeviceMetricsOverride', {width:390,height:844,deviceScaleFactor:1,mobile:true});
      await send('Emulation.setTouchEmulationEnabled', {enabled:true,maxTouchPoints:1});
      await sleep(500);
      const before = await evaluate('JSON.stringify(window.__photoFrame.map(photo=>[photo.source,Math.round(photo.x)]))');
      await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[{x:170,y:330}]});
      for (let step=1;step<=6;step++) await send('Input.dispatchTouchEvent', {type:'touchMove',touchPoints:[{x:170+step*20,y:330}]});
      await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      await sleep(250);
      assert.notEqual(await evaluate('JSON.stringify(window.__photoFrame.map(photo=>[photo.source,Math.round(photo.x)]))'), before, 'Touch swipe rotates photos');
      assert.equal(await evaluate('document.documentElement.scrollTop'), 0, 'Swiping keeps the page in one screen');
      await screenshot('orbit-mobile.png');
      const tap = await evaluate('(() => { const p=window.__photoFrame.filter(p=>p.opacity>.9).sort((a,b)=>b.widthScale-a.widthScale)[0]; const r=document.querySelector("canvas").getBoundingClientRect(); return {x:r.left+p.x,y:r.top+p.y}; })()');
      await send('Input.dispatchTouchEvent', {type:'touchStart',touchPoints:[tap]});
      await send('Input.dispatchTouchEvent', {type:'touchEnd',touchPoints:[]});
      await waitFor('Boolean(document.querySelector(".photo-viewer"))', 'tap rotating photo to view it');
      await evaluate('document.querySelector(".photo-viewer .dialog-close").click()');
      await send('Emulation.setTouchEmulationEnabled', {enabled:false});
      await send('Emulation.setEmulatedMedia', {features:[]});
      await send('Emulation.setDeviceMetricsOverride', {width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await evaluate('document.querySelector(".reset-button").click()');
      console.log(JSON.stringify({orbit:'passed',totalPhotos:revealed.size,visibleCounts:views,touchSwipe:true,touchPhotoPreview:true}));
    }
  }
  await evaluate('document.querySelectorAll(".palette")[1].click()');
  await sleep(150);
  assert.equal(await evaluate('document.querySelectorAll(".palette")[1].getAttribute("aria-pressed")'), 'true');
  await screenshot('ice.png');
  await evaluate('document.querySelectorAll(".palette")[2].click()');
  await sleep(150);
  assert.equal(await evaluate('document.querySelectorAll(".palette")[2].getAttribute("aria-pressed")'), 'true');
  await screenshot('gold.png');
  for (const [index, theme] of [[3, 'sky'], [4, 'mint']]) {
    await evaluate(`document.querySelectorAll('.palette')[${index}].click()`);
    await sleep(350);
    assert.equal(await evaluate('document.querySelector(".app").dataset.theme'), theme);
    assert.equal(await evaluate(`document.querySelectorAll('.palette')[${index}].getAttribute('aria-pressed')`), 'true');
    assert.equal(await evaluate('document.querySelectorAll(".palette[aria-pressed=true]").length'), 1);
    await screenshot(`${theme}.png`);
  }
  await evaluate('document.querySelectorAll(".toggle-button").forEach(button => button.click())');
  await sleep(150);
  assert.equal(await evaluate('Array.from(document.querySelectorAll(".toggle-button")).every(button => button.getAttribute("aria-pressed") === "false")'), true);
  await evaluate('document.querySelector(".reset-button").click()');
  await sleep(150);
  assert.equal(await evaluate('document.querySelector(".palette").getAttribute("aria-pressed")'), 'true');
  assert.equal(await evaluate('Array.from(document.querySelectorAll(".toggle-button")).every(button => button.getAttribute("aria-pressed") === "true")'), true);
  const layouts = [];
  for (const [width, height, name] of [[1920, 1080, 'large'], [1366, 768, 'laptop'], [390, 844, 'mobile'], [320, 568, 'small-mobile'], [844, 390, 'landscape']]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    await sleep(400);
    const layout = await evaluate('(() => { const root = document.documentElement; const box = document.querySelector(".controls").getBoundingClientRect(); const stage = document.querySelector("canvas").getBoundingClientRect(); const buttons = Array.from(document.querySelectorAll(".controls button")).map(b => b.getBoundingClientRect()); return { noScroll: root.scrollWidth <= innerWidth && root.scrollHeight <= innerHeight, controlsVisible: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight, buttonsVisible: buttons.every(b => b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight), stageHeight: stage.height }; })()');
    assert.ok(layout.noScroll, `${name}: no page scrolling`);
    if (!layout.controlsVisible || !layout.buttonsVisible) {
      await screenshot(`layout-failure-${name}.png`);
      console.log(await evaluate('JSON.stringify({ viewport: [innerWidth,innerHeight], controls: document.querySelector(".controls").getBoundingClientRect().toJSON(), buttons: Array.from(document.querySelectorAll(".controls button")).map(button => ({ text: button.textContent, box: button.getBoundingClientRect().toJSON() })) })'));
    }
    assert.ok(layout.controlsVisible && layout.buttonsVisible, `${name}: all controls fit in viewport`);
    assert.ok(layout.stageHeight > 150, `${name}: tree has visible space`);
    layouts.push({ width, height, ...layout });
    await screenshot(`${name}.png`);
  }
  assert.deepEqual(errors, [], 'No uncaught browser errors');
  assert.deepEqual(external, [], 'No external runtime requests');
  console.log(JSON.stringify({ status: 'passed', visiblePixels: pixels, layouts, checks: ['render', 'palette', 'removed snow and disperse controls', 'rotation', 'reset', 'single screen at five sizes', 'no browser errors', 'no external requests'], screenshots: [resolve(output, 'desktop.png'), resolve(output, 'mobile.png')] }, null, 2));
} finally {
  if (socket?.readyState === 1) { socket.send(JSON.stringify({ id: 999999, method: 'Browser.close' })); await sleep(100); }
  socket?.close();
  browser.kill();
}
