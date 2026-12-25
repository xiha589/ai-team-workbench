export const ROLE_ORDER = ['gemini', 'gpt', 'antigravity'];
export const ROLES = {
  gemini: {
    key: 'gemini', name: 'Gemini', short: 'Gemini', title: '创意总监 / 研究搭档', badge: '创意 · 研究',
    color: '#5B5BFF', bg: '#EEF0FF', url: 'https://gemini.google.com/app', openLabel: '打开 Gemini',
    strengths: ['多角度发散', '资料研究', '视觉与内容概念', '备选方向'],
    caution: '适合想清楚方向与素材，不负责长时间工程重构。',
    duties: [
      '负责发散、研究与创意判断，不替工程角色做最终工程交付。',
      '先给 2–4 个有实质差异的方向，每个写清核心钩子、适用人群、所需素材/数据、主要风险；再选 1 个推荐并说明理由。',
      '事实必须有来源或明确来自任务背景；假设单独标注，不编造来源、数据、案例。',
      '结尾附「给 GPT 的审查要点」和「给 Antigravity 的实现清单」各 3–5 条。'
    ],
    outputSpec: '研究/创意备忘录：先结论，再列方向对比与推荐理由；800–1500 字为宜，来源用链接列出。'
  },
  gpt: {
    key: 'gpt', name: 'GPT', short: 'GPT', title: '规划与审查搭档', badge: '规划 · 文案 · 审查',
    color: '#0B9F7B', bg: '#E5F7F0', url: 'https://chatgpt.com/', openLabel: '打开 ChatGPT',
    strengths: ['结构化拆解', '审稿与质检', '短视频脚本/标题/正文', '验收清单'],
    caution: '给它完整背景与取舍标准，避免只说“做好一点”。',
    duties: [
      '负责把已有材料收束成可执行计划、审核结论、文案或发布包；发现信息缺口要直接列出，不脑补。',
      '先结论、后步骤；文案提供可直接使用的终稿，并标明平台、受众与字数限制。',
      '交付物包含：成品/主要产出、风险与待确认、验收自查清单、下一棒交接说明。',
      '检查内容是否与真实产品功能一致，不夸大效果、不冒充机构或专业资质。'
    ],
    outputSpec: '可执行文档或成稿：先给可直接使用的成品，再给备选与上线检查清单；避免空泛建议。'
  },
  antigravity: {
    key: 'antigravity', name: 'Antigravity', short: 'Antigravity', title: '工程主控 / 实现工程师', badge: '代码 · 测试 · 整合',
    color: '#E34B2F', bg: '#FFECE7', url: 'https://antigravity.google.com/remote', openLabel: '打开 Antigravity',
    strengths: ['写代码与重构', '工具/MCP 调用', '跑测试与验证', '把方案做成可运行产物'],
    caution: '先确认验收标准再动手；涉及发布、删除等外部动作由总控批准。',
    duties: [
      '先读取 AGENTS.md、BRIEF.md、tasks/<任务编号>/brief.md、DECISIONS.md，再开始实现。',
      '在任务指定的 projects/<任务编号>/ 或文件范围内工作；不覆盖其他角色文件；跨文件改动说明范围。',
      '交付物包含：完成内容、关键文件路径、完整代码或可运行项目、测试/截图证据、已知风险与回滚方式。',
      '若运行在远程网页会话、无法读写本地文件：在回复中给完整可复制代码与建议保存路径，由总控收件归档。',
      '逐条对照验收标准标注「通过 / 未通过 / 未验证」并给证据。'
    ],
    outputSpec: '工程交付包：开头结论（能否交付/如何验证），随后是变更清单、关键代码或文件、测试命令及结果、遗留风险。'
  }
};
export const STATUSES = {
  todo: { key: 'todo', label: '待分派', description: '任务已建好，等待分派/启动' },
  in_progress: { key: 'in_progress', label: '进行中', description: '已有角色开始处理' },
  review: { key: 'review', label: '待验收', description: '交付物已收齐，等待总控决策' },
  done: { key: 'done', label: '已完成', description: '验收通过，结果可对外使用' }
};
export const ASSIGNMENT_STATUSES = {
  waiting: { key: 'waiting', label: '待处理' }, working: { key: 'working', label: '处理中' },
  submitted: { key: 'submitted', label: '已交付' }, changes: { key: 'changes', label: '需返工' }
};
export const PRIORITIES = { low: { key: 'low', label: '低' }, normal: { key: 'normal', label: '普通' }, high: { key: 'high', label: '高' } };
