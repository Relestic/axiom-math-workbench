# 练习与复盘模块

入口为 [练习页](../../pages/learning/Exercises.tsx) 与 [复盘页](../../pages/learning/Review.tsx)。模块负责选题、草稿、提示、解答、提交、反馈和自评。操作示例见[找回生成题](../../../../readme.md#找回生成题和草稿)。

## 切题与草稿

- [`ExerciseNavigation.tsx`](ExerciseNavigation.tsx) 将 `ai-variant` 和 `textbook-exercise` 放入生成题组。当前题是参数题且该知识点有生成题时，显示「返回生成题」。上次的题已不存在时，返回最新可用的生成题。
- [`selection.ts`](selection.ts) 按知识点保存题号或参数值。只在生成题和参数题之间切换时更新 `.alternate`。连换多个参数不会改写生成题的返回目标。切题只选择已有的题，不调用出题接口。
- [`submission.ts`](submission.ts) 按题号保存草稿。没有草稿时可回填最近提交，主动清空的空字符串会保留。写入失败时先保存在本页内存，离开前应另存。

## 创建与提交

[`CardExerciseActions.tsx`](CardExerciseActions.tsx) 调用本机卡片出题。原模式重试沿用请求标识，若已经得到题号，只需重试加载。[`useAnswerSubmission.ts`](hooks/useAnswerSubmission.ts) 在同一次未修改的作答内复用提交标识，编辑后重置。反馈只对应当前题且首尾去空白后答案一致的最近一次提交。

| 模式 | 提交 | 自评 |
| --- | --- | --- |
| 本机 | `POST /api/v1/local/attempts` | `PATCH /api/v1/local/attempts/{id}/self-rating` |
| 服务器账号 | `POST /api/v1/attempts` | `PATCH /api/v1/attempts/{id}` |

本机函数求值检查最终表达式，原文填空忽略空白。自动检查、AI 讲评和自评状态由 `assessment` 统一判断。待核对的作答不直接标记为完成。

## 验收

按[测试计划](../../../../qa/README.md)执行 A03、A04、B05、C04 和 C06。重点检查两道生成题的不同草稿、刷新后返回、不同知识点的选择隔离，以及批改响应丢失后只产生一条作答。

## 约束

- 只通过模块接口读写；跨模块不能直接改另一个模块的状态。
- ID 使用 `frontend/src/modules/contracts.ts` 中的字符串约定。
- 字段变更必须与后端 Pydantic schema 同一次验收。
- 详细边界见 [`../../../../MODULES.md`](../../../../MODULES.md)。
