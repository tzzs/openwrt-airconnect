AirBridge for Windows x86 · 隔空音箱
=====================================

将 AirPlay 1 音频桥接到同一局域网内的 DLNA 或 Chromecast 音箱。
电脑声卡不会播放。暂不支持视频或 AirPlay 2 分组。

首次运行
--------

1. 将 ZIP 解压到固定的可写目录，例如 C:\AirBridge，路径可以包含空格。
2. 两个引擎都需要 Microsoft Visual C++ v14 运行库的 x86 版。
   即使使用 64 位 Windows，也要安装 x86 版。缺失时请使用微软安装程序
   https://aka.ms/vs/17/release/vc_redist.x86.exe
3. 双击 AirBridge.cmd 启动 UPnP，或在解压目录的 PowerShell 中执行
	.\AirBridge.cmd start -Engine cast
4. 如弹出防火墙提示，仅允许需要的专用网络。在 iPhone、iPad 或 Mac
   的 AirPlay 菜单中选择桥接后的音箱，播放一首歌。日志保存在 logs\。

常用命令
--------

	.\AirBridge.cmd test
	.\AirBridge.cmd status
	.\AirBridge.cmd stop
	.\AirBridge.cmd stop -Engine cast

配置在 config\airupnp.xml 和 config\aircast.xml，编辑后停止并重新启动对应引擎。
例如 UPnP 可设置 <max_volume>80</max_volume>。PCM 只适用于 UPnP。

多网卡排查
----------
若默认启用 UPnP 时退出，且 logs\upnp-*.log 含 UPnP init ... failed: -121，
用 ipconfig 找到与音箱在同一局域网的另一适配器的 IPv4 地址。停止 UPnP，
在 config\airupnp.xml 的 <airupnp> 下（不是 <common> 内）添加：
	<binding>192.168.1.25</binding>
替换示例地址。执行 AirBridge.cmd test，再启动 UPnP 并检查 status。
DHCP 地址可能变化，每次先核对；删掉这行并重启 UPnP 可恢复自动选择。
无需因此修改防火墙规则或 Windows 的网络服务。

登录自启
--------

	.\AirBridge.cmd install
	.\AirBridge.cmd install -Engine cast
	.\AirBridge.cmd install -Firewall

任务按用户、解压目录及引擎区分，仅在该用户登录时启动。
-Firewall 为所选引擎添加专用网络入站规则，需要管理员权限。
移动目录前在原位置卸载。创建过防火墙规则时使用同一用户的管理员窗口卸载。

	.\AirBridge.cmd uninstall -Engine cast
	.\AirBridge.cmd uninstall

最后一条命令停止本目录的两个引擎并清理各自的任务和规则，保留设置及日志。
旧测试包使用全局 AirBridge 任务，请先用旧包停止并卸载，检查并清理指向旧目录的规则。

许可与来源
----------

本项目脚本的 MIT 许可见 LICENSE。上游声明见 UPSTREAM-LICENSE。
Windows 引擎来源、依赖、许可文本和已知声明差异见 THIRD-PARTY-NOTICES。
归档版本和校验值见 VERSION.txt，初始文件摘要见 AIRBRIDGE.SHA256。
