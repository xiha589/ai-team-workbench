#!/usr/bin/env node
import { existsSync, mkdirSync, openSync, closeSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.AI_TEAM_PORT || 8790);
const URL = 'http://127.0.0.1:' + PORT + '/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function healthy() { try { const c = new AbortController(); const t = setTimeout(() => c.abort(), 700); const r = await fetch(URL + 'api/health', { signal: c.signal }); clearTimeout(t); if (!r.ok) return false; const j = await r.json(); return j && j.service === 'ai-team-workbench'; } catch { return false; } }
function openBrowser() { spawn('cmd.exe', ['/c', 'start', '', URL], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); }
let ok = await healthy();
if (!ok) {
  mkdirSync(path.join(ROOT, '.workbench'), { recursive: true });
  const logFile = path.join(ROOT, '.workbench', 'server.log'); const fd = openSync(logFile, 'a');
  const child = spawn(process.execPath, [path.join(ROOT, 'server.mjs')], { cwd: ROOT, detached: true, stdio: ['ignore', fd, fd], windowsHide: true, env: { ...process.env, AI_TEAM_PORT: String(PORT) } });
  closeSync(fd); child.unref();
  for (let i = 0; i < 25 && !ok; i++) { await sleep(200); ok = await healthy(); }
  if (!ok) { console.error('协作台启动失败。请查看日志：' + logFile + '，或确认端口 ' + PORT + ' 未被其他程序占用。'); process.exit(1); }
  console.log('AI 协作台已启动：' + URL);
} else { console.log('AI 协作台已在运行：' + URL); }
openBrowser();
