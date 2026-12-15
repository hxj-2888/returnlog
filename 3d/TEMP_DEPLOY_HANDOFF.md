# 3D 版部署交接（临时 · TEMP）

> ⚠️ **本文是临时文档，不是长期口径。** 长期口径在 `3d/README.md` §3.9。
> 处理完 §2 的待办、站点确认可玩之后**删除本文件**（未跟踪，直接删即可），
> 不要提交进仓库、不要并入 `HANDOFF.md`。

## 1. 现状（2026-11-12 22:45 实测，run `43240020242`）

流水线代码已提交并推送：`8b5446b` → 远端 `returnlog.git` 的 `3d` 副分支。
CI 实跑读数（逐步）：

| 步骤 | 结果 |
|---|---|
| Godot 4.6 安装 / `--import` / `--export-release "Web"` | 通过 |
| Size report | `build/web` 163 MB：`index.pck` 132,031,372 B、`index.wasm` 37,686,550 B，其余 7 个文件 < 320 KB |
| Split（`3d/tools/stage-web-deploy.cjs`） | 通过：两个超限文件搬进 `build/r2-stage`，Pages 侧只剩 7 个静态文件（最大 0.3 MiB），残留守卫 0 项，`_worker.js` + `build/r2-manifest.json` 正常生成 |
| Install wrangler / setup-node | 通过 |
| **Check R2 access and ensure bucket** | **失败**：Cloudflare 返回 `{"code":10000,"message":"Authentication error"}` |
| 之后 5 步 | 全部 skipped |

**云端零副作用**：权限探测放在最前面，所以 R2 桶、Pages 项目 `returnlog-3d` 都没建，
`returnlog-3d.pages.dev` 目前不存在，2.5D 主站未受影响。

唯一卡点（2026-11-13 修正为**两道独立**的门，此前只写了一件，是错的）：

| 门 | 症状 | 状态 |
|---|---|---|
| ① 账号未订阅 R2 | `10042 Please enable R2 through the Cloudflare Dashboard` | **已办**（2026-11-13 01:47 实测列桶已回 `success:true`） |
| ② CI 缺 R2 凭据 | `10000 Authentication error` | **已办**：改走专用 secret `CF_API_TOKEN_3D`（R2-only），共用 `CF_API_TOKEN` 未动 |

**2026-11-13 02:11 run `43350139793` 全绿**：`https://returnlog-3d.pages.dev` 已上线，
四个资源 + 首页五个 HEAD 全 200；`/index.pck` 132,031,340 B、`/index.wasm` 37,686,550 B
经 `_worker.js` 从 R2 回源，带 `immutable` 与 ETag。**只剩真人试玩未验**（本机内置浏览器
视口 0×0，首屏 169 MB 下载会被挂起，CI 的 HEAD 200 也不等于能玩）。

这一轮顺带修掉的四个真 bug（都已提交）：
1. `df7c652` 探测步按错误码分诊（10042=订阅 / 10000=凭据）；
2. `dc71338` 列桶响应是 `{"result":{"buckets":[…]}}`，旧写法第二次部署必红；
3. `f4502a1` R2 绑定写错成 `r2_bindings` 数组 —— 真名是 `r2_buckets` 映射
   (`{"ASSETS_R2":{"name":"<桶>"}}`)，旧写法 PATCH 假绿但不落库;
4. `08e62ee` 冒烟对 `/index.html` 的 308 未跟随。
（另有 `7b5b087` 修 `wrangler pages project create` 的读后写 404 竞态，`c702813` 换专用 Token。）

## 2. 下一步：给 CI Token 补 R2 权限（只需一次，**只能后台**）

**已证伪，别再走**：Qoder 的 Cloudflare 连接器（OAuth）改不了 API Token ——
`GET /user/tokens` 回 `9109` 且明说「No OAuth scope covers this endpoint.
Connect with an API token that has API Tokens Write instead」。本机 wrangler OAuth 同样无 r2 作用域。
连接器唯一有用的地方是**只读验证账号状态**（`GET /accounts/{id}/r2/buckets`、`/pages/projects`）。

1. 用户在后台办 ②（Token 值不变，GitHub secret 不用动）。
   备选：新建 3D 专用 Token（Pages:Edit + R2:Edit）→ `gh secret set CF_API_TOKEN_3D --body-file <文件>`
   → 换掉 `deploy-3d.yml` 的 secret 引用。这样共用 Token 的权限面不再放大到三个项目；
   ⚠ Token 值**不要经过对话**，由用户自己落成文件再 set。
2. 回来 `gh workflow run deploy-3d -R hxj-2888/returnlog -r 3d`（或直接 push 触发），
   依次盯：`Check R2 access` → `Create R2 bucket` → `Upload oversized files to R2`（169 MB，
   wrangler 单次 PUT 上限 315 MB，够）→ `Ensure Pages project with R2 binding` →
   `Deploy to Cloudflare Pages` → `Smoke test`。全绿后**用浏览器真开一次** `https://returnlog-3d.pages.dev`
   （169 MB 首屏 + WebGL 启动只能真人验，CI 的 HEAD 200 不等于能玩）。
3. 顺带排除过的一个坑：`export_presets.cfg` 里 `variant/thread_support=false` ⇒
   单线程构建不需要 SharedArrayBuffer，**无需** COOP/COEP 跨源隔离头，别白加 `_headers`。
4. 能玩了：作品集 `projects.json` 的 3D 版本卡 `status: local → live` 并补 `liveUrl`；然后删掉本文件。

## 3. 已落地（不要重复造）

- `3d/tools/stage-web-deploy.cjs`（`npm run 3d:web:stage`）：>24 MiB 产物按内容 sha256 前 16 位
  搬进 `build/r2-stage/gen/<hash>/<名>`，写 manifest，生成 Pages 侧 `_worker.js`（同源 URL 从 R2 流式回源，
  带 `writeHttpMetadata` + etag + content-length + immutable）。本机已用 132 MB / 37.7 MB 假件演练过。
- `3d/tools/ensure-pages-project.cjs`（`npm run 3d:pages:bind`）：GET → 合并 → PATCH Pages 项目的
  `deployment_configs.{production,preview}.r2_buckets`（**映射**：`{"ASSETS_R2":{"name":"<桶>"}}`，
  取自 OpenAPI；曾写成 `r2_bindings: [{binding,bucket_name}]`，API 假绿但不落库），写完复核，没绑上直接失败。
  字段白名单取自现网 `returnlog` 项目 GET 的真实读数（`fail_open` / `always_use_latest_compatibility_date`
  / `build_image_major_version` / `usage_model` …），不会静默抹掉既有设置。
- `.github/workflows/deploy-3d.yml`：单 job；`--branch ${{ github.ref_name }}`（推 `3d` 落生产域名，
  别的分支落预览域名，不会顶掉线上）；逐资源 HEAD 冒烟（`/ /index.html /index.js /index.wasm /index.pck`）。
- `.gitignore`：忽略 `build/`、`3d/preview/build/`、`.wrangler/`。
- 本地实跑：`npm run check` **8 通过 / 0 失败**、`baseline:check` 407 文件未动、`guard` PASS、
  `docs:check` PASS、`agent:contract` PASS。

## 4. 别踩的坑（已实测，别重走）

- 本机 wrangler 的 OAuth Token **拿不到 R2**：`wrangler login --scopes-list` 14 项里不含 r2。
  别把这条当成「CI 也这样」—— CI 用的是 API Token，报的是 `10000`，成因见 §1 的两道门。
- 同理，Qoder 的 Cloudflare 连接器（OAuth）11-12 那次实测 403，**真实错误码是 `10042`（账号未订阅 R2），
  不是缺 scope**；订阅之后同一调用就通了。判 R2 状态可以用它只读探测，但它管不了 API Token（见 §2）。
- 本机 Godot **没装 Web 导出模板**（`%APPDATA%/Godot/export_templates` 空），本地导不出来，导出只在 CI 验。
- Pages 单文件 25 MiB 是**发布包里文件本身**的上限，gzip/br 绕不过；`index.wasm` 37.7 MB 本身就超，
  所以「只压贴图」救不了这条流水线，大文件必须有 Pages 之外的家。
- 别在 3D 的 workflow 里让 `3d` 分支触发 2.5D 的 `deploy.yml`：3d 分支里的 `index.html/js/assets`
  是较旧的只读镜像，会覆盖线上主站。

## 5. 已知待办（上线之后）

- **2.5D 主线仍是旧的**（与本流水线无关，但同一仓库，别混淆）：`main` 最近一次 `deploy`
  run `43224916207`（11-12 13:11）失败，线上停在 `b0472bc`；要让主站更新得先修
  `npm run ci:gate`（Behavior gate）。3D 这边不碰它。
- **R2 只增不清**：每次改图留一份约 169 MB 的旧 `gen/<hash>/` 对象，免费额度 10 GiB ≈ 58 次部署。
  自动清理未接（内容寻址所以互不影响，手动删旧前缀是安全的）。
- **首屏 169 MB**：pck 里的贴图/模型压缩是美术侧的活，压下来直接改善打开速度，不动部署结构。
- `_worker.js` 目前只处理 GET/HEAD 全量回源，不支持 Range；若以后开 Godot 的渐进式 pck 拉取要回来补。
