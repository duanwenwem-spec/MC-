import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
const out = resolve('.runtime-check'); mkdirSync(out, {recursive:true});
const url = process.env.NOEL_TEST_URL || 'http://127.0.0.1:5186/';
const sleep = ms => new Promise(r => setTimeout(r,ms));
const browsers=[];
async function open(name) {
  const port=await new Promise(r=>{const server=createServer();server.listen(0,'127.0.0.1',()=>{const p=server.address().port;server.close(()=>r(p));});});
  const process=spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',['--headless=new','--no-first-run','--disable-extensions',`--remote-debugging-port=${port}`,`--user-data-dir=${resolve(out,`shared-${name}-${Date.now()}`)}`,'about:blank'],{windowsHide:true,stdio:'ignore'});
  let target;for(let i=0;i<100;i++){try{target=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p=>p.type==='page');if(target)break;}catch{}await sleep(200);}
  const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>socket.onopen=r);let seq=0;const pending=new Map(),errors=[];
  socket.onmessage=e=>{const m=JSON.parse(e.data);if(m.id){const p=pending.get(m.id);pending.delete(m.id);if(m.error)p?.reject(Error(m.error.message));else p?.resolve(m.result);}if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.text);};
  function send(method,params={}){return new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' timeout'));},45000);pending.set(id,{resolve:r=>{clearTimeout(timer);resolve(r);},reject});socket.send(JSON.stringify({id,method,params}));});}
  async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;}
  async function wait(expression,label){for(let i=0;i<180;i++){if(await evaluate(expression))return;await sleep(250);}throw Error(label+' timeout: '+await evaluate('document.body.innerText'));}
  async function screenshot(name){const r=await send('Page.captureScreenshot',{format:'png'});writeFileSync(resolve(out,name),Buffer.from(r.data,'base64'));}
  const page={process,socket,send,evaluate,wait,screenshot,errors};browsers.push(page);
  await send('Runtime.enable');await send('Page.enable');await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url});await wait('!!document.querySelector(".room-button")','app');return page;
}
const change = (selector,value) => `(()=>{const e=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`;
try {
  const a=await open('a');
  await a.evaluate('document.querySelector(".room-button").click()');
  await a.evaluate(change('.room-dialog input[autocomplete="new-password"]','christmas-test-2026'));
  await a.evaluate('document.querySelector(".room-dialog form").requestSubmit()');
  await a.wait('document.querySelector(".room-status")?.textContent.includes("已同步")','create room with database');
  const invite=await a.evaluate('location.href');assert.match(invite,/#room=.*key=/);
  await a.evaluate('document.querySelector(".room-dialog .dialog-close").click();document.querySelector(".photos-button").click()');
  await a.evaluate(`(()=>{const c=document.createElement('canvas');c.width=c.height=80;const g=c.getContext('2d');g.fillStyle='#e6a5cf';g.fillRect(0,0,80,80);return new Promise(r=>c.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'shared-test.png',{type:'image/png'}));const input=document.querySelector('input[multiple]');input.files=d.files;input.dispatchEvent(new Event('change',{bubbles:true}));r();},'image/png'));})()`);
  await a.wait('document.querySelectorAll(".photo-card").length===1','photo upload');
  const b=await open('b');await b.send('Page.navigate',{url:invite});
  await b.wait('document.querySelector(".shared-badge")?.textContent.includes("已同步")','viewer synchronization');
  await b.evaluate('document.querySelector(".photos-button").click()');await b.wait('document.querySelectorAll(".photo-card").length===1','viewer sees uploaded photo');
  assert.equal(await b.evaluate('document.querySelector(".photo-manager-toolbar button").disabled'),true);
  await b.evaluate('document.querySelector(".room-access").click()');await b.evaluate(change('.room-dialog input[type=password]','christmas-test-2026'));await b.evaluate('document.querySelector(".room-dialog form").requestSubmit()');
  await b.wait('document.querySelector(".room-status")?.textContent.includes("可共同编辑") && document.querySelectorAll(".photo-card").length===1','second editor');
  await b.evaluate('document.querySelector(".room-dialog .dialog-close").click();document.querySelector(".photo-card-actions button:last-child").click()');
  await a.wait('document.querySelectorAll(".photo-card").length===0','remote delete reaches first editor');
  await a.evaluate('document.querySelector(".room-access").click()');await a.wait('!!document.querySelector(".room-history > button")','room panel');await a.evaluate('document.querySelector(".room-history > button").click()');
  await a.wait('document.querySelectorAll(".history-row").length>=2','history exists');
  await a.evaluate('document.querySelector(".history-row").click()');await a.wait('!!document.querySelector(".room-history .restore-confirm button")','restore confirmation');await a.evaluate('document.querySelector(".room-history .restore-confirm button").click()');
  await b.wait('document.querySelectorAll(".photo-card").length===1','restored photo reaches other editor');
  await b.send('Page.reload');await b.wait('document.querySelector(".shared-badge")?.textContent.includes("已同步")','reload room');
  await b.evaluate('document.querySelector(".photos-button").click()');await b.wait('document.querySelectorAll(".photo-card").length===1','cloud persistence');
  await b.evaluate('document.querySelector(".photo-dialog .dialog-close").click();document.querySelectorAll(".palette")[4].click()');
  await a.wait('document.querySelector(".app").dataset.theme==="mint"','palette synchronized');
  await a.screenshot('shared-room-desktop.png');
  await a.evaluate('document.querySelector(".room-leave").click()');
  await a.wait('!document.querySelector(".shared-badge") && document.querySelector(".app").dataset.theme==="rose"','personal tree intact');
  assert.deepEqual(a.errors,[]);assert.deepEqual(b.errors,[]);
  console.log('PASS: real cloud create/upload, isolated viewer, second editor, realtime delete, history restore, reload persistence, palette sync, personal album isolation');
} finally { for(const b of browsers){try{await b.send('Browser.close');}catch{}b.socket.close();b.process.kill();} }
