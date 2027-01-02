# Axiom 学习流程与日志测试计划

适用于加入[五步学习和切题恢复](https://github.com/Relestic/axiom-math-workbench/pull/6)与[诊断日志](https://github.com/Relestic/axiom-math-workbench/pull/7)后的本机工作台。表格基线为 [`fcf5e21`](https://github.com/Relestic/axiom-math-workbench/commit/fcf5e215a4ef551294f5441835d04d11260c6120)。首次验收只做 A 组，约 14 分钟，无需配置 AI。

| 下载 | 用途 |
| --- | --- |
| [空白测试表](Axiom-test-plan.xlsx?raw=true) | 每轮另存一份。在「手动验收」和「自动回归」的黄色列选择结果。「验收进度」会随结果和未关闭缺陷更新。 |
| [AX-FILE-17.pdf](fixtures/AX-FILE-17.pdf?raw=true) | 一页二次函数讲义，含正文标记 `AX-TEXT-17`。 |
| [AX-BAD-17.pdf](fixtures/AX-BAD-17.pdf?raw=true) | 故意以 PDF 扩展名保存的纯文本，用来触发上传失败。无法预览是预期现象。请下载原始文件，不要另存网页。 |

已经克隆仓库时，直接使用本目录的表格和 `fixtures/` 中的两个文件，无需解压。建议使用单独的测试书架和浏览器配置文件。按[启动说明](../readme.md#快速开始)打开当前版本，保留同一标签页，先保存已有的排错日志。仓库中的 2026-12-30 版 ZIP 不包含本轮功能。

## A 组　核心验收

按顺序操作。用新导入且尚未出题的样本，避免因题目序号变化而得到不同的代入值。

| 编号 | 操作 | 通过标准 |
| --- | --- | --- |
| A01 | 上传 `AX-FILE-17.pdf`，点「本地分析」。 | 书架显示 1 页，生成 1 张学习卡片。 |
| A02 | 「查看学习卡片」后点「本地创建图像」，再点「去创建习题」和「本地出题」。 | 曲线开口向上，顶点为 (0, 1)。首题要求将 `x = 2` 代入 `y = x^2 + 1`。 |
| A03 | 输入 `5`，点一次「提交批改」，出结果后刷新。 | 显示 100 分和「本轮已完成」。刷新后答案和结果仍在。 |
| A04 | 改为 `AX-ANSWER-17`，不提交，稍等后刷新。 | 旧分数和完成提示消失，当前题保留新草稿。 |
| A05 | 回到书架，上传 `AX-BAD-17.pdf`。从错误提示「导出日志」，再点「重试读取」。 | 能下载 JSON。坏文件仍报错，可以重新选文件。正常教材保留。 |
| A06 | 从「使用帮助」打开「问题排查」，展开「查看近期记录」，勾选「只看异常」，再次导出。 | 预览只显示异常。新文件同时包含 `book.upload`、`answer.submit` 和 `recovery.retry`。教材上传先有 201，后有 415。 |
| A07 | 用记事本搜索 `AX-FILE-17`、`AX-TEXT-17`、`AX-ANSWER-17`、`AX-BAD-17`。 | 四个标记都未命中。失败的上传请求包含 `requestId`、耗时及 `unsupported_media_type`，没有正文或凭据。 |
| A08 | 留存文件。点「清空日志」后取消，再清空并确认，立即导出。回到 A04 的题目。 | 取消时记录保留。确认后旧事件消失，空闲时 `events` 为空。教材和草稿保留，后续操作仍会记录。 |

## B 组　兼容与恢复

预计 10 分钟。测试完恢复浏览器的网络、视口和主题设置。

| 编号 | 操作 | 通过标准 |
| --- | --- | --- |
| B01 | 打开页面后，在开发者工具的「网络」面板选择「离线」。不要刷新，从「个人设置」导出。 | 可以下载并打开 JSON。恢复网络后能继续操作。 |
| B02 | 「复制日志」后粘贴到空白记事本。 | 包含 `axiom-diagnostics/v1`、`summary` 和 `events`。剪贴板受限时可手动复制。 |
| B03 | 在原页上传坏文件。按 Ctrl+T，新页手动输入相同地址，只在新页清空日志。 | 原页仍能看到 415，题库与草稿不受影响。 |
| B04 | 设为 390 × 844 的窄屏，切换深色主题，从「个人设置」导出。 | 内容可读，弹窗能上下滚动，不用左右拖动即可操作。 |
| B05 | 找到同时有生成题和参数题的示例知识点。给生成题写草稿甲，切换参数题写乙，刷新，点「返回生成题」，再切回参数题。 | 两道题分别恢复甲、乙，题干与草稿对应。缺少现成生成题时标「受阻」，可另跑 C04，无需购买模型服务。 |

## C 组　自动回归

预计 8 分钟，不含安装、构建和排错。六组共 20 项测试，每组在表中记一个结果。以下命令在同一个 PowerShell 窗口依次执行。使用 Python 3.12、Node.js 24 和已安装的 Chrome。测试用例启动临时本机服务和独立数据库，模型请求使用模拟响应。

从仓库根目录准备环境。若本机没有 Chrome，可用 `--chrome-binary` 给浏览器测试指定可用的 Chromium 系浏览器可执行文件。

```powershell
python -m pip install -r backend/requirements-dev.txt playwright
cd frontend
npm.cmd ci
node scripts/build-portable.mjs
cd ..
```

执行与表格对应的六组测试。

```powershell
# C01 日志上限、清空后的迟到响应、字段过滤与取消，5 项
cd frontend
node --test tests/diagnostics.test.mjs

# C02 请求编号、耗时、错误位置和数据库异常脱敏，4 项
cd ../backend
python -m pytest -q tests/test_request_diagnostics.py

# C03 下载、复制、存储受限、断网与重试，4 项
cd ..
python -m pytest -q qa/test_diagnostics.py

# C04 找回生成题、草稿隔离与窄屏切换，2 项
python -m pytest -q qa/test_study_flow.py -k return_to_generated_exercise

# C05 配图失败、取消与撤销，3 项
python -m pytest -q qa/test_study_flow.py -k "ai_plot_failure or companion_retry or invalid_diagram"

# C06 全流程恢复与批改响应丢失，2 项
python -m pytest -q qa/test_study_flow.py -k "ai_failures_local_fallback or five_steps_recover"
```

改动了上传、分批分析、阅读器、绘图或评分规则时，建议再跑完整的两套浏览器用例和本地学习后端测试。它们覆盖了 C 组的一部分，不要重复计数。

```powershell
# 从仓库根目录运行
python -m pytest -q qa/test_diagnostics.py qa/test_study_flow.py
cd backend
python -m pytest -q tests/test_guided_study.py tests/test_request_diagnostics.py
```

## 通过标准和问题登记

- **核心验收**要求 A01 至 A08 全部通过。**全量验收**要求 A、B、C 全部通过，登记的缺陷均已关闭。自动回归任一子测试失败，该组即标「失败」。缺少环境或数据时标「受阻」，注明原因。
- **失败时**先在原标签页导出日志。给缺陷分配唯一编号，如 `BUG-001`，记录用例号、版本、发生时间、复现步骤、预期与实际结果，附可用的请求编号。参见[日志解读与反馈模板](../docs/troubleshooting.md)。
- **优先处理**草稿丢失、重复批改入库和敏感字段泄露。发现隐私问题时只记录字段及现象，不上传原始文件。修复后重复原用例并检查相邻步骤，更新用例结果和缺陷状态。
