import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
let chromium; try { ({ chromium } = await import('playwright-core')); } catch { console.error('缺少可选 UI 测试依赖。请先执行：npm install && npx playwright install chromium'); process.exit(2); }
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-team-ui-'));
for (const f of ['AGENTS.md','BRIEF.md','DECISIONS.md','ROSTER.md','HANDOFF_TEMPLATE.md']) await fs.copyFile(path.join(ROOT,f),path.join(temp,f));
const port = await new Promise((resolve,reject)=>{const s=net.createServer();s.on('error',reject);s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p));});});
const child = spawn(process.execPath,[path.join(ROOT,'server.mjs'),'--port',String(port)],{cwd:ROOT,env:{...process.env,AI_TEAM_ROOT:temp},stdio:['ignore','pipe','pipe'],windowsHide:true});
let logs=''; child.stdout.on('data',d=>logs+=d); child.stderr.on('data',d=>logs+=d);
const base='http://127.0.0.1:'+port; const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let browser;
try {
  for(let i=0;i<40;i++){try{if((await fetch(base+'/api/health')).ok)break;}catch{} await sleep(150);}
  await fs.mkdir(path.join(ROOT,'tests','screenshots'),{recursive:true}); const SHOT=path.join(ROOT,'tests','screenshots');
  const launchOptions={headless:true,args:['--hide-scrollbars','--force-color-profile=srgb']}; if(process.env.CHROME_PATH) launchOptions.executablePath=process.env.CHROME_PATH; else launchOptions.channel='chrome'; try { browser=await chromium.launch(launchOptions); } catch { delete launchOptions.channel; browser=await chromium.launch(launchOptions); }
  const ctx=await browser.newContext({viewport:{width:1320,height:900},locale:'zh-CN',permissions:['clipboard-read','clipboard-write']}); const page=await ctx.newPage(); const errs=[]; page.on('pageerror',e=>errs.push(e.message)); page.on('console',m=>{if(m.type()==='error')errs.push('console:'+m.text());});
  await page.goto(base,{waitUntil:'networkidle'}); await page.evaluate(()=>document.fonts.ready); await page.waitForSelector('.empty-board'); assert.ok((await page.locator('h1').innerText()).includes('组成一个团队'));
  await page.screenshot({path:path.join(SHOT,'01-empty.png')});
  await page.click('#newTaskBtn'); await page.waitForSelector('#newTaskForm');
  await page.fill('#ntTitle','做一条 30 秒科普短视频'); await page.fill('#ntGoal','围绕“为什么半夜更容易饿”做一条 30 秒竖屏科普视频，给出 3 个有依据的解释和 2 个可执行建议。');
  await page.fill('#ntContext','面向抖音年轻用户；不用真人出镜；已有 1 张示意图。事实需附来源，避免夸大。'); await page.fill('#ntAccept','1080×1920 竖屏，25–40 秒\n前 3 秒出现明确钩子\n引用至少 2 条可靠来源\n输出可拍摄脚本、标题和封面文案'); await page.selectOption('#ntPriority','high'); await page.fill('#ntDue','2027-01-10'); await sleep(400);
  await page.screenshot({path:path.join(SHOT,'02-new-task.png')});
  await page.click('#createTaskSubmit'); await page.waitForSelector('.modal.detail .prompt-box');
  let prompt=await page.locator('#promptBox').innerText(); assert.ok(prompt.includes('创意总监')); assert.ok(prompt.includes('为什么半夜更容易饿')); assert.ok(prompt.includes('前 3 秒出现明确钩子'));
  await page.click('[data-action="copy-prompt"]'); await sleep(300); const clip=await page.evaluate(()=>navigator.clipboard.readText()); assert.ok(clip.includes('交接提示词 · T-001 · Gemini')); await page.waitForFunction(()=>document.querySelector('#promptBox')?.innerText.includes('创意总监'));
  await page.click('.role-tab[data-role="gpt"]'); await sleep(100); assert.ok((await page.locator('#promptBox').innerText()).includes('规划与审查'));
  await sleep(400); await page.screenshot({path:path.join(SHOT,'03-prompt.png')});
  await page.click('.dtab[data-tab="inbox"]'); await page.waitForSelector('#deliveryText');
  await page.selectOption('#deliveryRole','gemini'); await page.fill('#deliveryName','research.md'); await page.fill('#deliveryText','# 为什么半夜更容易饿\n\n1. 昼夜节律与食欲激素变化\n2. 睡眠不足影响饱腹感信号\n3. 晚间注意力与环境提示\n\n建议：晚餐增加蛋白质与膳食纤维；23 点后关闭外卖 App 通知。');
  await page.click('[data-action="submit-text"]'); await page.waitForFunction(()=>document.querySelectorAll('.delivery-card').length===1);
  await page.selectOption('#deliveryRole','gpt'); await page.setInputFiles('#deliveryFile',{name:'copy.md',mimeType:'text/markdown',buffer:Buffer.from('# 脚本文案\n\n开头钩子：明明刚吃完饭，为什么一到半夜又饿了？\n\n结尾：今晚先试试把外卖通知关掉。','utf8')}); await page.waitForFunction(()=>document.querySelectorAll('.delivery-card').length===2);
  await page.selectOption('#deliveryRole','antigravity'); await page.setInputFiles('#deliveryFile',{name:'test-report.txt',mimeType:'text/plain',buffer:Buffer.from('验收自查：竖屏画面 1080×1920；时长 30 秒；来源 2 条；标题与封面完整。','utf8')}); await page.waitForFunction(()=>document.querySelectorAll('.delivery-card').length===3);
  const state1=await page.evaluate(()=>fetch('/api/state').then(r=>r.json())); assert.equal(state1.tasks[0].status,'review');
  await sleep(400); await page.screenshot({path:path.join(SHOT,'04-inbox.png')});
  await page.click('.dtab[data-tab="review"]'); await page.waitForSelector('#reviewNote'); await page.fill('#reviewNote','三份交付齐全，来源明确，可进入拍摄阶段。'); await page.click('[data-action="review"][data-decision="accept"]'); await page.waitForSelector('.review-banner.done-banner'); await sleep(250); await sleep(350); await page.screenshot({path:path.join(SHOT,'05-done.png')});
  const state2=await page.evaluate(()=>fetch('/api/state').then(r=>r.json())); assert.equal(state2.tasks[0].status,'done'); assert.equal(state2.tasks[0].reviews.length,1);
  await page.click('.close-btn'); await page.waitForSelector('.task-card'); await sleep(350); await page.screenshot({path:path.join(SHOT,'06-board.png')});
  // filter and guide modal
  await page.click('[data-action="nav-filter"][data-status="done"]'); await sleep(120); assert.equal(await page.locator('.task-card').count(),1); assert.equal(await page.locator('.column').count(),1); await page.click('[data-action="nav-filter"][data-status="all"]');
  await page.click('#guideBtn'); await page.waitForSelector('.guide-steps'); await sleep(350); await page.screenshot({path:path.join(SHOT,'07-guide.png')}); await page.keyboard.press('Escape');
  // returning a task for changes through UI
  await page.evaluate(()=>fetch('/api/tasks',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'退回返工测试',goal:'验证返工意见自动进入提示词',roles:['gemini'],acceptance:'写明 3 条结论'})}));
  await page.reload({waitUntil:'networkidle'}); await page.click('.task-card[data-id="T-002"]'); await page.click('.dtab[data-tab="inbox"]'); await page.selectOption('#deliveryRole','gemini'); await page.fill('#deliveryText','只有一条结论。'); await page.click('[data-action="submit-text"]'); await page.waitForFunction(()=>document.querySelectorAll('.delivery-card').length===1);
  await page.click('.dtab[data-tab="review"]'); await page.click('[data-action="review"][data-decision="changes"]'); await sleep(200); assert.equal(await page.locator('#reviewNote').evaluate(el=>el===document.activeElement),true);
  await page.fill('#reviewNote','目前只有 1 条结论，请补足 3 条并各带一条来源。'); await page.click('[data-action="review"][data-decision="changes"]'); await page.waitForSelector('.tl-item.changes'); await page.click('.dtab[data-tab="prompt"]'); const p2=await page.locator('#promptBox').innerText(); assert.ok(p2.includes('本轮返工意见')); assert.ok(p2.includes('请补足 3 条')); await page.click('.close-btn');
  // mobile layout check
  await page.setViewportSize({width:390,height:844}); await sleep(250); const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth); assert.ok(overflow<=1,'mobile overflow '+overflow); await page.screenshot({path:path.join(SHOT,'08-mobile.png')});
  assert.equal(errs.length,0,'browser errors: '+errs.join('\n'));
  console.log('UI e2e OK · screenshots='+SHOT); await ctx.close();
} catch(e){ console.error('UI test failed:',e); console.error('--- server logs ---\n'+logs.slice(-2000)); process.exitCode=1; }
finally { if(browser) await browser.close(); child.kill(); await new Promise(res=>{child.once('exit',res);setTimeout(res,1500);}); await fs.rm(temp,{recursive:true,force:true}); }
