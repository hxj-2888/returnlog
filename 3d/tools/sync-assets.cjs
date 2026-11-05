#!/usr/bin/env node
/* 把 3D 预演需要的贴图/角色图从主项目复制进来。
 *
 * 为什么是复制而不是引用：Godot 只能加载工程目录内的资源；而仓库又不想为
 * 同一份字节记两遍（见根 .gitignore 的 `3d/preview/assets/textures/` 规则）。
 * 所以：**仓库只存一份，本地跑之前执行本脚本**。
 *
 * 用法：node 3d/tools/sync-assets.cjs
 */
'use strict';

const fs = require('fs');
const path = require('path');

const repo = path.resolve(__dirname, '..', '..');
const preview = path.join(repo, '3d', 'preview', 'assets');

const jobs = [
  { from: path.join(repo, 'assets', 'scene', 'v4', 'tex'), to: path.join(preview, 'textures'), match: /\.png$/ },
  { from: path.join(repo, 'assets', 'scene', 'crew'), to: path.join(preview, 'crew'), match: /^crew-01\.png$/ },
  {
    from: path.join(repo, 'assets', 'minigame'), to: path.join(preview, 'textures'),
    match: /^panel-fix\.png$/, rename: () => 'panel-task.png',
  },
  {
    from: path.join(repo, 'assets', 'minigame'), to: path.join(preview, 'textures'),
    match: /^panel-breaker\.png$/, rename: () => 'panel-breaker.png',
  },
];

let copied = 0;
for (const job of jobs) {
  if (!fs.existsSync(job.from)) {
    console.warn('[3d] 跳过（源目录不存在）:', path.relative(repo, job.from));
    continue;
  }
  fs.mkdirSync(job.to, { recursive: true });
  for (const name of fs.readdirSync(job.from)) {
    if (!job.match.test(name)) continue;
    const dst = path.join(job.to, job.rename ? job.rename(name) : name);
    fs.copyFileSync(path.join(job.from, name), dst);
    copied++;
  }
}

console.log('[3d] 已同步', copied, '个文件到', path.relative(repo, preview));
console.log('[3d] 首次同步后跑一次导入：godot --headless --path 3d/preview --editor --quit');
