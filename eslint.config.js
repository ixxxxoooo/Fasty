// @author ixxxxoooo
import antfu from '@antfu/eslint-config';

export default antfu({
  vue: true,
  typescript: true,
  // 关闭或降级与现有代码风格冲突的规则（渐进修复）
  rules: {
    'no-console': 'off',
    'no-alert': 'off',
    'no-new': 'off',
    'prefer-const': 'warn',
    'no-unmodified-loop-condition': 'warn',
    'style/semi': 'off',
    'style/max-statements-per-line': 'off',
    'ts/no-explicit-any': 'warn',
    'ts/no-use-before-define': 'off', // Vue SFC 中声明顺序与使用顺序经常冲突
    'vue/block-order': 'off',
    'vue/custom-event-name-casing': 'off', // 项目已有 kebab-case 事件名
    'unused-imports/no-unused-imports': 'warn',
    'unused-imports/no-unused-vars': 'warn',
    'regexp/no-unused-capturing-group': 'warn',
    'regexp/no-contradiction-with-assertion': 'warn',
    'prefer-regex-literals': 'warn',
    'jsdoc/check-param-names': 'off',
  },
});
