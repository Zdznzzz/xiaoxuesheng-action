/**
 * Node 侧题包加载器：负责读文件系统，然后把数据注入 packs.mjs。
 *
 * 分离原因：packs.mjs 会被打进浏览器产物，不能出现任何 node:fs 调用；
 * 而测试与脚本需要真读磁盘。因此把「读盘」全部收拢到这里。
 *
 * 用法（Node）:
 *   import {initNodePacks, loadAllPacks, loadPack, listPackIds} from './packs-node.mjs';
 *   initNodePacks();            // 必须在调用其余函数前执行一次
 */

import {readFileSync, readdirSync, existsSync} from 'node:fs';
import {
  setPackSource,
  loadAllPacks as projectAll,
  loadPack as projectOne,
  loadCatalog as projectCatalog,
  listPackIds as projectIds,
} from './packs.mjs';

const PACKS_DIR = new URL('../data/packs/', import.meta.url);

let initialized = false;

/** 读盘并注入 packs.mjs。重复调用是幂等的。 */
export function initNodePacks() {
  if (initialized) return {packs: {}, catalog: null};
  const packs = {};
  let catalog = null;

  if (existsSync(PACKS_DIR)) {
    for (const f of readdirSync(PACKS_DIR)) {
      if (!f.endsWith('.json')) continue;
      try {
        const value = JSON.parse(readFileSync(new URL(f, PACKS_DIR), 'utf8'));
        if (f === 'catalog.json') {
          if (Array.isArray(value)) catalog = value;
        } else {
          packs[f.replace(/\.json$/, '')] = value;
        }
      } catch {
        // 坏文件跳过；由 validate-pack.mjs 负责报错
      }
    }
  }

  setPackSource({packs, catalog});
  initialized = true;
  return {packs, catalog};
}

/** 列出题包 id */
export function listPackIds() {
  initNodePacks();
  return projectIds();
}

/** 读取单个题包 */
export function loadPack(id) {
  initNodePacks();
  return projectOne(id);
}

/** 读取 catalog.json */
export function loadCatalog() {
  initNodePacks();
  return projectCatalog();
}

/** 汇总全部题包 */
export function loadAllPacks() {
  initNodePacks();
  return projectAll();
}
