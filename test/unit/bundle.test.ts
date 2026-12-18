import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { createBuilder } from 'vite';
import { expect, it } from 'vitest';

import pkg from '../../package.json';
import * as source from '../../src';

it('ships the same SDK exports and identifies each build through the package entry points', async () => {
  // Keep the output inside the project so Node can resolve the SDK's external dependencies.
  const outDir = mkdtempSync(join(import.meta.dirname, '.bundles-'));
  const load = createRequire(import.meta.url);
  const version = '10.1.2-beta.3';
  try {
    const builder = await createBuilder({
      build: { outDir },
      define: { 'process.env.PKG_VERSION': JSON.stringify(version) },
      logLevel: 'silent',
    });
    await builder.buildApp();
    const entry = pkg.exports['.'];
    expect(entry['react-native']).toEqual(entry.browser);
    expect(entry.default).toBe(entry.browser.import);
    for (const [file, bundle] of [
      [entry.node, 'node-cjs'],
      [entry.browser.require, 'browser-cjs'],
      [entry.browser.import, 'browser-esm'],
    ]) {
      const sdk = load(join(outDir, file.replace('./dist/', '')));
      expect(Object.keys(sdk).sort()).toEqual(Object.keys(source).sort());
      expect(sdk.version.raw).toBe(version);
      expect(new sdk.StreamChat('test').getUserAgent()).toContain(
        `stream-chat-js-v${version}-node|client_bundle=${bundle}`,
      );
    }
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
