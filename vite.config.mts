import { execFileSync } from 'node:child_process';
import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import {
  defineConfig,
  type EnvironmentOptions,
  normalizePath,
  type Rolldown,
} from 'vite';
import packageJson from './package.json' with { type: 'json' };

// semantic-release writes the release version before npm runs prepare.
// Local builds use the nearest reachable tag when Git history is available.
const getPackageVersion = () => {
  if (packageJson.version !== '0.0.0-development') return packageJson.version;

  try {
    return execFileSync('git', ['describe', '--tags', '--abbrev=0'], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
      stdio: 'pipe',
    })
      .trim()
      .replace(/^v/, '');
  } catch {
    return packageJson.version;
  }
};

const { dependencies, peerDependencies } = packageJson as {
  dependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
const externalPackages = Object.keys({ ...dependencies, ...peerDependencies });

// Every new entry has to declare its boundary, even when it has no restrictions.
const entryBoundaries: Record<
  string,
  { forbiddenDeps: string[]; forbiddenSources: RegExp | null }
> = {
  [normalizePath(resolve(import.meta.dirname, 'src/index.ts'))]: {
    forbiddenDeps: [],
    forbiddenSources: null,
  },
};

const matchesPackage = (id: string, name: string) =>
  id === name || id.startsWith(`${name}/`);

const assertBundleBoundaries = (chunk: Rolldown.OutputChunk) => {
  if (!chunk.isEntry) return;
  const boundary =
    chunk.facadeModuleId && entryBoundaries[normalizePath(chunk.facadeModuleId)];
  if (!boundary) {
    throw new Error(
      `${chunk.fileName} (entry ${chunk.facadeModuleId}) has no declared boundary`,
    );
  }

  const leakedSources = chunk.moduleIds.filter((id) =>
    boundary.forbiddenSources?.test(id),
  );
  const leakedDeps = [...chunk.imports, ...chunk.dynamicImports].filter((id) =>
    boundary.forbiddenDeps.some((dep) => matchesPackage(id, dep)),
  );
  const leaks = [...leakedSources, ...leakedDeps];
  if (leaks.length) {
    throw new Error(`${chunk.fileName} must not reach ${leaks.join(', ')}`);
  }
};

// A destructure or computed read can silently bypass define and ship the fallback version.
// Check emitted code before writing, excluding source maps which embed the original source.
const assertDefinesReplaced = (chunk: Rolldown.OutputChunk) => {
  const pattern = /\b(?:PKG_VERSION|CLIENT_BUNDLE)\b/;
  const line = chunk.code.split('\n').findIndex((text) => pattern.test(text));
  if (line !== -1) {
    throw new Error(
      `${chunk.fileName}:${line + 1} contains an unreplaced define. Read it as process.env.X.`,
    );
  }
};

// React Native's Babel preset cannot parse static blocks. The bundler emits them for static fields
// when the tsconfig target is older than the bundle target.
const assertNoStaticBlocks = (chunk: Rolldown.OutputChunk) => {
  const line = chunk.code.split('\n').findIndex((text) => /^\s*static\s*\{/.test(text));
  if (line !== -1) {
    throw new Error(
      `${chunk.fileName}:${line + 1} contains a static block, which React Native cannot parse.`,
    );
  }
};

const library = (
  platform: 'browser' | 'node',
  format: 'es' | 'cjs',
  file: string,
): EnvironmentOptions => ({
  // All three outputs are libraries. Vite's server consumer applies SSR file naming.
  consumer: 'client',
  keepProcessEnv: true,
  define: {
    'process.env.CLIENT_BUNDLE': JSON.stringify(
      format === 'es' ? 'browser-esm' : `${platform}-cjs`,
    ),
  },
  build: {
    lib: { entry: 'src/index.ts', formats: [format], fileName: () => file },
    rolldownOptions: {
      platform,
      external: (id) =>
        (platform === 'node' && isBuiltin(id)) ||
        externalPackages.some((name) => matchesPackage(id, name)),
    },
  },
});

export default defineConfig({
  envDir: false,
  publicDir: false,
  builder: { sharedConfigBuild: true },
  define: { 'process.env.PKG_VERSION': JSON.stringify(getPackageVersion()) },
  environments: {
    client: library('browser', 'es', 'esm/index.mjs'),
    browserCjs: library('browser', 'cjs', 'cjs/index.browser.js'),
    nodeCjs: library('node', 'cjs', 'cjs/index.node.js'),
  },
  build: {
    target: 'es2022',
    minify: false,
    sourcemap: true,
    // All three environments share dist with tsc.
    emptyOutDir: false,
    rolldownOptions: {
      output: {
        exports: 'named',
        // Source JSDoc mentions the define names. Preserve tree-shaking annotations.
        comments: { legal: true, annotation: true, jsdoc: false },
      },
    },
  },
  plugins: [
    {
      name: 'check-sdk-bundles',
      generateBundle(_, output) {
        for (const chunk of Object.values(output)) {
          if (chunk.type !== 'chunk') continue;
          assertBundleBoundaries(chunk);
          assertDefinesReplaced(chunk);
          assertNoStaticBlocks(chunk);
        }
      },
    },
  ],
});
