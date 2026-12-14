AirBridge for Windows - AirPlay 桥接测试包
==========================================

把 AirPlay 音频桥接给局域网里的 UPnP/DLNA 音箱或 Chromecast 设备。
本包是测试版，不含安装程序，解压即可运行。


快速开始
--------

1. 解压到一个固定目录，例如 C:\AirBridge。路径里有空格也可以。
2. 双击 AirBridge.cmd，或在 PowerShell 中执行：

     .\AirBridge.cmd status
     .\AirBridge.cmd start
     .\AirBridge.cmd stop

   默认启动 UPnP/DLNA 引擎；Chromecast 用 -Engine cast。

3. 启动后，在 iPhone/iPad/Mac 的 AirPlay 菜单里选择新出现的音箱。
   音箱名字来自被桥接的 DLNA/Chromecast 设备，末尾带一个 "+"。

4. 日志在 logs\ 目录，配置在 config\airupnp.xml 与 config\aircast.xml。


开机自动启动
------------

     .\AirBridge.cmd install
     .\AirBridge.cmd install -Firewall    # 同时添加入站防火墙规则（需管理员）

安装的是「登录时启动」的计划任务，不需要管理员权限。

第一次运行如果 Windows 弹出防火墙提示，请允许「专用网络」。
upnp 与 cast 引擎需要接收来自手机的多组端口；按程序放行即可。
卸载：

     .\AirBridge.cmd uninstall


配置
----

config\airupnp.xml 是引擎配置。常用项：

     <codec>flac</codec>          flac | wav | pcm | mp3:192 | aac:128
     <latency>1000:2000</latency>  播放缓冲，声音断续时调大
     <max_volume>100</max_volume>

修改后执行 stop 再 start。完整参数见上游 README：
https://github.com/philippe44/AirConnect


限制
----

- AirPlay 1（RAOP）：手机、Mac、iTunes 可用；不支持 AirPlay 2 的分组语义。
- 只做「桥」：它把声音送到网络音箱，不会让电脑自己的声卡出声。
- 需要与音箱在同一局域网，且音箱本身可被 UPnP/DLNA 或 Chromecast 发现。
- 某些音箱的缓冲很大，切换歌曲会有几秒延迟，这是 AirConnect 的已知行为。
- 不支持视频；音频与视频不同步。


许可
----

本包的脚本由 AirBridge 项目提供，MIT 许可。bin\ 中的引擎二进制由上游
philippe44/AirConnect 构建，含第三方组件；完整许可见 UPSTREAM-LICENSE
与 THIRD-PARTY-NOTICES。
