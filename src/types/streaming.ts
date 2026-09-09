// @author ixxxxoooo
// AI 流式相关类型

/** WebSocket 消息事件 */
export interface WsMessage {
  id: string
  event: 'message' | 'open' | 'close' | 'error'
  data?: string
}

/** SSE 事件 */
export interface SseEvent {
  id: string
  event: 'message' | 'open' | 'close' | 'error'
  event_type?: string
  data?: string
}

/** 流式命令输出事件 */
export interface StreamCommandEvent {
  id: string
  event: 'stdout' | 'stderr' | 'exit' | 'error'
  data?: string
  exit_code?: number
}

/** 下载进度事件 */
export interface DownloadProgress {
  id: string
  event: 'progress' | 'complete' | 'error' | 'paused' | 'resumed' | 'cancelled'
  downloaded: number
  total: number
  save_path?: string
  error?: string
}
