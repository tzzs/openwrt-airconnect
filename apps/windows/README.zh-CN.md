# AirBridge for Windows x86

Windows 10/11 测试包将 AirPlay 1 音频桥接到同一局域网的 UPnP/DLNA 或 Chromecast 音箱。电脑本身不输出声音。分组、中心和 WASAPI 见[架构设计](../../docs/ARCHITECTURE.zh-CN.md)。

## 下载与启动

从 Windows package 工作流下载 `airbridge-windows-x86`，解开 artifact 和其中的 ZIP。正式发版时 `release.yml` 会将同一个 ZIP 附加到 Release。选择固定可写目录，双击 `AirBridge.cmd` 启动 UPnP。切换到 Chromecast、安装登录任务和卸载的步骤见[随包说明](files/README.txt)。

两个 `-static.exe` 均为 x86 PE32，仍直接导入 `VCRUNTIME140.dll`。在 64 位 Windows 上也需要 [Microsoft Visual C++ v14 的 x86 运行库](https://learn.microsoft.com/en-us/cpp/windows/latest-supported-vc-redist?view=msvc-170)。程序只检查依赖并提供[微软安装地址](https://aka.ms/vs/17/release/vc_redist.x86.exe)，不会自动安装系统组件。

`AirBridge.cmd test` 检查运行库、入口、两个 EXE、配置 XML、许可文件以及不可编辑文件的 SHA-256。XML 可自行修改。`install` 按当前用户、路径和引擎创建任务，`-Firewall` 只影响本次选定的程序和专用网络。移动或升级前请先卸载旧目录的任务和规则。

## 多网卡上的 UPnP/DLNA 启动问题

如果 Windows 同时连接了有线和 Wi-Fi，默认启动退出且 `logs\upnp-*.log` 出现 `UPnP init ... failed: -121`，先用 `ipconfig` 找到与音箱在同一局域网的另一个适配器的 IPv4 地址。退出 UPnP 后，在 `config/airupnp.xml` 的 `<airupnp>` 下添加一行（下面的地址仅为示例，且不要放在 `<common>` 内）：

```xml
<binding>192.168.1.25</binding>
```

执行 `AirBridge.cmd test` 和 `AirBridge.cmd start -Engine upnp`，再用 `AirBridge.cmd status` 核对。地址由 DHCP 分配时可能变化；手动验证前先重新核对，不要依赖旧地址自启。需要恢复自动选择时，删掉 `<binding>` 后重启 UPnP。此设置不修改 Windows 防火墙、系统服务或适配器，也不保证音箱能被发现。

## 本地构建

依赖 Node.js 20+、支持 ZIP 的 bsdtar（Windows 和 macOS 自带的 tar）或 unzip。Windows 脚本使用系统自带的 Windows PowerShell 5.1。无需额外 npm 包。

```sh
node apps/windows/assemble.mjs --output dist/windows
node tests/windows/assemble.test.mjs
```

构建器读取 `packages/airconnect-engine/Makefile` 的固定归档与 SHA-256，复用 `.cache/`，也可用 `--archive` 指定已下载的归档。它先在同级临时目录构建，拒绝替换有额外文件、符号链接、手动修改或来源不明的目录。旧格式输出请改用新的空目录。`layout.json` 是启动器和构建器共用的包布局。

```powershell
pwsh tests/windows/run-pester.ps1 -PackageDir dist/windows
Compress-Archive -Path dist/windows/* -DestinationPath dist/airbridge-windows-x86.zip -Force
```

## 验收与发布

CI 以 PowerShell 5.1 解析脚本，用 Pester 测试模块，再从解压后的含空格路径通过 CMD 和 powershell.exe 检查默认启动、Cast 启动、状态、日志和停止。两个引擎各观察 8 秒。Windows 上传和 APK 上传相互独立。

硬件验收需要同一局域网中的接收设备。请分别记录系统版本、音箱型号、发现耗时、能否从 AirPlay 菜单选中并播放、暂停和停止后能否恢复。另在标准账户检查登录自启，在同一用户的提权窗口检查添加及移除防火墙规则，确认移目录后旧任务和规则均已清理。CI 无法验证真实音频。

包内保留本项目 LICENSE 和上游 UPSTREAM-LICENSE。Windows 专属 [THIRD-PARTY-NOTICES](files/THIRD-PARTY-NOTICES) 包含两个 PE 的摘要、直接依赖、上游和子模块源码地址、保守收录的组件许可。版本升级必须重新核对 PE 与许可材料，摘要变化会中止组装。上游 MIT 与程序内 GPLv3 声明差异仍需上游澄清。静态组件的源码版本与二进制能否完全对应仍需发布负责人核实。
