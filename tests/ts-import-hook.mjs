// 仅用于 Node 测试：注册解析钩子，把无扩展名相对导入补成 .ts（Vite 构建不需要）
import { register } from 'node:module';

register('./ts-resolve-hook.mjs', import.meta.url);
