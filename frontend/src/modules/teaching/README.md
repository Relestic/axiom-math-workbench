# 教学内容模块

本机入口是 [教材书架](../../pages/LocalTextbook.tsx)。教学模块管理教材、卡片、出处和阅读，练习模块通过卡片编号引用内容。服务器课程的发布权限与本机个人教材分别处理。

## 从上传到练习

| 入口 | 负责的状态和失败处理 |
| --- | --- |
| [`BookUpload.tsx`](BookUpload.tsx) | 逐个处理文件，失败时保留原文件供当前页面重试，已成功的文件无需重复上传。 |
| [`BookEntry.tsx`](BookEntry.tsx)、[`useBookAnalysis.ts`](useBookAnalysis.ts) | 选页、手动摘录、本地或 AI 分析。当前任务保存下一批起始页，已保存但目录加载失败时只需重试刷新。 |
| [`localTextbooks.ts`](localTextbooks.ts) | 分批请求、扫描页识别、生成与保存配图、创建习题。截图识别只用于 AI 分析。 |
| [`TextbookReader.tsx`](TextbookReader.tsx) | 在浏览器内置 PDF 阅读和 PDF.js 兼容阅读之间切换，定位当前卡片对应的原页。 |
| [`useCardActivity.ts`](useCardActivity.ts)、[`useCardEnrichment.ts`](useCardEnrichment.ts) | 协调同一卡片上的手动生成与自动精配。已有手动绘图时不自动替换。 |
| [`studyPath.ts`](../guidance/studyPath.ts) | 根据当前教材、卡片、图像、习题和反馈推导进度，不额外保存步骤号。 |

本地分析按页摘录，可识别的一元函数用于绘制曲线和生成求值题。其他内容可生成要点图或原文填空。扫描页没有可提取文字时可手动摘录。详见[后端接口与重试约定](../../../../backend/docs/architecture.md#本机教材操作)。

## 验收

使用[样本和测试计划](../../../../qa/README.md)验证 A01 至 A08。批量上传、断线续做、卡片选择、兼容阅读和自动精配的回归用例见 [`test_study_flow.py`](../../../../qa/test_study_flow.py)。

## 约束

- 只通过模块接口读写；跨模块不能直接改另一个模块的状态。
- ID 使用 `frontend/src/modules/contracts.ts` 中的字符串约定。
- 字段变更必须与后端 Pydantic schema 同一次验收。
- 详细边界见 [`../../../../MODULES.md`](../../../../MODULES.md)。
