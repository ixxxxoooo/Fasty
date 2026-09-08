// @author ixxxxoooo
// ! 插件性能监控类型定义

export interface AppWindowInfo {
  label: string
  title: string
  display_name: string
  visible: boolean
  focused: boolean
  width: number
  height: number
  kind: string
  plugin_id: string | null
  always_on_top: boolean
  url: string | null
  closable: boolean
}

export interface PluginRuntimeRow {
  id: string
  name: string
  icon: string
  version: string
  category: string
  enabled: boolean
  installed: boolean
  is_builtin: boolean
  feature_count: number
  permission_count: number
  detach_window_count: number
  browser_window_count?: number
  ubrowser_window_count?: number
  background_task_count: number
  background_running_count: number
  runtime_status: 'disabled' | 'idle' | 'active' | 'background' | string
}

export interface HostPerfSummary {
  system_cpu: number
  system_memory_used: number
  system_memory_total: number
  system_memory_percent: number
  fasty_cpu: number
  fasty_memory: number
  fasty_process_count: number
  window_count: number
  visible_window_count: number
  browser_count?: number
  ubrowser_count?: number
  plugin_total: number
  plugin_enabled: number
  plugin_active: number
}

export interface FastyProcessInfo {
  pid: number
  name: string
  cpu_usage: number
  memory: number
  status: string
  exe: string
  run_time: number
  user: string
}

export interface BackgroundTaskInfo {
  plugin_id: string
  task_name: string
  running: boolean
}

export interface PluginPerfSnapshot {
  collected_at: number
  host: HostPerfSummary
  plugins: PluginRuntimeRow[]
  windows: AppWindowInfo[]
  fasty_processes: FastyProcessInfo[]
  background_tasks: BackgroundTaskInfo[]
}

export type PerfTab = 'plugins' | 'windows' | 'processes' | 'tasks';
