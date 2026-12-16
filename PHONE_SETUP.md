# 手机采集接入记录

## 已识别设备

- 型号：Redmi Note 9 4G（`M2010J19SC`）
- Android：10 / API 29
- USB 序列号：`89ce27ad0221`
- 系统控制台设备 ID：`redmi-note9-01`
- 采集周期：300 秒
- 设备状态：已注册，等待真实授权导出数据
- 电脑端 ADB：`tools\android\platform-tools\adb.exe`
- 手机读取文件：`/sdcard/Download/stone.json`

设备密钥保存在 `.runtime\collector-config.json`，不会在页面或日志中回显。该文件属于本机运行凭据，不要发给他人或提交到代码仓库。

## USB 联调结果

已通过 USB 完成一次正式入库验收：

1. 将接口 JSON 推送到手机 `/sdcard/Download/stone.json`；
2. 通过 ADB 从手机读回 JSON；
3. `public/bridge.py` 读取本机配置并携带设备密钥上报；
4. 系统设备页显示心跳和“USB 授权导出”任务；
5. 正式数据区成功收到合成验收样本。

验证后已删除合成样本和手机上的测试文件，正式数据区当前保持为空。

单次测试：

```powershell
.\run-bridge.ps1 -Once
```

持续读取手机授权导出：

```powershell
.\run-bridge.ps1
```

脚本只上报手机中由数据提供方写入的授权导出 JSON，不自动登录、滑动或抓取小红书、抖音 App。

## 云端直连与自动采集

云端版本上线后已改为手机直接连接腾讯云，无线 ADB 不再是生产采集的前置条件。当前手机运行：

```text
stone-collector.sh → 公开搜索页可见结果 → /sdcard/Download/stone.json
stone-radar-agent.sh → HTTPS → https://radar.handano.top/api/public/ingest
```

采集器每 15 分钟轮换关键词，每轮小红书和抖音各最多 5 条，只读取已登录授权账号公开搜索结果中可见的信息。遇到验证码、登录页、锁屏或页面结构异常会记录并暂停。完整云端部署状态见 `CLOUD_DEPLOYMENT.md`。

为支持拔线后继续采集，手机系统息屏超时已设为最大值，采集器每轮也会尝试唤醒并关闭无密码滑动锁。若设备设置安全密码或指纹锁，采集器不会绕过。当前 shell 进程不依赖 USB，但手机重启后仍需要通过 USB/ADB 重新启动；正式长期无人值守方案仍需 APK 开机服务。

## 当前无线连接阻塞

- 电脑有线地址：`192.168.10.44/24`，默认网关 `192.168.10.1`
- 电脑 Wi-Fi 网卡当前未连接
- 手机 Wi-Fi：`@Ruijie-office_5G`，地址 `192.168.110.74/24`
- 手机通过 Android 策略路由表 `1030` 使用默认网关 `192.168.110.1`
- 两个地址不在同一网段，电脑无法访问手机的 `5555` 端口。
- 手机网络已验证可访问互联网；问题是电脑当前没有接入 `192.168.110.0/24`，而不是手机缺少默认网关。

优先把电脑的 WLAN 网卡连接到与手机相同的 `@Ruijie-office_5G`。电脑可同时保留有线网络，Windows 会通过 WLAN 直连 `192.168.110.74`。电脑 Wi-Fi 显示已连接后执行：

```powershell
adb tcpip 5555
adb connect <手机的新IP>:5555
.\run-bridge.ps1 -Serial "<手机的新IP>:5555"
```

只有确认新地址可 ping 通后才切换到无线 serial。若公司或家庭网络启用了终端隔离/访客网络隔离，需要改用可信局域网或手机热点让电脑连接。
