# 腾讯云部署记录

## 访问入口

- 公网地址：`https://radar.handano.top/`
- 管理账号：`stoneadmin`
- 密码：保存在本机 `.runtime\cloud-admin-credentials.json`，不写入源码或文档
- HTTPS：Caddy 自动申请并维护 Let's Encrypt 证书
- 系统提供独立的 `/login` 品牌登录页，不再使用浏览器原生 Basic Auth 弹窗
- 登录成功后签发 12 小时有效的 HttpOnly、Secure、SameSite=Lax HMAC 会话 Cookie
- 未登录访问 `/api/console` 返回 401，前端自动跳转 `/login`
- 账号密码使用 PBKDF2-SHA256 校验；退出登录会立即清除会话 Cookie
- 登录配置位于服务器 `/srv/stone-radar/.dev.vars`，权限为 `600`
- `/api/public/ingest` 不要求管理密码，只接受已注册设备密钥

## 云服务器

- 产品：腾讯云轻量应用服务器
- 实例：`lhins-gkjm2sva` / `Hermes Agent-tuRF`
- 地域：上海四区
- 公网 IP：`42.192.52.99`
- 规格：4 核、4 GB 内存、40 GB 系统盘
- 部署目录：`/srv/stone-radar`
- 监听地址：`127.0.0.1:8799`，由 Caddy 反向代理，不直接暴露端口
- 数据库：云端项目本地 D1 兼容 SQLite，状态位于 `/srv/stone-radar/.wrangler/state`
- 进程管理：`stone-radar.service`
- 日志：`journalctl -u stone-radar`

重新执行构建后，需要运行 `cloud/apply-worker-vars.py` 把私有登录变量合并到本地 Worker 配置并重启服务；脚本不会把配置输出到日志。

原有 `@、www、accounts、insights、salary、tender、hongji` 配置均保持不变，本次只新增独立的 `radar.handano.top`。

## 手机直连链路

```text
手机授权导出 /sdcard/Download/stone.json
    ↓
手机内 /system/bin/curl + /system/bin/sha256sum
    ↓ HTTPS 443
https://radar.handano.top/api/public/ingest
    ↓
腾讯云设备鉴权、去重、规则研判、入库
```

手机不依赖电脑或与腾讯云同网，只需要能够访问公网 HTTPS。当前手机代理运行于 Android shell 的独立进程，电脑断开后仍会继续心跳和检查文件。

### 自动采集器

手机现同时运行采集代理和上传代理：

- 采集脚本：`/data/local/tmp/stone-collector.sh`
- 采集日志：`/data/local/tmp/stone-collector.log`
- 解析辅助：`normalize-ui.awk`、`parse-xhs.awk`、`parse-dy.awk`
- 每个关键词独立保存周期分钟数（5–1440）和启用状态，到期后由手机端单独采集
- 每个关键词独立保存帖子时间范围 `lookbackHours`：`0=仅当天`，`24=最近24小时`，`72=最近72小时`，`168=最近7天`，最大 `720` 小时
- 关键词可在“采集管理 → 关键词采集计划”中添加、删除、启停、修改周期和保存，最多 20 个；手机每 5 分钟心跳时自动同步 `keywordConfig`
- 当前正式配置为 18 个关键词，除基础品牌/品类词外覆盖避雷、故障、不回充、建图失败、卡困、发臭、刮地板、退货、投诉等负面意图；所有词的帖子时间范围均按仅当天
- 新词按间隔错峰启动；每个词采集完成后从完成时间重新计算自己的下一次采集
- 每个关键词提供“立即采集”：云端保存一次性命令，手机心跳收到后立即把该词置为到期，并在执行前携带命令 ID 回执清除
- 立即采集与定时调度共用同一关键词、小红书 + 抖音双平台、当天日期过滤和上传链路
- 小红书读取普通笔记搜索卡片，抖音进入普通“视频”结果并跳过直播/商家卡片
- 当前阶段优先完善小红书：采集端关闭抖音任务，每批最多 10 条；每个关键词最多翻 5 页、尝试 12 张当前可见卡片，并用本地已采集合跳过重复笔记
- 以平台、标题和作者生成稳定指纹，同时服务端按真实原帖 URL 再判重；同一短链即使指纹变化也不会重复入库
- 当天约束：仅采集页面明确显示“刚刚、几分钟前、未跨零点的小时前、今天、当前月日”的内容；旧日期及无法确认日期的卡片全部丢弃
- 配置了 `lookbackHours > 0` 时，手机按每个关键词自己的小时范围判断相对时间与月日；无明确时间的卡片仍不采集
- 遇到锁屏、登录页、拼图验证码或页面结构异常时记录日志并暂停，不自动绕过
- 采集结果原子写入 `/sdcard/Download/stone.json`，上传代理检测到哈希变化后推送腾讯云
- 采集端从详情页“分享 → 复制链接”取得平台真实直链；只接受小红书、抖音官方域名，缺直链的内容不会入库
- 云端解析短链得到带笔记 ID 的标准地址，并从原帖移动网页补充封面、真实发布时间、点赞/收藏/评论/转发数和正文；前端优先打开标准原帖地址
- 服务端拒绝旗舰店、团购号、补贴号以及含员工内购、限时捡漏、团购折扣、到手价等多项促销信号的内容
- 新内容自动调用 DeepSeek 生成 55 字内“情况说明”、主题和风险级别；调用失败时保留本地摘要，不阻塞入库
- 新的 4.9 采集端把每个词的 `nextDue` 持久化，重启后延续错峰计划；所有词间隔 45 秒启动。任一页面出现验证、登录失效或安全提示时，整个小红书采集熔断 2 小时，云端显示暂停截止时间，不做绕过
- 内容库、详情页和导出的 CSV 均使用真实原帖地址；旧的无直链记录已备份后从正式库清理

系统已移除演示数据切换和全部前端演示样本。内容库默认进入小红书舆情巡查台，支持每小时批次柱、主题下拉、AI 情况说明、真实封面、NEW 标记、时间/热度/评论排序、只看负面、表格明细和 CSV。旧数据与广告/商品文字已从云端正式库清理；采集器启用“仅当天”硬过滤，云端拒绝无直链原帖、评论统计文字、推广内容和非平台域名。DeepSeek 已启用并完成接口测试。小米手机每次覆盖安装后需重新授予悬浮窗与 MIUI 后台启动相关 appops，否则系统会拒绝后台读取分享剪贴板。

### 云端设备

- 设备 ID：`redmi-note9-cloud`
- 设备名称：Redmi Note 9 4G · 云端直连
- 采集周期：300 秒
- 设备密钥：保存在本机 `.runtime\cloud-collector-config.json`，并已写入手机代理脚本
- 手机代理：`/data/local/tmp/stone-radar-agent.sh`
- 手机日志：`/data/local/tmp/stone-radar-agent.log`
- 手机文件状态：`/data/local/tmp/stone-radar-agent.sha`
- 授权数据文件：`/sdcard/Download/stone.json`

手机代理每 300 秒发送一次心跳；文件哈希变化时才上传内容。上传失败不会更新哈希，下一周期会继续重试。接口限制单批最多 10 条、原始 JSON 文件不超过 500 KB。

### 已完成的真实链路验收

手机上的独立进程已直接向腾讯云上传一份明确标注为“云端直连验收样本”的合成数据：

- 手机端 curl 收到 `inserted: 1`；
- 腾讯云设备显示任务“手机直连腾讯云”；
- 管理 API 能看到该样本；
- 验证后已从正式数据库、手机文件及状态中清理该合成样本；
- 当前云端正式内容为 0 条，设备保持在线等待真实授权导出。

### 当前限制

当前采集与上传代理是通过 ADB 启动的独立 shell 进程，重启手机后不会自动启动，密钥也尚未接入 Android Keystore。它们适合现阶段的真实数据采集和短期运行。

正式长期运行需要下一步封装为 Android 管理端或转用授权采集 App，实现开机自启、前台服务、Keystore、系统网络策略适配和失败任务持久队列。

## 运维命令

服务器状态：

```bash
sudo systemctl status stone-radar caddy
sudo journalctl -u stone-radar -n 100 --no-pager
```

检查域名：

```powershell
Resolve-DnsName radar.handano.top -Type A -Server 119.29.29.29
```

手机端排查：

```powershell
adb -s 89ce27ad0221 shell "ps -A -o PID,PPID,ARGS | grep stone-radar-agent"
adb -s 89ce27ad0221 shell "tail -n 30 /data/local/tmp/stone-radar-agent.log"
```
