import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROLES, ROLE_ORDER, STATUSES, ASSIGNMENT_STATUSES, PRIORITIES } from './roles.mjs';

const BT = String.fromCharCode(96);
const cb = s => BT + s + BT;
const pad = n => String(n).padStart(2, '0');
export function localDateKey(d = new Date()) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function localDateTime(d = new Date()) { return localDateKey(d) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); }
export function fileStamp(d = new Date()) { return '' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds()) + '-' + String(d.getMilliseconds()).padStart(3, '0'); }
function cleanBaseName(name, fallback = 'handoff.md') {
  let s = path.basename(String(name || fallback)).replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim();
  s = s.replace(/^\.+/, '').slice(0, 96);
  return s || fallback;
}
function withMdExt(name) { return /\.(md|txt)$/i.test(name) ? name : name + '.md'; }
function oneLine(s, max = 160) { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 1) + '…' : s; }
function normalizeRoles(roles) {
  let arr = Array.isArray(roles) ? roles : String(roles || '').split(/[,，\s]+/);
  arr = arr.map(s => s.trim().toLowerCase()).filter(k => ROLE_ORDER.includes(k));
  if (!arr.length) arr = ROLE_ORDER.slice();
  return ROLE_ORDER.filter(k => arr.includes(k));
}
function normalizeAcceptance(v) {
  const arr = Array.isArray(v) ? v : String(v || '').split(/\r?\n/);
  return arr.map(s => String(s).replace(/^[-*\d.、\s]+/, '').trim()).filter(Boolean);
}
function normalizeDue(v) { const s = String(v || '').trim(); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }

export class Workbench {
  constructor(rootDir, options = {}) {
    this.root = path.resolve(rootDir);
    this.stateDir = path.join(this.root, '.workbench');
    this.stateFile = path.join(this.stateDir, 'tasks.json');
    this.tasksDir = path.join(this.root, 'tasks');
    this.artifactsDir = path.join(this.root, 'artifacts');
    this.projectsDir = path.join(this.root, 'projects');
    this.now = options.now || (() => new Date());
    this._lock = Promise.resolve();
    this._uid = 0;
  }
  async init() {
    await Promise.all([this.tasksDir, this.artifactsDir, this.projectsDir, this.stateDir].map(d => fs.mkdir(d, { recursive: true })));
    if (!existsSync(this.stateFile)) await this._writeState({ version: 1, nextId: 1, tasks: [] });
    const st = await this._readState();
    await this._writeIndex(st);
  }
  async _withLock(fn) {
    const previous = this._lock; let release;
    this._lock = new Promise(resolve => { release = resolve; });
    await previous;
    try { return await fn(); } finally { release(); }
  }
  async _readState() {
    try { const s = JSON.parse(await fs.readFile(this.stateFile, 'utf8')); if (!Array.isArray(s.tasks)) s.tasks = []; if (!s.nextId) s.nextId = s.tasks.length + 1; return s; }
    catch { return { version: 1, nextId: 1, tasks: [] }; }
  }
  async _writeState(state) {
    await fs.mkdir(this.stateDir, { recursive: true });
    const tmp = this.stateFile + '.' + process.pid + '.' + Date.now() + '.tmp';
    await fs.writeFile(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8');
    await fs.rename(tmp, this.stateFile);
  }
  async createTask(input = {}) {
    return this._withLock(async () => {
      const title = String(input.title || '').trim(); const goal = String(input.goal || '').trim();
      if (!title) throw new Error('任务标题不能为空'); if (!goal) throw new Error('任务目标不能为空');
      if (title.length > 120) throw new Error('任务标题请控制在 120 字以内');
      const state = await this._readState();
      const id = 'T-' + String(state.nextId).padStart(3, '0'); state.nextId += 1;
      const now = this.now(); const iso = now.toISOString();
      let acceptance = normalizeAcceptance(input.acceptance);
      if (!acceptance.length) acceptance = ['交付物完整、可打开/可运行', '结果与任务目标一致，关键结论有依据', '写明验证方式与遗留风险'];
      const roles = normalizeRoles(input.roles); const assignments = {};
      for (const r of roles) assignments[r] = { status: 'waiting', deliveries: [], lastNote: '' };
      const task = { id, title, goal, context: String(input.context || '').trim(), acceptance, roles, priority: PRIORITIES[input.priority] ? input.priority : 'normal', due: normalizeDue(input.due), status: 'todo', createdAt: iso, updatedAt: iso, assignments, reviews: [] };
      state.tasks.push(task); await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state);
      return this.serializeTask(task);
    });
  }
  _findTask(state, id) { const task = state.tasks.find(t => t.id === String(id).trim()); if (!task) throw new Error('找不到任务 ' + id); return task; }
  async _syncTaskFiles(task) {
    const dir = path.join(this.tasksDir, task.id); await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'brief.md'), this._buildBrief(task), 'utf8');
    const artDir = path.join(this.artifactsDir, task.id); await fs.mkdir(artDir, { recursive: true });
    for (const role of task.roles) { await fs.mkdir(path.join(artDir, role), { recursive: true }); await fs.writeFile(path.join(dir, 'prompt-' + role + '.md'), this.buildPrompt(task, role), 'utf8'); }
  }
  _latestChanges(task) { for (let i = task.reviews.length - 1; i >= 0; i--) if (task.reviews[i].decision === 'changes') return task.reviews[i]; return null; }
  _buildBrief(task) {
    const lines = ['# ' + task.id + ' · ' + task.title, ''];
    lines.push('> 状态：' + (STATUSES[task.status]?.label || task.status) + ' ｜ 优先级：' + (PRIORITIES[task.priority]?.label || task.priority) + (task.due ? ' ｜ 截止：' + task.due : ''));
    lines.push('> 更新时间：' + localDateTime(new Date(task.updatedAt)), '', '## 目标', '', task.goal, '', '## 背景与已有材料', '', task.context || '暂无额外背景。信息不足时先列假设和待确认问题，不编造。', '', '## 验收标准', '');
    task.acceptance.forEach((a, i) => lines.push((i + 1) + '. ' + a));
    lines.push('', '## 参与角色', '');
    for (const r of task.roles) { const a = task.assignments[r]; const rr = ROLES[r]; lines.push('- **' + rr.name + '**（' + rr.title + '）：' + (ASSIGNMENT_STATUSES[a.status]?.label || a.status) + '；交接单：' + cb('tasks/' + task.id + '/prompt-' + r + '.md') + '；交付目录：' + cb('artifacts/' + task.id + '/' + r + '/') ); }
    const changes = this._latestChanges(task);
    if (changes && task.status !== 'done') lines.push('', '## 本轮返工意见', '', '> ' + localDateTime(new Date(changes.at)) + ' ｜ ' + changes.note);
    if (task.reviews.length) { lines.push('', '## 验收记录', ''); for (const rv of task.reviews) lines.push('- ' + localDateTime(new Date(rv.at)) + '：' + (rv.decision === 'accept' ? '通过验收' : '退回修改') + (rv.note ? ' — ' + rv.note : '')); }
    lines.push('', '---', '', '本文件由 AI 协作台自动生成；修改任务请通过协作台或 CLI，避免手改本文件。', '');
    return lines.join('\n');
  }
  buildPrompt(task, role) {
    const r = ROLES[role]; if (!r || !task.roles.includes(role)) throw new Error('该任务未分配给角色 ' + role);
    const lines = ['# 交接提示词 · ' + task.id + ' · ' + r.name, '', '你是本次任务中的 **' + r.name + '（' + r.title + '）**。只负责下面明确分配的工作。', ''];
    const changes = this._latestChanges(task);
    if (changes && task.status !== 'done') lines.push('## ⚠ 本轮返工意见（优先处理）', '', changes.note || '请对照验收标准补充与修正。', '');
    lines.push('## 任务目标', '', task.goal, '', '## 背景与已有材料', '', task.context || '暂无额外背景。信息不足时先列出你的假设和需要总控确认的问题，不要编造。', '', '## 验收标准（逐条对照）', '');
    task.acceptance.forEach((a, i) => lines.push((i + 1) + '. ' + a));
    lines.push('', '## 你的职责与输出要求', ''); r.duties.forEach(d => lines.push('- ' + d));
    lines.push('', '**建议交付形态**：' + r.outputSpec, '');
    if (role === 'antigravity') {
      lines.push('## 共享工作区', '', '工作区根目录：' + cb(this.root) + '。先读 ' + cb('AGENTS.md') + '、' + cb('BRIEF.md') + '、' + cb('tasks/' + task.id + '/brief.md') + '、' + cb('DECISIONS.md') + '。', '');
      lines.push('- 新项目/代码写入：' + cb('projects/' + task.id + '/') + '（若任务背景另有指定目录，以任务背景为准）。');
      lines.push('- 交付说明/测试记录写入：' + cb('artifacts/' + task.id + '/antigravity/') + '。');
      lines.push('- 若无法访问本地工作区，直接在回复中给完整交付物，由总控收件归档。', '');
    }
    lines.push('## 工作边界', '', '- 只使用任务包中的事实；不确定的内容标为「假设/待验证」，不要编造来源、数据或已完成的验证。', '- 不写入密码、Cookie、API Key、验证码等敏感信息；不执行未获授权的对外发布、付款、删除动作。', '- 上游材料有冲突时，以任务简报与 DECISIONS.md 中最新决定为准，并在交付中注明。', '');
    lines.push('## 完成后怎么回传（半自动协作）', '', '1. 把最终交付物复制为一份干净、完整的文本；代码/图片等文件可保存到本地。', '2. 打开本地协作台 ' + cb('http://127.0.0.1:8790') + '，找到任务 ' + cb(task.id) + '，在「收件」里粘贴文本或上传文件。', '3. CLI 备用：' + cb('node cli.mjs intake ' + task.id + ' ' + role + ' --clipboard') + '（或 ' + cb('--file 路径') + '）。', '4. 收件后任务进入「待验收」；如被退回，请优先处理下一轮提示词顶部的「本轮返工意见」。', '');
    lines.push('---', '', '请开始工作，并把交付物直接写成可使用的最终稿，不要只描述你将怎么做。', '');
    return lines.join('\n');
  }
  async _writeIndex(state) {
    const out = ['# TASKS · AI 协作任务板', '', '> 自动生成于 ' + localDateTime(this.now()) + ' ｜ 数据源：.workbench/tasks.json。请通过协作台或 CLI 修改任务，不要手改本文件。', ''];
    if (!state.tasks.length) out.push('## 当前没有任务', '', '打开协作台 ' + cb('http://127.0.0.1:8790') + '，点「新建任务」即可开始。', '');
    else {
      for (const key of ['todo', 'in_progress', 'review', 'done']) {
        const list = state.tasks.filter(t => t.status === key).sort((a, b) => a.id.localeCompare(b.id)); if (!list.length) continue;
        out.push('## ' + STATUSES[key].label + '（' + list.length + '）', '');
        for (const t of list) {
          const roles = t.roles.map(r => { const n = t.assignments[r]?.deliveries?.length || 0; return ROLES[r].name + '（' + ASSIGNMENT_STATUSES[t.assignments[r]?.status || 'waiting'].label + (n ? '，' + n + '份' : '') + '）'; }).join(' · ');
          out.push('### ' + t.id + ' · ' + t.title, '', '- **状态**：' + STATUSES[t.status].label + ' ｜ **优先级**：' + PRIORITIES[t.priority].label + (t.due ? ' ｜ **截止**：' + t.due : ''), '- **目标**：' + oneLine(t.goal, 220), '- **角色**：' + roles, '- **任务简报**：[tasks/' + t.id + '/brief.md](tasks/' + t.id + '/brief.md) ｜ **交付目录**：' + cb('artifacts/' + t.id + '/'));
          const changes = this._latestChanges(t); if (changes && t.status !== 'done') out.push('- **最新返工意见**：' + oneLine(changes.note, 200)); out.push('');
        }
      }
    }
    await fs.writeFile(path.join(this.root, 'TASKS.md'), out.join('\n'), 'utf8');
  }
  async _appendDecision(line) {
    const f = path.join(this.root, 'DECISIONS.md');
    if (!existsSync(f)) await fs.writeFile(f, '# DECISIONS · 已拍板事项\n\n', 'utf8');
    await fs.appendFile(f, line + '\n', 'utf8');
  }
  serializeTask(task) {
    const copy = JSON.parse(JSON.stringify(task)); copy.statusLabel = STATUSES[task.status]?.label || task.status; copy.priorityLabel = PRIORITIES[task.priority]?.label || task.priority; copy.prompts = {};
    for (const r of task.roles) copy.prompts[r] = this.buildPrompt(task, r);
    copy.latestChanges = this._latestChanges(task);
    for (const r of task.roles) { const a = copy.assignments[r]; for (const d of a.deliveries || []) d.href = '/artifacts/' + encodeURIComponent(task.id) + '/' + encodeURIComponent(r) + '/' + encodeURIComponent(d.filename); }
    return copy;
  }
  async getState() {
    const state = await this._readState(); const tasks = state.tasks.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(t => this.serializeTask(t));
    return { generatedAt: new Date().toISOString(), root: this.root, roles: ROLES, roleOrder: ROLE_ORDER, statuses: STATUSES, assignmentStatuses: ASSIGNMENT_STATUSES, priorities: PRIORITIES, tasks };
  }
  async setTaskStatus(id, status) {
    return this._withLock(async () => { if (!STATUSES[status]) throw new Error('无效状态'); const state = await this._readState(); const task = this._findTask(state, id); task.status = status; task.updatedAt = this.now().toISOString(); await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state); return this.serializeTask(task); });
  }
  async setAssignmentStatus(id, role, status, note = '') {
    return this._withLock(async () => {
      if (!ROLES[role]) throw new Error('无效角色'); if (!ASSIGNMENT_STATUSES[status]) throw new Error('无效角色状态');
      const state = await this._readState(); const task = this._findTask(state, id); if (!task.roles.includes(role)) throw new Error('该角色未分配给此任务');
      const a = task.assignments[role]; a.status = status; a.lastNote = String(note || '').trim(); task.updatedAt = this.now().toISOString(); if (status === 'working' && task.status === 'todo') task.status = 'in_progress';
      await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state); return this.serializeTask(task);
    });
  }
  async submitTextDelivery(id, role, payload = {}) {
    return this._withLock(async () => {
      if (!ROLES[role]) throw new Error('无效角色'); const text = String(payload.text || ''); if (!text.trim()) throw new Error('交付内容为空'); if (text.length > 8_000_000) throw new Error('文本过大，请保存为文件后上传');
      const state = await this._readState(); const task = this._findTask(state, id); if (!task.roles.includes(role)) throw new Error('该角色未分配给此任务');
      let base = cleanBaseName(payload.filename || 'handoff.md'); base = withMdExt(base); const now = this.now(); const stamp = fileStamp(now); const dir = path.join(this.artifactsDir, id, role); await fs.mkdir(dir, { recursive: true });
      let filename = stamp + '-' + base; let n = 1; while (existsSync(path.join(dir, filename))) filename = stamp + '-' + (n++) + '-' + base;
      await fs.writeFile(path.join(dir, filename), text, 'utf8');
      const d = { id: stamp + '-' + this._uid++ + '-' + Math.random().toString(16).slice(2, 6), filename, kind: 'text', mime: 'text/markdown', size: Buffer.byteLength(text, 'utf8'), createdAt: now.toISOString(), label: String(payload.label || base), preview: text.slice(0, 1600), source: payload.source || 'dashboard' };
      this._recordDelivery(task, role, d); await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state); return { task: this.serializeTask(task), delivery: d };
    });
  }
  async submitFileDelivery(id, role, payload = {}) {
    return this._withLock(async () => {
      if (!ROLES[role]) throw new Error('无效角色'); const state = await this._readState(); const task = this._findTask(state, id); if (!task.roles.includes(role)) throw new Error('该角色未分配给此任务');
      const raw = String(payload.base64 || '').replace(/^data:[^;]+;base64,/, ''); const buf = Buffer.from(raw, 'base64'); if (!buf.length) throw new Error('文件为空'); if (buf.length > 20 * 1024 * 1024) throw new Error('单个文件请控制在 20MB 内');
      let base = cleanBaseName(payload.filename || 'delivery.bin'); const now = this.now(); const stamp = fileStamp(now); const dir = path.join(this.artifactsDir, id, role); await fs.mkdir(dir, { recursive: true });
      let filename = stamp + '-' + base; let n = 1; while (existsSync(path.join(dir, filename))) filename = stamp + '-' + (n++) + '-' + base; await fs.writeFile(path.join(dir, filename), buf);
      const mime = String(payload.mime || 'application/octet-stream'); const kind = mime.startsWith('image/') ? 'image' : (mime.startsWith('text/') || /\.(md|txt|json|csv|js|ts|py|html|css|yml|yaml|xml|log)$/i.test(base) ? 'text' : 'file');
      let preview = ''; if (kind === 'text' && buf.length <= 2_000_000) preview = buf.toString('utf8').slice(0, 1600);
      const d = { id: stamp + '-' + this._uid++ + '-' + Math.random().toString(16).slice(2, 6), filename, originalName: base, kind, mime, size: buf.length, createdAt: now.toISOString(), label: String(payload.label || base), preview, source: payload.source || 'dashboard' };
      this._recordDelivery(task, role, d); await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state); return { task: this.serializeTask(task), delivery: d };
    });
  }
  _recordDelivery(task, role, d) {
    d.href = '/artifacts/' + encodeURIComponent(task.id) + '/' + encodeURIComponent(role) + '/' + encodeURIComponent(d.filename);
    const a = task.assignments[role]; a.deliveries = a.deliveries || []; a.deliveries.push(d); a.status = 'submitted'; a.lastNote = ''; task.updatedAt = this.now().toISOString();
    const allSubmitted = task.roles.every(r => (task.assignments[r]?.deliveries?.length || 0) > 0 && task.assignments[r]?.status === 'submitted');
    if (task.status !== 'done') task.status = allSubmitted ? 'review' : (task.status === 'todo' ? 'in_progress' : task.status);
  }
  async reviewTask(id, decision, note = '') {
    return this._withLock(async () => {
      if (!['accept', 'changes'].includes(decision)) throw new Error('验收结论无效'); const text = String(note || '').trim(); if (decision === 'changes' && !text) throw new Error('退回修改时请写明修改意见');
      const state = await this._readState(); const task = this._findTask(state, id); const now = this.now(); const iso = now.toISOString(); task.reviews.push({ at: iso, decision, note: text, by: '总控' });
      if (decision === 'accept') task.status = 'done'; else { task.status = 'in_progress'; for (const r of task.roles) { const a = task.assignments[r]; if (a.status === 'submitted' || a.status === 'changes') a.status = 'changes'; } }
      task.updatedAt = iso;
      if (decision === 'accept') await this._appendDecision('- ' + localDateTime(now) + ' · ' + task.id + '《' + oneLine(task.title, 60) + '》· 验收通过' + (text ? '：' + text : ''));
      else await this._appendDecision('- ' + localDateTime(now) + ' · ' + task.id + '《' + oneLine(task.title, 60) + '》· 退回返工：' + text);
      await this._writeState(state); await this._syncTaskFiles(task); await this._writeIndex(state); return this.serializeTask(task);
    });
  }
  async check() {
    const issues = []; const state = await this._readState();
    for (const f of ['AGENTS.md', 'BRIEF.md', 'DECISIONS.md', 'ROSTER.md', 'TASKS.md']) if (!existsSync(path.join(this.root, f))) issues.push('缺少文件 ' + f);
    for (const t of state.tasks) { const dir = path.join(this.tasksDir, t.id); if (!existsSync(path.join(dir, 'brief.md'))) issues.push(t.id + ' 缺少 brief.md'); for (const r of t.roles) { if (!existsSync(path.join(dir, 'prompt-' + r + '.md'))) issues.push(t.id + ' 缺少 ' + r + ' 交接提示词'); if (!existsSync(path.join(this.artifactsDir, t.id, r))) issues.push(t.id + ' 缺少 ' + r + ' 交付目录'); } }
    return { ok: issues.length === 0, issues, tasks: state.tasks.length };
  }
}
export function createWorkbench(rootDir, options) { return new Workbench(rootDir, options); }
