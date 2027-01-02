# 新返航录 · 全项目 E2E 自动化验收总报告

- 运行时间：2027-01-02T07:03:57.031Z
- 运行模式：FAST（标准全项目 E2E）
- 总耗时：79.5s
- 总结论：**FAILED（1 个阶段未通过）**
- 实拍截图目录：`tests/screenshots/ui-audit/`

## 各阶段结果
- [PASS] 阶段 1 · 图内板数据与快照一致性校验（0.1s） — [plate:check] 通过（0 错误）
- [PASS] 阶段 2 · 全主页 UI 路由解耦 + 全 8 模式进局 + 全 26 任务与电闸实拍审计（47.5s） — == 完成：95 通过 / 0 失败（耗时 47.3s）==
- [FAIL] 阶段 3 · 竞技模式真局短跑与对称性对齐 (control + escort)（31.9s） — PASS  escort 无遗留「中转*」硬编码  (0 命中)

## 失败明细
### 竞技模式真局短跑与对称性对齐 (control + escort)
- `[smoke:modes] 致命错误：page.click: Timeout 30000ms exceeded.`