#!/usr/bin/env node
import fs from 'node:fs/promises';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createWorkbench, localDateTime } from './lib/workbench.mjs';
import { ROLES, ROLE_ORDER, STATUSES, ASSIGNMENT_STATUSES, PRIORITIES } from './lib/roles.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const wb = createWorkbench(ROOT);
function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const key = a.slice(2); const next = argv[i + 1]; if (next !== undefined && !next.startsWith('--')) { out.flags[key] = next; i++; } else out.flags[key] = true; }
    else out._.push(a);
  }
  return out;
}
function readClipboard() {
  if (process.platform !== 'win32') throw new Error('剪贴板收件目前支持 Windows；其他系统请用 --file 或直接粘贴到协作台');
  const tmp = path.join(os.tmpdir(), 'ai-team-clip-' + process.pid + '-' + Date.now() + '.txt');
  const script = "$t=Get-Clipboard -Raw; if($null -eq $t){$t=''}; [IO.File]::WriteAllText('" + tmp.replace(/'/g, "''") + "',$t,[Text.UTF8Encoding]::new($false))";
  const r = spawnSync('powershell.exe', ['-NoProfile', '-STA', '-Command', script], { encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error('读取剪贴板失败：' + (r.stderr || '').slice(0, 300));
  const text = readFileSync(tmp, 'utf8'); try { unlinkSync(tmp); } catch {}
  return text;
}
function openUrl(url) { spawn('cmd.exe', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); }
function usage() {
  console.log([
    'AI 协作台 CLI',
    '',
    '常用命令：',
    '  node cli.mjs new "任务标题" --goal "目标" --acceptance "标准1\\n标准2" [--context "背景"] [--roles gemini,gpt,antigravity] [--priority high] [--due 2027-01-01]',
    '  node cli.mjs list',
    '  node cli.mjs prompt T-001 gemini',
    '  node cli.mjs intake T-001 gemini --clipboard [--name reply.md]',
    '  node cli.mjs intake T-001 antigravity --file "artifacts/T-001/antigravity/handoff.md"',
    '  node cli.mjs review T-001 accept --note "验收通过，准备发布"',
    '  node cli.mjs review T-001 changes --note "缺少测试证据，请补充"',
    '  node cli.mjs status T-001 in_progress',
    '  node cli.mjs open gemini|gpt|antigravity|folder|dashboard',
    '  node cli.mjs check',
    '',
    '角色：gemini / gpt / antigravity ｜ 任务状态：todo / in_progress / review / done'
  ].join('\n'));
}
const args = process.argv.slice(2); const cmd = args.shift() || 'help'; const p = parseArgs(args);
try {
  await wb.init();
  if (cmd === 'help' || cmd === '--help' || cmd === '-h') { usage(); }
  else if (cmd === 'new') {
    const title = p._[0] || p.flags.title; const acceptanceRaw = p.flags.acceptance || p.flags.accept || ''; const acceptance = String(acceptanceRaw).replace(/\\n/g, '\n').split(/\r?\n/);
    const t = await wb.createTask({ title, goal: p.flags.goal || '', context: p.flags.context || '', acceptance, roles: p.flags.roles || ROLE_ORDER.join(','), priority: p.flags.priority || 'normal', due: p.flags.due || '' });
    console.log('已创建 ' + t.id + ' · ' + t.title); console.log('简报：tasks/' + t.id + '/brief.md');
    for (const r of t.roles) console.log(ROLES[r].name + ' 交接提示词：tasks/' + t.id + '/prompt-' + r + '.md');
  }
  else if (cmd === 'list') {
    const state = await wb.getState(); if (!state.tasks.length) { console.log('任务板为空。用 node cli.mjs new 或打开 http://127.0.0.1:8790 创建任务。'); }
    for (const t of state.tasks) { const roles = t.roles.map(r => ROLES[r].name + '(' + ASSIGNMENT_STATUSES[t.assignments[r].status].label + ')').join(' · '); console.log(t.id + ' [' + t.statusLabel + '] ' + t.title + ' | ' + roles); }
  }
  else if (cmd === 'prompt') {
    const id = p._[0], role = p._[1]; const t = (await wb.getState()).tasks.find(x => x.id === id); if (!t) throw new Error('找不到任务 ' + id); if (!ROLES[role]) throw new Error('角色应为 gemini / gpt / antigravity'); if (!t.prompts[role]) throw new Error('该角色未分配给此任务'); console.log(t.prompts[role]);
  }
  else if (cmd === 'intake') {
    const id = p._[0], role = p._[1]; if (!id || !ROLES[role]) throw new Error('用法：node cli.mjs intake T-001 gemini --clipboard 或 --file 路径');
    if (p.flags.clipboard) { const text = readClipboard(); if (!text.trim()) throw new Error('剪贴板没有文本'); const res = await wb.submitTextDelivery(id, role, { text, filename: p.flags.name || 'clipboard-reply.md', label: p.flags.name || '剪贴板交件', source: 'cli-clipboard' }); console.log('已收件：' + res.delivery.filename + '（' + res.task.statusLabel + '）'); }
    else if (p.flags.file) { const f = path.resolve(String(p.flags.file)); const buf = await fs.readFile(f); const name = p.flags.name || path.basename(f); const ext = path.extname(name).toLowerCase(); const textExt = ['.md','.txt','.json','.csv','.js','.mjs','.ts','.py','.html','.css','.yml','.yaml','.xml','.log']; if (textExt.includes(ext)) { const res = await wb.submitTextDelivery(id, role, { text: buf.toString('utf8'), filename: name, label: name, source: 'cli-file' }); console.log('已收件：' + res.delivery.filename + '（' + res.task.statusLabel + '）'); } else { const mime = ext === '.png' ? 'image/png' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.pdf' ? 'application/pdf' : 'application/octet-stream'; const res = await wb.submitFileDelivery(id, role, { filename: name, base64: buf.toString('base64'), mime, label: name, source: 'cli-file' }); console.log('已收件：' + res.delivery.filename + '（' + res.task.statusLabel + '）'); } }
    else throw new Error('请加 --clipboard 或 --file 路径');
  }
  else if (cmd === 'review') {
    const id = p._[0], decision = p._[1]; const t = await wb.reviewTask(id, decision, p.flags.note || ''); console.log('任务 ' + t.id + ' 已标记为：' + t.statusLabel + (decision === 'changes' ? '；返工意见已写入下一轮交接提示词。' : '；验收记录已写入 DECISIONS.md。'));
  }
  else if (cmd === 'status') {
    const id = p._[0], status = p._[1]; const t = await wb.setTaskStatus(id, status); console.log(t.id + ' → ' + t.statusLabel);
  }
  else if (cmd === 'open') {
    const target = p._[0] || 'dashboard'; const urls = { dashboard: 'http://127.0.0.1:8790/', gemini: ROLES.gemini.url, gpt: ROLES.gpt.url, antigravity: ROLES.antigravity.url };
    if (target === 'folder') { spawn('explorer.exe', [ROOT], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); console.log('已打开共享工作区：' + ROOT); }
    else if (urls[target]) { openUrl(urls[target]); console.log('已打开：' + urls[target]); }
    else throw new Error('target 可为 gemini / gpt / antigravity / folder / dashboard');
  }
  else if (cmd === 'check') {
    const r = await wb.check(); console.log(r.ok ? '工作区检查通过，共 ' + r.tasks + ' 个任务。' : '发现问题：\\n- ' + r.issues.join('\\n- ')); if (!r.ok) process.exitCode = 1;
  }
  else { console.error('未知命令：' + cmd); usage(); process.exitCode = 1; }
} catch (e) { console.error('错误：' + (e && e.message ? e.message : e)); process.exitCode = 1; }
