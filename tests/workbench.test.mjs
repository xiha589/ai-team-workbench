import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorkbench } from '../lib/workbench.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'ai-team-test-'));
for (const f of ['AGENTS.md', 'BRIEF.md', 'DECISIONS.md', 'ROSTER.md', 'HANDOFF_TEMPLATE.md']) await fs.copyFile(path.join(ROOT, f), path.join(temp, f));
const wb = createWorkbench(temp); await wb.init();
assert.equal((await wb.getState()).tasks.length, 0);
const t = await wb.createTask({ title: '测试：一条 30 秒知识视频', goal: '做一条 30 秒竖屏科普视频并通过验收。', context: '已有脚本在附件；面向零基础观众。', acceptance: '1080×1920 竖屏\n前 3 秒出现钩子\n提供字幕与封面', roles: ['gemini','gpt','antigravity'], priority: 'high', due: '2027-01-15' });
assert.equal(t.id, 'T-001'); assert.equal(t.roles.length, 3); assert.equal(t.status, 'todo'); assert.equal(t.acceptance.length, 3); assert.equal(t.priority, 'high');
for (const f of ['tasks/T-001/brief.md','tasks/T-001/prompt-gemini.md','tasks/T-001/prompt-gpt.md','tasks/T-001/prompt-antigravity.md']) assert.ok((await fs.stat(path.join(temp,f))).isFile(), f);
assert.ok(t.prompts.gemini.includes('创意总监')); assert.ok(t.prompts.gpt.includes('规划与审查')); assert.ok(t.prompts.antigravity.includes('共享工作区')); assert.ok(t.prompts.gemini.includes('前 3 秒出现钩子')); assert.ok(t.prompts.antigravity.includes('projects/T-001'));
assert.equal((await wb.check()).ok, true);

let s = await wb.setAssignmentStatus('T-001','gemini','working'); assert.equal(s.status,'in_progress'); assert.equal(s.assignments.gemini.status,'working');
let r = await wb.submitTextDelivery('T-001','gemini',{ text:'# Gemini 研究\n\n## 推荐方向\nA 方向。', filename:'research.md' }); assert.equal(r.delivery.kind,'text'); assert.equal(r.task.status,'in_progress'); assert.equal(r.task.assignments.gemini.status,'submitted'); assert.ok(r.delivery.href.startsWith('/artifacts/T-001/gemini/'));
const savedText = await fs.readFile(path.join(temp,'artifacts','T-001','gemini',r.delivery.filename),'utf8'); assert.ok(savedText.includes('推荐方向'));
r = await wb.submitFileDelivery('T-001','gpt',{ filename:'copy.md', mime:'text/markdown', base64:Buffer.from('# GPT 文案\n\n终稿。','utf8').toString('base64') }); assert.equal(r.task.status,'in_progress');
r = await wb.submitFileDelivery('T-001','antigravity',{ filename:'test-report.txt', mime:'text/plain', base64:Buffer.from('tests: 12 passed','utf8').toString('base64') }); assert.equal(r.task.status,'review'); assert.equal(r.task.assignments.antigravity.status,'submitted');
await assert.rejects(() => wb.reviewTask('T-001','changes',''), /修改意见/);
let q = await wb.reviewTask('T-001','changes','缺少字幕文件和三秒钩子的实际截图，请补充。'); assert.equal(q.status,'in_progress'); assert.equal(q.assignments.gemini.status,'changes'); assert.ok(q.prompts.gpt.includes('本轮返工意见')); assert.ok(q.prompts.gpt.includes('缺少字幕文件')); let dec = await fs.readFile(path.join(temp,'DECISIONS.md'),'utf8'); assert.ok(dec.includes('退回返工'));
r = await wb.submitTextDelivery('T-001','gemini',{text:'修订版研究',filename:'research-v2.md'}); assert.equal(r.task.status,'in_progress');
r = await wb.submitTextDelivery('T-001','gpt',{text:'补充字幕与封面文案',filename:'copy-v2.md'}); assert.equal(r.task.status,'in_progress');
r = await wb.submitTextDelivery('T-001','antigravity',{text:'补充截图与测试证据。',filename:'handoff.md',label:'最终工程交付'}); assert.equal(r.task.status,'review');
q = await wb.reviewTask('T-001','accept','交付完整，可进入发布环节。'); assert.equal(q.status,'done'); assert.equal(q.reviews.length,2); dec = await fs.readFile(path.join(temp,'DECISIONS.md'),'utf8'); assert.ok(dec.includes('验收通过：交付完整')); assert.equal((await wb.check()).ok,true);
const md = await fs.readFile(path.join(temp,'TASKS.md'),'utf8'); assert.ok(md.includes('已完成')); assert.ok(md.includes('T-001'));

const t2 = await wb.createTask({ title:'只让 Gemini 做调研', goal:'列出 5 个可验证的资料来源。', roles:['gemini'], acceptance:['至少 5 个来源','每个来源附链接'], due:'not-a-date' });
assert.equal(t2.id,'T-002'); assert.deepEqual(t2.roles,['gemini']); assert.equal(t2.due,''); await assert.rejects(() => fs.stat(path.join(temp,'tasks/T-002/prompt-gpt.md')));
assert.equal((await wb.getState()).tasks.length,2);
let serial = await wb.submitTextDelivery('T-002','gemini',{text:'来源 1–5，附链接。',filename:'sources.md'}); assert.equal(serial.task.status,'review'); serial = await wb.reviewTask('T-002','accept',''); assert.equal(serial.status,'done');
console.log('workbench unit test OK ·', temp);
await fs.rm(temp,{recursive:true,force:true});
