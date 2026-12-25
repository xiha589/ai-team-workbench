#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createWorkbench, localDateTime } from './lib/workbench.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const MAX_BODY = 32 * 1024 * 1024;
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.zip': 'application/zip' };

function sendJson(res, status, data) { const body = JSON.stringify(data); res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(body) }); res.end(body); }
function sendErr(res, status, message) { sendJson(res, status, { ok: false, error: message }); }
async function readJson(req) {
  const chunks = []; let size = 0;
  for await (const c of req) { size += c.length; if (size > MAX_BODY) throw Object.assign(new Error('请求内容过大'), { status: 413 }); chunks.push(c); }
  const raw = Buffer.concat(chunks).toString('utf8'); if (!raw.trim()) return {};
  try { return JSON.parse(raw); } catch { throw Object.assign(new Error('请求不是有效 JSON'), { status: 400 }); }
}
function openFolder(folder) { if (!existsSync(folder)) return false; spawn('explorer.exe', [folder], { detached: true, stdio: 'ignore', windowsHide: false }).unref(); return true; }
async function serveFile(res, file, download = false) {
  let stat; try { stat = await fs.stat(file); } catch { return false; } if (!stat.isFile()) return false;
  const ext = path.extname(file).toLowerCase(); const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': stat.size, 'Cache-Control': 'no-store' };
  if (download) headers['Content-Disposition'] = 'attachment; filename="download' + ext + '"';
  res.writeHead(200, headers); res.end(await fs.readFile(file)); return true;
}

export function createWorkbenchServer(rootDir = ROOT) {
  const wb = createWorkbench(rootDir); let ready = wb.init();
  const server = http.createServer(async (req, res) => {
    try {
      await ready; const u = new URL(req.url, 'http://127.0.0.1'); const pathname = decodeURIComponent(u.pathname);
      if (pathname === '/api/health' && req.method === 'GET') return sendJson(res, 200, { ok: true, service: 'ai-team-workbench', time: new Date().toISOString(), root: wb.root });
      if (pathname === '/api/state' && req.method === 'GET') return sendJson(res, 200, await wb.getState());
      if (pathname === '/api/tasks' && req.method === 'POST') { const body = await readJson(req); const task = await wb.createTask(body); return sendJson(res, 201, { ok: true, task }); }
      let m = pathname.match(/^\/api\/tasks\/([^/]+)\/status$/); if (m && req.method === 'POST') { const body = await readJson(req); return sendJson(res, 200, { ok: true, task: await wb.setTaskStatus(m[1], body.status) }); }
      m = pathname.match(/^\/api\/tasks\/([^/]+)\/assignment$/); if (m && req.method === 'POST') { const body = await readJson(req); return sendJson(res, 200, { ok: true, task: await wb.setAssignmentStatus(m[1], body.role, body.status, body.note || '') }); }
      m = pathname.match(/^\/api\/tasks\/([^/]+)\/delivery$/); if (m && req.method === 'POST') { const body = await readJson(req); const out = body.base64 ? await wb.submitFileDelivery(m[1], body.role, body) : await wb.submitTextDelivery(m[1], body.role, body); return sendJson(res, 201, { ok: true, ...out }); }
      m = pathname.match(/^\/api\/tasks\/([^/]+)\/review$/); if (m && req.method === 'POST') { const body = await readJson(req); return sendJson(res, 200, { ok: true, task: await wb.reviewTask(m[1], body.decision, body.note || '') }); }
      if (pathname === '/api/open' && req.method === 'POST') { const body = await readJson(req); const map = { root: wb.root, artifacts: wb.artifactsDir, projects: wb.projectsDir, tasks: wb.tasksDir }; const folder = map[body.target] || (body.taskId && body.role ? path.join(wb.artifactsDir, String(body.taskId), String(body.role)) : null); if (!folder) return sendErr(res, 400, '未知目录'); return sendJson(res, 200, { ok: openFolder(folder) }); }
      if (pathname.startsWith('/artifacts/')) {
        const rel = pathname.slice('/artifacts/'.length); const file = path.resolve(wb.artifactsDir, rel); if (!file.startsWith(wb.artifactsDir + path.sep)) return sendErr(res, 403, '路径不允许');
        const ok = await serveFile(res, file, u.searchParams.get('download') === '1'); if (!ok) return sendErr(res, 404, '文件不存在'); return;
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        let rel = pathname === '/' ? '/index.html' : pathname; const file = path.resolve(PUBLIC, '.' + rel); if (!file.startsWith(PUBLIC + path.sep) && file !== PUBLIC) return sendErr(res, 403, '路径不允许');
        const ok = await serveFile(res, file, false); if (ok) return; return sendErr(res, 404, '页面不存在');
      }
      return sendErr(res, 404, '接口不存在');
    } catch (e) { console.error('[server]', e); return sendErr(res, e.status || 400, e.message || '服务器错误'); }
  });
  server.on('error', e => console.error('[server error]', e));
  return { server, wb };
}

if (path.resolve(process.argv[1] || '') === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2); const pi = argv.indexOf('--port'); const port = Number(pi >= 0 ? argv[pi + 1] : (process.env.AI_TEAM_PORT || 8790));
  const rootDir = process.env.AI_TEAM_ROOT ? path.resolve(process.env.AI_TEAM_ROOT) : ROOT;
  const { server } = createWorkbenchServer(rootDir); const host = '127.0.0.1';
  server.listen(port, host, () => console.log('[AI协作台] http://' + host + ':' + port + '  ·  ' + localDateTime() + '  ·  root=' + rootDir));
}
