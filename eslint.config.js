// @author ixxxxoooo
// ESLint 配置 — 基于 @antfu/eslint-config，结合 AGENTS.md 第 7~13 节代码质量规范
import antfu from '@antfu/eslint-config';

export default antfu({
  vue: true,
  typescript: true,
  // 仅检查手写源码，排除生成产物 / Rust 后端 / 文档 / 工程配置
  // （避免 public/fasty-sdk.js、Cargo.toml、历史 md 代码块等产生 270+ 假 error，淹没真实问题）
  ignores: [
    'dist/**',
    'coverage/**',
    'public/**', // gen-sdk.ts 生成的 fasty-sdk.js
    'src-tauri/**', // Rust 后端由 cargo/clippy 校验
    '.specstory/**', // 历史设计文档快照
    '.opencode/**',
    '**/*.md', // 文档内代码块不参与 lint
    '**/*.json',
    '**/*.toml',
    '**/*.yaml',
    'vite.config.ts', // 根级工程配置，格式交由 prettier 管理
  ],
  rules: {
    // ─── 代码质量（对应 AGENTS.md 第 7 节：文件拆分与组件设计） ───
    'max-depth': ['warn', 4], // 嵌套深度上限 4 层
    'max-lines-per-function': ['warn', { max: 80, skipBlankLines: true, skipComments: true }], // 函数体上限（留余量）

    // ─── 类型安全（对应 AGENTS.md 第 9 节：TypeScript 类型安全） ───
    'ts/no-explicit-any': 'error', // 生产代码禁止 any
    'ts/no-use-before-define': 'off', // Vue SFC 中声明顺序与使用顺序经常冲突

    // ─── 日志规范（对应 AGENTS.md 第 10 节：错误处理与日志） ───
    'no-console': 'warn', // 推动统一使用 src/utils/logger.ts
    'no-alert': 'off',
    'no-new': 'off',

    // ─── Vue 性能（对应 AGENTS.md 第 8 节：Vue 性能优化） ───
    'vue/no-template-shadow': 'error', // 禁止模板变量遮蔽
    'vue/require-v-for-key': 'error', // v-for 必须有 key
    'vue/no-use-v-if-with-v-for': 'error', // 禁止 v-if 与 v-for 共存
    'vue/block-order': 'off',
    'vue/custom-event-name-casing': 'off', // 项目已有 kebab-case 事件名

    // ─── 代码风格 ───
    'prefer-const': 'warn',
    'no-unmodified-loop-condition': 'warn',
    'style/semi': 'off',
    'style/max-statements-per-line': 'off',

    // ─── 导入管理（对应 AGENTS.md 第 13 节：Import 排序） ───
    'unused-imports/no-unused-imports': 'warn',
    'unused-imports/no-unused-vars': 'warn',

    // ─── 其他 ───
    'regexp/no-unused-capturing-group': 'warn',
    'regexp/no-contradiction-with-assertion': 'warn',
    'prefer-regex-literals': 'warn',
    'jsdoc/check-param-names': 'off',
  },
});
