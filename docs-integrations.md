# 运行与业务系统接入

## 本地预览

```sh
# 在仓库根目录运行
npm test             # 临时目录内测试，不读取现有线索或外部回调配置
npm start            # 默认 http://127.0.0.1:4173
```

Node 18+，无需安装依赖。前台咨询写入 `data/leads.json`；未配置 webhook 时线索仍保存在本地。

同一份 JSON 仅供一个 Node 进程使用。线索新增、跟进和投递状态更新会依次读取并保存。文件不存在时首次写入会创建文件，已有文件为空、JSON 损坏或顶层不是数组时会拒绝写入。遇到读取错误先备份现场，再检查权限和最近的有效备份。升级无需迁移，部署前备份 data 目录，回退时保留最新业务数据。

## 内部后台

```sh
# Node 20.6+，使用仅本人可读写的本机配置
node --env-file=.env.video-admin server.js
```

访问 `/admin`，浏览器弹出 Basic Auth 登录。

- 未配置 `ADMIN_USER` / `ADMIN_PASSWORD`：只允许 `127.0.0.1` / `::1`，其他来源一律 **403**，后台顶栏显示「本机演示 · 无凭证」。
- 已配置但凭证错误：**401**，返回 `WWW-Authenticate: Basic`。
- 后台与 API 共用鉴权：`/api/leads*`、`/api/stats`、`/api/webhook-failures*` 均受保护。
- 不要把后台直接发布到公网；正式部署需 HTTPS、反向代理访问控制、备份与账号体系。JSON 存储适合单机原型，多人并发建议迁移 SQLite/PostgreSQL。

## 视频存储与媒体库

使用私有空间，配置文件仅限服务账号读取。显式设置 `QINIU_BUCKET`、`QINIU_AK` 和 `QINIU_SK`，用 `QINIU_PREFIX` 隔离本站对象。不要把真实配置提交到 Git。

杭州站点使用 `MEDIA_STORAGE=qiniu-s3`。后台上传 MP4 和 JPG 或 PNG 封面，服务端校验后写入七牛，作品下架后保留原文件。旧版直传还需配置 `QINIU_DOMAIN=https://m.morain.xin` 和对应区域的 `QINIU_REGION`；服务器 `.env` 也要同步更新，七牛空间需已绑定并启用该自定义域名。详见[上线说明](docs/launch.md)。

媒体接口：`GET /api/public/works`（仅已发布作品）；后台 `GET /api/media`、`POST /api/media/upload-token`、`POST /api/media`、`DELETE /api/media/:id` 均需要管理员鉴权。

## 接口

| 方法与路径 | 说明 |
| --- | --- |
| `POST /api/leads` | 提交线索；必填校验、限流（每 IP 10 分钟 6 次）、honeypot 字段 `website` |
| `GET /api/leads?q=&status=&productType=&skill=&from=&to=&page=&pageSize=` | 后台筛选分页，返回 `{ total, page, pageSize, items }` |
| `GET /api/leads/:id` | 单条详情（含 `events` 时间线） |
| `PATCH /api/leads/:id` | 更新 `status` / `notes` / `assignedTo`，自动写事件 |
| `GET /api/leads.csv` | 按当前筛选导出，UTF-8 BOM |
| `GET /api/stats` | 统计、Webhook 状态、鉴权模式 |
| `GET /api/webhook-failures` | 返回 total、configured、items，省略投递地址和原始 payload |
| `POST /api/webhook-failures/retry` | 重投失败队列，返回 retried、success、failed。已有批次运行时返回 409 |

状态取值：`新线索`、`跟进中`、`已成交`、`已关闭`。

## Webhook 适配

设置 `LEAD_WEBHOOK_URL` 后，新线索**先入库**，再异步 POST（超时 6 秒）。请求体为扁平结构：

```json
{
  "event": "lead.created",
  "leadId": "L...",
  "createdAt": "ISO-8601",
  "name": "称呼",
  "contact": "微信/电话/邮箱",
  "company": "品牌",
  "need": "需求",
  "budget": "预算范围",
  "deadline": "期望交付时间",
  "productType": "流程搭建|单项 Skill|成品视频|团队定制",
  "skill": "Skill 名称",
  "workId": "作品 id（如 weiling-building）",
  "source": "CTA 来源（如 work-dialog/work-weiling-building）",
  "utm": {}
}
```

可用 `LEAD_WEBHOOK_SECRET` 附加 `x-webhook-secret` 头。下游失败不回滚线索：`integrationStatus` 记为「推送失败（待重试）」，同时写入 `data/webhook-failures.json`，后台可查看并重投。

在 /admin 展开「Webhook 投递记录」，点击编号可查看线索。确认下游恢复后点击「重试全部失败投递」。成功项逐条移出队列，失败项累计次数，重试过程中新增的记录留给下次处理。未配置回调时仅可查看。失败队列含客户信息，请限制文件访问并监控积压。下游应按 leadId 去重，防止超时或进程中断导致重复处理。

当前工作区没有确认可用的订单/CRM endpoint、凭据或字段映射，因此**未连接任何外部系统**。给出目标 URL、认证方式和字段映射后，只需在 `deliverWebhook` 旁加适配器，不用改表单。

## 作品视频素材

4 条推广视频已接入 `public/assets/works/`，首页作品区按 4 类陈列（自有产品 / 情景短剧 / AI 剧情短片 / 流程实录），支持筛选、封面、简介和弹层播放。

- 文件命名、封面来源、逐条内容核对结论与公开口径：见 [`docs-works-assets.md`](./docs-works-assets.md)。
- 静态媒体支持 `Range` 请求与 `video/mp4`，可拖动进度；点文件（含 macOS `._*`）已拒绝访问。
- 原文件未转码；`works/` 约 120 MB，公网投放前建议压缩或上 CDN。

## 线索需求分析与制作方案

在 /admin 打开一条线索，在需求资料下方选择生成。核对服务匹配依据、制作步骤和交付范围，把沟通结论记入内部备注。仅成功时替换该线索的最新 proposal 并记录时间线，不修改跟进状态，不通过 webhook 或邮件发送方案。旧线索无需迁移。

默认使用本地规则。启用模型需在服务器环境设置 AI_CHAT_URL（完整 Chat Completions 地址，HTTPS 或本机 HTTP）、AI_MODEL 和按需提供的 AI_API_KEY。端点需支持 JSON 对象输出、store=false 及 choices[0].message.content 文本。Node 22 可用 `node --env-file=.env server.js` 启动，普通 npm start 不自动加载 .env。三项全部清空并重启可恢复本地规则，已有草案仍保留来源。

每次人工点击可能产生模型费用。仅向选定服务传入需求、预算、交期、产品类型、Skill 和作品编号。自由文本会尝试遮盖与表单一致的姓名、公司、联系方式及常见手机和邮箱，但无法保证完全匿名。先确认服务商的数据处理范围和客户授权，敏感线索请使用本地规则或批准的本地模型。输出仅供内部审核，价格和工期需另行确认。

详情 GET /api/leads/:id 返回 proposalMode。后台 POST /api/leads/:id/proposal 需携带同值的 X-Proposal-Mode 请求头（ai 或 rules）。返回更新后的详情。模式变化或同一线索正在生成返回 409。模型超时（30 秒）、配置或结构错误返回 502，保留原稿。

## 制作工作台

1. 在 /admin 线索详情生成草案，展开「核对方案并立项」。核实制作简报、负责人、任务顺序和交付物。简报默认带入客户原话，确认前请删除无关个人信息。
2. 在 /admin/projects 选择项目。按顺序开始任务，填写成果位置或完成说明。临时中断时记录受阻原因，解决后重新开始，历史记录保留每次操作。
3. 全部任务完成后对照交付清单做内部验收。需要调整时退回最后一项，完成后再次验收。通过后本版项目只读。验收依据由操作人填写，系统不会检查文件、生成视频、通知客户或发布。

单个线索对应一个项目，使用线索编号。POST /api/projects/:id 传入最新草案 generatedAt、title、owner、brief 及 steps 和 deliverables 两个字符串数组。确认内容随线索保存，重新生成草案不改已立项目。GET /api/projects 读取项目，PATCH /api/projects/:id 提交 version、action（start、block、finish、return 或 approve）及 note（除 start 外必填）。均要求后台权限，写操作使用 application/json。重复立项、过期版本或状态不符返回 409，刷新核对后再操作。沿用单进程 JSON 存储和现有备份策略。
