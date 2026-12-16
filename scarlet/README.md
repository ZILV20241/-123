# 舆镜 Scarlet V3

新版登录页和工作台挂载在同域 `/scarlet/`，复用原站会话和 API。原版在 `app/`，两套前端可并行验收。合并源码不会自动切换线上入口。

## 构建和测试

在仓库根目录使用 Node.js 24 和 npm 执行以下命令。子项目有独立的依赖锁文件，前端构建无需 Worker 密钥或数据库。

```sh
npm --prefix scarlet ci
npm run test:scarlet
npm run build:scarlet
```

- `scarlet/verify-site/` 供验收。新版仅允许登录和退出，禁止从新版提交业务变更和发起模型调用。限制由前端实施，原账号在服务端的权限和其他入口不受影响。
- `scarlet/existing-site/` 供正式使用。提交工单、规则、设备或采集变更会写入原系统。只有明确使用 existing 模式构建才开放这些操作。
- `tests/contract.test.mjs` 在内存中加载仓库迁移和实际路由，模拟 D1 与浏览器会话。使用 204 条合成内容检查跨页、增量刷新、只读保护、工单状态冲突和退出后鉴权。不会请求外部地址。
- `npm run build` 仍用于原站。不要将两个静态产物覆盖原站 dist，也不要直接用文件浏览器打开 index.html。

## 入口切换

适用于仓库的 [Caddy 配置](../cloud/radar.caddy) 和 [systemd 服务](../cloud/stone-radar.service)。在实际主机核对配置、备份原 Caddyfile 并按站点流程保留数据库和服务配置的一致性快照。使用管理员控制的私有目录，保留仓库的目录结构。脚本读取 cloud/radar.caddy，复制构建目录，验证配置并重载 Caddy。原服务持续运行。脚本不修改 Worker、数据库、手机上报路由或登录密钥。

### 1. 保留原首页并开放验收入口

```sh
sudo python3 scarlet/deploy/switch.py verify
sudo python3 scarlet/deploy/switch.py verify --apply
```

第一条仅预检。若配置区块不同、带额外鉴权或存在自定义代理，请保留现有保护并人工核对路由。不要删除原有配置来绕过检查。

打开 `/scarlet/`，使用原账号登录。核对“只读验收”标识、最近和最早一页的内容、负面数、封面、历史工单和设备心跳。确认业务提交入口已禁用。原站与新版共享同域 Cookie，任一处退出都会影响另一处。

### 2. 验收完成后再切换首页

```sh
sudo python3 scarlet/deploy/switch.py activate
sudo python3 scarlet/deploy/switch.py activate --apply
```

首页和 /login 会跳转至新版。刷新已经打开的页面。可通过账号菜单或 `/?classic=1` 回到原版。确认手机上报仍在继续。密钥轮换会立即使旧密钥失效。飞书补写可能触发真实群通知，AI 摘要和研判可能产生模型费用。

### 3. 回到原版

```sh
sudo python3 scarlet/deploy/switch.py rollback --apply
```

回退恢复原入口。已打开的页面应刷新，已写入的数据或已发送的通知不会撤销。脚本在 /var/backups/stone-scarlet 保存配置副本，重载失败时尝试恢复。静态目录保留在 /srv/stone-scarlet/v3。为避免意外覆盖，脚本拒绝向同一目录部署内容不同的文件。发布新版本时应使用独立版本目录并更新脚本可识别的配置。

## 数据口径与限制

- 登录、退出、会话、控制台和封面均使用同域 /api。状态枚举、风险等级与情感标签取自 lib/core.js。首屏按原接口每页 200 条读完历史内容，随后约每 15 秒按游标查新增。其他页面对历史内容的修订需刷新整页查看。大数据量场景需在上线前评估首屏耗时和内存。
- 总览按入库时间统计，内容库优先按发布时间，缺失时使用入库时间。晨晚报按北京时间 08:00 与 18:00 回算过去 24 小时内容。健康度为已采集样本的非负面占比，不能当作产品故障率。地图仅显示有经纬度的内容。原采集接口没有该字段时不显示点位。
- 工单沿用待处理、研判中、处置中、已闭环。设备采集计划分次保存，遇到失败请刷新并核对每个字段。账号、AI 服务和飞书配置由原站管理。请按业务权限保管下载的报告。
- 原画见 public/artwork。眼睑动画单独绘制，支持系统减少动态效果偏好。字体、地图及软件许可见 licenses。
