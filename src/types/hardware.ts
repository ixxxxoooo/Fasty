// @author ixxxxoooo
// 硬件相关类型

/** 磁盘信息 */
export interface DiskInfo {
  name: string
  mount_point: string
  total_space: number
  available_space: number
  used_space: number
  usage_percent: number
  file_system: string
}

/** 电池信息 */
export interface BatteryInfo {
  has_battery: boolean
  level: number
  is_charging: boolean
  is_full: boolean
  power_source: 'battery' | 'ac' | 'unknown'
  time_remaining: number
}
