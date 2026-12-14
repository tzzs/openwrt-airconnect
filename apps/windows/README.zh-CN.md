# AirBridge for Windows

在 Windows 上运行 AirConnect 的测试包，以及它的构建与测试方式。

它把 AirPlay 音频桥接给局域网里的 UPnP/DLNA 音箱或 Chromecast 设备。它**不是** Windows 上的 AirPlay 播放器：电脑自己的声卡不会出声。产品层面的设计（统一管理中心、分组、Agent）见[架构文档](../../docs/ARCHITECTURE.zh-CN.md)。

## 包内容

解压后的目录：

```
AirBridge.cmd            双击入口，参数透传
AirBridge.ps1            命令行（start/stop/status/install/uninstall/test）
AirBridge.Core.psm1      全部逻辑，供 CLI 和测试复用
bin/airupnp-static.exe    UPnP/DLNA 引擎
bin/aircast-static.exe    Chromecast 引擎
config/airupnp.xml       引擎配置（编码、缓冲、音量）
config/aircast.xml
README.txt               给最终用户的使用说明
VERSION.txt              本包与上游版本、上游归档校验和
UPSTREAM-LICENSE         AirConnect 上游许可
THIRD-PARTY-NOTICES      静态链接的第三方组件清单
```

使用上游的 `-static.exe` 版本：动态版需要 VC++ 运行库和两个 DLL，静态版自带依赖，解压即用。

## 拿到现成的包

每次 push / PR 都会运行 `Windows package` 工作流，在 `windows-latest` 上组装、测试并做启动冒烟测试：

1. 打开仓库的 **Actions → Windows package**；
2. 选一次成功的运行；
3. 下载 **airbridge-windows-x64** artifact（zip）；
4. 解压到 Windows 上，双击 `AirBridge.cmd`。

发布时，`release.yml` 会调用同一个工作流，并把 zip 附加到 GitHub Release。

## 在 Windows 上使用

```powershell
.\AirBridge.cmd status
.\AirBridge.cmd start                  # UPnP/DLNA
.\AirBridge.cmd start -Engine cast     # Chromecast
.\AirBridge.cmd stop
.\AirBridge.cmd install -Firewall      # 登录自启 + 防火墙规则（防火墙需管理员）
```

日志在 `logs\`，PID 在 `run\`。第一次运行若弹出防火墙提示，请允许“专用网络”。

## 本地构建

只需要 Node.js（不使用第三方 npm 包）：

```bash
node apps/windows/assemble.mjs --output dist/windows
```

脚本会从 `packages/airconnect-engine/Makefile` 读取上游版本与 SHA-256（单一事实来源），下载归档到 `.cache/`（已有则复用），校验后解压。压缩包：

```bash
# macOS / Linux
(cd dist/windows && zip -r ../airbridge-windows-x64.zip .)
```

```powershell
# Windows
Compress-Archive -Path dist/windows/* -DestinationPath dist/airbridge-windows-x64.zip -Force
```

## 测试

主机端（任何平台）：

```bash
node tests/windows/assemble.test.mjs
npm test          # 也会发现 tests/windows/*.mjs
```

PowerShell 端（Windows，或其它平台安装了 PowerShell 7 + Pester）：

```powershell
pwsh tests/windows/run-pester.ps1 -PackageDir dist/windows
```

`-PackageDir` 会启用集成检查（包内文件齐全、引擎 XML 可解析）。CI 还会从 zip 解压后启动引擎 8 秒，确认它在真实 Windows 上能加载运行。

## 设计说明

- **上游固定版本只写在 Makefile 里。** `assemble.mjs` 解析 `PKG_VERSION` / `PKG_SOURCE` / `PKG_SOURCE_URL` / `PKG_HASH`，不复制这些常量。
- **校验先于解压。** SHA-256 不匹配就直接失败，不会把错误二进制打进包。
- **PowerShell 5.1 兼容。** Windows 10/11 自带 5.1，包不能要求用户先装 PowerShell 7。CI 在 Windows 上解析并运行这些脚本。
- **CLI 是薄壳。** 逻辑都在 `AirBridge.Core.psm1`，Pester 测的是模块的公开行为，不是 CLI 的打印格式。
- **计划任务而非服务。** 测试包不需要管理员权限就能开机自启；防火墙规则是显式可选项。

## 已知限制

- AirPlay 1（RAOP），不支持 AirPlay 2 的分组语义。
- 只桥接，不让 PC 自身成为音箱（那需要 WASAPI 输出端，属于架构文档里的 M1）。
- 依赖音箱的 DLNA/Chromecast 实现，同步精度与切歌延迟取决于音箱。
- 小爱同学等设备是否可被发现，取决于具体型号；先看它是否暴露 DLNA 渲染器。
