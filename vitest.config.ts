import { createRequire } from 'node:module'
import { availableParallelism } from 'node:os'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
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
const vendorClientSrc = (rel: string): string => fileURLToPath(new URL(`./vendor/dsh/packages/client/${rel}`, import.meta.url))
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
    // 0.3.0：客户端包变成动态插件包，`/client` 的 lib/client.js 带 window.__ModuleLoader__ 外壳，
    // Node 测试不能加载；把本仓源码运行时引用的两个 client 入口显式解析回 vendor 源码。
    { find: /^@deepseek-ai\/dsh-client-ui-primitives\/client$/, replacement: vendorClientSrc('ui-primitives/src/client/index.ts') },
    { find: /^@deepseek-ai\/dsh-client-ui-slots\/client$/, replacement: vendorClientSrc('ui-slots/src/client/index.ts') },
    // 0.3.0：ui-renderer 经 use-sync-external-store/shim/with-selector 这道 CJS 间接 require('react')；
    // 该包只装在 vendor 侧时 Node 会解析出 vendor 的 React 副本，与根 node_modules 的 React 双实例。
    // 根 devDependencies 同版本安装后，把三个子路径锚回根副本，其 require('react') 才落回同一 React。
    { find: /^use-sync-external-store\/shim\/with-selector(\.js)?$/, replacement: require.resolve('use-sync-external-store/shim/with-selector.js') },
    { find: /^use-sync-external-store\/shim(\.js)?$/, replacement: require.resolve('use-sync-external-store/shim/index.js') },
    { find: /^use-sync-external-store$/, replacement: require.resolve('use-sync-external-store') },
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
      {
        plugins: sharedPlugins(),
        resolve: sharedResolve,
        test: {
          name: 'mcp',
          pool: 'forks',
          ...projectTimeouts,
          include: ['mcp/tests/**/*.spec.ts'],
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
