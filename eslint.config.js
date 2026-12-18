import js from '@eslint/js';
import prettier from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/api/src/generated/**',
      'apps/api/prisma/migrations/**',
    ],
  },

  js.configs.recommended,
  // 带类型信息的规则：能抓到忘记 await 的 Promise、对 any 的不安全使用等问题
  tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['*.js'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
    languageOptions: { globals: globals.node },
  },

  // ── 后端 ──
  {
    files: ['apps/api/**/*.ts'],
    languageOptions: { globals: globals.node },
    rules: {
      // 安全要求：禁止拼接 SQL。只能用 $queryRaw`...` 标签模板，它会自动参数化。
      'no-restricted-properties': [
        'error',
        {
          property: '$queryRawUnsafe',
          message: 'Use the $queryRaw tagged template (parameterized) instead.',
        },
        {
          property: '$executeRawUnsafe',
          message: 'Use the $executeRaw tagged template (parameterized) instead.',
        },
      ],
      // 后端代码必须通过 AppConfig 读配置，不能直接读 process.env
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[object.name='process'][property.name='env']",
          message: 'Inject AppConfig instead of reading process.env directly.',
        },
      ],
    },
  },
  {
    // 这几个文件本来就负责读取环境变量
    files: [
      'apps/api/src/config/**',
      'apps/api/src/load-env.ts',
      'apps/api/prisma/**',
      'apps/api/prisma.config.ts',
    ],
    rules: { 'no-restricted-syntax': 'off' },
  },
  {
    // 测试里经常需要 any 和非空断言
    files: ['**/*.test.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },

  // ── 前端 ──
  {
    files: ['apps/web/**/*.{ts,tsx}', 'apps/admin/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: globals.browser },
    rules: reactHooks.configs.recommended.rules,
  },

  // 必须放最后：关掉所有和 Prettier 冲突的格式类规则
  prettier,
);
