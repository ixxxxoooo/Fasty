// @author ixxxxoooo
/**
 * AI 助手插件 — 纯逻辑模块（会话管理 / 绘画记录 / 消息工具）
 *
 * 与 UI 解耦，便于单元测试。所有函数为纯函数（或仅依赖传入参数），
 * 不直接调用 fasty API / localStorage，由 AiChat.vue 负责读写持久化。
 */

/** AI 聊天消息 */
export interface AiChatMessage {
  role: 'user' | 'assistant'
  content: string
  /** 思维链（思考过程） */
  reasoning_content?: string
  timestamp: number
}

/** 对话会话 */
export interface AiChatSession {
  id: string
  title: string
  createdAt: number
  updatedAt: number
  messages: AiChatMessage[]
}

/** AI 绘画记录 */
export interface AiDrawRecord {
  id: string
  /** 生成提示词 */
  prompt: string
  /** 图片本地路径 */
  path: string
  /** 图片尺寸，如 1024x1024 */
  size: string
  createdAt: number
}

/** 插件持久化数据结构 */
export interface AiChatData {
  sessions: AiChatSession[]
  activeSessionId: string | null
  drawRecords: AiDrawRecord[]
}

/** 单个会话保留的最大消息数 */
export const MAX_MESSAGES_PER_SESSION = 80;
/** 会话标题最大长度 */
export const MAX_TITLE_LENGTH = 24;

/** 生成唯一 ID（时间戳 + 随机段） */
export function generateId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 创建空的持久化数据结构 */
export function createEmptyData(): AiChatData {
  return {
    sessions: [],
    activeSessionId: null,
    drawRecords: [],
  };
}

/** 从消息中推导会话标题 */
export function buildTitle(messages: AiChatMessage[]): string {
  const firstUser = messages.find(m => m.role === 'user');
  const raw = (firstUser?.content ?? 'New Chat').trim().replace(/\s+/g, ' ');
  return raw.length > MAX_TITLE_LENGTH ? `${raw.slice(0, MAX_TITLE_LENGTH)}…` : raw;
}

/** 新建会话（不激活） */
export function createSession(title = 'New Chat'): AiChatSession {
  const now = Date.now();
  return { id: generateId(), title, createdAt: now, updatedAt: now, messages: [] };
}

/** 获取指定会话 */
export function getSession(data: AiChatData, sessionId: string | null): AiChatSession | null {
  if (!sessionId)
    return null;
  return data.sessions.find(s => s.id === sessionId) ?? null;
}

/** 获取当前活跃会话 */
export function getActiveSession(data: AiChatData): AiChatSession | null {
  return getSession(data, data.activeSessionId);
}

/** 会话按最近活跃时间倒序排列（浅拷贝返回） */
export function sortedSessions(data: AiChatData): AiChatSession[] {
  return [...data.sessions].sort((a, b) => b.updatedAt - a.updatedAt);
}

/** 新建会话并激活 */
export function newSession(data: AiChatData, title = 'New Chat'): AiChatSession {
  const session = createSession(title);
  data.sessions.push(session);
  data.activeSessionId = session.id;
  return session;
}

/** 切换活跃会话 */
export function switchSession(data: AiChatData, sessionId: string): void {
  if (data.sessions.some(s => s.id === sessionId)) {
    data.activeSessionId = sessionId;
  }
}

/** 删除会话（若删除的是活跃会话则切到最近会话） */
export function deleteSession(data: AiChatData, sessionId: string): void {
  data.sessions = data.sessions.filter(s => s.id !== sessionId);
  if (data.activeSessionId === sessionId) {
    data.activeSessionId
      = data.sessions.length > 0 ? [...data.sessions].sort((a, b) => b.updatedAt - a.updatedAt)[0].id : null;
  }
}

/** 追加一条消息到会话（自动截断 + 刷新活跃时间） */
export function appendMessage(data: AiChatData, sessionId: string, message: AiChatMessage): void {
  const session = getSession(data, sessionId);
  if (!session)
    return;
  session.messages.push(message);
  if (session.messages.length > MAX_MESSAGES_PER_SESSION) {
    session.messages = session.messages.slice(-MAX_MESSAGES_PER_SESSION);
  }
  session.updatedAt = Date.now();
  // 首次有用户消息时更新标题
  if (message.role === 'user' && session.title === 'New Chat') {
    session.title = buildTitle(session.messages);
  }
}

/** 移除会话中最后一条 assistant 消息（用于重新生成） */
export function popLastAssistant(data: AiChatData, sessionId: string): AiChatMessage | null {
  const session = getSession(data, sessionId);
  if (!session)
    return null;
  if (session.messages.length > 0 && session.messages[session.messages.length - 1].role === 'assistant') {
    return session.messages.pop() ?? null;
  }
  return null;
}

/** 新增绘画记录（插入到最前） */
export function addDrawRecord(data: AiChatData, record: AiDrawRecord): void {
  data.drawRecords.unshift(record);
}

/** 删除绘画记录 */
export function removeDrawRecord(data: AiChatData, id: string): AiDrawRecord | null {
  const idx = data.drawRecords.findIndex(r => r.id === id);
  if (idx === -1)
    return null;
  const [removed] = data.drawRecords.splice(idx, 1);
  return removed ?? null;
}

/** 截断文本 */
export function truncateText(text: string, max = 60): string {
  const trimmed = text.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max)}…` : trimmed;
}

/** 相对时间格式化（用于会话列表 / 图片列表） */
export function formatRelativeTime(ts: number): string {
  const diff = Date.now() - ts;
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute)
    return '刚刚';
  if (diff < hour)
    return `${Math.floor(diff / minute)} 分钟前`;
  if (diff < day)
    return `${Math.floor(diff / hour)} 小时前`;
  if (diff < 30 * day)
    return `${Math.floor(diff / day)} 天前`;
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
