# 舆镜本地部署记录

## 访问地址

- 本机地址：`http://127.0.0.1:5173/`
- 服务仅绑定 `127.0.0.1`，不接受局域网或公网直接访问。
- 本地开发环境由项目自带的站点身份模拟提供管理者会话，默认显示为“管理员”。

## 部署位置

```text
C:\Users\Administrator\Documents\Codex\2026-12-16\new-chat\outputs\stone-radar
```

依赖已按 `package-lock.json` 安装，项目已成功执行生产构建，本地 D1 数据库迁移已完成。

本地 D1 数据库位于：

```text
.wrangler\state\v3\d1\miniflare-D1DatabaseObject\
```

## 重启

当前服务已在运行。电脑重启或服务关闭后，在 PowerShell 执行：

```powershell
cd "C:\Users\Administrator\Documents\Codex\2026-12-16\new-chat\outputs\stone-radar"
.\start-local.ps1 -OpenBrowser
```

脚本会识别 `PATH` 中的 Node.js；当前机器也可直接使用已安装的 Codex 运行时 Node.js。

后台常驻由 Windows 计划任务 `StoneRadarLocal` 管理，登录当前用户后会自动启动并监听 `127.0.0.1:5173`。运行日志位于 `.runtime\service.log`。也可手动启动任务：

```powershell
Start-ScheduledTask -TaskName "StoneRadarLocal"
```

## 数据环境

- **演示数据**：内置虚构样本，可用于体验总览、事件、内容库、预警和工单。
- **正式数据**：初始为空。采集管理中添加的设备以及上报内容只写入正式数据区。
- 两个环境使用同一套界面，但在顶部“数据环境”下拉框中切换。
- 本地部署验收时在演示数据区留下了一条由“部署验证负责人”领取的测试工单；正式数据区未写入测试内容。

## 已验证

- 依赖安装成功。
- `node tests/gateway.mjs`：鉴权、心跳、预警、去重、评论、停用设备、模型和问题识别测试通过。
- `node scripts/run-framework.mjs build`：生产构建通过。
- 本地 D1 迁移成功执行。
- 内置浏览器实际打开页面，无控制台错误。
- 已验证态势总览、事件中心、事件详情、传播时间轴、采集管理、演示/正式数据切换。
- 已在内置浏览器完成一次工单派发，刷新后工单仍显示为“待处理”，D1 持久化正常。

## 接入真实数据

1. 在“采集管理”中点击“添加设备”，保存一次性显示的设备密钥。
2. 按页面中的“上报接口文档”调用 `POST /api/public/ingest`。
3. 采集电脑保存设备密钥和站点服务令牌，不要写入前端代码。
4. 首次本地联调建议先使用页面提供的 JSON 样例，再切换到正式数据查看入库结果。

当前环境属于仅限本机访问的本地部署。若要发布到公网，应先配置可信身份认证、HTTPS、访问权限和独立的生产数据库；不要直接复用压缩包中的原线上项目 ID。

## 安卓手机接入工具

已下载 Google 官方 Android Platform Tools，ADB 路径为：

```text
tools\android\platform-tools\adb.exe
```

首次连接需要 USB 数据线和“允许 USB 调试”授权。无线连接将在 USB 授权成功并识别到设备后配置。

## 可选：启用 DeepSeek AI 研判

当前未配置模型密钥，系统自动使用统计规则。需要启用时，在项目目录创建 `.dev.vars`：

```dotenv
DEEPSEEK_API_KEY=你的真实密钥
DEEPSEEK_MODEL=deepseek-chat
```

保存后重启 `start-local.ps1`。`.dev.vars` 已被项目 `.gitignore` 忽略，不要把真实密钥发到前端或提交到代码仓库。
