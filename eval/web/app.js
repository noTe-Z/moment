const API_BASE = 'http://localhost:8000/api';

const mockRecordings = [
  { id: '1', timestamp: '2月7日 14:23', duration: '02:35', transcript: '今天数据pipeline又挂了，感觉这个月已经是第三次了。每次都要花半天时间修，真的很烦...' },
  { id: '2', timestamp: '2月7日 16:45', duration: '01:42', transcript: '跟PM开会讨论用户留存的问题，他们想要一个dashboard，但我觉得现在数据质量还不够...' },
  { id: '3', timestamp: '2月6日 09:15', duration: '03:12', transcript: '昨天想了一下监控的事情，可能需要建立一个更系统的alerting机制，但不知道从哪里开始...' },
  { id: '4', timestamp: '2月5日 18:30', duration: '02:08', transcript: '今天又跟那个senior engineer有分歧，他坚持用他的方案，但我觉得长期来看会有问题...' },
  { id: '5', timestamp: '2月5日 11:20', duration: '01:55', transcript: '早上review了一下上周的数据，发现周末的用户行为模式跟工作日完全不一样，这个insight挺有意思的...' }
];

const mockPrompts = [
  {
    id: 'v1.0',
    version: 'v1.0',
    name: '项目问题挖掘器',
    text: '你是一个专门服务数据科学家的项目教练。你的角色不是给答案，而是通过提问帮助用户更清晰地理解他们的项目困境...',
    usageCount: 5,
    avgRating: 3.8,
    isCurrent: true,
    createdAt: '2月5日 10:00'
  },
  {
    id: 'v1.1',
    version: 'v1.1',
    name: '项目问题挖掘器 - 强化具体性',
    text: '你是一个专门服务数据科学家的项目教练。每个问题必须引用用户在录音中提到的具体内容...',
    usageCount: 2,
    avgRating: 4.5,
    isCurrent: false,
    createdAt: '2月6日 15:30'
  }
];

const mockSessions = [
  {
    id: 's1',
    timestamp: '2月7日 14:30',
    recordingCount: 3,
    rating: 4,
    tags: ['很有启发', '问到了盲区'],
    promptVersion: 'v1.0',
    conversation: [
      { role: 'ai', text: '我注意到你在2月7日14:23和2月6日09:15的录音中都提到了数据pipeline的问题。你提到"这个月已经是第三次了"。请问：你们团队对"可接受的故障恢复时间"有明确的SLA吗？还是每次都是临时救火？' },
      { role: 'user', text: '其实没有明确的SLA，基本上都是出了问题再处理...' },
      { role: 'ai', text: '了解。那第二个问题：过去一个月的这三次故障中，有多少是可以通过更好的监控提前发现的，而不是等到影响用户？' },
      { role: 'user', text: '至少两次是可以的，主要是某个指标超过阈值，但我们没有设置alert...' }
    ],
    feedback: [
      { question: '你们团队对"可接受的故障恢复时间"有明确的SLA吗？', score: 5, tags: ['很有启发', '问到了盲区'] },
      { question: '过去一个月的这三次故障中，有多少是可以通过更好的监控提前发现的？', score: 4, tags: ['引导我思考行动'] }
    ]
  }
];

const FEEDBACK_TAGS = ['很有启发', '问到了盲区', '引导我思考行动', '太表面', '问错方向', '我已经想清楚了'];

const state = {
  currentTab: 'conversation',
  leftPanelMode: 'recordings',
  recordings: [],
  prompts: [],
  sessions: [],
  historySessions: [],
  historySessionId: null,
  selectedRecordings: new Set(),
  currentPromptId: '',
  conversation: [],
  conversationReadonly: false,
  promptLocked: false,
  userInput: '',
  showFeedback: false,
  selectedPromptDetailId: null,
  expandedSessionId: null,
  isEditing: false,
  editingPromptText: '',
  currentSessionId: null,
  customTags: [], // Store custom tags added by user
  addingCustomTag: { index: null, value: '' }, // Track which question is adding a custom tag
  feedback: {
    overallRating: 0,
    questionFeedback: [],
    actionPlanned: null,
    actionDescription: ''
  }
};

const appEl = document.getElementById('app');

const api = {
  async getRecordings() {
    const res = await fetch(`${API_BASE}/recordings`);
    if (!res.ok) throw new Error('recordings fetch failed');
    return res.json();
  },
  async refreshRecordings() {
    const res = await fetch(`${API_BASE}/recordings/refresh`, { method: 'POST' });
    if (!res.ok) throw new Error('recordings refresh failed');
    return res.json();
  },
  async getPrompts() {
    const res = await fetch(`${API_BASE}/prompts`);
    if (!res.ok) throw new Error('prompts fetch failed');
    return res.json();
  },
  async getSessions(promptId) {
    const url = promptId ? `${API_BASE}/sessions?prompt_id=${encodeURIComponent(promptId)}` : `${API_BASE}/sessions`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('sessions fetch failed');
    return res.json();
  },
  async retestSession(sessionId, promptId) {
    const url = promptId
      ? `${API_BASE}/sessions/${sessionId}/retest?prompt_id=${encodeURIComponent(promptId)}`
      : `${API_BASE}/sessions/${sessionId}/retest`;
    const res = await fetch(url, { method: 'POST' });
    if (!res.ok) throw new Error('retest failed');
    return res.json();
  },
  async startConversation(payload) {
    const res = await fetch(`${API_BASE}/conversations/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errorText = await res.text();
      let errorDetail = 'start conversation failed';
      try {
        const errorJson = JSON.parse(errorText);
        errorDetail = errorJson.detail || errorText;
      } catch {
        errorDetail = errorText || `HTTP ${res.status}`;
      }
      throw new Error(errorDetail);
    }
    return res.json();
  },
  async sendMessage(sessionId, payload) {
    const res = await fetch(`${API_BASE}/conversations/${sessionId}/message`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('send message failed');
    return res.json();
  },
  async submitFeedback(sessionId, payload) {
    const res = await fetch(`${API_BASE}/sessions/${sessionId}/feedback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('feedback failed');
    return res.json();
  },
  async createPrompt(payload) {
    const res = await fetch(`${API_BASE}/prompts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('create prompt failed');
    return res.json();
  },
  async updatePrompt(promptId, payload) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('update prompt failed');
    return res.json();
  },
  async clonePrompt(promptId, payload) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/clone`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('clone prompt failed');
    return res.json();
  },
  async setCurrentPrompt(promptId) {
    const res = await fetch(`${API_BASE}/prompts/${promptId}/set-current`, { method: 'POST' });
    if (!res.ok) throw new Error('set current prompt failed');
    return res.json();
  }
};

async function loadInitialData() {
  try {
    const [recordings, prompts, historySessions] = await Promise.all([
      api.getRecordings(),
      api.getPrompts(),
      api.getSessions()
    ]);
    state.recordings = recordings;
    state.prompts = prompts;
    state.historySessions = historySessions;
    state.currentPromptId = prompts.find(p => p.isCurrent)?.id || prompts[0]?.id || '';
    state.sessions = await api.getSessions(state.currentPromptId);
  } catch (err) {
    state.recordings = mockRecordings;
    state.prompts = mockPrompts;
    state.sessions = mockSessions;
    state.historySessions = mockSessions;
    state.currentPromptId = mockPrompts[0].id;
  }
  renderApp();
}

async function refreshPrompts() {
  try {
    state.prompts = await api.getPrompts();
  } catch (err) {
    state.prompts = mockPrompts;
  }
}

async function refreshHistorySessions() {
  try {
    state.historySessions = await api.getSessions();
  } catch (err) {
    state.historySessions = mockSessions;
  }
}

function findSessionById(sessionId) {
  return (
    state.historySessions.find(item => item.id === sessionId) ||
    state.sessions.find(item => item.id === sessionId)
  );
}

function setState(patch) {
  Object.assign(state, patch);
  renderApp();
}

function renderStars(activeCount, sizeClass = 'star') {
  return [1, 2, 3, 4, 5]
    .map(score => `<i data-lucide="star" class="${sizeClass} ${score <= activeCount ? 'active' : ''}" data-score="${score}"></i>`)
    .join('');
}

function renderHeader() {
  return `
    <div class="header">
      <div class="header-title">微表达 AI实验平台</div>
      <div class="tab-buttons">
        <button class="tab-button ${state.currentTab === 'conversation' ? 'active' : ''}" data-action="switch-tab" data-tab="conversation">对话实验</button>
        <button class="tab-button ${state.currentTab === 'prompts' ? 'active' : ''}" data-action="switch-tab" data-tab="prompts">Prompt管理</button>
      </div>
    </div>
  `;
}

function renderRecordings() {
  return state.recordings
    .map(rec => {
      const selected = state.selectedRecordings.has(rec.id);
      return `
        <div class="recording-item ${selected ? 'selected' : ''}" data-action="toggle-recording" data-id="${rec.id}">
          <div class="recording-meta">
            <input type="checkbox" ${selected ? 'checked' : ''} />
            <span class="recording-time">${rec.timestamp}</span>
            <span class="recording-duration">${rec.duration}</span>
          </div>
          <div class="recording-text line-clamp-2">${rec.transcript}</div>
        </div>
      `;
    })
    .join('');
}

function renderHistoryList() {
  if (!state.historySessions.length) {
    return `<div class="panel-subtitle">暂无历史对话</div>`;
  }
  return state.historySessions
    .map(session => {
      const active = state.historySessionId === session.id;
      const ratingVal = session.rating || 0;
      return `
        <div class="recording-item ${active ? 'selected' : ''}" data-action="open-history" data-id="${session.id}">
          <div class="recording-meta">
            <span class="recording-time">${session.timestamp}</span>
            <span class="recording-duration">${session.promptVersion || ''}</span>
          </div>
          <div class="recording-text" style="font-size:13px;margin-left:0;">
            ${session.recordingCount || 0} 条录音 · ${ratingVal ? `${ratingVal}/5 分` : '未评分'}
          </div>
          <div class="history-actions">
            <button class="ghost-button small" data-action="continue-session" data-id="${session.id}">继续对话</button>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderConversationMessages() {
  if (!state.conversation.length) {
    return `
      <div class="empty-state">
        <div>
          <i data-lucide="message-square"></i>
          <div>选择录音并开始新对话</div>
        </div>
      </div>
    `;
  }
  return state.conversation
    .map(msg => {
      const refs = msg.recordingRefs?.length ? `<div class="bubble-ref">基于录音: ${msg.recordingRefs.join(', ')}</div>` : '';
      return `
        <div class="bubble-row ${msg.role}">
          <div class="bubble ${msg.role}">
            ${msg.text}
            ${refs}
          </div>
        </div>
      `;
    })
    .join('');
}

function renderConversationTab() {
  const currentPrompt = state.prompts.find(p => p.id === state.currentPromptId) || state.prompts[0];
  const isPromptLocked = state.conversationReadonly || (state.currentSessionId && state.promptLocked);
  return `
    <div class="main-content">
      <div class="panel-left">
        <div class="panel-header">
          <div class="panel-header-row">
            <div class="panel-title">数据面板</div>
            <button class="link-button" data-action="refresh-recordings">刷新数据</button>
          </div>
          <div class="panel-subtitle">录音与历史对话切换</div>
          <div class="panel-tabs">
            <button class="panel-tab ${state.leftPanelMode === 'recordings' ? 'active' : ''}" data-action="switch-left-panel" data-mode="recordings">录音列表</button>
            <button class="panel-tab ${state.leftPanelMode === 'history' ? 'active' : ''}" data-action="switch-left-panel" data-mode="history">对话历史</button>
          </div>
        </div>
        <div class="recordings-list">
          ${state.leftPanelMode === 'recordings' ? renderRecordings() : renderHistoryList()}
        </div>
      </div>
      <div class="panel-right">
        <div class="toolbar">
          <div class="toolbar-left">
            <span class="toolbar-label">当前Prompt:</span>
            <select class="prompt-select" data-action="change-prompt" ${isPromptLocked ? 'disabled' : ''}>
              ${state.prompts
                .map(
                  prompt =>
                    `<option value="${prompt.id}" ${prompt.id === currentPrompt?.id ? 'selected' : ''}>${prompt.version} - ${prompt.name}</option>`
                )
                .join('')}
            </select>
            ${isPromptLocked ? '<span class="toolbar-hint">已锁定</span>' : ''}
          </div>
          <div class="toolbar-actions">
            <button class="primary-button ${state.leftPanelMode === 'history' ? 'disabled' : ''}" data-action="start-conversation">开始新对话</button>
            ${state.conversation.length ? '<button class="secondary-button" data-action="open-feedback">结束并评价</button>' : ''}
          </div>
        </div>
        ${
          state.conversationReadonly
            ? '<div class="history-banner">当前为历史对话预览，只读模式</div>'
            : ''
        }
        <div class="conversation-area">
          ${renderConversationMessages()}
        </div>
        ${
          state.conversation.length && !state.conversationReadonly
            ? `
        <div class="input-area">
          <div class="input-area-inner">
            <textarea rows="1" class="chat-input" placeholder="输入你的回答..." data-action="input-message">${state.userInput}</textarea>
            <button class="send-btn" data-action="send-message"><i data-lucide="arrow-up"></i></button>
          </div>
        </div>`
            : ''
        }
      </div>
    </div>
  `;
}

function renderPromptCards() {
  return state.prompts
    .map(prompt => {
      return `
        <div class="prompt-card ${prompt.isCurrent ? 'current' : ''}" data-action="open-prompt-detail" data-id="${prompt.id}">
          <div class="prompt-card-header">
            <div>
              <div class="prompt-title">${prompt.version}</div>
              <div class="prompt-name">${prompt.name}</div>
            </div>
            ${prompt.isCurrent ? '<span class="prompt-badge">当前使用</span>' : ''}
          </div>
          <div class="prompt-stat">
            <i data-lucide="message-square"></i>
            <span>已用于 ${prompt.usageCount || 0} 次对话</span>
          </div>
          <div class="prompt-stat">
            <span>${renderStars(Math.round(prompt.avgRating || 0), 'star')}</span>
            <span>平均 ${(prompt.avgRating || 0).toFixed(1)} 分</span>
          </div>
          <div class="prompt-created">创建于 ${prompt.createdAt}</div>
        </div>
      `;
    })
    .join('');
}

function renderPromptDetail() {
  const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
  if (!prompt) return '';
  const sessions = state.sessions || [];
  return `
    <div class="detail-view">
      <div class="detail-left">
        <div class="detail-header">
          <div>
            <div class="detail-title">${prompt.version} - ${prompt.name}</div>
            <div class="detail-subtitle">创建于 ${prompt.createdAt}</div>
          </div>
          <button class="icon-button" data-action="close-prompt-detail"><i data-lucide="x"></i></button>
        </div>
        <div class="detail-body">
          ${
            state.isEditing
              ? `<textarea class="text-area" rows="16" data-action="edit-prompt-text">${state.editingPromptText}</textarea>`
              : `<div class="prompt-text">${prompt.text}</div>`
          }
        </div>
        <div class="detail-actions">
          ${
            state.isEditing
              ? `
              <button class="primary-button" data-action="save-prompt-text">保存修改</button>
              <button class="ghost-button" data-action="create-version-from-edit">创建新版本</button>
              <button class="ghost-button" data-action="cancel-edit">取消</button>
          `
              : `
              <button class="ghost-button" data-action="start-edit"><i data-lucide="edit-2"></i> 编辑</button>
          `
          }
        </div>
      </div>
      <div class="detail-right">
        <div class="session-header">
          <div class="panel-title">历史对话 (${sessions.length})</div>
          <div class="panel-subtitle">使用此Prompt版本的对话记录</div>
        </div>
        <div class="session-list">
          ${sessions
            .map(session => {
              const expanded = state.expandedSessionId === session.id;
              const conv = session.conversation || [];
              const aiMessages = conv.filter(m => m.role === 'ai');
              const userMessages = conv.filter(m => m.role === 'user');
              const summaryText = aiMessages[0]?.text || '';
              const userReplyText = userMessages[0]?.text || '';
              const truncate = (text, len) => text.length > len ? text.slice(0, len) + '...' : text;
              const ratingVal = session.rating || 0;
              return `
                <div class="session-card ${expanded ? 'expanded' : ''}">
                  <div class="session-card-header" data-action="toggle-session" data-id="${session.id}">
                    <div class="session-meta">
                      <div class="panel-title">
                        <i data-lucide="${expanded ? 'chevron-down' : 'chevron-right'}"></i>
                        ${session.timestamp}
                      </div>
                      <div style="display:flex;align-items:center;gap:8px;">
                        ${ratingVal ? `<span class="session-rating-badge"><i data-lucide="star"></i> ${ratingVal}/5</span>` : '<span class="muted">未评分</span>'}
                        <span class="muted">${session.recordingCount || 0} 条录音</span>
                      </div>
                    </div>
                    ${(session.tags || []).length ? `<div class="session-tags">${session.tags.map(t => `<span class="tag" style="pointer-events:none;font-size:11px;padding:2px 8px;">${t}</span>`).join('')}</div>` : ''}
                    ${!expanded ? `
                    <div class="session-preview">
                      ${summaryText ? `<div class="session-preview-label">AI 摘要</div><div class="session-preview-text">${truncate(summaryText, 120)}</div>` : ''}
                      ${userReplyText ? `<div class="session-preview-label">用户回复</div><div class="session-preview-text">${truncate(userReplyText, 100)}</div>` : ''}
                    </div>` : ''}
                  </div>
                  ${
                    expanded
                      ? `
                    <div class="session-conversation">
                      ${conv.length ? conv
                        .map(
                          msg => `
                        <div class="session-message ${msg.role === 'user' ? 'user' : ''}">
                          <div class="muted" style="font-weight:600;margin-bottom:4px;">${msg.role === 'ai' ? 'AI' : '用户'}</div>
                          <div style="white-space:pre-wrap;word-wrap:break-word;">${msg.text}</div>
                        </div>`
                        )
                        .join('') : '<div class="session-message"><div class="muted">暂无对话内容</div></div>'}
                    </div>
                    <div class="session-footer">
                      <button class="ghost-button" data-action="continue-session" data-id="${session.id}">
                        <i data-lucide="message-square"></i>
                        继续对话
                      </button>
                      <button class="ghost-button" data-action="retest-session" data-id="${session.id}">
                        <i data-lucide="play"></i>
                        用当前版本重新测试
                      </button>
                    </div>
                  `
                      : ''
                  }
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;
}

function renderPromptTab() {
  if (state.selectedPromptDetailId) {
    return renderPromptDetail();
  }
  return `
    <div class="prompt-grid">
      <div class="prompt-grid-inner">
        <div class="prompt-grid-header">
          <div class="prompt-grid-title">Prompt版本管理</div>
          <button class="primary-button" data-action="create-prompt"><i data-lucide="plus"></i> 创建新Prompt</button>
        </div>
        <div class="prompt-cards">
          ${renderPromptCards()}
        </div>
      </div>
    </div>
  `;
}

function renderFeedbackModal() {
  if (!state.showFeedback) return '';
  const questions = (state.conversation || []).filter(msg => msg.role === 'ai').slice(0, 3);
  return `
    <div class="modal">
      <div class="modal-card">
        <div class="detail-header">
          <div class="detail-title">对话反馈</div>
          <button class="icon-button" data-action="close-feedback"><i data-lucide="x"></i></button>
        </div>
        <div class="modal-body">
          <div>
            <div class="panel-title">整体评分</div>
            <div class="rating-row" data-action="overall-rating">
              ${[1, 2, 3, 4, 5]
                .map(
                  score => `<button class="icon-button" data-score="${score}">
                      <i data-lucide="star" class="star ${score <= state.feedback.overallRating ? 'active' : ''}"></i>
                    </button>`
                )
                .join('')}
            </div>
          </div>
          <div>
            <div class="panel-title">针对每个问题的反馈</div>
            ${questions
              .map((q, index) => {
                const feedback = state.feedback.questionFeedback[index] || { score: 0, tags: [], text: '' };
                return `
                  <div class="prompt-text">
                    <div><strong>问题 ${index + 1}:</strong> ${q.text}</div>
                    <div class="muted" style="margin-top:10px;">有用性评分</div>
                    <div class="rating-row" data-action="question-rating" data-index="${index}">
                      ${[1, 2, 3, 4, 5]
                        .map(
                          score => `<button class="icon-button" data-score="${score}">
                              <i data-lucide="star" class="star ${score <= (feedback.score || 0) ? 'active' : ''}"></i>
                            </button>`
                        )
                        .join('')}
                    </div>
                    <div class="muted" style="margin-top:10px;">反馈标签（可多选）</div>
                    <div class="tag-list">
                      ${FEEDBACK_TAGS.map(
                        tag => `<button class="tag ${(feedback.tags || []).includes(tag) ? 'active' : ''}" data-action="toggle-tag" data-index="${index}" data-tag="${tag}">${tag}</button>`
                      ).join('')}
                      ${state.customTags.map(
                        tag => `<button class="tag ${(feedback.tags || []).includes(tag) ? 'active' : ''}" data-action="toggle-tag" data-index="${index}" data-tag="${tag}">${tag}</button>`
                      ).join('')}
                      ${state.addingCustomTag.index === index ? `
                        <div style="display:inline-flex;align-items:center;gap:4px;">
                          <input type="text" class="tag-input" data-action="custom-tag-input" data-index="${index}" placeholder="输入新标签..." value="${state.addingCustomTag.value}" style="padding:4px 8px;border:1px solid #d0d5dd;border-radius:999px;font-size:14px;min-width:120px;outline:none;">
                          <button class="tag tag-add" data-action="submit-custom-tag" data-index="${index}" style="background:#2f80ed;color:#fff;border-color:#2f80ed;">✓</button>
                          <button class="tag tag-add" data-action="cancel-add-custom-tag" data-index="${index}" style="background:#98a2b3;color:#fff;border-color:#98a2b3;">✕</button>
                        </div>
                      ` : `
                        <button class="tag tag-add" data-action="start-add-custom-tag" data-index="${index}" style="background:#f0f2f5;color:#667085;border-color:#d0d5dd;">+</button>
                      `}
                    </div>
                    <div class="muted" style="margin-top:10px;">补充说明（可选）</div>
                    <textarea class="text-area" rows="2" data-action="question-text" data-index="${index}">${feedback.text || ''}</textarea>
                  </div>
                `;
              })
              .join('')}
          </div>
          <div>
            <div class="panel-title">这次对话后，你是否计划采取某些行动？</div>
            <div class="rating-row" style="margin:10px 0;">
              <button class="ghost-button ${state.feedback.actionPlanned === 'yes' ? 'active' : ''}" data-action="set-action" data-value="yes">是</button>
              <button class="ghost-button ${state.feedback.actionPlanned === 'no' ? 'active' : ''}" data-action="set-action" data-value="no">否</button>
            </div>
            <textarea class="text-area" rows="3" placeholder="简单描述你打算做什么..." data-action="action-description">${state.feedback.actionDescription || ''}</textarea>
          </div>
        </div>
        <div class="modal-actions">
          <button class="ghost-button" data-action="close-feedback">取消</button>
          <button class="primary-button" data-action="submit-feedback">提交反馈</button>
        </div>
      </div>
    </div>
  `;
}

function renderApp() {
  // Save scroll position before rendering
  const modalBody = document.querySelector('.modal-body');
  const sessionList = document.querySelector('.session-list');
  const scrollPositions = {
    modalBody: modalBody ? modalBody.scrollTop : 0,
    sessionList: sessionList ? sessionList.scrollTop : 0
  };
  
  appEl.innerHTML = `
    ${renderHeader()}
    ${state.currentTab === 'conversation' ? renderConversationTab() : renderPromptTab()}
    ${renderFeedbackModal()}
  `;
  if (window.lucide) {
    window.lucide.createIcons();
  }
  adjustInputHeight();
  
  // Restore scroll positions after rendering
  setTimeout(() => {
    const newModalBody = document.querySelector('.modal-body');
    const newSessionList = document.querySelector('.session-list');
    if (newModalBody && scrollPositions.modalBody > 0) {
      newModalBody.scrollTop = scrollPositions.modalBody;
    }
    if (newSessionList && scrollPositions.sessionList > 0) {
      newSessionList.scrollTop = scrollPositions.sessionList;
    }
  }, 0);
}

function resetFeedback() {
  state.feedback = {
    overallRating: 0,
    questionFeedback: [],
    actionPlanned: null,
    actionDescription: ''
  };
}

function toggleRecording(id) {
  if (state.selectedRecordings.has(id)) {
    state.selectedRecordings.delete(id);
  } else {
    state.selectedRecordings.add(id);
  }
  renderApp();
}

function adjustInputHeight() {
  const textarea = document.querySelector('.chat-input');
  if (!textarea) return;
  textarea.style.height = 'auto';
  textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
}

async function handleStartConversation() {
  if (!state.selectedRecordings.size) {
    window.alert('请先选择至少一条录音');
    return;
  }

  const payload = {
    prompt_id: state.currentPromptId,
    recording_ids: Array.from(state.selectedRecordings)
  };

  try {
    const response = await api.startConversation(payload);
    state.currentSessionId = response.session_id;
    state.conversation = [response.message];
    state.conversationReadonly = false;
    state.promptLocked = true; // Lock prompt immediately when conversation starts
    state.userInput = '';
    resetFeedback();
  } catch (err) {
    console.error('Start conversation error:', err);
    const errorMsg = err.message || '未知错误';
    if (errorMsg.includes('Failed to fetch') || errorMsg.includes('NetworkError')) {
      window.alert('无法连接到后端服务器，请确认后端已启动（运行 python run.py）');
    } else if (errorMsg.includes('503') || errorMsg.includes('AI_BUILDER_TOKEN')) {
      window.alert('AI_BUILDER_TOKEN 未设置，请检查 .env 文件');
    } else {
      window.alert(`对话启动失败: ${errorMsg}`);
    }
  }
  renderApp();
}

async function handleSendMessage() {
  if (!state.userInput.trim()) return;
  if (!state.currentSessionId) {
    window.alert('请先开始新对话');
    return;
  }
  const userMessage = { role: 'user', text: state.userInput.trim() };
  state.conversation = [...state.conversation, userMessage];
  state.promptLocked = true;
  state.userInput = '';
  renderApp();

  try {
    if (state.currentSessionId) {
      const response = await api.sendMessage(state.currentSessionId, { text: userMessage.text });
      state.conversation = [...state.conversation, response.message];
      renderApp();
      return;
    }
  } catch (err) {
    window.alert('发送失败，请确认后端与AI_BUILDER_TOKEN配置');
  }
}

async function submitFeedback() {
  const questions = (state.conversation || []).filter(msg => msg.role === 'ai').slice(0, 3);
  const payload = {
    overall_rating: state.feedback.overallRating,
    action_planned: state.feedback.actionPlanned === 'yes',
    action_description: state.feedback.actionDescription,
    question_feedback: state.feedback.questionFeedback.map((fb, index) => ({
      question_order: index + 1,
      question_text: fb.questionText || questions[index]?.text || '',
      usefulness_score: fb.score,
      feedback_tags: fb.tags || [],
      feedback_text: fb.text || ''
    }))
  };

  try {
    if (state.currentSessionId) {
      await api.submitFeedback(state.currentSessionId, payload);
    }
    window.alert('反馈已保存');
    state.showFeedback = false;
    // Don't clear currentSessionId or promptLocked - allow user to edit feedback again
    await refreshHistorySessions();
    renderApp();
  } catch (err) {
    window.alert('反馈保存失败，请检查后端连接');
    state.showFeedback = false;
    renderApp();
  }
}

document.body.addEventListener('click', async event => {
  // First check if clicking inside a session-card-header
  const sessionHeader = event.target.closest('.session-card-header[data-action="toggle-session"]');
  if (sessionHeader) {
    // If clicking inside session-card-header, use it as the target
    const sessionId = sessionHeader.dataset.id;
    if (sessionId) {
      event.preventDefault();
      event.stopPropagation();
      state.expandedSessionId = state.expandedSessionId === sessionId ? null : sessionId;
      renderApp();
      // Scroll to the expanded session after rendering
      if (state.expandedSessionId === sessionId) {
        setTimeout(() => {
          const card = sessionHeader.closest('.session-card');
          if (card) {
            const sessionList = card.closest('.session-list');
            if (sessionList) {
              const cardRect = card.getBoundingClientRect();
              const listRect = sessionList.getBoundingClientRect();
              const footer = card.querySelector('.session-footer');
              const footerRect = footer ? footer.getBoundingClientRect() : null;
              
              // Calculate if we need to scroll
              const cardTop = cardRect.top - listRect.top + sessionList.scrollTop;
              const cardBottom = cardRect.bottom - listRect.top + sessionList.scrollTop;
              const visibleTop = sessionList.scrollTop;
              const visibleBottom = sessionList.scrollTop + listRect.height;
              
              // If card is not fully visible, scroll to show it
              if (cardTop < visibleTop) {
                sessionList.scrollTo({ top: cardTop - 20, behavior: 'smooth' });
              } else if (cardBottom > visibleBottom) {
                // Ensure footer is visible
                if (footerRect && footerRect.bottom > listRect.bottom) {
                  const scrollAmount = footerRect.bottom - listRect.bottom + 20;
                  sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
                }
              }
            } else {
              // Fallback to scrollIntoView
              card.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          }
        }, 150);
      }
      return;
    }
  }
  
  // Otherwise, use the normal event delegation
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;

  if (action === 'switch-tab') {
    setState({
      currentTab: target.dataset.tab,
      selectedPromptDetailId: null,
      conversationReadonly: false,
      leftPanelMode: 'recordings'
    });
  }
  if (action === 'switch-left-panel') {
    state.leftPanelMode = target.dataset.mode;
    if (state.leftPanelMode === 'history') {
      await refreshHistorySessions();
    } else {
      state.historySessionId = null;
      state.conversationReadonly = false;
    }
    renderApp();
  }
  if (action === 'toggle-recording') {
    toggleRecording(target.dataset.id);
  }
  if (action === 'open-history') {
    const session = state.historySessions.find(item => item.id === target.dataset.id);
    if (!session) return;
    state.historySessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = true;
    state.currentSessionId = null;
    state.userInput = '';
    renderApp();
  }
  if (action === 'refresh-recordings') {
    try {
      const response = await api.refreshRecordings();
      state.recordings = response.recordings;
    } catch (err) {
      state.recordings = mockRecordings;
    }
    renderApp();
  }
  if (action === 'start-conversation') {
    handleStartConversation();
  }
  if (action === 'send-message') {
    handleSendMessage();
  }
  if (action === 'open-feedback') {
    state.showFeedback = true;
    renderApp();
  }
  if (action === 'close-feedback') {
    state.showFeedback = false;
    renderApp();
  }
  if (action === 'open-prompt-detail') {
    state.selectedPromptDetailId = target.dataset.id;
    state.isEditing = false;
    state.editingPromptText = '';
    try {
      state.sessions = await api.getSessions(target.dataset.id);
    } catch (err) {
      state.sessions = mockSessions;
    }
    renderApp();
  }
  if (action === 'close-prompt-detail') {
    state.selectedPromptDetailId = null;
    renderApp();
  }
  if (action === 'start-edit') {
    const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    state.isEditing = true;
    state.editingPromptText = prompt?.text || '';
    renderApp();
  }
  if (action === 'cancel-edit') {
    state.isEditing = false;
    renderApp();
  }
  if (action === 'save-prompt-text') {
    const prompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    if (prompt) {
      prompt.text = state.editingPromptText;
    }
    try {
      await api.updatePrompt(state.selectedPromptDetailId, { text: state.editingPromptText });
      await refreshPrompts();
    } catch (err) {
      // fallback to local edit only
    }
    state.isEditing = false;
    renderApp();
  }
  if (action === 'create-version-from-edit') {
    const basePrompt = state.prompts.find(p => p.id === state.selectedPromptDetailId);
    const version = window.prompt('新版本号', basePrompt ? basePrompt.version : 'v1.1');
    if (!version) return;
    const name = window.prompt('新版本名称', basePrompt ? basePrompt.name : '项目问题挖掘器');
    if (!name) return;
    try {
      await api.createPrompt({ version, name, text: state.editingPromptText });
      await refreshPrompts();
      state.isEditing = false;
      state.selectedPromptDetailId = null;
      renderApp();
    } catch (err) {
      window.alert('创建新版本失败，请检查后端连接与AI_BUILDER配置');
    }
  }
  if (action === 'create-prompt') {
    const version = window.prompt('版本号', 'v1.2');
    if (!version) return;
    const name = window.prompt('名称', '项目问题挖掘器 - 新版本');
    if (!name) return;
    const text = window.prompt('Prompt文本', '请基于录音提出3个问题');
    if (!text) return;
    try {
      await api.createPrompt({ version, name, text });
      await refreshPrompts();
      renderApp();
    } catch (err) {
      window.alert('创建Prompt失败（后端未连接）');
    }
  }
  if (action === 'toggle-session') {
    event.preventDefault();
    event.stopPropagation();
    const sessionId = target.dataset.id;
    if (!sessionId) return;
    // Toggle the expanded state
    state.expandedSessionId = state.expandedSessionId === sessionId ? null : sessionId;
    renderApp();
    // Scroll to the expanded session after rendering
    if (state.expandedSessionId === sessionId) {
      setTimeout(() => {
        const card = target.closest('.session-card');
        if (card) {
          const sessionList = card.closest('.session-list');
          if (sessionList) {
            const cardRect = card.getBoundingClientRect();
            const listRect = sessionList.getBoundingClientRect();
            const footer = card.querySelector('.session-footer');
            const footerRect = footer ? footer.getBoundingClientRect() : null;
            
            // Calculate if we need to scroll
            const cardTop = cardRect.top - listRect.top + sessionList.scrollTop;
            const cardBottom = cardRect.bottom - listRect.top + sessionList.scrollTop;
            const visibleTop = sessionList.scrollTop;
            const visibleBottom = sessionList.scrollTop + listRect.height;
            
            // If card is not fully visible, scroll to show it
            if (cardTop < visibleTop) {
              sessionList.scrollTo({ top: cardTop - 20, behavior: 'smooth' });
            } else if (cardBottom > visibleBottom) {
              // Ensure footer is visible with extra padding
              if (footerRect && footerRect.bottom > listRect.bottom) {
                const scrollAmount = footerRect.bottom - listRect.bottom + 40;
                sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
              } else {
                // Scroll to show the bottom of the card
                const scrollAmount = cardBottom - visibleBottom + 40;
                sessionList.scrollTo({ top: sessionList.scrollTop + scrollAmount, behavior: 'smooth' });
              }
            }
          } else {
            // Fallback to scrollIntoView
            card.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }
      }, 150);
    }
  }
  if (action === 'retest-session') {
    try {
      const response = await api.retestSession(target.dataset.id, state.selectedPromptDetailId);
      state.currentSessionId = response.session_id;
      state.conversation = [response.message];
      state.conversationReadonly = false;
      if (state.selectedPromptDetailId) {
        try {
          state.sessions = await api.getSessions(state.selectedPromptDetailId);
        } catch (err) {
          state.sessions = mockSessions;
        }
      }
      await refreshHistorySessions();
      renderApp();
    } catch (err) {
      window.alert('重新测试失败，请检查后端连接与AI_BUILDER配置');
    }
  }
  if (action === 'continue-session') {
    const session = findSessionById(target.dataset.id);
    if (!session) return;
    const prompt = state.prompts.find(item => item.id === session.promptId) ||
      state.prompts.find(item => item.version === session.promptVersion);
    if (prompt) {
      state.currentPromptId = prompt.id;
    }
    state.currentTab = 'conversation';
    state.leftPanelMode = 'history';
    state.historySessionId = session.id;
    state.currentSessionId = session.id;
    state.conversation = session.conversation || [];
    state.conversationReadonly = false;
    state.promptLocked = true;
    state.userInput = '';
    renderApp();
  }
  if (action === 'overall-rating') {
    const scoreTarget = event.target.closest('[data-score]');
    const score = Number(scoreTarget?.dataset.score || 0);
    if (score) {
      state.feedback.overallRating = score;
      renderApp();
    }
  }
  if (action === 'question-rating') {
    const index = Number(target.dataset.index || 0);
    const scoreTarget = event.target.closest('[data-score]');
    const score = Number(scoreTarget?.dataset.score || 0);
    if (score) {
      state.feedback.questionFeedback[index] = state.feedback.questionFeedback[index] || {};
      state.feedback.questionFeedback[index].score = score;
      renderApp();
    }
  }
  if (action === 'toggle-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    const tag = target.dataset.tag;
    if (!tag || isNaN(index)) return;
    const entry = state.feedback.questionFeedback[index] || { tags: [] };
    if (!entry.tags) entry.tags = [];
    if (entry.tags.includes(tag)) {
      entry.tags = entry.tags.filter(t => t !== tag);
    } else {
      entry.tags.push(tag);
    }
    state.feedback.questionFeedback[index] = entry;
    // Cancel any active custom tag input
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'start-add-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    state.addingCustomTag = { index, value: '' };
    renderApp();
    // Focus the input after rendering
    setTimeout(() => {
      const input = document.querySelector(`input[data-action="custom-tag-input"][data-index="${index}"]`);
      if (input) input.focus();
    }, 0);
  }
  if (action === 'cancel-add-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'submit-custom-tag') {
    event.preventDefault();
    event.stopPropagation();
    const index = Number(target.dataset.index || 0);
    const input = document.querySelector(`input[data-action="custom-tag-input"][data-index="${index}"]`);
    const tagValue = input ? input.value.trim() : '';
    if (tagValue && !state.customTags.includes(tagValue)) {
      state.customTags.push(tagValue);
    }
    if (tagValue) {
      const entry = state.feedback.questionFeedback[index] || { tags: [] };
      if (!entry.tags) entry.tags = [];
      if (!entry.tags.includes(tagValue)) {
        entry.tags.push(tagValue);
      }
      state.feedback.questionFeedback[index] = entry;
    }
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (action === 'set-action') {
    state.feedback.actionPlanned = target.dataset.value;
    renderApp();
  }
  if (action === 'submit-feedback') {
    submitFeedback();
  }
});

document.body.addEventListener('input', event => {
  const target = event.target;
  if (target.dataset.action === 'input-message') {
    state.userInput = target.value;
    adjustInputHeight();
  }
  if (target.dataset.action === 'edit-prompt-text') {
    state.editingPromptText = target.value;
  }
  if (target.dataset.action === 'question-text') {
    const index = Number(target.dataset.index || 0);
    state.feedback.questionFeedback[index] = state.feedback.questionFeedback[index] || {};
    state.feedback.questionFeedback[index].text = target.value;
  }
  if (target.dataset.action === 'action-description') {
    state.feedback.actionDescription = target.value;
  }
  if (target.dataset.action === 'custom-tag-input') {
    const index = Number(target.dataset.index || 0);
    state.addingCustomTag = { index, value: target.value };
  }
});

document.body.addEventListener('change', async event => {
  const target = event.target;
  if (target.dataset.action === 'change-prompt') {
    if (state.currentSessionId && state.promptLocked) {
      window.alert('已开始对话，无法切换Prompt');
      renderApp();
      return;
    }
    state.currentPromptId = target.value;
    try {
      state.sessions = await api.getSessions(state.currentPromptId);
    } catch (err) {
      state.sessions = mockSessions;
    }
    renderApp();
  }
});

document.body.addEventListener('keydown', event => {
  if (event.target.dataset.action === 'input-message' && event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    handleSendMessage();
  }
  if (event.target.dataset.action === 'custom-tag-input' && event.key === 'Enter') {
    event.preventDefault();
    const index = Number(event.target.dataset.index || 0);
    const tagValue = event.target.value.trim();
    if (tagValue && !state.customTags.includes(tagValue)) {
      state.customTags.push(tagValue);
    }
    if (tagValue) {
      const entry = state.feedback.questionFeedback[index] || { tags: [] };
      if (!entry.tags) entry.tags = [];
      if (!entry.tags.includes(tagValue)) {
        entry.tags.push(tagValue);
      }
      state.feedback.questionFeedback[index] = entry;
    }
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
  if (event.target.dataset.action === 'custom-tag-input' && event.key === 'Escape') {
    event.preventDefault();
    state.addingCustomTag = { index: null, value: '' };
    renderApp();
  }
});

loadInitialData();
