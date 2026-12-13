import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { dirname } from 'node:path'
import { defineConfig } from 'vitest/config'
import { standardDecoratorPlugin, vitestExecArgv } from './vendor/dsh/vitest.shared.ts'

const require = createRequire(import.meta.url)
const localWorkerBudget = process.env.CI === 'true' ? {} : { maxWorkers: Math.min(availableParallelism(), 6) }
const projectTimeouts = { testTimeout: 30_000, hookTimeout: 30_000 }

// vendor helper 只在 Node 暴露 `--webstorage` 否证旗标时注入 `--no-webstorage`；Node 22/24 的真实旗标是
// `--experimental-webstorage` 的否证形态，故这里按运行时可用的旗标显式补齐，确保 jsdom storage 不被原生遮蔽。
const webStorageExecArgv = [
  ...(process.allowedNodeEnvironmentFlags.has('--no-experimental-webstorage') ? ['--no-experimental-webstorage'] : []),
  ...vitestExecArgv,
]

// 强制单实例 React：将 react / react-dom 及其全部子路径精确锚定到仓库根 node_modules，
// 防止加载 vendor/dsh 客户端组件源码时解析出第二份 React 引起 Hooks 崩溃。
const reactDir = dirname(require.resolve('react/package.json'))
const reactDomDir = dirname(require.resolve('react-dom/package.json'))
const reactResolve = {
  alias: [
    { find: /^react\/jsx-runtime$/, replacement: require.resolve('react/jsx-runtime') },
    { find: /^react\/jsx-dev-runtime$/, replacement: require.resolve('react/jsx-dev-runtime') },
    { find: /^react$/, replacement: require.resolve('react') },
    { find: /^react-dom\/client$/, replacement: require.resolve('react-dom/client') },
    { find: /^react-dom\/server$/, replacement: require.resolve('react-dom/server') },
    { find: /^react-dom$/, replacement: require.resolve('react-dom') },
    { find: /^react\/(.+)$/, replacement: `${reactDir}/$1` },
    { find: /^react-dom\/(.+)$/, replacement: `${reactDomDir}/$1` },
  ],
  dedupe: ['react', 'react-dom'],
}

// 使用 Vite 8 原生 resolve.tsconfigPaths + 根 tsconfig.json 解析 @deepseek-ai/* 源码面，
// 确保 fresh clone 无需 vendor-build，且消除 vite-tsconfig-paths 弃用警告。
const sharedResolve = {
  ...reactResolve,
  tsconfigPaths: true,
}

const sharedPlugins = () => [
  standardDecoratorPlugin(),
]

const sharedTestCss = {
  modules: {
    classNameStrategy: 'non-scoped' as const,
  },
}

export default defineConfig({
  plugins: sharedPlugins(),
  resolve: sharedResolve,
  test: {
    ...localWorkerBudget,
    css: sharedTestCss,
    projects: [
      {
        plugins: sharedPlugins(),
        resolve: sharedResolve,
        test: {
          name: 'spec',
          pool: 'forks',
          execArgv: webStorageExecArgv,
          ...projectTimeouts,
          css: sharedTestCss,
          include: [
            'tests/run/**/*.spec.{ts,tsx}',
            'tests/cockpit/**/*.spec.{ts,tsx}',
            'tests/pack/**/*.spec.{ts,tsx}',
            'tests/contracts/**/*.spec.{ts,tsx}',
          ],
        },
      },
      {
        plugins: sharedPlugins(),
        resolve: sharedResolve,
        test: {
          name: 'checks',
          pool: 'forks',
          execArgv: webStorageExecArgv,
          ...projectTimeouts,
          css: sharedTestCss,
          include: ['tests/checks/*/*.test.ts'],
        },
      },
      {
        plugins: sharedPlugins(),
        resolve: sharedResolve,
        test: {
          name: 'vendor',
          pool: 'forks',
          execArgv: webStorageExecArgv,
          ...projectTimeouts,
          css: sharedTestCss,
          include: ['tests/vendor/*.vendor.spec.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['packages/deep-research-pack/src/**/*.{ts,tsx}'],
      exclude: ['packages/deep-research-pack/src/**/*.d.ts'],
      reporter: ['text', 'json-summary', 'json'],
      reportsDirectory: 'runtime/smoke-workspace/vitest-coverage',
    },
  },
})
