# 舆镜 · 石头科技舆情监测系统

一套面向品牌舆情监测的全栈系统，包含 Web 管理端、云端 API、数据采集规则、飞书留痕与群通知，以及 Android 真机采集端。当前正式采集渠道为小红书，抖音采集代码保留但默认关闭。

## Scarlet V6 新版工作台

零的智能指挥面板、全屏汇报、新版登录页、五套主题、实时监测、危机作战室、分析报告、内容复核、驾驶舱和工单管理位于 [scarlet/](scarlet/README.md)。新版与原站共用账号和数据，支持先在同域只读验收，再切换默认入口。构建、测试和回退步骤见[部署说明](scarlet/README.md#入口切换)。

## 采集端升级

[阶段一至三的索引、发布顺序、复核与回滚](scarlet/ops/INTAKE.md)。先升级后端，再更新 Android 应用。

## 功能

- 关键词按轮次整体采集，所有启用关键词顺序执行，支持全局轮次间隔和每日采集时段。
- 每个关键词支持独立时间范围，当前业务设置为最近 7 天。
- 云端对平台链接、发布时间、推广嫌疑、品牌相关性和重复内容进行二次校验。
- 内容库支持真实封面、原帖链接、发布时间、风险分级、AI 摘要、筛选、表格明细和 CSV 导出。
- 手机端支持息屏唤醒、无障碍操作、结果暂存、失败重试和服务端确认后去重。
- 可选 DeepSeek 舆情摘要与主题分类。
- 可选飞书多维表格留痕、负面卡片推送和群机器人事件回复。
- 管理员登录使用 HttpOnly 会话、PBKDF2 密码摘要和设备独立密钥。

## 架构

```text
Android 真机采集端
  └─ HTTPS / X-API-Key ──> app/api/public/ingest/route.js
                              └─ lib/gateway.js 校验、去重、研判、入库
                                   ├─ lib/core.js 风险规则与摘要
                                   ├─ lib/feishu.js 多维表格与群卡片
                                   └─ D1 兼容 SQLite

Web 管理端 app/page.jsx、app/devices.jsx
  ├─ /api/auth/*       管理员登录与会话
  ├─ /api/console      数据查询、关键词、轮次、设备与工单 API
  ├─ /api/covers       登录后读取缓存封面
  └─ /api/feishu/*     飞书事件回调
```

后端运行在基于 `vinext` 的 Worker 兼容环境中，使用本地 D1 兼容 SQLite。腾讯云部署方式、Caddy 反向代理和 systemd 服务说明见 [CLOUD_DEPLOYMENT.md](CLOUD_DEPLOYMENT.md)。

## 目录

```text
app/                    前端页面与 HTTP 路由
components/             UI 组件
lib/                    登录、核心规则、采集网关、飞书集成
db/  drizzle/           D1 数据结构与迁移
scripts/                构建、运行、巡检脚本
cloud/                  云端 systemd、Caddy 与辅助脚本
android-agent/          Android 采集端 Java 源码
public/                 静态资源
tests/                  测试
.dev.vars.example       环境变量模板，不含真实密钥
```

Android 采集端的真机配置模板为 `android-agent/src/com/stoneradar/agent/AgentConfig.java.template`。真实设备 ID 和密钥应写入被忽略的 `AgentConfig.java`，不要提交到仓库。

## 环境要求

- Node.js 22.13 或更高版本
- npm
- Android 采集端另需 JDK 与 Android SDK；仓库不包含生成 APK 和 Android 平台工具

## 本地运行

```powershell
npm ci
Copy-Item .dev.vars.example .dev.vars
# 编辑 .dev.vars，至少配置管理员账号、密码摘要、盐和会话密钥
npm run build
npm run start
```

启动后访问本地服务地址。未登录访问 API 会返回 `401`，页面会自动跳转登录页。登录密码只保存 PBKDF2-SHA256 摘要，不保存明文；生成方式见 [LOCAL_DEPLOYMENT.md](LOCAL_DEPLOYMENT.md)。

## 必要环境变量

| 变量 | 用途 |
| --- | --- |
| `APP_USERNAME` | 管理员用户名 |
| `APP_PASSWORD_HASH` | 管理员密码的 PBKDF2-SHA256 摘要 |
| `APP_PASSWORD_SALT` | 密码摘要盐值 |
| `APP_SESSION_SECRET` | 管理会话签名密钥 |
| `APP_SESSION_TTL` | 会话有效期，单位秒 |

AI 与飞书为可选项，变量名称见 [.dev.vars.example](.dev.vars.example)。未配置 AI 时系统使用本地规则生成摘要；未配置飞书时仍可正常采集、展示和导出。

## 设备接入

1. 登录管理端，在“采集管理”添加设备并保存一次性显示的设备密钥。
2. 将设备 ID 和密钥写入 Android 采集端的 `AgentConfig.java`。
3. 编译并安装采集端，授予无障碍、悬浮窗和后台运行权限。
4. 手机通过 `POST /api/public/ingest` 上报心跳、采集状态和数据，请求头携带 `X-API-Key`。
5. 云端按平台与帖子 ID 去重，并再次校验发布时间、链接、推广特征和品牌相关性。

API 上报字段、设备密钥轮换和管理端操作见 [PHONE_SETUP.md](PHONE_SETUP.md) 与 [00-中文运行说明.md](00-中文运行说明.md)。

## 数据口径

- `publishedAt` 是原帖发布时间，用于时间范围校验、卡片日期和飞书发布时间。
- `at` 是云端采集入库时间，用于采集批次、NEW 标记与今日采集统计。
- 旧版历史数据可能尚未区分两种时间；新入库数据分别保存。
- 系统不保留演示数据。广告、销售账号、优惠券、二手转让以及与石头扫地机或洗地机无关的内容会在手机端和云端被过滤。

## 安全

以下内容已被 `.gitignore` 排除，禁止提交：

- `.runtime/`、`.dev.vars*` 和其他环境文件
- 设备密钥、飞书密钥、DeepSeek 密钥、管理员配置
- Android keystore、签名文件、APK 和本地 Android 工具
- `.wrangler/` 运行数据库、构建产物、依赖目录

提交前应执行密钥扫描，并确认 `git status` 中没有运行数据或签名材料。
