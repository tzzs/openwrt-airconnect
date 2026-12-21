# OpenWrt AirBridge

<div align="center">

[English Version](README.md) | 中文版本

</div>

---

AirBridge 是直接面向 [philippe44/AirConnect](https://github.com/philippe44/AirConnect) 的独立 OpenWrt/iStoreOS 适配项目。原生引擎负责音频桥接，AirBridge 维护软件包、服务管理、配置转换和 LuCI 界面。

AirBridge 使用独立 Git 历史，不基于 `sbwml/luci-app-airconnect` 的 fork 继续开发；该项目仅作为 OpenWrt 封装方式的参考。

## 命名

产品名是 **AirBridge**。内部标识符刻意保留历史上的 `airconnect` 拼写：UCI 配置名仍是 `airconnect-manager`，rpcd 对象仍是 `airconnect.manager`。这样已安装旧包的设备可以原地平滑升级、不丢设置；这些是兼容标识符，不是漏改。

首版目标为 OpenWrt/iStoreOS 25.12、`aarch64_generic`。

- 引擎、管理层和 LuCI 包已实现；四个 APK（含中文翻译包）已用本地 SDK 构建，并在 iStoreOS 25.12.5 / aarch64 设备通过 `apk add` 安装验证。
- 已在参考路由器完成旧服务迁移与切换。新服务运行并设为开机自启；rpcd 方法、扫描和登录态 LuCI 页面渲染已验证。S4 确认中文翻译、三个页面标签及状态展示正常。
- 主机测试与 PR CI 已通过。[APK 和 Pages 已成功发布](https://github.com/tzzs/openwrt-airconnect/actions/runs/49399558458)，APK 源签名与 Windows 正式发布仍需独立验证。
- 尚待验证：真实音箱发现、播放和音量行为；路由器性能；升级后保留配置；迁移回退演练；LuCI 保存、应用和重置。验证时所在网段没有可发现的 UPnP/DLNA 音箱。
- 目前只构建并测试了 `aarch64_generic`；`x86_64` 和 OpenWrt 24.10/IPK 暂未启用。

切换旧安装前请阅读[迁移手册](docs/MIGRATION.zh-CN.md)，发布与剩余验收事项见[发布和安装说明](docs/RELEASE.zh-CN.md)。

## 音箱消失或启停慢时怎么查

在 LuCI 的 AirBridge 页面选择音箱，点 **开始诊断**。首次使用可先点 **扫描音箱**。页面会分别显示上次 DLNA 发现结果、桥接进程和路由器本机的 AirPlay 广播。刷新页面只读取状态，不会向音箱重复发送控制请求。

- **未发现音箱**。核对当前 Wi-Fi、访客网络和客户端隔离。只有最近 5 分钟内成功扫描到的设备才有当前发现状态；扫描失败或换了接口后，旧结果不算在线。已配置的音箱最多保留 24 小时的历史信息，可用上次 IP 或 MAC 搜索。仅有配置的记录不代表扫描到了音箱，也不证明它就是小爱。MAC 来自本机邻居表，AirPlay 名称前的标识可能是虚拟地址。
- **已发现但未确认广播**。确认桥接开关和服务状态，重新诊断并查看服务日志。若广播间歇消失，可在全局设置启用 **定期刷新 AirPlay 广播**。默认关闭，启用后约每 90 秒请求本机引擎重新广播现有接收端，不重启播放。音箱离线时无法恢复播放。
- **正在广播但手机搜不到**。本机观测只能确认引擎发出了广播。请检查手机所在 Wi-Fi 是否允许同网段设备之间转发组播。

在 UPnP 音箱的 **播放缓冲** 中选 **低延迟** 并保存应用，重新连接 AirPlay。该配置使用 `500:0`、`flac:0/1152`，并启用 FLUSH。它去掉 HTTP 前置静音，缩短 FLAC 分块，保留音量设置。出现断音可改回 **兼容性** 或 **继承全局设置**。

控制响应只统计读取播放状态的耗时，包含路由器开销。每轮最多检查四个具备控制地址的音箱，五分钟后数据过期。实际出声和暂停还取决于发送端和音箱缓冲，无法保证低于 500 毫秒。详见 [AirConnect 缓冲说明](https://github.com/philippe44/AirConnect/blob/1.12.4/README.md#latency-parameters-explained)。

## 安装

对于 OpenWrt/iStoreOS 25.12 的 `aarch64_generic` 设备，添加项目测试仓库后只安装一个面向用户的 LuCI 主包即可：

```sh
cat >> /etc/apk/repositories <<'EOF'
https://tzzs.github.io/openwrt-airconnect/aarch64_generic/base
EOF

apk --allow-untrusted update
apk add --allow-untrusted luci-app-airconnect-manager
```

`luci-app-airconnect-manager` 会自动拉取 `airconnect-manager`、`airconnect-engine` 以及所需运行时依赖。需要简体中文 LuCI 翻译时，再安装可选包：

```sh
apk add --allow-untrusted luci-i18n-airconnect-manager-zh-cn
```

当前 Pages 仓库尚未签名，仅用于测试。在完成 APK 和仓库签名前，请保留 `--allow-untrusted`。如果 Pages 尚未启用，也可以从 GitHub Release 下载四个 APK 后，用 `apk add --allow-untrusted` 一起安装；普通用户不需要自行构建 SDK。

## 开发入口

### 本地开发构建

开发软件包时使用匹配目标版本的 OpenWrt SDK，并运行仓库提供的可复现四包构建脚本：

```bash
bash scripts/build-local.sh
```

产物写入 `packages/output/`。发布工作流只会在 release-please 发布 PR 合并并创建 tag 后，自动执行同一套 SDK 构建。

### 本地质量检查与测试

根目录 `npm` 开发依赖只用于代码检查，不会部署到路由器。首次安装工具依赖并运行检查：

```bash
npm ci
npm run lint
npm run format:check
npm --prefix packages/luci-app-airconnect-manager/frontend ci
npm --prefix packages/luci-app-airconnect-manager/frontend run build
npm test
```

修改界面后请在前端目录重新运行 `npm run build`。要预览模拟设备，可在本机以仓库根目录启动静态服务器，打开 `/dev/`。主机测试需要的 `ucode` 版本和安装方法见 `scripts/run-tests.sh`。

`npm run format` 会按配置自动整理格式。Shell 检查需要本机安装 `shellcheck` 和 `shfmt`；CI 会自动安装对应工具。

## 文档

- [旧实例迁移手册](docs/MIGRATION.zh-CN.md)：从旧 AirConnect 安装迁移、验证与回退。
- [发布与安装说明](docs/RELEASE.zh-CN.md)：目标平台、发布流程及发布前验收事项。
- [架构设计](docs/ARCHITECTURE.zh-CN.md)：Windows 应用、统一管理中心、分组分发与仓库策略。
- [Windows 测试包](apps/windows/README.zh-CN.md)：在 Windows 上运行 AirConnect 桥接、构建与测试。

## 来源与许可

独立编写的封装使用根目录 MIT 许可证。AirConnect 根 LICENSE 声明 MIT，并要求第三方组件遵守各自条件；保留的原文见 `packages/airconnect-engine/files/UPSTREAM-LICENSE`。原生发布包包含的依赖许可及分发义务须在正式发布前完成核对，不以包元数据代替依赖许可审计。

---

<div align="center">

[English Version](README.md) | 中文版本

</div>
