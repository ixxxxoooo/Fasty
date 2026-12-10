// @author ixxxxoooo
// Tauri 桥接：应用更新

import { invoke } from '@tauri-apps/api/core';
import { logger } from '@/utils/logger';

/** 更新阶段（与 Rust `UpdatePhase` 的 snake_case 序列化一致） */
export type UpdatePhase
  = 'idle' | 'checking' | 'latest' | 'found' | 'downloading' | 'verifying' | 'unpacking' | 'ready' | 'error';

/** 出错阶段 */
export type UpdateErrorStage = 'check' | 'download' | 'verify' | 'unpack' | 'install';

/** 更新状态快照（与 Rust `UpdateState` 一致） */
export interface UpdateState {
  phase: UpdatePhase
  current_version: string
  version: string | null
  notes: string | null
  percent: number
  error: string | null
  error_stage: UpdateErrorStage | null
}

/** 读取当前更新状态 */
export async function getUpdateState(): Promise<UpdateState> {
  return invoke<UpdateState>('update_get_state');
}

/** 手动检查更新 */
export async function checkForUpdate(): Promise<UpdateState> {
  logger.info('update', '手动检查更新');
  return invoke<UpdateState>('update_check');
}

/** 下载已发现的新版本 */
export async function downloadUpdate(): Promise<UpdateState> {
  logger.info('update', '开始下载更新');
  return invoke<UpdateState>('update_download');
}

/** 重启并应用更新 */
export async function applyUpdate(): Promise<void> {
  logger.info('update', '重启应用更新');
  return invoke('update_apply');
}
