# 新返航录 · 全项目 E2E 自动化验收总报告

- 运行时间：2027-01-02T01:55:11.265Z
- 运行模式：FAST（标准全项目 E2E）
- 总耗时：50.8s
- 总结论：**FAILED（1 个阶段未通过）**
- 实拍截图目录：`tests/screenshots/ui-audit/`

## 各阶段结果
- [PASS] 阶段 1 · 图内板数据与快照一致性校验（0.1s） — [plate:check] 通过（0 错误）
- [PASS] 阶段 2 · 全主页 UI 路由解耦 + 全 8 模式进局 + 全 26 任务与电闸实拍审计（43.1s） — == 完成：83 通过 / 0 失败（耗时 42.8s）==
- [FAIL] 阶段 3 · 竞技模式真局短跑与对称性对齐 (control + escort)（7.6s） — [smoke:modes] 失败项：

## 失败明细
### 竞技模式真局短跑与对称性对齐 (control + escort)
- `FAIL  control 优劣活不挤在热点同一侧（与热点中心夹角 ≥45°）  (最小夹角 0.1° · bridge=35° warehouse=16° transit=0° armory=24° med=88° ecosys=74°)`
- `FAIL  control 开局双生点等距对称且 7 人可均匀铺开  (med Δwalk=7.5,ecosys Δwalk=30.7)`
- `[smoke:modes] 汇总：PASS 44 / FAIL 2`