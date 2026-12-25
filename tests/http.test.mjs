import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-team-http-'));
for (const f of ['AGENTS.md','BRIEF.md','DECISIONS.md','ROSTER.md','HANDOFF_TEMPLATE.md']) await fs.copyFile(path.join(ROOT,f),path.join(temp,f));
const port = await new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const child = spawn(process.execPath,[path.join(ROOT,'server.mjs'),'--port',String(port)],{cwd:ROOT,env:{...process.env,AI_TEAM_ROOT:temp},stdio:['ignore','pipe','pipe'],windowsHide:true});
let logs=''; child.stdout.on('data',d=>logs+=d); child.stderr.on('data',d=>logs+=d);
const base='http://127.0.0.1:'+port;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function waitUp(){for(let i=0;i<40;i++){try{const r=await fetch(base+'/api/health');if(r.ok)return;}catch{}await sleep(150);}throw new Error('server did not start '+logs);}
async function j(url,opt){const r=await fetch(base+url,opt);const b=await r.json();return {status:r.status,body:b};}
try{
  await waitUp();
  let r=await j('/api/health'); assert.equal(r.body.service,'ai-team-workbench');
  r=await j('/api/state'); assert.equal(r.body.tasks.length,0); assert.equal(r.body.roleOrder.length,3);
  let home=await fetch(base+'/'); assert.equal(home.status,200); let html=await home.text(); assert.ok(html.includes('AI 协作台')); assert.equal((await fetch(base+'/styles.css')).status,200); assert.equal((await fetch(base+'/app.js')).status,200);
  r=await j('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'HTTP 端到端任务',goal:'验证看板 API 全流程',acceptance:'有交付物\n可验收',roles:['gemini','gpt','antigravity'],priority:'high'})}); assert.equal(r.status,201); const id=r.body.task.id; assert.equal(id,'T-001');
  r=await j('/api/tasks/'+id+'/assignment',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'gemini',status:'working'})}); assert.equal(r.status,200); assert.equal(r.body.task.status,'in_progress');
  r=await j('/api/tasks/'+id+'/delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'gemini',text:'# 研究\n\n交付内容。',filename:'research.md'})}); assert.equal(r.status,201); assert.equal(r.body.task.status,'in_progress'); const href=r.body.delivery.href;
  let file=await fetch(base+href); assert.equal(file.status,200); assert.ok((await file.text()).includes('交付内容'));
  let b64=Buffer.from('tests: 3 passed','utf8').toString('base64'); r=await j('/api/tasks/'+id+'/delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'gpt',base64:b64,filename:'review.md',mime:'text/markdown'})}); assert.equal(r.body.task.status,'in_progress');
  b64=Buffer.from('PNGDATA','utf8').toString('base64'); r=await j('/api/tasks/'+id+'/delivery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:'antigravity',base64:b64,filename:'result.txt',mime:'text/plain'})}); assert.equal(r.body.task.status,'review');
  r=await j('/api/tasks/'+id+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:'changes',note:''})}); assert.equal(r.status,400);
  r=await j('/api/tasks/'+id+'/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({decision:'accept',note:'验收通过'})}); assert.equal(r.status,200); assert.equal(r.body.task.status,'done');
  r=await j('/api/state'); assert.equal(r.body.tasks[0].status,'done'); assert.ok(r.body.tasks[0].prompts.antigravity.includes('验收标准'));
  let bad=await fetch(base+'/artifacts/..%2F..%2FBRIEF.md'); assert.ok([403,404].includes(bad.status));
  console.log('http API test OK ·',base);
} finally { child.kill(); await new Promise(res=>{child.once('exit',res);setTimeout(res,1500);}); await fs.rm(temp,{recursive:true,force:true}); }
