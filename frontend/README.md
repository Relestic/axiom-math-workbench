# Axiom 工作台前端

React、TypeScript 与 Vite 实现学习主页、学习书桌、知识星图和书架。用户操作见[从教材开始练习](../readme.md#从教材开始练习)、[找回生成题](../readme.md#找回生成题和草稿)和[问题排查](../docs/troubleshooting.md)。

## 启动本机工作台

需要验证上传教材、本地出题、批改、个人 AI 接入或学习存档时，请使用本机服务。推荐 Windows x64、Python 3.12 和 Node.js 24。从仓库根目录执行以下命令。

```powershell
python -m pip install -r backend/requirements.txt
cd frontend
npm.cmd ci
cd ..
.\启动工作台.cmd --rebuild
```

默认地址为 <http://127.0.0.1:5186/>。构建脚本生成 `dist-portable`，设置同源 API，并加载本机账号与公式助手。根目录的启动脚本会复用已有构建，改动前端后请带 `--rebuild`。可选择本机默认空间，也可注册独立本机账号。

若只需要手动构建和启动，可在根目录分别运行 `node frontend/scripts/build-portable.mjs` 和 `python backend/portable_server.py`。完整便携包用 `npm.cmd run package:windows` 在 `frontend/` 中生成，使用方式见[随包说明](docs/portable-full-readme.txt)。

本机账号、公式助手和小刻的动作接口在 [public/enhance](public/enhance/)。角色素材已随包提供，无需额外安装桌宠软件。使用素材前请阅读[作者声明](public/companion/kay/NOTICE.md)。

## Vite 开发与服务器联调

已安装依赖后，在 `frontend/` 运行 `npm.cmd run dev`。开发服务使用 <http://127.0.0.1:5174/>，`npm.cmd run preview` 预览普通 `dist/` 构建时使用 5175。API 默认连接 `http://127.0.0.1:8000`，可在 `frontend/.env` 配置 `VITE_API_BASE`。服务器的初始化和登录方式见[后端说明](../backend/README.md)。

本地书架需要启用本机模式的 Flask 服务。普通静态预览无法单独提供 PDF 解析、题库持久化或本地批改。开发服务与本机工作台使用不同端口，浏览器各自保存草稿和界面偏好。

## 本机学习流程

| 入口 | 行为 |
| --- | --- |
| 学习主页、教材书架、学习书桌 | 从当前教材、学习卡片、图像、题目和作答推导进度。作答已提交但待核对时，提供自评入口。 |
| 教材书架 | 批量上传 PDF，只重试失败文件。按选页本地分析、手动摘录或 AI 分批提取。 |
| 学习书桌 | 本地配图生成曲线或要点图。本地出题生成函数求值或原文填空。可按需改用 AI。 |
| 练习与复盘 | 生成题和参数题分组。返回上次生成题时保留对应草稿。修改作答后，只在草稿与最近提交一致时显示原反馈。 |
| 使用帮助、个人设置及错误提示 | 导出当前标签页的诊断日志。预览筛选不影响实际导出范围。 |

本机个人 AI 连接由顶栏 AI 徽章管理。模型使用范围、改图失败和撤销见[AI 改图说明](docs/ai-functions.md)。

## 服务器账号模式

- 登录页调用 `POST /api/v1/auth/login`，会话保存在 `axiom-api-session`；刷新令牌由 `lib/api.ts` 自动轮换。
- 登录成功后，[DataProvider](src/app/DataProvider.tsx) 组合目录、练习、图谱、笔记、作答和收藏等数据，经 `domain/mappers.ts` 转成页面视图模型。页面通过 `useAppData()` 读取。
- **学习工作台**：作答数、掌握度、复习数、前置缺口、连续学习天数来自 `GET /api/v1/dashboard`。
- **教材/证明/练习**：定义、步骤、提示与题目来自后端；点击“查看提示/完整解答”会调用后端并记录查看行为。
- **保存作答与批改**：写入 `POST /api/v1/attempts`；计算题从最终表达式做 SymPy 符号检查，证明题按 5 个关键步骤给 0–100 结构分，并返回逐项覆盖/缺失、参考结果与人工复核提示。复盘页的自评通过 `PATCH /api/v1/attempts/{id}` 保存，工作台/图谱/热力矩阵增量刷新。
- **笔记/收藏**：调用 `/api/v1/notes` 与 `/api/v1/bookmarks`。
- **正反例实验室**：命题陈述、条件、缺失条件与反例反驳文案由后端覆盖；图形与性质矩阵仍是前端教学示意。
- **数学总地图/练习热力矩阵**：节点状态、边、练习量与掌握度来自后端；提交作答或自评后自动刷新，不再依赖刷新页面。

详细的数据流、目录职责和新增页面的步骤见[前端架构与迭代指南](docs/architecture.md)。使用服务器账号时，学习数据归属服务器用户。诊断日志按浏览器标签页保留，切换账号前如果需要清除，请使用「清空日志」。

## 验证

在 `frontend/` 运行以下命令。

```powershell
npm.cmd test
npm.cmd run build
```

[测试计划](../qa/README.md)列出手动验收路径、测试文件和分组命令。浏览器测试使用 `dist-portable/`，需要先执行 `node scripts/build-portable.mjs`。

## 可以体验的功能

| 页面 | 已实现交互 |
| --- | --- |
| 登录 | 服务器账号登录、邀请码注册、错误提示、离线降级 |
| 学习工作台 | 卡片与紧凑视图、继续上次页面、服务端作答数、掌握度、复习与缺口 |
| 教材定义与条件 | 8 单元切换、服务端定义/条件/符号、收藏到后端、证明入口、保存笔记 |
| 自由函数工作区 | 自定义表达式、参数识别、比较曲线、定义域与显示范围、ε–δ 采样、割线与切线、Taylor 系数、中点 Riemann 和 |
| 三维拓展 | 单位圆盘上 z=x²+y² 的 SVG 投影、夹层与邻域、视角滑块 |
| 三维曲面实验室 | 任意 f(x,y) 曲面、拖动旋转、滚轮缩放、范围/高度/透明度/配色控制、AI 改曲面与视角 |
| 对话改图 | 后端模型接口，校验返回的表达式和完整场景，支持连续追问、取消、撤销与错误保护 |
| 正反例实验室 | 3 组命题辨析、性质矩阵、反例笔记与经典索引（命题文案来自后端） |
| 证明思路 | 分步阅读、条件说明、完整证明、笔记保存 |
| 练习题库 | 8 主题 × 4 个参数变式、服务端提示/完整解答、草稿、作答提交、符号/结构批改、自查 |
| 完整解答与复盘 | 对照答案、独立/辅助标记、自评写回后端、JSON 导出 |
| 练习可视化 | 服务端掌握度热力矩阵、条形图、时间线、空白格定位、CSV 导出 |
| 数学总地图 | 20 节点、28 条边、服务端节点状态、前置缺口、关系筛选、对应单元跳转 |
| 个人记录 | 笔记搜索、新增、删除、Markdown 导出，本机学习存档导出与恢复 |

使用默认空间的示例讲义时，可以选择「一致连续」，在图像中调整 ε、δ，再阅读证明、作答和复盘。要验证完整的教材学习流程，请用[单页样本](../qa/README.md)。

AI 改图指令示例：`换成 sin(a*x)，让 a 在 0.5 到 5 之间变化`、`保留这条曲线，再加入 exp(-x^2)`、`改成 x<0 时为 -x，否则为 x^2 的分段函数`、`显示 x=1 处的切线`。三维交互可在黑板的「3D 曲面」中体验。

## 能力边界

- 本地分析可识别明确的一元函数赋值式。扫描页可手动摘录或使用支持看图的模型，公式和题干仍需对照原文确认。
- 计算题检查最终结果，填空题核对原文。一般证明的结构反馈和 AI 讲评仍需人工核对。
- 数值切线、有限采样与 Riemann 和不能证明可导、连续或可积。窄小间断和快速振荡可能被漏采样。
- 诊断报告将操作和请求限制在已知字段中。学习存档会包含教材等私有数据，两种导出用途见[问题排查](../docs/troubleshooting.md)。

## 源码入口

| 目录 | 职责 |
| --- | --- |
| [引导](src/modules/guidance/) | 五步进度、书架和书桌跳转 |
| [教学](src/modules/teaching/README.md) | PDF 读取、分析、学习卡片和精配 |
| [练习](src/modules/practice/README.md) | 选题、草稿、提示、作答、批改与自评 |
| [可视化](src/modules/visualization/README.md) | 二维、三维、文字图解与场景校验 |
| [诊断](src/modules/diagnostics/) | 事件记录、请求模板、错误捕获与报告导出 |
| [数据层](src/app/) | 本机目录、账号数据源、跨模块命令与刷新 |

其他模块和数据归属见[模块边界](../MODULES.md)。

## 参考资料

讲义卡片链接到 John K. Hunter 的 UC Davis 分析讲义，供进一步阅读。产品中的短释义与练习为项目独立编写，并未复制整章原文。

- [连续函数，第 7 章](https://www.math.ucdavis.edu/~hunter/intro_analysis_pdf/ch7.pdf)
- [可微函数，第 8 章](https://www.math.ucdavis.edu/~hunter/intro_analysis_pdf/ch8.pdf)
- [Riemann 积分，第 11 章](https://www.math.ucdavis.edu/~hunter/intro_analysis_pdf/ch11.pdf)
- [积分性质与应用，第 12 章](https://www.math.ucdavis.edu/~hunter/intro_analysis_pdf/ch12.pdf)

验证细节见 [验收记录](docs/verification.md)。
