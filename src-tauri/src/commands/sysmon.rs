// @author ixxxxoooo
//! 系统监控命令 — 系统信息、进程管理、端口查询、IP 查询

use crate::error::AppResult;
use crate::services::lock_util::LockRecover;
use log::{debug, error, warn};
use serde::Serialize;
use std::process::Command;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use sysinfo::{Disks, Networks, ProcessesToUpdate, System, Uid, Users};

// ============ 系统信息 ============

/// CPU 信息
#[derive(Debug, Serialize)]
pub struct CpuInfo {
    /// CPU 品牌
    pub brand: String,
    /// 核心数（物理）
    pub physical_cores: usize,
    /// 逻辑核心数
    pub logical_cores: usize,
    /// 总体使用率（%）
    pub usage: f32,
    /// 每核使用率（%）
    pub per_core_usage: Vec<f32>,
    /// 频率（MHz）
    pub frequency: u64,
}

/// 内存信息
#[derive(Debug, Serialize)]
pub struct MemoryInfo {
    /// 总内存（字节）
    pub total: u64,
    /// 已使用（字节）
    pub used: u64,
    /// 可用（字节）
    pub available: u64,
    /// 使用率（%）
    pub usage_percent: f32,
    /// 交换区总量
    pub swap_total: u64,
    /// 交换区使用
    pub swap_used: u64,
}

/// 磁盘信息
#[derive(Debug, Serialize)]
pub struct DiskInfo {
    /// 磁盘名称
    pub name: String,
    /// 挂载点
    pub mount_point: String,
    /// 文件系统类型
    pub fs_type: String,
    /// 总空间（字节）
    pub total: u64,
    /// 可用空间（字节）
    pub available: u64,
    /// 使用率（%）
    pub usage_percent: f32,
    /// 是否可移除
    pub is_removable: bool,
}

/// 网络接口信息
#[derive(Debug, Serialize)]
pub struct NetworkInfo {
    /// 接口名称
    pub name: String,
    /// 已接收字节
    pub received: u64,
    /// 已发送字节
    pub transmitted: u64,
}

/// 操作系统信息
#[derive(Debug, Serialize)]
pub struct OsInfo {
    /// 系统名称
    pub name: String,
    /// 内核版本
    pub kernel_version: String,
    /// 系统版本
    pub os_version: String,
    /// 主机名
    pub hostname: String,
    /// 系统启动时长（秒）
    pub uptime: u64,
    /// CPU 架构
    pub arch: String,
}

/// 完整系统信息
#[derive(Debug, Serialize)]
pub struct FullSystemInfo {
    pub os: OsInfo,
    pub cpu: CpuInfo,
    pub memory: MemoryInfo,
    pub disks: Vec<DiskInfo>,
    pub networks: Vec<NetworkInfo>,
}

/// 构建完整系统信息（在阻塞线程中执行）
fn build_system_info() -> FullSystemInfo {
    let mut sys = System::new_all();
    sys.refresh_all();
    // 二次刷新 CPU：不阻塞 async 运行时（已在 spawn_blocking 内）
    sys.refresh_cpu_usage();

    let cpu = {
        let cpus = sys.cpus();
        let brand = cpus.first().map(|c| c.brand().to_string()).unwrap_or_default();
        let frequency = cpus.first().map(|c| c.frequency()).unwrap_or(0);
        let per_core: Vec<f32> = cpus.iter().map(|c| c.cpu_usage()).collect();
        let avg = if per_core.is_empty() {
            0.0
        } else {
            per_core.iter().sum::<f32>() / per_core.len() as f32
        };
        CpuInfo {
            brand,
            physical_cores: System::physical_core_count().unwrap_or(0),
            logical_cores: cpus.len(),
            usage: (avg * 10.0).round() / 10.0,
            per_core_usage: per_core.iter().map(|u| (u * 10.0).round() / 10.0).collect(),
            frequency,
        }
    };

    let memory = {
        let total = sys.total_memory();
        let used = sys.used_memory();
        let available = sys.available_memory();
        let pct = if total > 0 {
            (used as f64 / total as f64 * 1000.0).round() as f32 / 10.0
        } else {
            0.0
        };
        MemoryInfo {
            total,
            used,
            available,
            usage_percent: pct,
            swap_total: sys.total_swap(),
            swap_used: sys.used_swap(),
        }
    };

    let disk_list = Disks::new_with_refreshed_list();
    let disks: Vec<DiskInfo> = disk_list
        .iter()
        .map(|d| {
            let total = d.total_space();
            let available = d.available_space();
            let used = total.saturating_sub(available);
            let pct = if total > 0 {
                (used as f64 / total as f64 * 1000.0).round() as f32 / 10.0
            } else {
                0.0
            };
            DiskInfo {
                name: d.name().to_string_lossy().to_string(),
                mount_point: d.mount_point().to_string_lossy().to_string(),
                fs_type: d.file_system().to_string_lossy().to_string(),
                total,
                available,
                usage_percent: pct,
                is_removable: d.is_removable(),
            }
        })
        .collect();

    let net = Networks::new_with_refreshed_list();
    let networks: Vec<NetworkInfo> = net
        .iter()
        .map(|(name, data)| NetworkInfo {
            name: name.clone(),
            received: data.total_received(),
            transmitted: data.total_transmitted(),
        })
        .collect();

    let os = OsInfo {
        name: System::name().unwrap_or_default(),
        kernel_version: System::kernel_version().unwrap_or_default(),
        os_version: System::os_version().unwrap_or_default(),
        hostname: System::host_name().unwrap_or_default(),
        uptime: System::uptime(),
        arch: std::env::consts::ARCH.to_string(),
    };

    FullSystemInfo {
        os,
        cpu,
        memory,
        disks,
        networks,
    }
}

/// 获取完整系统信息（async，不阻塞 IPC 线程）
#[tauri::command]
pub async fn get_system_info() -> FullSystemInfo {
    debug!("[sysmon] 获取系统信息");
    tauri::async_runtime::spawn_blocking(build_system_info)
        .await
        .unwrap_or_else(|_| build_system_info())
}

// ============ 进程管理 ============

/// 缓存的 System 实例，避免每次 new_all + refresh_all
static PROCESS_SYSTEM: OnceLock<Mutex<System>> = OnceLock::new();

/// 用户名缓存（TTL 120s）
struct UsersCache {
    users: Users,
    refreshed_at: Instant,
}

static USERS_CACHE: OnceLock<Mutex<UsersCache>> = OnceLock::new();

const USERS_TTL: Duration = Duration::from_secs(120);

/// 获取缓存的 System 实例
fn process_system() -> &'static Mutex<System> {
    PROCESS_SYSTEM.get_or_init(|| {
        let mut sys = System::new();
        sys.refresh_processes(ProcessesToUpdate::All, true);
        sys.refresh_cpu_usage();
        Mutex::new(sys)
    })
}

/// 根据 UID 解析用户名，查不到返回空字符串
fn resolve_user_name(uid: &Uid) -> String {
    let cache = USERS_CACHE.get_or_init(|| {
        Mutex::new(UsersCache {
            users: Users::new_with_refreshed_list(),
            refreshed_at: Instant::now(),
        })
    });
    let mut guard = cache.lock_or_recover();
    if guard.refreshed_at.elapsed() > USERS_TTL {
        guard.users = Users::new_with_refreshed_list();
        guard.refreshed_at = Instant::now();
    }
    guard
        .users
        .get_user_by_id(uid)
        .map(|u| u.name().to_string())
        .unwrap_or_default()
}

/// 构建进程列表（在阻塞线程中执行）
fn build_process_list(sort_by: Option<String>, limit: Option<usize>) -> Vec<ProcessInfo> {
    let mut sys = process_system().lock_or_recover();
    sys.refresh_processes(ProcessesToUpdate::All, true);
    sys.refresh_cpu_usage();

    let mut procs: Vec<ProcessInfo> = sys
        .processes()
        .iter()
        .map(|(pid, p)| {
            let user = p
                .user_id()
                .map(|uid| resolve_user_name(uid))
                .unwrap_or_default();
            ProcessInfo {
                pid: pid.as_u32(),
                name: p.name().to_string_lossy().to_string(),
                cpu_usage: (p.cpu_usage() * 10.0).round() / 10.0,
                memory: p.memory(),
                status: format!("{:?}", p.status()),
                exe: p
                    .exe()
                    .map(|e| e.to_string_lossy().to_string())
                    .unwrap_or_default(),
                run_time: p.run_time(),
                user,
            }
        })
        .collect();

    let sort_field = sort_by.unwrap_or_else(|| "cpu".to_string());
    match sort_field.as_str() {
        "memory" => procs.sort_by(|a, b| b.memory.cmp(&a.memory)),
        "name" => procs.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase())),
        "pid" => procs.sort_by(|a, b| a.pid.cmp(&b.pid)),
        _ => procs.sort_by(|a, b| {
            b.cpu_usage
                .partial_cmp(&a.cpu_usage)
                .unwrap_or(std::cmp::Ordering::Equal)
        }),
    }

    let max = limit.unwrap_or(120);
    procs.truncate(max);
    procs
}

/// 进程信息
#[derive(Debug, Clone, Serialize)]
pub struct ProcessInfo {
    /// 进程 PID
    pub pid: u32,
    /// 进程名称
    pub name: String,
    /// CPU 使用率（%）
    pub cpu_usage: f32,
    /// 内存使用（字节）
    pub memory: u64,
    /// 状态
    pub status: String,
    /// 命令行路径
    pub exe: String,
    /// 运行时长（秒）
    pub run_time: u64,
    /// 用户名
    pub user: String,
}

/// 获取进程列表（async + spawn_blocking）
///
/// # 参数
/// - `sort_by`: 排序字段：cpu / memory / name / pid
/// - `limit`: 最大返回数量
#[tauri::command]
pub async fn get_processes(sort_by: Option<String>, limit: Option<usize>) -> Vec<ProcessInfo> {
    debug!("[sysmon] 获取进程列表");
    tauri::async_runtime::spawn_blocking(move || build_process_list(sort_by, limit))
        .await
        .unwrap_or_default()
}

/// 终止指定进程（发送 SIGKILL 并校验进程是否真正退出）
///
/// # 参数
/// - `pid`: 进程 PID
/// - `plugin_id`: 调用方插件 ID
#[tauri::command]
pub async fn kill_process(pid: u32, plugin_id: Option<String>) -> AppResult<String> {
    use crate::services::permission_guard::require_permission;
    require_permission(plugin_id.as_deref(), "shell")?;
    debug!("[sysmon] 终止进程: {pid}");

    Ok(tauri::async_runtime::spawn_blocking(move || {
        // 拒绝无效 PID 与自杀
        if pid == 0 || pid == std::process::id() {
            return Err(format!("拒绝终止进程 {pid}"));
        }

        let spid = sysinfo::Pid::from_u32(pid);

        // 确认目标存在，并发送终止信号
        {
            let mut sys = process_system().lock_or_recover();
            sys.refresh_processes(ProcessesToUpdate::All, true);
            let Some(process) = sys.process(spid) else {
                return Err(format!("进程 {pid} 不存在"));
            };
            // 先走 sysinfo；失败时再回退到 kill -9，避免仅“信号发出”的假成功
            if !process.kill() {
                warn!("[sysmon] process.kill() 失败，尝试 kill -9: {pid}");
                let status = Command::new("kill")
                    .args(["-9", &pid.to_string()])
                    .status()
                    .map_err(|e| format!("终止进程失败: {e}"))?;
                if !status.success() {
                    return Err(format!("无法终止进程 {pid}，权限不足或进程受保护"));
                }
            }
        }

        // 短暂等待后校验是否真正消失（子进程复活 / 权限不足时仍会存活）
        for attempt in 0..3 {
            std::thread::sleep(Duration::from_millis(120 + attempt * 80));
            let mut sys = process_system().lock_or_recover();
            sys.refresh_processes(ProcessesToUpdate::All, true);
            if sys.process(spid).is_none() {
                return Ok(format!("进程 {pid} 已终止"));
            }
            // 仍存活则再补一次 SIGKILL
            let _ = Command::new("kill")
                .args(["-9", &pid.to_string()])
                .status();
        }

        Err(format!(
            "进程 {pid} 仍在运行（可能权限不足、系统保护，或被守护进程自动拉起）"
        ))
    })
    .await
    .map_err(|e| format!("终止进程任务失败: {e}"))??)
}

// ============ 端口查询 ============

/// 端口信息
#[derive(Debug, Serialize)]
pub struct PortInfo {
    /// 端口号
    pub port: u16,
    /// 协议 (TCP/UDP)
    pub protocol: String,
    /// 状态
    pub state: String,
    /// 占用进程 PID
    pub pid: Option<u32>,
    /// 进程名称
    pub process_name: String,
    /// 本地地址
    pub local_address: String,
}

/// 查询指定端口的占用情况
///
/// @param port 端口号
#[tauri::command]
pub fn query_port(port: u16) -> Vec<PortInfo> {
    debug!("[sysmon] 查询端口: {port}");
    parse_lsof_output(port)
}

/// 扫描端口范围
///
/// @param start 起始端口
/// @param end 结束端口
#[tauri::command]
pub fn scan_ports(start: u16, end: u16) -> Vec<PortInfo> {
    debug!("[sysmon] 扫描端口范围: {start}-{end}");

    if end < start || (end - start) > 1000 {
        warn!("[sysmon] 端口范围过大或无效: {start}-{end}");
        return vec![];
    }

    // 使用 lsof 获取所有监听端口
    let output = Command::new("lsof")
        .args(["-iTCP", "-sTCP:LISTEN", "-nP"])
        .output();

    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let mut results = Vec::new();
            for line in stdout.lines().skip(1) {
                if let Some(info) = parse_lsof_line(line) {
                    if info.port >= start && info.port <= end {
                        results.push(info);
                    }
                }
            }
            results.sort_by_key(|p| p.port);
            results
        }
        Err(e) => {
            error!("[sysmon] lsof 执行失败: {e}");
            vec![]
        }
    }
}

/// 获取所有监听端口
#[tauri::command]
pub fn get_listening_ports() -> Vec<PortInfo> {
    debug!("[sysmon] 获取所有监听端口");

    let output = Command::new("lsof")
        .args(["-iTCP", "-sTCP:LISTEN", "-nP"])
        .output();

    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            let mut results: Vec<PortInfo> = stdout
                .lines()
                .skip(1)
                .filter_map(parse_lsof_line)
                .collect();
            results.sort_by_key(|p| p.port);
            results.dedup_by_key(|p| (p.port, p.pid));
            results
        }
        Err(e) => {
            error!("[sysmon] lsof 执行失败: {e}");
            vec![]
        }
    }
}

/// 使用 lsof 查询指定端口
fn parse_lsof_output(port: u16) -> Vec<PortInfo> {
    let output = Command::new("lsof")
        .args(["-i", &format!(":{port}"), "-nP"])
        .output();

    match output {
        Ok(out) => {
            let stdout = String::from_utf8_lossy(&out.stdout);
            stdout.lines().skip(1).filter_map(parse_lsof_line).collect()
        }
        Err(e) => {
            error!("[sysmon] lsof 执行失败: {e}");
            vec![]
        }
    }
}

/// 解析 lsof 输出的一行
fn parse_lsof_line(line: &str) -> Option<PortInfo> {
    let parts: Vec<&str> = line.split_whitespace().collect();
    if parts.len() < 9 {
        return None;
    }

    let process_name = parts[0].to_string();
    let pid: Option<u32> = parts[1].parse().ok();
    let protocol = if parts[7].contains("TCP") {
        "TCP"
    } else if parts[7].contains("UDP") {
        "UDP"
    } else {
        "TCP"
    }
    .to_string();

    // 解析本地地址和端口 (e.g., "*:8080" or "127.0.0.1:3000")
    let addr_port = parts[8];
    let state = parts.get(9).unwrap_or(&"").to_string();

    // 提取端口号
    let port_num: u16 = addr_port
        .rsplit(':')
        .next()
        .and_then(|p| p.parse().ok())
        .unwrap_or(0);

    if port_num == 0 {
        return None;
    }

    Some(PortInfo {
        port: port_num,
        protocol,
        state: state.trim_matches('(').trim_matches(')').to_string(),
        pid,
        process_name,
        local_address: addr_port.to_string(),
    })
}

// ============ IP 查询 ============

/// IP 查询结果
#[derive(Debug, Serialize)]
pub struct IpQueryResult {
    /// IP 地址
    pub ip: String,
    /// 国家
    pub country: String,
    /// 地区
    pub region: String,
    /// 城市
    pub city: String,
    /// ISP
    pub isp: String,
    /// 时区
    pub timezone: String,
    /// 经度
    pub longitude: f64,
    /// 纬度
    pub latitude: f64,
    /// 组织
    pub org: String,
    /// AS 编号
    pub as_number: String,
}

/// 获取本机网络接口 IP 地址
#[tauri::command]
pub fn get_local_ips() -> Vec<String> {
    debug!("[sysmon] 获取本机 IP");

    let output = Command::new("ifconfig")
        .output()
        .map(|o| String::from_utf8_lossy(&o.stdout).to_string())
        .unwrap_or_default();

    let mut ips = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim();
        if trimmed.starts_with("inet ") && !trimmed.contains("127.0.0.1") {
            if let Some(ip) = trimmed.split_whitespace().nth(1) {
                ips.push(ip.to_string());
            }
        }
    }
    ips
}

/// 查询公网 IP 信息
#[tauri::command]
pub async fn query_public_ip() -> AppResult<IpQueryResult> {
    debug!("[sysmon] 查询公网 IP");
    query_ip_info(None).await
}

/// 查询指定 IP 的信息
///
/// @param ip IP 地址
#[tauri::command]
pub async fn query_ip(ip: String) -> AppResult<IpQueryResult> {
    debug!("[sysmon] 查询 IP: {ip}");
    query_ip_info(Some(&ip)).await
}

/// 使用 ip-api.com 查询 IP 信息
async fn query_ip_info(ip: Option<&str>) -> AppResult<IpQueryResult> {
    let url = match ip {
        Some(addr) => format!("http://ip-api.com/json/{addr}?lang=zh-CN"),
        None => "http://ip-api.com/json/?lang=zh-CN".to_string(),
    };

    let resp = reqwest::get(&url)
        .await
        .map_err(|e| format!("请求失败: {e}"))?;

    let json: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("解析响应失败: {e}"))?;

    if json["status"].as_str() != Some("success") {
        return Err(json["message"]
            .as_str()
            .unwrap_or("查询失败")
            .to_string().into());
    }

    Ok(IpQueryResult {
        ip: json["query"].as_str().unwrap_or("").to_string(),
        country: json["country"].as_str().unwrap_or("").to_string(),
        region: json["regionName"].as_str().unwrap_or("").to_string(),
        city: json["city"].as_str().unwrap_or("").to_string(),
        isp: json["isp"].as_str().unwrap_or("").to_string(),
        timezone: json["timezone"].as_str().unwrap_or("").to_string(),
        longitude: json["lon"].as_f64().unwrap_or(0.0),
        latitude: json["lat"].as_f64().unwrap_or(0.0),
        org: json["org"].as_str().unwrap_or("").to_string(),
        as_number: json["as"].as_str().unwrap_or("").to_string(),
    })
}
