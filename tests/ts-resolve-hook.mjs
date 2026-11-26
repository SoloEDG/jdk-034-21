// 测试用 ESM 解析钩子：无扩展名的相对导入补成 .ts，目录导入补成 /index.ts
import { existsSync, statSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) {
    const base = fileURLToPath(new URL(specifier, context.parentURL));
    const fileCandidate = base + '.ts';
    if (existsSync(fileCandidate)) {
      return nextResolve(pathToFileURL(fileCandidate).href, context);
    }
    if (existsSync(base) && statSync(base).isDirectory()) {
      const indexCandidate = `${base.replace(/\/$/, '')}/index.ts`;
      if (existsSync(indexCandidate)) {
        return nextResolve(pathToFileURL(indexCandidate).href, context);
      }
    }
  }
  return nextResolve(specifier, context);
}

// 逻辑测试不渲染组件：把 .vue 当作空模块，避免 Node 解析 SFC
export async function load(url, context, nextLoad) {
  if (url.endsWith('.vue')) {
    return { format: 'module', source: 'export default {};', shortCircuit: true };
  }
  return nextLoad(url, context);
}
