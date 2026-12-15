#!/usr/bin/env node
/* 工作流静态校验（本工程自有工具，零依赖）
 *
 * 起因（2026-11-16）：推送 `d30076c` 时 `check.yml` 把 `${{ runner.temp }}` 用在 job 级 `env`，
 * GitHub 判 workflow 非法 —— run `43825408802` 在 0 秒失败且 `jobs` 为空，邮箱收到失败通知；
 * 而本地 `npm run check` 全绿，因为没有任何一项在看 workflow 文件。
 *
 * 这里只做**确定性**检查，不假装是 YAML 解析器：
 *   1. 缩进不得用制表符（YAML 禁止）；
 *   2. 顶层必须有 `name:` / `on:` / `jobs:`；
 *   3. 每个 job 必须有 `runs-on:`；
 *   4. job 级 `env` 里的 `${{ }}` 只能用 GitHub 允许的上下文
 *      （github / needs / strategy / matrix / vars / secrets / inputs）；
 *      `runner` / `steps` / `job` / `env` 在该位置不可用 —— 这条就是 15:39 那次的事故；
 *   5. 每个 `uses:` 必须带 `@<ref>`（本地 `./` 动作除外）；
 *   6. `${{` 与 `}}` 必须成对。
 *
 * 用法：node 3d/tools/check-workflows.cjs
 * 退出码：0 = 全绿；1 = 至少一项不合格。
 */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const WF_DIR = path.join(ROOT, '.github', 'workflows');

// GitHub 文档「Contexts availability」：jobs.<job_id>.env 可用的上下文
const JOB_ENV_OK = new Set(['github', 'needs', 'strategy', 'matrix', 'vars', 'secrets', 'inputs']);

const problems = [];
const files = fs.existsSync(WF_DIR)
  ? fs.readdirSync(WF_DIR).filter((f) => /\.ya?ml$/i.test(f)).sort()
  : [];

if (files.length === 0) {
  problems.push('.github/workflows 下没有工作流文件');
}

let jobTotal = 0;

for (const file of files) {
  const rel = '.github/workflows/' + file;
  const lines = fs.readFileSync(path.join(WF_DIR, file), 'utf8').split(/\r?\n/);

  // ① 制表符缩进
  lines.forEach((raw, i) => {
    if (/^[ \t]*\t/.test(raw)) problems.push(`${rel}:${i + 1} 缩进用了制表符（YAML 不允许）`);
  });

  // ② 顶层键
  const topKeys = new Set();
  lines.forEach((raw) => {
    const m = raw.match(/^([A-Za-z0-9_'"]+):/);
    if (m) topKeys.add(m[1].replace(/^['"]|['"]$/g, ''));
  });
  for (const k of ['name', 'on', 'jobs']) {
    if (!topKeys.has(k)) problems.push(`${rel} 缺顶层 \`${k}:\``);
  }

  // ③④ 按 jobs: 区段切 job
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (jobsAt >= 0) {
    const jobStarts = [];
    for (let i = jobsAt + 1; i < lines.length; i++) {
      const l = lines[i];
      if (/^\S/.test(l) && l.trim() !== '' && !l.trim().startsWith('#')) break; // 离开 jobs 段
      const m = l.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
      if (m) jobStarts.push({ id: m[1], at: i });
    }
    if (jobStarts.length === 0) problems.push(`${rel} 的 \`jobs:\` 下没有 job`);

    jobStarts.forEach((job, k) => {
      jobTotal++;
      const end = k + 1 < jobStarts.length ? jobStarts[k + 1].at : lines.length;
      const body = lines.slice(job.at + 1, end);
      if (!body.some((l) => /^ {4}runs-on:/.test(l))) {
        problems.push(`${rel} job \`${job.id}\` 缺 \`runs-on:\``);
      }

      // job 级 env：以 4 空格缩进的 `env:` 开头，到缩进 ≤4 的行为止
      for (let i = 0; i < body.length; i++) {
        if (!/^ {4}env:\s*$/.test(body[i])) continue;
        const envLine = job.at + 1 + i + 1;
        let j = i + 1;
        for (; j < body.length; j++) {
          const l = body[j];
          if (l.trim() === '' || l.trim().startsWith('#')) continue;
          if (!/^ {5,}/.test(l)) break;
          const exprs = l.match(/\$\{\{[\s\S]*?\}\}/g) || [];
          for (const expr of exprs) {
            const ctxs = [...expr.matchAll(/([A-Za-z_][A-Za-z0-9_-]*)\s*\./g)].map((m) => m[1]);
            const used = ctxs.filter((c) => !JOB_ENV_OK.has(c));
            if (used.length) {
              problems.push(
                `${rel}:${envLine} job \`${job.id}\` 的 env 用了不可用上下文 ` +
                  `${[...new Set(used)].join(' / ')}（允许：${[...JOB_ENV_OK].join(' / ')}；` +
                  '可用 github.workspace 代替 runner.temp）'
              );
            }
          }
        }
      }
    });
  }

  // ⑤ uses 必须带版本
  lines.forEach((raw, i) => {
    const m = raw.match(/^\s*(?:-\s+)?uses:\s*(\S+)/);
    if (!m) return;
    const v = m[1];
    if (v.startsWith('./') || v.startsWith('docker://')) return;
    if (!/@/.test(v)) problems.push(`${rel}:${i + 1} \`uses: ${v}\` 没带 @<ref>`);
  });

  // ⑥ 表达式配对
  let open = 0;
  lines.forEach((raw, i) => {
    if (raw.trim().startsWith('#')) return;
    const text = raw.replace(/\s+#.*$/, '');
    open += (text.match(/\$\{\{/g) || []).length;
    open -= (text.match(/\}\}/g) || []).length;
    if (open < 0) {
      problems.push(`${rel}:${i + 1} \`}}\` 多于 \`\${{ \`（表达式未配对）`);
      open = 0;
    }
  });
  if (open !== 0) problems.push(`${rel} 有 ${open} 个 \`\${{ \` 未闭合`);
}

if (problems.length) {
  console.log(`[workflows] FAIL ${problems.length} 项 / ${files.length} 个文件`);
  for (const p of problems) console.log('  - ' + p);
  process.exit(1);
}

console.log(`[workflows] OK ${files.length} 个文件 / ${jobTotal} 个 job：语法与上下文可用性通过`);
