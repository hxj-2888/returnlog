# 随仓 CI 真源快照

> 2026-11-16 起，3D 分支的 CI **不再检出 GitHub 上的 2.5D `main`**。
> 门禁所需的真源由两部分组成，全部随 3D 分支提交：
>
> - 仓库根目录 `js/` + `tools/`：`baseline:sync` 写入的只读基线镜像（逐字节 SHA256 对账）；
> - 本目录：`AGENTS.md` §一、`docs/ASSET_GOVERNANCE.md`、`docs/CORE_RULES.md`、上游 `package.json`。

**维护顺序**：2.5D 真源改动 → 本地 `baseline:sync` → `docs:sync`（会自动刷新本目录）
→ 3D 提交并推送 → CI 用同一批快照跑门禁。这样 3D 的推送与 2.5D 的推送**互不依赖**。

工具读取优先级：`--src` / `--source` > `UPSTREAM_3D_DIR` > 同级 `../新返航录`。
CI 由 `check.yml` 设置 `UPSTREAM_3D_DIR`；本地保持两仓同级即可沿用真实 2.5D 真源。
