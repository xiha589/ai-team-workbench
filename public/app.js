const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => Array.from(root.querySelectorAll(s));
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ST = ['todo', 'in_progress', 'review', 'done'];
const ROLE_CLASS = { gemini: 'gem', gpt: 'gpt', antigravity: 'ant' };
const ROLE_GLYPH = { gemini: 'G', gpt: 'GPT', antigravity: 'A' };
const ORCH = { key: 'orchestrator', name: '你 · 总控', title: '方向、派单、验收与对外发布', badge: '总控 · 人类', color: '#FFD45C', strengths: ['定目标和优先级', '拍板与验收', '对外发布与沟通'], duties: ['用协作台建立任务、写清验收标准，并把任务指派给 1–3 个角色。', '为每个角色复制交接提示词；完成后把回复粘贴到收件区或上传文件。', '查看交付物，给出通过或退回意见；对外发布、付款、删除等动作由你确认。'], outputSpec: '任务包、验收结论与最终发布决定。', caution: '不用事事亲自重做；你的价值是定方向、做判断和承担最终拍板。' };
let store = { data: null, filter: 'all', query: '', modal: null, taskId: null, detailTab: 'brief', detailRole: null, roleKey: null, filePending: false };
let toastTimer = null;

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('is-on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 2600); }
async function api(url, options = {}) {
  const init = { method: options.method || 'GET', headers: { 'Content-Type': 'application/json' } };
  if (options.body !== undefined) init.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
  const res = await fetch(url, init); let body = null;
  try { body = await res.json(); } catch {}
  if (!res.ok || (body && body.ok === false)) { const e = new Error((body && body.error) || ('请求失败（' + res.status + '）')); e.status = res.status; throw e; }
  return body;
}
function pad(n) { return String(n).padStart(2, '0'); }
function fmt(iso) { const d = new Date(iso); return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function fmtLong(iso) { const d = new Date(iso); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function fmtSize(n) { if (n < 1024) return n + ' B'; if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB'; return (n / 1024 / 1024).toFixed(1) + ' MB'; }
function avatar(role, cls = '') { if (role === 'orchestrator') return '<span class="role-avatar orc ' + cls + '">总</span>'; return '<span class="role-avatar ' + ROLE_CLASS[role] + ' ' + cls + '">' + ROLE_GLYPH[role] + '</span>'; }
function taskById(id) { return (store.data?.tasks || []).find(t => t.id === id); }
function currentTask() { return taskById(store.taskId); }
async function copyText(text) {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch {}
  const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(ta); ta.focus(); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove(); return ok;
}

async function loadState() { store.data = await api('/api/state'); }
function renderShell() {
  const data = store.data, counts = { all: data.tasks.length }; ST.forEach(s => counts[s] = data.tasks.filter(t => t.status === s).length);
  $('#sideTaskCount').textContent = data.tasks.length + ' 个任务'; $('#rootPath').textContent = data.root;
  const navItems = [{ key: 'all', label: '全部任务', ico: '▦' }].concat(ST.map(s => ({ key: s, label: data.statuses[s].label, ico: { todo: '○', in_progress: '◐', review: '◔', done: '●' }[s] })));
  $('#statusNav').innerHTML = navItems.map(it => '<button type="button" class="nav-btn ' + (store.filter === it.key ? 'is-active' : '') + '" data-action="nav-filter" data-status="' + it.key + '"><span class="ico">' + it.ico + '</span><span>' + esc(it.label) + '</span><span class="cnt">' + counts[it.key] + '</span></button>').join('');
  let roleHtml = '<button type="button" class="role-mini-btn" data-action="role-info" data-role="orchestrator">' + avatar('orchestrator') + '<span class="role-mini-copy"><b>你 · 总控</b><small>定方向 · 验收 · 发布</small></span><span class="role-mini-arrow">›</span></button>';
  data.roleOrder.forEach(r => { const rr = data.roles[r]; roleHtml += '<button type="button" class="role-mini-btn" data-action="role-info" data-role="' + r + '">' + avatar(r) + '<span class="role-mini-copy"><b>' + esc(rr.name) + '</b><small>' + esc(rr.title) + '</small></span><span class="role-mini-arrow">›</span></button>'; });
  $('#roleMini').innerHTML = roleHtml;
  let ql = ''; data.roleOrder.forEach(r => { const rr = data.roles[r]; const c = { gemini: '', gpt: 'gpt', antigravity: 'ant' }[r]; ql += '<button type="button" class="quick-link ' + c + '" data-action="open-ai" data-role="' + r + '"><i></i>' + esc(rr.name) + '</button>'; });
  ql += '<button type="button" class="quick-link folder" data-action="open-folder"><i></i>共享文件夹</button>';
  $('#quickLinks').innerHTML = ql;
  const deliverableCount = data.tasks.reduce((sum, t) => sum + t.roles.reduce((n, r) => n + (t.assignments[r]?.deliveries?.length || 0), 0), 0);
  $('#summaryStats').innerHTML = '<span class="stat-pill in_progress"><i></i>进行中 <b>' + counts.in_progress + '</b></span><span class="stat-pill review"><i></i>待验收 <b>' + counts.review + '</b></span><span class="stat-pill done"><i></i>已交付 <b>' + deliverableCount + '</b></span><span class="stat-pill"><i></i>已完成 <b>' + counts.done + '</b></span>';
}
function emptyColumn(status) { const data = store.data; const msg = { todo: '把第一个想法写成任务包', in_progress: '复制提示词交给 AI 开始工作', review: '粘贴或上传 AI 的交付物', done: '通过验收的成果会停在这里' }[status]; return '<div class="empty-col"><b>' + esc(data.statuses[status].description) + '</b>' + esc(msg) + '</div>'; }
function cardHtml(t) {
  const roles = t.roles.map(r => { const a = t.assignments[r]; const st = dataState().assignmentStatuses[a.status]; return '<span class="role-chip ' + r + '" data-state="' + a.status + '"><span class="dot"></span>' + esc(dataState().roles[r].name) + ' <small>' + esc(st.label) + (a.deliveries.length ? ' ' + a.deliveries.length : '') + '</small></span>'; }).join('');
  const due = t.due ? '<span class="badge due">截止 ' + esc(t.due.slice(5)) + '</span>' : '';
  const ch = t.latestChanges && t.status !== 'done' ? '<span class="badge high">含返工意见</span>' : '';
  return '<button type="button" class="task-card" data-action="open-task" data-id="' + t.id + '" data-priority="' + t.priority + '" data-status="' + t.status + '">' +
    '<div class="card-top"><span class="card-id">' + t.id + '</span><span class="badge ' + t.priority + '">' + esc(t.priority === 'high' ? '高优先' : t.priority === 'low' ? '低优先' : '普通') + '</span>' + ch + due + '</div>' +
    '<h3>' + esc(t.title) + '</h3><p class="card-goal">' + esc(t.goal) + '</p><div class="card-roles">' + roles + '</div>' +
    '<div class="card-foot"><span>更新于 ' + fmt(t.updatedAt) + '</span><b>→</b></div></button>';
}
function dataState() { return store.data; }
function renderBoard() {
  const data = store.data; let tasks = data.tasks.slice();
  if (store.filter !== 'all') tasks = tasks.filter(t => t.status === store.filter);
  const q = store.query.trim().toLowerCase(); if (q) tasks = tasks.filter(t => (t.id + ' ' + t.title + ' ' + t.goal + ' ' + (t.context || '')).toLowerCase().includes(q));
  const board = $('#board');
  if (!data.tasks.length) { board.className = 'board'; board.innerHTML = '<div class="empty-board"><div class="big">先把一个想法，变成一张任务单。</div><p>不用先学工具。点右上角「新建任务」，写清目标和验收标准；协作台会自动生成给 Gemini、GPT、Antigravity 的交接提示词。</p><button type="button" class="btn primary" data-action="new-task"><b>＋</b> 新建第一个任务</button></div>'; return; }
  if (!tasks.length) { board.className = 'board single'; board.innerHTML = '<div class="empty-board"><div class="big">没有匹配的任务</div><p>换个关键词，或者回到「全部任务」。</p><button type="button" class="btn ghost" data-action="nav-filter" data-status="all">查看全部任务</button></div>'; return; }
  const statuses = store.filter === 'all' ? ST : [store.filter]; board.className = 'board' + (store.filter === 'all' ? '' : ' single');
  board.innerHTML = statuses.map(s => { const list = tasks.filter(t => t.status === s).sort((a, b) => a.id.localeCompare(b.id)); return '<section class="column" data-status="' + s + '"><div class="col-head"><span class="col-dot"></span><h2>' + esc(data.statuses[s].label) + '</h2><span class="col-count">' + list.length + '</span>' + (s === 'todo' ? '<button type="button" class="col-add" data-action="new-task" aria-label="新建任务">＋</button>' : '') + '</div><div class="col-cards">' + (list.length ? list.map(cardHtml).join('') : emptyColumn(s)) + '</div></section>'; }).join('');
}
function renderAll() { renderShell(); renderBoard(); }

/* ============ MODALS ============ */
function mount(html) { $('#modalRoot').innerHTML = html; document.body.classList.add('modal-open'); }
function closeModal() { store.modal = null; store.taskId = null; store.roleKey = null; $('#modalRoot').innerHTML = ''; }
function openTask(id, tab = 'brief') { const t = taskById(id); if (!t) return; store.modal = 'detail'; store.taskId = id; store.detailTab = tab; store.detailRole = store.detailRole && t.roles.includes(store.detailRole) ? store.detailRole : t.roles[0]; renderDetail(); }
function openNewTask() { store.modal = 'new'; mount(newTaskHtml()); }
function openGuide() { store.modal = 'guide'; mount(guideHtml()); }
function openRole(key) { store.modal = 'role'; store.roleKey = key; mount(roleHtml()); }
function modalHead(eyebrow, title, sub) { return '<div class="modal-head"><div class="eyebrow"><span></span> ' + eyebrow + '</div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '<button type="button" class="close-btn" data-action="close-modal" aria-label="关闭">×</button></div>'; }
function newTaskHtml() {
  const roles = store.data.roleOrder.map(r => { const rr = store.data.roles[r]; return '<label class="role-pick"><input type="checkbox" name="roles" value="' + r + '" checked>' + avatar(r) + '<span class="role-pick-copy"><b>' + esc(rr.name) + '</b><small>' + esc(rr.badge) + '</small></span><span class="check">✓</span></label>'; }).join('');
  return '<div class="modal-bg" data-action="bg-close"><div class="modal" role="dialog" aria-modal="true" aria-label="新建任务">' + modalHead('NEW TASK · 任务包', '新建一个协作任务', '先写目标和验收标准。角色提示词会在创建后自动生成，不用自己反复解释背景。') +
    '<form id="newTaskForm" class="modal-body"><div class="form-grid">' +
    '<div class="field full"><label for="ntTitle">任务标题 <span class="req">*</span></label><input id="ntTitle" name="title" required maxlength="120" placeholder="例：做一条 30 秒竖屏产品演示视频"></div>' +
    '<div class="field full"><label for="ntGoal">目标 <span class="req">*</span><small>要让 AI 交付什么，越具体越好</small></label><textarea id="ntGoal" name="goal" required placeholder="例：为一项新功能做一条 30 秒竖屏演示，讲清使用步骤、核心卖点和行动引导。"></textarea></div>' +
    '<div class="field full"><label for="ntContext">背景与已有材料 <small>可选</small></label><textarea id="ntContext" name="context" placeholder="例：已有产品截图和说明文档；面向抖音年轻用户；无需真人出镜；详见附件 xx。"></textarea></div>' +
    '<div class="field full"><label for="ntAccept">验收标准 <small>每行一条；留空会用默认标准</small></label><textarea id="ntAccept" name="acceptance" placeholder="1080×1920 竖屏 MP4，时长 25–40 秒&#10;前 3 秒出现核心钩子&#10;完整展示真实产品操作，不夸大功能&#10;提供封面 PNG 与发布文案"></textarea></div>' +
    '<div class="field full"><span class="field-label">参与角色 <small>默认三家都参与，可按需取消</small></span><div class="role-picks">' + roles + '</div></div>' +
    '<div class="field"><label for="ntPriority">优先级</label><select id="ntPriority" name="priority"><option value="normal">普通</option><option value="high">高优先</option><option value="low">低优先</option></select></div>' +
    '<div class="field"><label for="ntDue">截止日期 <small>可选</small></label><input id="ntDue" name="due" type="date"></div>' +
    '</div><div class="form-actions"><button type="button" class="btn ghost" data-action="close-modal">取消</button><button type="submit" class="btn primary" id="createTaskSubmit"><b>＋</b> 创建任务并生成交接提示词</button></div></form></div>';
}
function guideHtml() {
  const steps = [
    ['新建任务，写清目标与验收标准', '点「新建任务」。背景、已有材料、截止时间都可以放进来；角色默认勾选 Gemini、GPT、Antigravity，按需取消。验收标准每行一条。'],
    ['把提示词交给对应的 AI', '打开任务 →「交接提示词」。选一个角色，点「复制提示词」，再点「打开 AI」；在对应会话里新建对话并粘贴。复制提示词会自动把该角色标记为处理中。'],
    ['收件：把 AI 的回答带回来', '任务 →「收件」。粘贴 AI 的最终回复文本，或上传它保存的文件；协作台会存到 artifacts/任务编号/角色/ 下。全部角色交付后，任务自动进入「待验收」。'],
    ['验收：通过或退回', '任务 →「验收」。写一句结论，通过则写入 DECISIONS.md；需修改则写清缺口，下一轮提示词顶部会自动出现「本轮返工意见」。'],
    ['用共享文件夹或 CLI 也可以', '所有交接单在 tasks/T-xxx/，交付物在 artifacts/T-xxx/。终端可用 node cli.mjs list、prompt、intake --clipboard、review。']
  ];
  return '<div class="modal-bg" data-action="bg-close"><div class="modal" role="dialog" aria-modal="true" aria-label="使用说明">' + modalHead('HOW IT WORKS · 使用说明', '半自动协作，四步跑通', '不用 API Key，不改变你现有的会员套餐；只是把交接动作标准化、落盘、可追溯。') +
    '<div class="modal-body"><div class="guide-steps">' + steps.map((s, i) => '<div class="guide-step"><span class="step-no">' + (i + 1) + '</span><div><b>' + s[0] + '</b><p>' + s[1] + '</p></div></div>').join('') + '</div>' +
    '<div class="guide-note"><b>分工原则：</b>Gemini 负责想方向与做研究；GPT 负责收敛、写稿和审查；Antigravity 负责代码、工具与测试；你或主会话负责目标、验收与对外发布。一个任务只有一个主负责人，返工保留历史版本。</div>' +
    '<div class="guide-note" style="background:#eef4ef;border-color:#d4ddd4;color:#445e50"><b>文件都在本机：</b>' + esc(store.data.root) + ' 。在资源管理器打开后可看到 tasks/、artifacts/、TASKS.md、DECISIONS.md。用 Git 可做版本备份；不要写入密码、Cookie、API Key、验证码。</div></div>' +
    '<div class="modal-foot"><button type="button" class="btn ghost" data-action="close-modal">知道了</button><button type="button" class="btn primary" data-action="new-task">＋ 新建任务</button></div></div>';
}
function roleHtml() {
  const key = store.roleKey; const r = key === 'orchestrator' ? ORCH : store.data.roles[key]; if (!r) return '';
  const avatarHtml = key === 'orchestrator' ? '<span class="role-avatar orc" style="width:48px;height:48px;border-radius:14px;font-size:24px">总</span>' : avatar(key);
  return '<div class="modal-bg" data-action="bg-close"><div class="modal small" role="dialog" aria-modal="true">' + modalHead('ROLE PROFILE · 角色说明', esc(r.name), '') +
    '<div class="modal-body"><div class="role-profile-head">' + avatarHtml + '<div><h3>' + esc(r.name) + '</h3><p>' + esc(r.title) + '</p></div></div>' +
    '<div class="tag-row">' + r.strengths.map(s => '<span class="tag">' + esc(s) + '</span>').join('') + '</div><div class="panel-title">在协作中的职责</div><ul class="role-duties">' + r.duties.map(d => '<li><span>' + esc(d) + '</span></li>').join('') + '</ul><div class="role-caution"><b>使用提醒：</b>' + esc(r.caution) + '</div></div>' +
    '<div class="modal-foot"><button type="button" class="btn ghost" data-action="close-modal">关闭</button>' + (key !== 'orchestrator' ? '<button type="button" class="btn dark" data-action="open-ai" data-role="' + key + '">' + esc(r.openLabel) + ' ↗</button>' : '') + '</div></div></div>';
}
function renderDetail() {
  const t = currentTask(); if (!t) { closeModal(); return; }
  const tabCounts = { prompt: t.roles.length, inbox: t.roles.reduce((n, r) => n + t.assignments[r].deliveries.length, 0), review: t.reviews.length };
  const tabs = [['brief', '任务简报'], ['prompt', '交接提示词'], ['inbox', '收件'], ['review', '验收']];
  const body = store.detailTab === 'brief' ? briefPanel(t) : store.detailTab === 'prompt' ? promptPanel(t) : store.detailTab === 'inbox' ? inboxPanel(t) : reviewPanel(t);
  const foot = '<div class="detail-foot"><span class="hint">任务文件已写入 tasks/' + t.id + '/ · 交付物保存在 artifacts/' + t.id + '/</span><button type="button" class="btn small ghost" data-action="open-task-folder" data-role="">打开交付文件夹 ↗</button><label class="status-select">任务状态<select id="taskStatusSelect">' + ST.map(s => '<option value="' + s + '"' + (t.status === s ? ' selected' : '') + '>' + esc(store.data.statuses[s].label) + '</option>').join('') + '</select></label></div>';
  const html = '<div class="modal-bg" data-action="bg-close"><div class="modal detail" role="dialog" aria-modal="true" aria-label="任务 ' + t.id + '"><div class="detail-head"><div class="detail-meta"><span class="detail-id">' + t.id + '</span><span class="badge ' + t.priority + '">' + esc(t.priority === 'high' ? '高优先' : t.priority === 'low' ? '低优先' : '普通') + '</span>' + (t.latestChanges && t.status !== 'done' ? '<span class="badge high">含返工意见</span>' : '') + (t.due ? '<span class="badge due">截止 ' + esc(t.due) + '</span>' : '') + '<span class="badge ' + (t.status === 'done' ? 'submitted' : 'normal') + '" style="background:' + ({ todo: '#eef0eb;color:#627168', in_progress: '#eceeff;color:#3144b8', review: '#fff4ce;color:#80651d', done: '#e4f7ef;color:#087a5f' }[t.status]) + '">' + esc(t.statusLabel) + '</span></div><h2>' + esc(t.title) + '</h2><p class="detail-goal">' + esc(t.goal) + '</p><div class="detail-tabs">' + tabs.map(x => '<button type="button" class="dtab ' + (store.detailTab === x[0] ? 'is-active' : '') + '" data-action="detail-tab" data-tab="' + x[0] + '">' + x[1] + (tabCounts[x[0]] ? '<span class="n">' + tabCounts[x[0]] + '</span>' : '') + '</button>').join('') + '</div><button type="button" class="close-btn" data-action="close-modal" aria-label="关闭" style="top:17px;right:17px">×</button></div><div class="detail-body">' + body + '</div>' + foot + '</div></div>';
  mount(html);
}
function briefPanel(t) {
  const assigns = t.roles.map(r => { const rr = store.data.roles[r], a = t.assignments[r]; return '<div class="assign-row ' + ROLE_CLASS[r] + '">' + avatar(r) + '<span class="assign-copy"><b>' + esc(rr.name) + ' · ' + esc(rr.title) + '</b><small>' + esc(rr.strengths.slice(0, 3).join(' / ')) + '</small></span><span class="assign-state ' + a.status + '">' + esc(store.data.assignmentStatuses[a.status].label) + (a.deliveries.length ? ' · ' + a.deliveries.length + '份' : '') + '</span><button type="button" class="mini-btn" data-action="open-task-prompt" data-role="' + r + '" title="打开该角色的交接提示词">→</button></div>'; }).join('');
  const ch = t.latestChanges && t.status !== 'done' ? '<div class="review-banner"><b>本轮返工</b><span>' + esc(t.latestChanges.note) + '<br><small>' + fmt(t.latestChanges.at) + '</small></span></div>' : '';
  const done = t.status === 'done' ? '<div class="review-banner done-banner"><b>✓ 已验收</b><span>本任务已通过验收，结论已追加到 DECISIONS.md。</span></div>' : '';
  return '<div class="brief-grid"><div><div class="brief-card"><div class="panel-title">目标 <small>本次要拿到的结果</small></div><p class="goal-text">' + esc(t.goal) + '</p></div>' +
    '<div class="brief-card"><div class="panel-title">背景与已有材料</div><p class="context-text">' + esc(t.context || '暂无额外背景。信息不足时，各角色应先列出假设和需要总控确认的问题。') + '</p></div>' +
    '<div class="brief-card"><div class="panel-title">参与角色与分工 <small>点右侧箭头直达对应提示词</small></div><div class="assign-list">' + assigns + '</div></div></div>' +
    '<div><div class="brief-card accept-card"><div class="panel-title">验收标准 <small>通过 / 退回都对照它</small></div><ol class="accept-list">' + t.acceptance.map((a, i) => '<li><span class="num">' + (i + 1) + '</span><span>' + esc(a) + '</span></li>').join('') + '</ol></div>' + ch + done +
    '<div class="brief-card" style="margin-top:12px"><div class="panel-title">交接文件位置</div><p class="context-text">简报：tasks/' + t.id + '/brief.md<br>提示词：tasks/' + t.id + '/prompt-角色.md<br>交付物：artifacts/' + t.id + '/角色/<br><br>如果 AI 可直接访问本机，把「共享工作区」路径和任务编号给它即可。</p></div></div></div>';
}
function promptPanel(t) {
  const role = t.roles.includes(store.detailRole) ? store.detailRole : t.roles[0]; store.detailRole = role; const rr = store.data.roles[role]; const a = t.assignments[role];
  return '<div class="prompt-tip"><b>怎么用</b><span>先点「复制提示词」，再点「打开 ' + esc(rr.name) + '」；在对应 AI 里新建对话并粘贴。AI 完成后把回答带回「收件」。复制会自动把该角色标为处理中。</span></div>' +
    '<div class="role-tabs">' + t.roles.map(r => '<button type="button" class="role-tab ' + ROLE_CLASS[r] + ' ' + (r === role ? 'is-active' : '') + '" data-action="select-role" data-role="' + r + '">' + avatar(r) + esc(store.data.roles[r].name) + '</button>').join('') + '</div>' +
    '<div class="prompt-toolbar"><button type="button" class="btn small primary" data-action="copy-prompt" data-role="' + role + '">复制提示词</button><button type="button" class="btn small dark" data-action="open-ai" data-role="' + role + '">' + esc(rr.openLabel) + ' ↗</button><button type="button" class="btn small ghost" data-action="mark-working" data-role="' + role + '">标记为处理中</button><span class="prompt-meta">' + esc(rr.name) + ' · ' + a.deliveries.length + ' 份交付物 · 当前 ' + esc(store.data.assignmentStatuses[a.status].label) + '</span></div>' +
    '<pre class="prompt-box" id="promptBox">' + esc(t.prompts[role]) + '</pre>';
}
function deliveryCard(d) {
  let preview = '';
  if (d.kind === 'image') preview = '<a href="' + d.href + '" target="_blank" rel="noopener"><img src="' + d.href + '" alt="' + esc(d.label) + '" style="max-width:100%;max-height:150px;border-radius:8px;border:1px solid var(--line-2)"></a>';
  else if (d.preview) preview = '<div class="delivery-preview">' + esc(d.preview) + '</div>';
  return '<div class="delivery-card"><div class="delivery-card-top"><span class="delivery-name" title="' + esc(d.label) + '">' + esc(d.label) + '</span><span class="badge low">' + fmtSize(d.size) + '</span><span class="delivery-time">' + fmt(d.createdAt) + '</span></div>' + preview + '<div class="delivery-links"><a href="' + d.href + '" target="_blank" rel="noopener">查看原文 / 打开 ↗</a><a href="' + d.href + '?download=1">下载</a></div></div>';
}
function inboxPanel(t) {
  const role = t.roles.includes(store.detailRole) ? store.detailRole : t.roles[0]; store.detailRole = role;
  const roleOptions = t.roles.map(r => '<option value="' + r + '">' + esc(store.data.roles[r].name) + ' · ' + esc(store.data.roles[r].title) + '</option>').join('');
  let groups = ''; for (const r of t.roles) { const a = t.assignments[r]; const list = a.deliveries.slice().reverse(); groups += '<div class="delivery-group"><div class="delivery-group-head">' + avatar(r) + '<b>' + esc(store.data.roles[r].name) + '</b><small>' + esc(store.data.assignmentStatuses[a.status].label) + ' · ' + a.deliveries.length + ' 份交付物</small></div>' + (list.length ? list.map(deliveryCard).join('') : '<div class="empty-inbox">还没有交付物。让 ' + esc(store.data.roles[r].name) + ' 按交接提示词完成，再把结果贴到左边。</div>') + '</div>'; }
  return '<div class="inbox-grid"><div class="inbox-card"><div class="panel-title">收件 <small>把 AI 的最终回复贴进来，或上传文件</small></div>' +
    '<div class="delivery-line"><div class="field"><label for="deliveryRole">交付角色</label><select id="deliveryRole">' + roleOptions + '</select></div><div class="field"><label for="deliveryName">文件名 <small>文本交付</small></label><input id="deliveryName" value="handoff.md" placeholder="handoff.md"></div></div>' +
    '<textarea id="deliveryText" class="delivery-textarea" placeholder="在这里粘贴 AI 的完整最终回复。例：研究简报、审稿意见、脚本终稿、代码与测试结果……"></textarea>' +
    '<div class="delivery-actions"><button type="button" class="btn primary" data-action="submit-text">保存为交付物</button><label class="file-btn">上传文件<input type="file" id="deliveryFile"></label><span class="file-chosen" id="deliveryFileName">支持文本、代码、图片、PDF、ZIP 等，单文件 ≤ 20MB</span></div>' +
    '<p class="field-hint" style="margin:9px 0 0">每次提交都会保留版本，文件名前自动加时间戳；交付物存入 artifacts/' + t.id + '/角色/。全部角色至少交付一份后，任务自动进入「待验收」。</p></div>' +
    '<div><div class="panel-title">已收交付物 <small>按角色分组，最新在前</small></div>' + groups + '</div></div>';
}
function reviewPanel(t) {
  const checks = t.roles.map(r => { const a = t.assignments[r]; const n = a.deliveries.length; const st = store.data.assignmentStatuses[a.status].label; return '<div class="review-check-row">' + avatar(r) + '<b>' + esc(store.data.roles[r].name) + '</b><small>' + n + ' 份 · ' + esc(st) + '</small></div>'; }).join('');
  const timeline = t.reviews.length ? '<div class="timeline">' + t.reviews.slice().reverse().map(rv => '<div class="tl-item ' + rv.decision + '"><b>' + (rv.decision === 'accept' ? '✓ 通过验收' : '↩ 退回修改') + '</b><time>' + fmtLong(rv.at) + ' · ' + esc(rv.by) + '</time>' + (rv.note ? '<p>' + esc(rv.note) + '</p>' : '') + '</div>').join('') + '</div>' : '<div class="empty-inbox">还没有验收记录。<br>收齐交付物后，在这里写一句结论并拍板。</div>';
  const done = t.status === 'done';
  return '<div class="review-grid"><div class="review-card"><div class="panel-title">总控验收 <small>通过或退回，只由你拍板</small></div><div class="review-check-list">' + checks + '</div><label class="field-label" for="reviewNote">验收结论 / 修改意见</label><textarea id="reviewNote" class="note-area" placeholder="通过：写明交付可用与下一步。退回：写清缺什么、改哪里、怎样算通过。"></textarea><div class="review-actions"><button type="button" class="btn green" data-action="review" data-decision="accept">✓ 通过验收</button><button type="button" class="btn orange" data-action="review" data-decision="changes">↩ 退回修改</button></div><p class="field-hint" style="margin:9px 0 0">通过后状态变为「已完成」，并自动追加到 DECISIONS.md；退回时必须填写修改意见，下一轮提示词顶部会自动带上它。</p></div>' +
    '<div class="review-card"><div class="panel-title">验收 / 返工记录</div>' + timeline + (done ? '<div class="review-banner done-banner" style="margin-top:12px"><b>✓ 已完成</b><span>结果可交付、可发布。后续新需求请新建任务，保留本次历史。</span></div>' : '') + '</div></div>';
}

/* ============ ACTIONS ============ */
async function refreshAndRender() { await loadState(); renderAll(); if (store.modal === 'detail') renderDetail(); }
function fallbackClipboard(text) { const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
async function handleAction(el) {
  const act = el.dataset.action; if (!act) return;
  if (act === 'bg-close') return;
  if (act === 'close-modal') { closeModal(); return; }
  if (act === 'nav-filter') { store.filter = el.dataset.status; renderAll(); return; }
  if (act === 'new-task') { openNewTask(); return; }
  if (act === 'guide') { openGuide(); return; }
  if (act === 'open-task') { openTask(el.dataset.id); return; }
  if (act === 'detail-tab') { store.detailTab = el.dataset.tab; renderDetail(); return; }
  if (act === 'select-role') { store.detailRole = el.dataset.role; renderDetail(); return; }
  if (act === 'open-task-prompt') { store.detailRole = el.dataset.role; store.detailTab = 'prompt'; renderDetail(); return; }
  if (act === 'role-info') { openRole(el.dataset.role); return; }
  if (act === 'open-ai') { const r = store.data.roles[el.dataset.role]; if (r) { window.open(r.url, '_blank', 'noopener'); toast('已在新标签打开 ' + r.name); } return; }
  if (act === 'open-folder') { try { const r = await api('/api/open', { method: 'POST', body: { target: 'root' } }); toast(r.ok ? '已打开共享工作区文件夹' : '文件夹打开失败，请手动打开 ' + store.data.root); } catch (e) { toast(e.message); } return; }
  if (act === 'open-task-folder') { const t = currentTask(); if (!t) return; try { const r = await api('/api/open', { method: 'POST', body: { taskId: t.id, role: el.dataset.role || '' } }); toast(r.ok ? '已打开交付文件夹' : '交付文件夹尚未生成，请先创建任务目录'); } catch (e) { toast(e.message); } return; }
  if (act === 'copy-prompt') {
    const t = currentTask(); const role = el.dataset.role; if (!t || !t.prompts[role]) return; const ok = await copyText(t.prompts[role]);
    try { if (ok && t.assignments[role].status === 'waiting') { await api('/api/tasks/' + encodeURIComponent(t.id) + '/assignment', { method: 'POST', body: { role, status: 'working' } }); await refreshAndRender(); } } catch (e) {}
    toast(ok ? '提示词已复制，去粘贴给 ' + store.data.roles[role].name + ' 吧' : '复制未成功，请手动选中提示词复制');
    return;
  }
  if (act === 'mark-working') { const t = currentTask(), role = el.dataset.role; try { await api('/api/tasks/' + encodeURIComponent(t.id) + '/assignment', { method: 'POST', body: { role, status: 'working' } }); await refreshAndRender(); toast(store.data.roles[role].name + ' 已标记为处理中'); } catch (e) { toast(e.message); } return; }
  if (act === 'submit-text') {
    const t = currentTask(); const role = $('#deliveryRole')?.value; const text = $('#deliveryText')?.value || ''; const name = ($('#deliveryName')?.value || 'handoff.md').trim() || 'handoff.md';
    if (!text.trim()) { toast('先把 AI 的最终回复粘贴到文本框里'); return; }
    el.disabled = true; try { const res = await api('/api/tasks/' + encodeURIComponent(t.id) + '/delivery', { method: 'POST', body: { role, text, filename: name, label: name } }); await refreshAndRender(); toast('已收件 → ' + res.delivery.filename + '（' + res.task.statusLabel + '）'); } catch (e) { toast(e.message); el.disabled = false; } return;
  }
  if (act === 'review') {
    const t = currentTask(); const decision = el.dataset.decision; const note = ($('#reviewNote')?.value || '').trim(); if (decision === 'changes' && !note) { toast('退回修改时，请写清修改意见'); $('#reviewNote')?.focus(); return; }
    el.disabled = true; try { await api('/api/tasks/' + encodeURIComponent(t.id) + '/review', { method: 'POST', body: { decision, note } }); await refreshAndRender(); toast(decision === 'accept' ? '已通过验收，记录已写入 DECISIONS.md' : '已退回修改，返工意见已写入下一轮提示词'); } catch (e) { toast(e.message); el.disabled = false; } return;
  }
}
document.addEventListener('click', async ev => { const bg = ev.target.closest('.modal-bg'); if (bg && ev.target === bg) { closeModal(); return; } const el = ev.target.closest('[data-action]'); if (!el) return; try { await handleAction(el); } catch (e) { console.error(e); toast(e.message || '操作失败'); } });
document.addEventListener('submit', async ev => {
  if (ev.target.id !== 'newTaskForm') return; ev.preventDefault(); const form = ev.target; const fd = new FormData(form); const roles = fd.getAll('roles'); if (!roles.length) { toast('至少选择一个参与角色'); return; }
  const btn = $('#createTaskSubmit'); btn.disabled = true; const payload = { title: fd.get('title'), goal: fd.get('goal'), context: fd.get('context'), acceptance: fd.get('acceptance'), roles, priority: fd.get('priority'), due: fd.get('due') };
  try { const res = await api('/api/tasks', { method: 'POST', body: payload }); await loadState(); renderAll(); openTask(res.task.id, 'prompt'); toast('任务 ' + res.task.id + ' 已创建，交接提示词准备好了'); } catch (e) { toast(e.message); btn.disabled = false; }
});
$('#modalRoot').addEventListener('change', async ev => {
  if (ev.target.id === 'taskStatusSelect') { const t = currentTask(); try { await api('/api/tasks/' + encodeURIComponent(t.id) + '/status', { method: 'POST', body: { status: ev.target.value } }); await refreshAndRender(); toast('任务状态已更新'); } catch (e) { toast(e.message); } return; }
  if (ev.target.id === 'deliveryFile') {
    const file = ev.target.files && ev.target.files[0]; if (!file) return; const label = $('#deliveryFileName'); const role = $('#deliveryRole')?.value; const t = currentTask(); if (!role || !t) return;
    if (file.size > 20 * 1024 * 1024) { toast('单个文件请控制在 20MB 内'); ev.target.value = ''; return; }
    if (label) label.textContent = '正在上传 ' + file.name + '（' + fmtSize(file.size) + '）…';
    const reader = new FileReader();
    reader.onload = async () => { try { const res = await api('/api/tasks/' + encodeURIComponent(t.id) + '/delivery', { method: 'POST', body: { role, filename: file.name, mime: file.type || 'application/octet-stream', base64: reader.result, label: file.name } }); await refreshAndRender(); toast('已上传 ' + file.name + '（' + res.task.statusLabel + '）'); } catch (e) { toast(e.message); if (label) label.textContent = '上传失败：' + e.message; } };
    reader.onerror = () => { toast('读取文件失败，请换一个文件重试'); };
    reader.readAsDataURL(file);
  }
});
$('#statusNav').addEventListener('click', () => {});
$('#newTaskBtn').addEventListener('click', openNewTask);
$('#guideBtn').addEventListener('click', openGuide);
$('#brandHome').addEventListener('click', async ev => { ev.preventDefault(); if (store.modal) closeModal(); await loadState(); renderAll(); });
$('#searchInput').addEventListener('input', ev => { store.query = ev.target.value; renderBoard(); });
$('#openRootBtn').addEventListener('click', async () => { try { const r = await api('/api/open', { method: 'POST', body: { target: 'root' } }); toast(r.ok ? '已打开共享工作区文件夹' : '打开失败，请手动前往 ' + store.data.root); } catch (e) { toast(e.message); } });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape' && store.modal) closeModal(); });
window.addEventListener('focus', async () => { if (store.modal) return; try { await loadState(); renderAll(); } catch {} });
async function boot() { try { await loadState(); renderAll(); } catch (e) { $('#board').innerHTML = '<div class="empty-board"><div class="big">协作台连不上本地服务</div><p>' + esc(e.message) + '。请双击 ai-team 文件夹里的「启动协作台.cmd」，或运行 node start.mjs。</p></div>'; } }
boot();
