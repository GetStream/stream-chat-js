#!/usr/bin/env node

import { isBuiltin } from 'node:module';
import { resolve } from 'node:path';
import { build, normalizePath, type Rolldown } from 'vite';
import packageJson from '../package.json' with { type: 'json' };
import getPackageVersion from './get-package-version.mjs';

const root = resolve(import.meta.dirname, '..');
const { dependencies, peerDependencies } = packageJson as {
  dependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
};
const externalPackages = Object.keys({ ...dependencies, ...peerDependencies });

const bundles = [
  { platform: 'browser', format: 'es', file: 'esm/index.mjs' },
  { platform: 'browser', format: 'cjs', file: 'cjs/index.browser.js' },
  { platform: 'node', format: 'cjs', file: 'cjs/index.node.js' },
] as const;

// Every new entry has to declare its boundary, even when it has no restrictions.
const entryBoundaries: Record<
  string,
  { forbiddenDeps: string[]; forbiddenSources: RegExp | null }
> = {
  [normalizePath(resolve(root, 'src/index.ts'))]: {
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
const assertDefinesReplaced = (
  chunk: Rolldown.OutputChunk,
  define: Record<string, string>,
) => {
  const names = Object.keys(define).map((key) => key.slice(key.lastIndexOf('.') + 1));
  const pattern = new RegExp(`\\b(?:${names.join('|')})\\b`);
  const line = chunk.code.split('\n').findIndex((text) => pattern.test(text));
  if (line !== -1) {
    throw new Error(
      `${chunk.fileName}:${line + 1} contains an unreplaced define. Read it as process.env.X.`,
    );
  }
};

export const buildBundles = ({
  version,
  outDir = 'dist',
  watch = false,
}: {
  version: string;
  outDir?: string;
  watch?: boolean;
}) =>
  Promise.all(
    bundles.map(({ platform, format, file }) => {
      const define = {
        'process.env.PKG_VERSION': JSON.stringify(version),
        'process.env.CLIENT_BUNDLE': JSON.stringify(
          format === 'es' ? 'browser-esm' : `${platform}-cjs`,
        ),
      };
      return build({
        root,
        // Keep the test runner's config, local .env files and public assets out of the SDK.
        configFile: false,
        envDir: false,
        publicDir: false,
        define,
        build: {
          outDir,
          lib: { entry: 'src/index.ts', formats: [format], fileName: () => file },
          target: 'es2020',
          minify: false,
          sourcemap: watch ? 'inline' : true,
          watch: watch ? {} : null,
          // The other bundles and tsc write to dist concurrently.
          emptyOutDir: false,
          rolldownOptions: {
            platform,
            external: (id) =>
              (platform === 'node' && isBuiltin(id)) ||
              externalPackages.some((name) => matchesPackage(id, name)),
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
                assertDefinesReplaced(chunk, define);
              }
            },
          },
        ],
      });
    }),
  );

// The earliest supported Node 24 releases lack import.meta.main.
if (process.argv[1] === import.meta.filename) {
  await buildBundles({
    version: getPackageVersion(),
    watch: process.argv.includes('--watch') || process.argv.includes('-w'),
  });
}
