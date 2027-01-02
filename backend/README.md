# Axiom 公理 · 后端

工作台共用一套 Flask 后端。本机工作台使用 `portable_server.py` 提供同源前端、个人教材、学习卡片和本机作答。服务器模式使用账号、授权与课程发布接口。两种模式的启动方式和数据入口不同。

[从教材开始练习](../readme.md#从教材开始练习) · [本机接口与重试](docs/architecture.md#本机教材操作) · [诊断响应头](docs/architecture.md#请求诊断) · [测试计划](../qa/README.md)

## 1. 已实现的能力

| 领域 | 实现 |
| --- | --- |
| 账号 | 邀请码注册、登录、JWT access token、刷新令牌轮换与重放检测、登出、改密、学生/管理员角色、资源归属检查 |
| 本机学习 | 上传 PDF、分批分析、手动摘录、扫描页识别、本地或 AI 配图与出题、作答和自评 |
| 问题排查 | 请求编号、应用耗时、受限的错误码与本机故障位置。JSON 导出由浏览器完成 |
| 教材 | 教材/章节/片段、页码与定位锚点、PDF 上传与结构检查、页数估计、可选 PDF 文本提取、管理员按结构化文本导入、编辑与发布/撤回、修订快照 |
| 知识卡片 | 定义、公式、量词拆解、符号表、条件逐项核对、证明思路与步骤、引用工具、教材页码、审核状态与版本 |
| 经典案例 | 正例/反例/定理/构造、性质矩阵、被反驳命题、来源、图像类型与许可、展示限制、扩展标记 |
| 知识图谱 | 20 节点/28 条关系、11 种受控关系、来源与条件、按用户的当前/已掌握/未学/前置缺口状态、节点依赖、可追溯路径 |
| 图像 | 8 个模板（含 3D 视角元数据）、场景保存/版本/冲突检测/撤销、观察记录、服务端受限表达式校验、导数/Taylor/Riemann 和/ε–δ 数值分析、对话动作 |
| 练习 | 8 个已审核模板 × 4 个参数变式 = 32 道题；按需变式生成；提示/完整解答分入口并记录查看；常见错误；校验记录 |
| 作答 | 原始作答、提示与解答使用、独立/辅助标记、自我评级、幂等提交、符号等价检查、证明结构分与不确定性保留 |
| 进度 | 仪表盘聚合、练习热力矩阵、活动热力图、复习队列、前置缺口、诊断题与诊断记录、最近学习位置 |
| 笔记 | 增删改查、按知识点筛选、Markdown 导出、收藏 |
| 纠错 | 学生上报、管理员查看/处理、审核记录 |
| 任务 | 任务表、尝试次数、超时、幂等键、取消/重试、单机 Worker、教材解析与 AI 反馈任务 |
| 用量 | 模型调用次数、输入/输出 token、耗时、失败、按用途统计；每日调用限额 |
| 管理 | 邀请码、账号、教材、知识点、证明、命题、经典案例、题目、图谱、发布/撤回、修订历史、审计日志 |
| 文档 | `/api/openapi.json`、`/api/docs`、`docs/verification.md` |

未配置模型时，本机分析、函数配图、按原文生成要点图、函数求值和原文填空都可用。浏览器保留草稿，后端保存本机教材和已提交的作答。

## 2. 技术栈与离线说明

| 层 | 实现 |
| --- | --- |
| Web | Flask 3.0 + Werkzeug |
| 校验 | Pydantic 2（请求体/查询参数），统一 422 错误结构 |
| 数据 | SQLAlchemy 2.0；默认 SQLite，`AXIOM_DB_URL` 可切换 PostgreSQL |
| 迁移 | 自带 `migrations/` 前进式迁移器 + `schema_migrations` 台账（Alembic 的等价操作界面，见 §10） |
| 认证 | PyJWT（HS256）+ Werkzeug scrypt 密码哈希 + 哈希存储的刷新令牌/邀请码 |
| 数学 | SymPy 1.13 + NumPy；白名单解析器，不执行用户或模型代码 |
| 模型 | 任意 OpenAI 兼容 Chat Completions；另有明确标记的 `mock` 离线 Provider |
| 任务 | SQLite 任务表 + 单进程线程 Worker；接口与 Celery 任务处理函数同形 |
| PDF | 使用固定版本的纯 Python 依赖 `pypdf` 逐页读取文字、页数和目录。文字过少的页面标记为需要 OCR，可在书桌内对照原页阅读。 |
| 测试 | pytest 7 |

## 3. 快速启动

### 完整本机工作台

推荐 Python 3.12 和 Node.js 24。在仓库根目录按[源码启动说明](../readme.md#从当前源码启动)运行 `.\启动工作台.cmd --rebuild`。脚本构建同源前端并启动 `backend/portable_server.py`，默认使用 `http://127.0.0.1:5186/`。本机模式可使用默认空间或注册本机账号。复现导出日志、教材分析和切题问题时请用这个入口。

### 独立开发服务器

从仓库根目录进入后端。在初始化前根据 `.env.example` 配置本地开发环境。服务器使用独立的管理员凭据、密钥和邀请码。

```powershell
cd backend
python -m pip install -r requirements-dev.txt
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
# 编辑 .env 后再执行初始化
python -m app.cli init
python -m app.cli seed --demo
python run.py
```

默认开发服务提供[健康检查](http://127.0.0.1:8000/api/health)。启用文档后可访问 [API 说明](http://127.0.0.1:8000/api/docs) 和 [OpenAPI JSON](http://127.0.0.1:8000/api/openapi.json)。

### 常用命令

```powershell
python -m app.cli init                # 建库/迁移
python -m app.cli seed                # 只写内容与管理员，不写演示学习记录
python -m app.cli seed --demo         # 另建演示学生、8 条示例作答、示例场景/笔记
python -m app.cli stats               # 内容与使用统计
python -m app.cli invite --role student --days 7
python -m app.cli reset --yes --demo  # 演示环境重置
python -m pytest -q                   # 后端测试
```

## 4. 配置

所有配置来自 `.env` 或环境变量，示例见 `.env.example`。关键项：

| 变量 | 说明 |
| --- | --- |
| `AXIOM_ENV` | `development` / `production`；production 会强制检查密钥与管理员密码 |
| `AXIOM_SECRET_KEY` | JWT 与邀请码 HMAC 密钥；生产必须随机且保密 |
| `AXIOM_DB_URL` | 默认 `sqlite:///.../backend/var/axiom.db`；可换 PostgreSQL |
| `AXIOM_CORS_ORIGINS` | 允许的前端来源，逗号分隔 |
| `AI_BASE_URL` / `AI_MODEL` / `AI_API_KEY` | 模型服务使用 HTTPS，本机模型允许 localhost HTTP。设置 `AXIOM_AI_PROVIDER=deepseek` 后默认使用 `https://api.deepseek.com` 和 `deepseek-flash` |
| `AXIOM_AI_PROVIDER` | `none` / `openai` / `deepseek` / `mock`；mock 明确标记为模拟 |
| `AI_JSON_MODE` | 为需要结构化结果的调用启用 JSON 输出 |
| `AXIOM_AI_DAILY_CALL_LIMIT` | 每用户每日模型调用上限 |
| `AXIOM_WORKER_ENABLED` | 是否启动单机任务线程 |
| `AXIOM_WORKER_SYNC` | `true` 时同步执行任务（测试/单步演示） |
| `AXIOM_MAX_UPLOAD_MB` | PDF 大小上限，默认 50 MB |
| `AXIOM_TIMEZONE` | “今天”、连续打卡与活动热力图的时区，默认 `Asia/Shanghai` |

服务器配置的模型密钥由后端读取。本机用户也可从顶栏 AI 徽章配置个人连接。排错时请用[诊断日志](../docs/troubleshooting.md)，不要上传 `.env`、密钥文件或数据库。

DeepSeek 配置示例：

```dotenv
AXIOM_AI_PROVIDER=deepseek
AI_BASE_URL=https://api.deepseek.com
AI_MODEL=deepseek-flash
AI_API_KEY=sk-你的密钥
AI_JSON_MODE=true
AXIOM_LEGACY_AI=true
```

`AI_MODEL` 可改为 `deepseek-v4-pro`。已有 DeepSeek 配置中的 `deepseek-chat` 与 `deepseek-reasoner` 会分别映射到 `deepseek-flash` 与 `deepseek-v4-pro`。伴学、改图和连接测试会显式关闭思考。配置后可用 `POST /api/v1/ai/test` 做一次最小真实调用，或在前端图像工作区点“测试连接”。

## 5. 目录结构

```text
backend/
  app/
    __init__.py          create_app、CORS、请求 ID、限流、错误处理
    config.py            环境配置与生产校验
    db.py                engine / request session / worker session
    errors.py            ApiError 与统一 JSON 错误
    auth.py              JWT、邀请码、刷新轮换、权限装饰器
    serializers.py       领域对象 → API 结构
    openapi.py           从 Flask URL map + Pydantic 生成 OpenAPI 3.1
    cli.py               init / seed / invite / stats / reset
    models/              37 张表（用户、内容、图谱、图像、练习、任务）
    schemas/             请求校验模型
    api/                 auth、catalog、graph、visual、exercises、progress、
                         notes、reports、ai、admin、health
    modules/             内容、图谱、练习、进度、图像、对话、AI 业务服务
    adapters/            math（SymPy 白名单）、llm、files、pdf
    workers/queue.py     任务表、Worker、处理器、用量统计
    seed/                8 单元内容、图、模板、32 道练习、诊断题
  migrations/            迁移器与版本（0001 baseline、0002 索引）
  tests/                 pytest 测试，含学习流程与请求诊断
  docs/verification.md   验证记录与限制
  portable_server.py     本机工作台入口
  run.py                 开发服务入口
```

## 6. 接口概览

本机书架的上传、分析、配图、出题和批改见[接口表](docs/architecture.md#本机教材操作)。服务器账号接口使用 `Authorization: Bearer <access_token>`。JSON 错误响应包含可关联请求的 `request_id`，`details` 按需返回。

```json
{
  "error": {"code": "unprocessable", "message": "请求参数校验失败", "details": []},
  "request_id": "..."
}
```

### 与 8 张原型图的对应

| 原型 | 主要接口 |
| --- | --- |
| 教材定义与条件 | `GET /api/v1/catalog`、`GET /api/v1/concepts/{id}`、`GET /api/v1/sections/{id}`、`GET /api/v1/tools` |
| 正反例实验室 | `GET /api/v1/concepts/{id}`（classics/propositions）、`GET /api/v1/classics/{id}`、`POST /api/v1/ai/counterexamples` |
| 学习工作台 | `GET /api/v1/dashboard`、`GET /api/v1/progress/summary`、`GET /api/v1/progress/review-queue` |
| 图像探索（2D/3D） | `GET /api/v1/visualizations/templates`、`POST /api/v1/visualizations/validate`、`GET /api/v1/visualizations/analyze`、场景与观察接口 |
| 三维曲面实验室 | `POST /api/v1/ai/surface`（鉴权、场景/表达式校验）、`POST /api/v1/ai/test` |
| 练习可视化 | `GET /api/v1/progress/practice-map`、`GET /api/v1/progress/heatmap` |
| 数学总地图 | `GET /api/v1/graph`、`GET /api/v1/graph/gaps`、`GET /api/v1/graph/nodes/{id}`、`GET /api/v1/graph/path` |
| 证明思路 | `GET /api/v1/proofs/{id}`、`POST /api/v1/visualizations/conversations/{id}/actions`（`open_proof_step`） |
| 练习/完整解答/复盘 | `GET /api/v1/exercises`、`GET /api/v1/exercises/{id}/hint`、`/solution`、`POST /api/v1/attempts`、`PATCH /api/v1/attempts/{id}` |

### 关键请求示例

```powershell
# 登录
curl -X POST http://127.0.0.1:8000/api/v1/auth/login `
  -H "Content-Type: application/json" `
  -d '{\"email\":\"demo@axiom.local\",\"password\":\"<首次初始化的演示密码>\"}'

# 保存图像场景
curl -X POST http://127.0.0.1:8000/api/v1/visualizations/scenes `
  -H "Authorization: Bearer <token>" -H "Content-Type: application/json" `
  -d '{\"title\":\"ε–δ\",\"template_slug\":\"eps-delta-square\"}'
```

保存场景时可以只给 `template_slug`，服务端会使用该模板的默认场景；给了 `scene` 时以用户提交的配置为准并重新校验。服务端不会替用户悄悄改数学配置。

```powershell
# 提交作答（幂等）
curl -X POST http://127.0.0.1:8000/api/v1/attempts `
  -H "Authorization: Bearer <token>" -H "Idempotency-Key: uniform-answer-1" `
  -H "Content-Type: application/json" `
  -d '{\"exercise_id\":\"uniform-2\",\"answer_text\":\"任给 ε>0，取 δ=ε/4……\"}'
```

## 7. 数据模型

37 张表，按领域分组：

- **账号**：`users`、`invites`、`refresh_tokens`、`auth_events`
- **教材与内容**：`textbooks`、`chapters`、`sections`、`concepts`、`proofs`、`propositions`、`classics`、`tools`、`assets`、`content_revisions`
- **图谱**：`graph_nodes`、`graph_edges`
- **图像**：`visual_templates`、`visual_scenes`、`scene_versions`、`observations`、`conversations`、`conversation_messages`
- **学习**：`exercise_templates`、`exercises`、`attempts`、`attempt_events`、`notes`、`bookmarks`、`study_events`、`course_progress`、`diagnostic_questions`、`diagnostic_runs`
- **运维**：`jobs`、`model_calls`、`reports`、`idempotency_records`、`audit_logs`

内容、个人记录和任务分别保存；所有个人资源带 `user_id` 并在服务层检查归属。内容版本通过 `content_revisions` 保存快照，发布/撤回不会静默覆盖旧快照。

## 8. 数学与 AI 边界

- 用户函数先经过长度、标识符、禁用语法、自由符号与运算数量检查，再交给 SymPy 白名单解析；不执行 JavaScript/Python 字符串。
- 所有采样分析都返回 `proof: false`，并在响应中说明“数值检查不构成证明”。Darboux 上下和不以采样极值冒充。
- 函数求值题检查最终结果，原文填空只核对规范化文字。证明题结构分和 AI 讲评仍需人工核对。
- AI 图像修改返回严格 JSON，经 Pydantic + 场景校验后才可保存；保存失败会返回 409/422，不会覆盖当前场景。
- 离线 `mock` Provider 只返回规则化结果，`/api/v1/ai/status` 和 ModelCall 记录会标明 `mock`；不能当作真实模型质量验证。
- 本机生成的练习保存在个人题库中，正式课程的内容发布仍走独立的审核流程。

## 9. 安全与运维

- 密码 scrypt 哈希；刷新令牌和邀请码只存 SHA-256/HMAC 摘要；登录失败与刷新重放写 `auth_events`。
- JWT 30 分钟、刷新令牌 14 天；刷新轮换，检测到重放会撤销整个令牌族。
- CORS 白名单；旧版 `/api/ai/*` 额外检查 Origin，仅用于本地前端兼容。
- 请求 ID、结构化错误、限流（登录、注册、AI、旧接口、全局限流）、上传大小/类型/魔数检查。
- 生产启动强制要求非默认 `AXIOM_SECRET_KEY` 与管理员密码；管理员关键操作写 `audit_logs`。
- SQLite 已开启外键、WAL、`synchronous=NORMAL`；备份数据库与上传目录，并验证恢复。

## 10. 与完整产品目标的差距

| 目标 | 当前状态 |
| --- | --- |
| FastAPI / Celery / RabbitMQ / Alembic / PostgreSQL | 未验证；用 Flask / 单机线程 / 自带迁移器 / SQLite 替代；接口和表结构可迁移 |
| 任意 PDF 自动解析公式 | 本地模式提取文字并识别明确的一元函数，可手动摘录或用支持看图的模型识别扫描页。复杂公式需对照原文确认 |
| 真实模型联调 | DeepSeek 已用真实 key 实测：`/api/v1/ai/test` 与 `/api/ai/plot` 通过，模型回落显示 `deepseek-flash`。其他 OpenAI-compatible 供应商仍需各自验证。 |
| AI 生成新题与反例 | 个人教材可生成配套练习，本机题库与正式发布内容分开管理 |
| 完整教材与数学审核 | 只有 8 个示例单元；正式内容需替换、核对与审核 |
| 学习效果、跨设备、PWA、移动端 | 未实现 |
| 多进程任务队列与高并发 | 单进程限制，Worker 不支持水平扩展；生产需 Celery/Redis/RabbitMQ |
| 形式化验证 | 未实现，也不声称模型自检等于人工或形式化审核 |

## 11. 验证

从仓库根目录运行下列测试。依赖见 `requirements-dev.txt`。

```powershell
cd backend
python -m pytest -q tests/test_guided_study.py tests/test_request_diagnostics.py
python -m pytest -q
```

[后端验证记录](docs/verification.md)按时间保留历史结果。[验收计划](../qa/README.md)提供模拟断网、响应丢失和日志导出的浏览器测试。

## 12. 与前端的关系

- [前端数据层](../frontend/docs/architecture.md)根据账号模式选择本机目录或服务器数据。
- 本机提交走 `POST /api/v1/local/attempts`，服务器账号提交走 `POST /api/v1/attempts`。草稿和选题由前端按题号、知识点分别保存。
- [错误与日志](docs/architecture.md#请求诊断)通过响应头关联一次请求。排查本机问题时可以用报告中的 `requestId` 查找对应错误，浏览器不会下载服务端日志。

## 13. 在线预览（单端口 + 临时隧道）

`online_server.py` 用于临时公网预览：它让 Flask API 与构建后的 SPA 共用同一个端口，所以隧道只需要转发一个地址，不需要额外 CORS 或反代配置。

先构建 **同源 API** 版本（不能使用默认的 `http://127.0.0.1:8000`）：

```powershell
cd frontend
npm run build:online
```

准备独立的在线数据库和强密钥（不要复用本地演示库）：

```powershell
cd backend
# .env.online 至少包含：
# AXIOM_ENV=production
# AXIOM_SECRET_KEY=<至少 32 字符随机值>
# AXIOM_ADMIN_PASSWORD=<至少 12 字符随机值>
# AXIOM_DEMO_INVITE_CODE=<随机邀请码>
# AXIOM_DB_URL=sqlite:///.../var-online/online.db
# AXIOM_DATA_DIR=.../var-online
# AXIOM_DOCS_ENABLED=false
# AXIOM_LEGACY_AI=false
python -m app.cli init
python -m app.cli seed --demo
python online_server.py
```

另开一个终端建立临时 HTTPS 隧道（需要联网）：

```powershell
cloudflared tunnel --url http://127.0.0.1:8080
```

输出中的 `https://...trycloudflare.com` 就是预览地址。管理员密码和邀请码使用 `.env.online` 中的随机值，不对外公开。

注意：

- Quick Tunnel 没有可用性保证，地址会变化；电脑或隧道进程关闭即失效。永久上线需要域名、具名隧道或正式托管，不属于本次演示。
- 公开地址上的作答/笔记会写进**在线专用数据库**；不要把真实用户数据或真实密钥放进去。
- `online_server.py` 不替代生产部署；生产仍需 HTTPS、反向代理、进程管理和数据库备份。
- `.env.online`、`var-online/` 已被 gitignore；不要把 `.env.online` 发给他人。
