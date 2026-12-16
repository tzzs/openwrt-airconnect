# AirBridge 架构设计

> 状态：草案 v0.1 · 2026-12-15
> 范围：Windows 应用、统一管理中心、设备分组与多房间分发、仓库与发布策略。
> 本文是设计文档，不是实现说明。带「决策」的段落是已倾向的结论，带「开放问题」的段落尚未定。

---

## 1. 背景

现有仓库 `openwrt-airconnect` 是面向 [philippe44/AirConnect](https://github.com/philippe44/AirConnect) 的 OpenWrt/iStoreOS 适配项目（产品名 AirBridge · 隔空音箱）。它已经提供：

- UCI 单一配置源（`/etc/config/airconnect-manager`）与引擎 XML 的生成；
- `airupnp` / `aircast` 两个上游引擎的 procd 托管；
- rpcd 后端（对象 `airconnect.manager`）、SSDP 扫描、状态缓存；
- LuCI 前端（概览、设备、设置）与中文翻译；
- 主机测试、CI、APK 打包与发布流程。

它解决的是「在路由器上把 AirPlay 桥给 UPnP/DLNA 与 Chromecast 设备」。接下来要解决两个新问题：

1. **Windows 用户**：希望有一个可安装在 Windows 上的 AirConnect 应用；
2. **统一管理**：希望有一个管理中心，统一管理小爱同学、Windows 电脑和其他设备，并能把它们一起注册为一个 AirPlay 端点。

---

## 2. 目标与非目标

### 目标

- Windows 用户没有路由器也能开箱即用。
- 一套中心可以管理异构设备（DLNA、Chromecast、Windows、Linux、本地声卡等）。
- 支持「每个设备一个 AirPlay」与「一组设备一个 AirPlay」两种模式。
- 中心可运行在 OpenWrt 路由器、Windows、NAS 或 Docker 中，行为一致。
- 协议、领域模型只有一份实现，不因平台分裂。

### 非目标

- 不做 AirPlay **发送端**（把音频推给原生 AirPlay 音箱）作为 v1 能力。
- 不做视频、不做屏幕镜像。
- 不承诺任意 DLNA 音箱都能严格同步。
- 不在第一版支持 AirPlay 2 的发送端分组语义。

### 反目标（即使功能「能用」也算失败）

- 一个成员掉线导致整组停播。
- Windows 单机版功能残缺，沦为路由器版的试用版。
- 同一局域网出现两个同名 AirPlay 端点。
- 为了分组而把配置逻辑复制成两套。

---

## 3. 关键概念

先厘清三个经常被混用的词，它们决定后续所有设计。

| 概念 | 定义 | 例子 |
|---|---|---|
| **AirPlay 接收端（Receiver）** | 实现 AirPlay/RAOP 协议、接收手机音频的服务 | AirConnect 内置的 RAOP server |
| **桥（Bridge）** | 把接收到的音频转发给另一种协议的设备 | AirConnect：AirPlay → UPnP/Chromecast |
| **中心（Center）** | 管理设备、分组、端点广播与分发的控制服务 | 本项目新增的 `airbridged` |
| **Agent（代理）** | 在边缘设备上运行、向中心注册并执行播放的进程 | Windows 服务 |
| **设备（Device）** | 一个实际可出声的物理输出 | 小爱音箱、PC 声卡、Sonos |
| **端点（Endpoint）** | 对外广播的 AirPlay 身份 | 「一楼音箱」 |
| **分组（Group）** | 一组设备，作为一个端点的实现 | 客厅小爱 + 书房电脑 |

两个必须记住的事实：

1. **AirConnect 是桥，不是播放器。** 它在 Windows 上运行也只是把 AirPlay 桥给局域网里的 DLNA/Chromecast 设备；要让 PC 自己的声卡出声，必须有本地渲染器（WASAPI）。
2. **N 个 AirConnect 实例 = N 个 AirPlay 端点。** 上游每发现一个渲染器就广播一个 AirPlay。若要「一组设备一个 AirPlay」，必须有组件冒充这个唯一端点并负责分发。

---

## 4. 部署形态

中心是一个**可移植的核心服务**，不是路由器的一部分。路由器只是「长期在线的主机」。

| 形态 | 中心在哪 | Windows 角色 | 适用场景 |
|---|---|---|---|
| **单机模式** | Windows 本机（127.0.0.1） | 中心 + Agent + UI | 用户只有一台电脑 |
| **加入模式** | OpenWrt 路由器 | Agent + UI 客户端 | 家里有多设备、需要常开 |
| **独立中心** | Windows / NAS / Docker | 中心（可兼 Agent） | 没有路由器但想统一管理 |
| **纯桥模式** | 无中心 | 只运行上游 AirConnect | 只需要 AirPlay → DLNA |

### 多中心冲突

同一局域网可能出现多个中心。决策：

- 用 mDNS 服务 `_airbridge._tcp` 互相发现；
- 加入某个中心时，旧中心交还端点广播权；
- **同一个 AirPlay 名称在同一时刻只允许一个广播者**；
- 冲突时 UI 明确提示，而不是静默改名。

---

## 5. 设计原则

1. **控制面与媒体面分离。** 控制面回答「是什么、连什么」，媒体面回答「声音怎么流」。
2. **中心可移植，主机壳很薄。** 同一核心跑在 OpenWrt 与 Windows 上，差异收进主机适配层。
3. **端点与设备解耦。** 对外广播的端点不等于实际出声的设备；端点可以是单设备镜像、分组或远程中继。
4. **按能力建模，不按品牌写死。** `upnp / cast / wasapi / alsa / miio / airplay-native` 只是适配器。
5. **配置是期望状态，运行状态可丢弃。** 与现有 UCI → runtime XML 的做法一致。
6. **降级优先于停播。** 慢成员不能阻塞整组。
7. **单二进制 `airbridged`。** 路由器与 Windows 共用控制面和媒体面代码，协议 schema 只有一份。
8. **只信任 LAN。** 沿用现有代码对 SSDP、地址、文本的严格校验姿态。

---

## 6. 总体架构

### 6.1 分层

```
┌──────────────────────── 表示层 ────────────────────────┐
│  LuCI (OpenWrt)  ·  Windows 托盘/WebView2 UI  ·  CLI    │
├──────────────────────── 接口层 ────────────────────────┤
│  本地 HTTP/WS JSON API  ·  rpcd 桥  ·  Agent 协议        │
├──────────────────── 控制面（可移植核心） ───────────────┤
│  registry · orchestrator · discovery · policy · store   │
├──────────────────── 媒体面（可移植核心） ───────────────┤
│  RAOP 接收 · 主时间线 · 分发调度 · 编码器                │
│  输出适配器：UPnP · Cast · Agent · WASAPI/ALSA          │
├──────────────────── 主机适配层 ────────────────────────┤
│  OpenWrt: procd/UCI/rpcd/apk                           │
│  Windows: 服务/WASAPI/MSIX/防火墙/自动更新               │
└──────────────────────── 设备与网络 ─────────────────────┘
        音箱 · 电脑 · 手机 · 局域网（SSDP / mDNS / WS）
```

### 6.2 部署拓扑

```
 iPhone / Mac
     │ AirPlay 1 (RAOP)
     ▼
┌────────────────────────── OpenWrt 路由器 ──────────────────────────┐
│ AirBridge Center                                                  │
│  ┌──────────────┐   ┌───────────────┐   ┌───────────────────────┐  │
│  │ 端点管理器    │──▶│ 分组/分发引擎  │──▶│ 输出适配器             │  │
│  │ mDNS + RAOP  │   │ 时钟 / 缓冲    │   │ UPnP · Cast · Agent … │  │
│  └──────────────┘   └───────────────┘   └───────────────────────┘  │
│  ┌─────────────────────────────┐   ┌─────────────────────────────┐ │
│  │ 设备/分组注册表 (UCI+state)  │◀─▶│ rpcd API + LuCI             │ │
│  └─────────────────────────────┘   └─────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────┘
      ▲ WebSocket/TCP（控制 + 音频）        ▲ SSDP / mDNS
      │                                    │
 Windows Agent (WASAPI)            小爱 / Chromecast / Sonos …
```

### 6.3 进程拓扑

**路由器：**

```
procd
 ├─ airbridged（核心）
 │    ├─ RAOP 接收器（每个广播端点一个）
 │    ├─ 时间线 / 分发 / 编码
 │    ├─ UPnP 发现与控制点
 │    └─ Agent 服务（WS 控制 + TCP 媒体）
 ├─ airupnp / aircast（上游引擎，兼容路径）
 ├─ rpcd + uhttpd（LuCI）
 └─ dnsmasq / mDNS（AirPlay 广播）
```

**Windows：**

```
Windows 服务 "AirBridge"
 ├─ airbridged.exe（同一核心，单机或 agent 模式）
 ├─ WASAPI 输出插件
 ├─ 可选 airupnp.exe / aircast.exe 子进程（桥接模式）
 └─ 托盘 + WebView2 本地页面
```

> 让 AirConnect 只广播我们想要的端点：给 airupnp 的 `<common><enabled>0</enabled>`（默认不启用新发现的设备），再由中心逐个启用 facade 渲染器的 UDN。这样「哪些设备对外可见、哪些合并成组」由中心配置决定，而不是引擎自动发现什么就广播什么。

---

## 7. 领域模型

### 7.1 实体

| 实体 | 含义 | 关键字段 |
|---|---|---|
| **Host** | 运行中心的节点 | id、角色、版本、地址 |
| **Agent** | 可被中心管理的边缘节点 | id、能力、在线状态、所属 Host |
| **Device** | 一个可出声的物理输出 | adapter、能力、地址、延迟档案、状态 |
| **Capability** | 设备能做什么 | 编码、采样率、声道、音量、元数据、seek |
| **Endpoint** | 对外广播的 AirPlay 身份 | kind=`mirror/group/relay`、名称、是否广播 |
| **Group** | Endpoint 的一种实现 | 成员、同步策略、回退策略 |
| **Member** | Group 里的设备或子组 | 设备、延迟补偿、音量偏移 |
| **Session** | 一次正在播放的流 | 源、编码、码率、各成员状态/误差 |
| **LatencyProfile** | 每个输出的延迟模型 | 固有、实测、抖动、校准时间 |

### 7.2 关系

```
Host 1─* Agent 1─* Device *─1 Capability
Host 1─* Endpoint 1─1 Group 1─* Member *─1 Device
Endpoint 1─* Session 1─* MemberSession
Device 1─1 LatencyProfile
```

### 7.3 配置示例（UCI，OpenWrt）

```uci
config main 'main'
    option enabled '1'
    option interface 'br-lan'
    option mode 'center'          # center | agent

config device 'living_xiaomi'
    option adapter 'upnp'
    option udn 'uuid:...'
    option name '客厅小爱'
    option enabled '1'

config device 'desk_pc'
    option adapter 'agent'
    option agent 'win-7f3a'
    option output 'speakers'
    option name '书房电脑'

config group 'downstairs'
    option name '一楼'
    option codec 'flac'
    option sync 'loose'             # loose | strict

config member
    option group 'downstairs'
    option device 'living_xiaomi'
    option delay_ms '120'

config endpoint 'downstairs_airplay'
    option kind 'group'
    option group 'downstairs'
    option name '一楼音箱'
```

### 7.4 配置示例（Windows，JSON）

```json
{
  "schema": 1,
  "mode": "standalone",
  "center": { "listen": "127.0.0.1:47800" },
  "audio": { "backend": "wasapi", "device": "default", "exclusive": false },
  "agents": [],
  "endpoints": [
    { "kind": "mirror", "name": "书房电脑", "device": "local-speakers" }
  ]
}
```

### 7.5 持久化

- 期望状态：OpenWrt 用 UCI；Windows 用 `%ProgramData%\AirBridge\config.json`。
- 运行状态：内存 + `/var/run`（OpenWrt）或命名管道（Windows），可随时丢弃。
- 事件与指标：环形日志，诊断导出时不包含音频内容。

---

## 8. 组件设计

### 8.1 `airbridged` 核心

| 模块 | 职责 |
|---|---|
| **registry** | 设备、Agent、分组、端点的增删改查与身份去重 |
| **orchestrator** | 根据期望状态启停接收器、适配器、广播 |
| **discovery** | SSDP、mDNS、Agent 主动注册；带缓存与老化 |
| **policy** | 编码选择、同步模式、回退、容量上限 |
| **store** | 配置读写（UCI / JSON）、状态缓存、迁移 |
| **api** | 本地 HTTP/WS、rpcd 桥 |
| **agent server** | Agent 鉴权、心跳、时钟、媒体转发 |

### 8.2 输出适配器接口

所有输出（本地声卡、DLNA、Cast、远程 Agent）实现同一个接口，媒体引擎只认这个接口：

```rust
struct Capabilities {
    codecs: Vec<Codec>,          // flac, pcm, wav, mp3, aac
    max_sample_rate: u32,
    channels: u8,
    volume: bool,
    metadata: bool,
    seek: bool,
}

struct StreamSpec {
    codec: Codec,
    sample_rate: u32,
    channels: u8,
    start_at: Timestamp,        // 主时间线
    lead: Duration,             // 提前量（缓冲）
}

trait Output {
    fn caps(&self) -> Capabilities;
    fn open(&mut self, spec: StreamSpec) -> Result<()>;
    fn write(&mut self, frame: &AudioFrame, pts: Timestamp) -> Result<()>;
    fn set_volume(&mut self, volume: f32) -> Result<()>;
    fn flush(&mut self) -> Result<()>;
    fn close(&mut self) -> Result<()>;
    fn stats(&self) -> OutputStats;   // 缓冲、欠载、同步误差
}
```

适配器清单：

| 适配器 | 运行位置 | 说明 |
|---|---|---|
| `upnp` | Center | 发现 MediaRenderer、控制播放、提供本地 HTTP 流 |
| `cast` | Center | Chromecast 协议 |
| `wasapi` | Windows | 共享/独占模式、多声卡、热插拔 |
| `alsa` | OpenWrt/Linux | 本地声卡（若设备有） |
| `agent` | Center ↔ Agent | 转发给远程 Agent |
| `miio` | Center | 小爱推送 URL（能力有限，见 §10） |
| `airplay-native` | — | v1 仅发现与展示，不作为分组输出 |

### 8.3 Agent

Agent 是「输出能力 + 发现代理」的容器：

- 注册本机输出设备与能力；
- 接收带时间戳的音频并播放；
- 可代发现所在网段的 DLNA/Chromecast 设备，解决 VLAN/多子网；
- 上报时钟、欠载、音量、设备热插拔；
- 断线重连、版本协商、限流。

### 8.4 表示层

- OpenWrt：LuCI（现有 React 前端）。
- Windows：托盘 + WebView2 加载同一套前端，平台差异放在 `platform` 适配层。
- CLI：`airbridged status|devices|groups|sessions|calibrate`，便于脚本与排障。

### 8.5 现有 ucode 层的定位

保留 `airconnect-manager` 的 UCI 校验、rpcd ACL、LuCI 菜单与服务脚本。它是 OpenWrt 的**集成与兼容层**，不是第二套领域逻辑：

- 短期：rpcd 继续提供现有方法，新增方法转发给 `airbridged`；
- 中期：把纯校验逻辑（如 `config.uc` 的文本/URL/编码校验）下沉到核心，ucode 只做 UCI 读写与 RPC 转发；
- 兼容标识 `airconnect-manager` / `airconnect.manager` 不重命名，避免老设备升级丢配置。

---

## 9. 媒体面设计

### 9.1 音频路径

```
RAOP ──▶ ALAC 解码 ──▶ PCM 主时间线（pts = RTP/NTP → 单调时钟）
                          │
        ┌─────────────────┼──────────────────┐
        ▼                 ▼                  ▼
   UPnP 成员          Cast 成员          Agent 成员
   FLAC/PCM 编码       Cast 协议          带时间戳 FLAC 帧
   本地 HTTP 拉流                        TCP/WS → WASAPI
```

### 9.2 编码策略

现有引擎支持 `wav`、`pcm`（仅 UPnP）、`flac[:0..9]`、`mp3[:32..320]`、`aac[:16..320]`。分组时：

- **组编码 = 成员能力交集**；
- 优先 FLAC（无损、带宽适中），其次 PCM；
- 只有设备强制或需要元数据时才 MP3/AAC；
- 设「最多 N 路转码」预算，防止路由器过载；
- 每成员独立编码器只在必要时创建，其余共享同一编码结果。

### 9.3 同步模型

- **主时钟**：路由器/主机的单调时钟，对齐 NTP，把 AirPlay 源时间戳换算到同一时间线。
- **延迟档案**：每个输出保存固有延迟、实测延迟、抖动。
- **调度**：以最慢成员为锚，其余成员加延迟；每个成员独立 jitter buffer。
- **漂移校正**：丢帧/补静音（AirConnect 已有类似机制）或重采样。
- **校准**：手动滑杆；自动声学校准（Windows Agent 麦克风播放 chirp + 互相关；或手机页面录音）。
- **目标**（验收值，不是承诺）：
  - 纯 Agent 组：≤ ±30 ms；
  - 含 DLNA 的宽松组：≤ ±150 ms（最好情况），通常 ±100–300 ms。

### 9.4 失败与降级

- 成员看门狗超时 → 静音降级，不阻塞整组；
- 恢复后淡入；
- 组内成员全部离线 → 端点保留但标记不可用；
- UI 如实展示每个成员的同步误差与降级原因，不假装同步。

### 9.5 容量预算

显式配置并在目标硬件实测：端点数、成员数、并发转码数、缓冲内存。建议默认值（待实测校正）：

| 项目 | OpenWrt aarch64 | Windows x64 |
|---|---|---|
| 并发端点 | 4 | 16 |
| 每端点成员 | 8 | 16 |
| 并发转码 | 2 | 8 |
| 缓冲上限/成员 | 2 MB | 8 MB |

### 9.6 三条实现路线

| 路线 | 做法 | 优点 | 缺点 |
|---|---|---|---|
| **A. 虚拟渲染器** | 写一个 UPnP MediaRenderer facade，AirConnect 只看到它一个设备，facade 再分发 | 复用上游 RAOP；风险低；与现有包兼容 | 拿不到 AirPlay 时间戳；两级缓冲；同步上限约 ±100–300 ms |
| **B. 自研接收 + 分发** | 一个 RAOP 接收端，解码一次，多输出适配器 | 同步可控；音量/元数据统一；易扩展 | 工作量大；要跟协议演进；许可证需处理 |
| **C. 借现有引擎**（如 Snapcast） | 用成熟的多房间同步与客户端 | 同步和 Windows 客户端现成 | 胶水多；不再是 AirConnect；许可证与资源占用 |

**决策：M1–M2 走 A，接口按 B 设计；同步要求提高后替换内核，不改 UI 与协议。** C 仅作为技术验证或 B 的参考。

---

## 10. 设备能力矩阵

| 设备类型 | 接入方式 | 可入组 | 备注 |
|---|---|---|---|
| DLNA/UPnP 音箱 | `upnp` | 是（宽松） | 最通用；小爱是否支持取决于型号 |
| Chromecast | `cast` | 是（宽松） | 上游 aircast 已支持 |
| Windows PC | `wasapi` / Agent | 是（严格） | 我们可控的一端 |
| Linux/NAS | `alsa` / Agent | 是（严格） | Agent 同协议 |
| 小爱同学（DLNA 型号） | `upnp` | 是（宽松） | 需型号能力矩阵 |
| 小爱同学（仅 miIO） | `miio` | 有限 | 推送 URL；延迟与同步不可控 |
| 原生 AirPlay 音箱 | `airplay-native` | 否（v1） | 需要我们做 AirPlay 发送端 |

> **开放问题**：小爱同学各型号到底暴露 DLNA、AirPlay 还是只有 miIO，需要逐型号实测并维护矩阵。在此之前不承诺任何具体型号。

---

## 11. 协议设计

### 11.1 控制面（WebSocket + JSON）

消息统一带 `v`（协议版本）、`type`、`id`。

```json
// Agent → Center
{"type":"hello","agentId":"win-7f3a","token":"…","version":"0.1.0",
 "devices":[{"id":"speakers","name":"书房音箱","codec":["flac","pcm"],"rate":[44100,48000]}]}

// Center → Agent
{"type":"stream.open","streamId":"s-42","codec":"flac","rate":44100,
 "channels":2,"startAt":1734249600.250,"leadMs":300}
```

| 消息 | 方向 | 作用 |
|---|---|---|
| `hello` / `welcome` | 双向 | 版本协商、身份 |
| `announce` | Agent → Center | 设备与能力变化 |
| `heartbeat` / `stats` | Agent → Center | 在线、缓冲、欠载 |
| `clock.ping` / `clock.pong` | 双向 | 时钟同步 |
| `stream.open` / `stream.close` | Center → Agent | 开/关流 |
| `volume` | Center → Agent | 音量 |
| `latency.set` | Center → Agent | 延迟补偿 |
| `error` | 双向 | 结构化错误 |

### 11.2 媒体面

默认 TCP 帧（可靠、简单），低延迟需求可选 UDP RTP：

```
magic(2) | version(1) | type(1) | seq(4) | ptsUs(8) | payloadLen(2) | payload
```

- `ptsUs` 是主时间线上的播放时间（UTC 微秒）。
- 载荷为 FLAC/PCM 等完整帧。
- Agent 按 `startAt + lead` 调度播放；缓冲目标 150–500 ms。
- 丢包策略：TCP 重传；UDP 模式下用 FEC 或丢弃后补静音。

### 11.3 时钟同步

每 10 秒一次 NTP 式四时间戳交换（t1 客户端发送、t2 服务端接收、t3 服务端回复、t4 客户端收到）：

```
offset = ((t2 - t1) + (t3 - t4)) / 2
rtt    = (t4 - t1) - (t3 - t2)
```

保留最近样本的中位数，过滤异常 RTT；时钟质量在 UI 中可见。

### 11.4 版本与重连

- Agent 与 Center 各自声明 `min/max` 协议版本，取交集。
- 指数退避重连（参考现有前端的 `backoff.js` 思路）。
- 流断线后 Agent 保留最后状态，重连后由 Center 决定续播或重开。

### 11.5 安全

- 首次配对：4–6 位配对码在中心 UI 显示，Agent 输入后换 token。
- token 存在系统凭据库（Windows Credential Manager / OpenWrt 受限文件）。
- 默认明文局域网，可选 TLS + 证书固定。
- 不开 WAN 端口；Agent 不监听公网。
- 所有名称、URL、文本沿用现有的长度与控制字符校验。

---

## 12. 发现、身份与命名

- **mDNS**：`_airbridge._tcp`（中心/Agent）、`_raop._tcp` / `_airplay._tcp`（对外端点）。
- **SSDP**：DLNA MediaRenderer。
- **Agent 代发现**：解决 VLAN、多子网、不同网段。
- **稳定身份**：UPnP 用 UDN；Agent 用持久 UUID；去重按身份而不是 IP。
- **命名**：AirPlay 名称全局唯一；冲突加确定性后缀（如 `客厅音箱 (2)`），不覆盖别人的 mDNS 名。
- **老化**：状态缓存带时间戳，过期显示「历史」而不是「在线」（现有 `state.uc` 已有类似语义）。

---

## 13. API 设计

### 13.1 rpcd（OpenWrt）

沿用兼容对象 `airconnect.manager`，现有方法保持不变，新增：

| 方法 | 作用 |
|---|---|
| `devices` | 列出/更新设备 |
| `agents` | 列出/审批/重命名 Agent |
| `groups` | 读取/保存分组 |
| `endpoints` | 列表、启用/停用广播 |
| `sessions` | 当前播放与成员状态 |
| `config.validate` / `config.apply` | 校验与生效 |
| `scan` | 触发发现（现有） |
| `calibrate` | 延迟校准 |
| `logs` / `action` | 诊断与启停（现有） |

### 13.2 本地 HTTP/WS

- `GET /api/v1/status`
- `GET/PUT /api/v1/devices`、`/groups`、`/endpoints`
- `WS /api/v1/events`（状态推送）
- `GET /api/v1/diagnostics`

同一套 API 供 LuCI、Windows UI 与 CLI 使用；rpcd 只是 OpenWrt 上的桥。

---

## 14. 界面

| 页面 | 内容 |
|---|---|
| 概览 | 服务状态、端点、正在播放、告警 |
| 设备 | 已发现/已登记设备、能力、在线状态、单设备试播 |
| 分组 | 拖拽成员、延迟补偿、音量偏移、同步模式、回退策略 |
| 正在播放 | 源、编码、成员状态、同步误差 |
| 校准 | 手动滑杆 + 自动声学校准向导 |
| 诊断 | 日志、时钟质量、丢包、欠载、导出报告 |
| 设置 | 模式（单机/加入/中心）、网络、编码预算、更新 |

Windows 与 LuCI 共用组件；平台差异（服务控制、更新、防火墙）只在设置页分叉。

---

## 15. Windows 应用

### 15.1 角色

| 角色 | 做什么 | 优先级 |
|---|---|---|
| **单机** | 内嵌中心 + WASAPI 输出 + UI | P0 |
| **加入中心** | Agent + UI 客户端 | P0 |
| **桥接** | 托管上游 airupnp/aircast 子进程 | P0 |
| **采集源**（可选） | WASAPI loopback → 中心 | P2 |

### 15.2 技术选型

| 部分 | 选择 | 理由 |
|---|---|---|
| 核心 | Rust（与路由器共用） | 一份领域逻辑与协议 |
| Windows 音频 | WASAPI（`cpal` 或直接 COM） | 系统原生、低延迟 |
| 服务 | Windows Service（Rust 服务或 .NET 宿主） | 后台常驻 |
| UI | WebView2 加载共享 React 前端 | 复用现有前端技能与组件 |
| 桥接 | 子进程托管上游 exe | 升级简单、许可证边界清楚 |
| 安装包 | MSIX 或 Inno Setup | 自动更新、防火墙规则、快捷方式 |

> **开放问题**：托盘 UI 用 Rust 原生还是 .NET 小外壳。建议先用 WebView2 + 最小托盘，避免引入第二套 UI 技术栈。

### 15.3 必须处理的细节

- 防火墙放行 RTSP/RTP/mDNS（桥接模式）；
- 服务开机自启、睡眠恢复、网卡切换；
- 音频设备热插拔与默认设备变化；
- 时钟：QueryPerformanceCounter 映射 UTC；
- 崩溃重启与日志轮转；
- 安装/卸载/升级不丢配置；
- 代码签名（可选但影响用户体验）。

### 15.4 打包

- 单安装包，安装时选择模式；
- 自带 VC++ 运行库检测与安装提示（上游 Windows 版需要）；
- 自动更新通道与回滚；
- 便携模式（zip）用于测试。

### 15.5 当前落地状态（M0）

仓库里已经有可测试的最小版本 `apps/windows/`，由 `.github/workflows/windows.yml` 在 `windows-latest` 上构建：

- `assemble.mjs` 从 `packages/airconnect-engine/Makefile` 读取上游固定版本与 SHA-256，校验后取出 `airupnp-static.exe` / `aircast-static.exe`；
- 随包提供 `AirBridge.ps1`（start/stop/status/install/uninstall/test）、配置 XML 与许可声明；
- CI 解析并测试全部 PowerShell，运行 Pester 套件，把 zip 解压后通过 CMD 与 Windows PowerShell 5.1 分别启动两个引擎做冒烟测试，并上传可直接下载的 artifact；
- `release.yml` 通过 `workflow_call` 复用同一工作流，把 zip 附加到 GitHub Release。

两个引擎均为 x86 PE32，需要 x86 VC++ v14 运行库。双击启动 UPnP，命令行也可选择 Cast。当前桥接模式，不包括本地 WASAPI 输出、中心、分组或 Agent 协议（M1 之后）。

---

## 16. OpenWrt 集成

| 包 | 内容 |
|---|---|
| `airbridge-center`（新） | `airbridged` 二进制、默认配置、procd 脚本、rpcd ACL |
| `airconnect-engine`（现有） | 上游 airupnp/aircast 二进制 |
| `airconnect-manager`（现有） | ucode 集成层、UCI、rpcd 插件 |
| `luci-app-airconnect-manager`（现有） | 前端与翻译 |

- procd 管 `airbridged`；引擎进程由中心按需启停。
- UCI → 运行配置由中心生成到 `/var/etc/airbridge/`，与现有 runtime XML 的做法一致。
- 只用 `aarch64_generic` / `x86_64` 静态 musl 构建，避免依赖问题。
- 升级保留 `/etc/config`；兼容旧 `airconnect-manager` 配置并迁移。

---

## 17. 安全与隐私

- 只信任 LAN；所有输入有长度与字符集上限。
- Agent 必须经中心审批；token 可撤销。
- 不做云端依赖；配置与音频不出局域网。
- 日志不含音频内容；诊断导出需用户确认。
- 依赖许可证审计：上游 AirConnect 依赖含 GPL/LGPL 组件，分发前必须核对（见 `docs/LICENSES.zh-CN.md`）。
- 我们的核心代码许可证保持 MIT；链接 GPL 组件的方式需法务确认。

---

## 18. 可靠性与可观测性

| 指标 | 用途 |
|---|---|
| `sync_error_ms`（每成员） | 同步质量 |
| `underruns` / `overruns` | 缓冲健康 |
| `packet_loss` / `rtt` | 网络质量 |
| `clock_offset_us` / `clock_rtt_ms` | 时钟质量 |
| `cpu` / `rss` | 路由器预算 |
| `session_state` | 播放状态机 |

- 结构化日志（JSON），环形缓冲；
- 一键诊断包：配置（脱敏）、日志、指标、网络快照；
- 长播测试：24 小时，检查漂移与内存泄漏。

---

## 19. 仓库与发布策略

### 19.1 建议：现阶段单仓（monorepo）

| 维度 | 单仓 | 多仓 |
|---|---|---|
| 协议一致性 | 强（原子改动） | 弱（版本漂移） |
| 跨端重构 | 一个 PR | 多个 PR + 版本钉住 |
| CI | 需要路径过滤 | 各仓独立 |
| 发布节奏 | 统一或按 tag | 完全独立 |
| 权限/许可隔离 | 粗 | 细 |
| 小团队成本 | 低 | 高 |

决策：**源代码放一个仓库**，因为协议、领域模型、Center 与 Agent 是同一产品的不同端，改动经常跨端；当前团队规模也不支持多仓协调成本。现有的 `release-please` 已经可以扩展到多组件。

只有当以下**触发条件**出现时才拆：

1. 不同团队/外部贡献者需要独立权限；
2. 协议对外发布为 SDK，需要独立版本化；
3. 许可证或合规要求必须隔离（例如某端闭源）；
4. CI 时间或仓库体积成为实际瓶颈；
5. 第三方适配器生态需要独立发布。

**不要按语言拆仓**（Rust / JS / Make 各一个），那是常见错误；应按所有权与发布边界拆。

### 19.2 目录布局

```
.
├── crates/
│   ├── airbridge-core/          # 领域模型、注册表、编排、API
│   ├── airbridge-media/         # RAOP、时间线、分发、编码
│   ├── airbridge-upnp/          # 发现、控制点、发送端
│   ├── airbridge-cast/          # Chromecast（可选）
│   ├── airbridge-agent-proto/   # 共享协议类型
│   └── airbridge-host/          # OpenWrt / Windows 主机适配
├── apps/
│   ├── airbridged/             # 服务入口
│   ├── windows/                # 托盘、WebView2 壳、安装包
│   └── ui/                     # 共享 React 前端
├── packages/                    # OpenWrt 打包（现有 + 新增）
├── protocol/                    # JSON Schema / 协议文档
├── docs/                        # 设计、迁移、发布
├── scripts/
└── tests/
```

### 19.3 发布

- 单一产品版本号起步（`0.x`），不同产物：APK、Windows 安装包、Docker 镜像。
- 需要时用 release-please 多组件清单，按组件打 tag（`center-v0.2.0`、`windows-v0.2.0`）。
- OpenWrt 软件源（gh-pages / Pages）是**发布产物**，不是源代码仓库。
- Windows 安装包与 APK 从同一 tag 构建，保证协议一致。

---

## 20. 路线图与验收

| 里程碑 | 内容 | 验收 |
|---|---|---|
| **M0** | Windows 独立桥应用（托管上游 exe） | PC-only 用户安装后能把 AirPlay 桥给 DLNA 音箱 |
| **M1** | Rust 核心骨架 + WASAPI Agent + 本地 UI + Windows 内嵌中心 | 没有路由器，iPhone 能播到 PC 声卡 |
| **M2** | 路线 A 分组端点（UPnP + Agent）、组音量、延迟补偿、回退 | 2–3 个设备同播，误差可测且 ≤150 ms，掉一个不掉音 |
| **M3** | 多组、按成员编码、小爱/Cast 适配器、校准向导、加入/退出中心 | 小爱在支持型号上可入组；路由器与 Windows 都有实测数据 |
| **M4** | 路线 B 严格同步内核 + Linux Agent | 纯 Agent 组 ≤30 ms；24 h 长播无漂移 |

> **开放问题（影响优先级）**：第一版先做「只有电脑的用户」还是先做「路由器多设备中心」？本文倾向先做 PC-only（M0/M1），因为它不依赖音箱型号、能自己验证整条链路，再把同一核心搬到路由器。

---

## 21. 风险与开放问题

| 风险 | 影响 | 缓解 |
|---|---|---|
| AirPlay 1 vs 2 | 未来 iOS 兼容性 | v1 明确只做 AirPlay 1；端点层可替换 |
| 小爱型号差异 | 无法承诺支持 | 能力矩阵逐型号实测 |
| 原生 AirPlay 设备 | 不能入组 | v1 排除，单独暴露 |
| DLNA 同步上限 | 严格组做不了 | 分组分「宽松/严格」；如实显示误差 |
| 路由器资源 | 转码/内存不足 | 容量上限 + 实测 + 降级 |
| Windows 防火墙/mDNS | 发现失败 | 安装包配置规则；诊断向导 |
| 上游许可证 | 分发合规 | 依赖审计；核心保持 MIT |
| 多中心冲突 | 同名端点 | mDNS 发现 + 广播权交还 |

未决问题清单：

1. 小爱各型号的实际协议与能力；
2. AirPlay 2 的长期策略（是否值得投入 MFi 或开源实现）；
3. Windows 托盘技术栈（Rust 原生 vs WebView2 最小壳）；
3. 是否需要 Docker 官方镜像；
4. 组编码的默认策略（FLAC 还是 PCM）；
5. 同步验收的测试方法与设备。

---

## 22. 附录：术语表

| 术语 | 含义 |
|---|---|
| RAOP | Remote Audio Output Protocol，AirPlay 音频接收协议 |
| AirPlay 1 | 基于 RAOP 的单设备音频投送 |
| AirPlay 2 | 支持多房间、配对、缓冲控制的后续协议 |
| Renderer | 能播放媒体的设备（UPnP MediaRenderer 等） |
| Facade | 冒充一个渲染器、内部再分发的组件 |
| Agent | 边缘执行节点 |
| Endpoint | 对外广播的 AirPlay 身份 |
| Group | 多个设备组成的一个端点实现 |
| PTS | Presentation Timestamp，播放时间戳 |
| Drift | 源与输出的时钟漂移 |
| Jitter buffer | 吸收网络抖动的缓冲 |

---

## 23. 参考

- [philippe44/AirConnect](https://github.com/philippe44/AirConnect)（上游引擎与 README）
- 本项目：`README.zh-CN.md`、`docs/MIGRATION.zh-CN.md`、`docs/RELEASE.zh-CN.md`、`docs/LICENSES.zh-CN.md`
- 现有实现：`packages/airconnect-manager/files/usr/share/airconnect-manager/`
