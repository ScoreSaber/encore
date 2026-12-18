import { build, type BuildOptions } from 'esbuild';

import { fileURLToPath } from 'node:url';

const posthogToken = process.env.VITE_POSTHOG_PROJECT_TOKEN?.trim() ?? '';
const source = fileURLToPath(new URL('../main/src', import.meta.url));
const alias: BuildOptions['alias'] = posthogToken
   ? { '@': source }
   : { '@': source, 'posthog-node': `${source}/modules/telemetry/main/posthog-unconfigured.ts` };

const built = await build({
   absWorkingDir: fileURLToPath(new URL('.', import.meta.url)),
   entryPoints: { quest: 'src/quest.ts', remote: 'src/remote.ts', cli: 'src/cli.ts' },
   outdir: 'dist',
   outExtension: { '.js': '.cjs' },
   bundle: true,
   platform: 'node',
   format: 'cjs',
   target: 'node18.20',
   external: ['bridge'],
   alias,
   define: {
      'import.meta.env.VITE_POSTHOG_PROJECT_TOKEN': JSON.stringify(posthogToken),
      'import.meta.env.VITE_POSTHOG_HOST': JSON.stringify(process.env.VITE_POSTHOG_HOST?.trim() ?? '')
   },
   sourcemap: false,
   metafile: true
});

if (Object.values(built.metafile.inputs).some((input) => input.imports.some((dependency) => dependency.path === 'electron'))) {
   throw new Error('The mobile daemon must not import Electron');
}

const remoteInputs = Object.keys(built.metafile.outputs['dist/remote.cjs']?.inputs ?? {});
const receiverOnly = remoteInputs.filter((input) => /receiver-server/.test(input));
if (remoteInputs.length === 0 || receiverOnly.length > 0) {
   throw new Error(`The phone daemon must not bundle the receiver server:\n${receiverOnly.join('\n')}`);
}
