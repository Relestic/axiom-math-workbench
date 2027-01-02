# 前端架构与迭代指南

## 从启动到工作台

[`main.tsx`](../src/main.tsx) 在挂载 React 前安装异常与网络监听。[`Root.tsx`](../src/Root.tsx) 处理启动、账号和数据加载失败。[`DataProvider.tsx`](../src/app/DataProvider.tsx) 按会话组合教学、练习、进度和记录模块。

- **本机工作台**使用 `useLocalCatalog` 请求 `/api/v1/local/bootstrap-extras`，把教材、生成题和本机作答映射给页面。短暂的目录刷新失败不会主动清空已有内容。
- **服务器账号**从后端加载目录、作答和个人记录，经 `domain/dto.ts` 和 `domain/mappers.ts` 映射。提交后同步相关统计。
- **静态示例**可在缺少本机工作台服务时使用。代码中的 `source === "offline"` 也包括本机模式，判断能否操作本机书架时还要看目录可用状态。

## 目录职责

| 路径 | 职责 | 修改时注意 |
| --- | --- | --- |
| `src/domain/types.ts` | 页面使用的视图模型 | 页面字段的单一类型来源 |
| `src/domain/dto.ts` | 后端响应结构 | 改后端契约时先改这里 |
| `src/domain/mappers.ts` | DTO → 视图模型 | 纯函数，最容易单测和复用 |
| `src/data/offline/` | 离线/演示回退数据 | 只由 DataProvider 读取 |
| `src/app/DataProvider.tsx`、`src/app/useLocalCatalog.ts` | 组合各领域数据、提交、刷新 | 区分目录加载和业务写入 |
| `src/lib/session.tsx` | 登录、注册、令牌、用户资料 | 不承载学习数据 |
| `src/lib/api.ts` | HTTP、Bearer、刷新令牌 | 页面不直接拼 URL |
| `src/pages/learning/` | 教材、正反例、证明、练习、复盘 | 布局改动只动对应文件 |
| `src/pages/maps/` | 星图、热力矩阵 | 同上 |
| `src/modules/visualization/` | 二维/三维可视化、场景校验、AI 请求 | 人工控件与 AI 修改共用 Scene 入口 |
| [`modules/guidance/`](../src/modules/guidance/) | 教材进度、跨页跳转与焦点 | 从实际内容推导完成状态 |
| [`modules/teaching/`](../src/modules/teaching/README.md) | 书架、PDF 阅读、卡片精配 | 已保存的批次只重试刷新 |
| [`modules/practice/`](../src/modules/practice/README.md) | 当前题、可返回的题、草稿、批改 | 知识点与练习题分别作为选择和草稿的键 |
| [`modules/diagnostics/`](../src/modules/diagnostics/) | 操作、异常和 HTTP 元数据 | 只接受已登记的字段和名称 |

## 新增一个页面的流程

1. 在 `navigation.ts` 注册路由和导航文案。
2. 在 `src/pages/` 新建页面组件，使用 `useAppData()`。
3. 把新请求放在所属模块的数据访问层，复用 `lib/api.ts`。跨页面共享的数据由 Provider 组合。
4. 不要在页面里直接 `fetch`，也不要再次引入离线数组做“服务端覆盖”。

## 改一个后端字段的流程

1. 更新 `domain/dto.ts` 的字段名。
2. 更新 `domain/mappers.ts` 的映射。
3. 类型检查会指出所有受影响的页面。
4. 如果字段影响工作台/图谱，补 `mapDashboard`、`mapGraph`、`mapPractice`。

## 一次操作失败时

1. [`studyPath.ts`](../src/modules/guidance/studyPath.ts) 根据选中的教材、卡片、板书、习题和草稿计算可进入的步骤。卡片存在就能创建习题，图像和习题各自有完成状态。当前答案仍待核对时，进度不会误报整轮完成。
2. [`useOperation`](../src/lib/useOperation.ts) 管理进行中、失败和取消。取消或离开后，过期请求不能通过当前操作的结果回调。多批分析在批次边界停止，已经完成的服务端写入仍可能保留。
3. [`Recovery`](../src/components/Recovery.tsx) 提供重试、可选的替代操作及日志导出。能从已保存结果恢复时，只刷新目录。重新执行原写入时，按[本机接口约定](../../backend/docs/architecture.md#本机教材操作)复用标识。
4. 渲染失败由 [`WorkspaceBoundary`](../src/components/WorkspaceBoundary.tsx) 隔离。某一画板或书桌模块出错时，仍可使用其他可用入口。

## 增加诊断记录

- 在 [`journal.ts`](../src/modules/diagnostics/journal.ts) 的 `actionLabels` 中登记固定代码和中文名。普通异步操作可用 `useOperation("visual.create")` 这类带动作的调用。手动记录时，短事件用 `journal.record`，有耗时的操作使用 `journal.begin` 返回的结束函数，区分成功、失败和主动取消。
- [`network.ts`](../src/modules/diagnostics/network.ts) 通过 `observeRequest` 复用原处理器读取响应。新增路径在 [`endpoints.ts`](../src/modules/diagnostics/endpoints.ts) 登记固定模板，业务编号用 `:id`。未登记的路径记为 `other`。不复制响应流，不收集原始 URL、消息、请求头或业务正文。
- 新事件与恢复事件共用字段校验。保留最近 200 条，按开始顺序排列。刷新时未完成的记录标为 `interrupted`。清空、超出容量或已结束的记录不会被迟到的回调重新加入。
- [`runtime.ts`](../src/modules/diagnostics/runtime.ts) 生成版本化报告，[`Diagnostics.tsx`](../src/modules/diagnostics/Diagnostics.tsx) 负责预览、筛选、复制、下载和清空。筛选只影响预览。报告字段和缺省情况见[日志解读](../../docs/troubleshooting.md#读懂一份日志)。

## 浏览器存储

| 存储 | 键 | 用途 |
| --- | --- | --- |
| `localStorage` | `axiom-last-page` | 最近一次页面 |
| `localStorage` | `axiom-exercise-variant-<知识点>` 及同名 `.alternate` | 当前题与跨题型返回目标 |
| `localStorage` | `axiom-draft-<题号>`、`axiom-assistance-<题号>` | 作答草稿、提示与解答使用情况 |
| `sessionStorage` | `axiom:diagnostics:v1` | 仅当前标签页的诊断事件 |

浏览器拒绝写入时，选题、草稿和诊断日志可在当前页面使用内存。下次加载不保证保留，界面应提示用户及时备份。

## 验证

在仓库根目录按[自动回归说明](../../qa/README.md)准备依赖。改动诊断逻辑时运行 C01 至 C03，改动切题、异步生成或提交逻辑时运行 C04 至 C06。前端全量检查在 `frontend/` 下执行 `npm.cmd test` 和 `npm.cmd run build`。
