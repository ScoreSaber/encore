import { Result } from 'better-result';

import { replaceControlCharacters } from '@/lib/control-characters';
import { createProblem } from '@/lib/errors';
import { writeFileAtomic } from '@/lib/filesystem/atomic-write';
import { pathExists } from '@/lib/filesystem/path';
import { translate } from '@/lib/messages';
import windowIcon from '@/modules/app/main/window-icon.png?inline';
import type { InstallDetailRequest } from '@/modules/installs/contract';
import { launchPlatformFor } from '@/modules/launch/contract';
import {
   buildLaunchLink,
   shortcutKinds,
   type ReadyShortcutPreview,
   type ShortcutIssue,
   type ShortcutKind,
   type ShortcutPreview,
   type ShortcutRequest,
   type ShortcutState,
   type ShortcutWarning,
   type UnavailableShortcutPreview
} from '@/modules/shortcuts/contract';
import type { ShortcutRuntime } from '@/modules/shortcuts/main/shortcut-runtime';
import {
   findSteamShortcutKey,
   findSteamShortcutsPath,
   readSteamShortcuts,
   upsertSteamShortcut,
   writeSteamShortcuts,
   type SteamShortcutFile
} from '@/modules/shortcuts/main/steam-shortcuts';

import { dirname, join } from 'node:path';

type ShortcutProblem = { issue: ShortcutIssue; detail?: string };

export function createShortcutService(options: {
   runtime: ShortcutRuntime;
   getInstall: (request: InstallDetailRequest) => Promise<{ name: string } | null>;
}) {
   const platform = launchPlatformFor(options.runtime.platform);
   const kinds: ShortcutKind[] = platform === 'other' ? [] : [...shortcutKinds];

   function getState(): ShortcutState {
      return { platform, kinds, protocol: options.runtime.getProtocolState() };
   }

   async function preview(request: ShortcutRequest): Promise<ShortcutPreview> {
      if (platform === 'other') return unavailable(request, 'unsupported-platform');
      if (!kinds.includes(request.kind)) return unavailable(request, 'unsupported-kind');

      const install = await options.getInstall(request);
      if (!install) return unavailable(request, 'install-not-found');

      const link = buildLaunchLink({
         targetId: request.targetId,
         installId: request.installId,
         options: request.options
      });
      const name = install.name;

      if (request.kind === 'steam') return previewSteam(request, name, link);

      const shortcutPath = join(options.runtime.desktopPath, `${shortcutFileName(name)}${platform === 'windows' ? '.lnk' : '.desktop'}`);
      const exists = await pathExists(shortcutPath);
      if (Result.isError(exists)) return unavailable(request, 'write-failed', exists.error.detail);

      return ready(request, name, shortcutPath, link, exists.value ? ['replaces-existing'] : []);
   }

   async function create(request: ShortcutRequest) {
      const preparation = await preview(request);
      if (preparation.status === 'unavailable') return failed(preparation);

      const written = request.kind === 'steam' ? await createSteamShortcut(preparation) : await createDesktopShortcut(preparation);
      if (Result.isError(written)) return failed(written.error);

      return Result.ok({ kind: preparation.kind, name: preparation.name, shortcutPath: preparation.shortcutPath, link: preparation.link });
   }

   async function previewSteam(request: ShortcutRequest, name: string, link: string): Promise<ShortcutPreview> {
      const file = await openSteamShortcuts();
      if (Result.isError(file)) return unavailable(request, file.error.issue, file.error.detail);

      const warnings: ShortcutWarning[] = ['steam-must-be-closed'];
      if (findSteamShortcutKey(file.value, name) !== null) warnings.push('replaces-existing');

      return ready(request, name, file.value.path, link, warnings);
   }

   async function createSteamShortcut(preparation: ReadyShortcutPreview): Promise<Result<void, ShortcutProblem>> {
      const file = await openSteamShortcuts();
      if (Result.isError(file)) return Result.err(file.error);

      upsertSteamShortcut(file.value, {
         appName: preparation.name,
         executablePath: preparation.executablePath,
         startDirectory: dirname(preparation.executablePath),
         launchOptions: preparation.link
      });

      return writeSteamShortcuts(file.value);
   }

   async function createDesktopShortcut(preparation: ReadyShortcutPreview): Promise<Result<void, ShortcutProblem>> {
      if (platform === 'windows') {
         const written = options.runtime.writeWindowsShortcut(preparation.shortcutPath, {
            target: preparation.executablePath,
            args: `"${preparation.link}"`,
            workingDirectory: dirname(preparation.executablePath),
            description: translate('shortcuts.description', { name: preparation.name })
         });

         return Result.isError(written) ? Result.err({ issue: 'write-failed', detail: written.error }) : Result.ok(undefined);
      }

      const png = Buffer.from(windowIcon.slice(windowIcon.indexOf(',') + 1), 'base64');
      const icon = await writeFileAtomic(options.runtime.desktopIconPath, png);
      if (Result.isError(icon)) return Result.err({ issue: 'write-failed', detail: icon.error.detail });

      const written = await writeFileAtomic(preparation.shortcutPath, desktopEntry(preparation), { fileMode: 0o755 });
      return written.mapError((error) => ({ issue: 'write-failed', detail: error.detail }));
   }

   async function openSteamShortcuts(): Promise<Result<SteamShortcutFile, ShortcutProblem>> {
      const path = await findSteamShortcutsPath(await options.runtime.getSteamRoots());
      if (Result.isError(path)) return Result.err(path.error);

      return readSteamShortcuts(path.value);
   }

   function ready(request: ShortcutRequest, name: string, shortcutPath: string, link: string, warnings: ShortcutWarning[]): ReadyShortcutPreview {
      return {
         status: 'ok',
         kind: request.kind,
         targetId: request.targetId,
         installId: request.installId,
         name,
         shortcutPath,
         executablePath: options.runtime.executablePath,
         link,
         warnings
      };
   }

   function desktopEntry(preparation: ReadyShortcutPreview) {
      return `${[
         '[Desktop Entry]',
         'Type=Application',
         `Name=${singleLine(preparation.name)}`,
         `Comment=${translate('shortcuts.description', { name: singleLine(preparation.name) })}`,
         `Exec=${desktopExecArg(preparation.executablePath)} ${desktopExecArg(preparation.link)}`,
         `Path=${desktopPathValue(dirname(preparation.executablePath))}`,
         `Icon=${desktopPathValue(options.runtime.desktopIconPath)}`,
         'Terminal=false',
         'Categories=Game;'
      ].join('\n')}\n`;
   }

   return {
      getState,
      preview,
      create,
      setProtocolRegistered: (registered: boolean) => Result.ok(options.runtime.setProtocolRegistered(registered))
   };
}

function failed({ issue, detail }: ShortcutProblem) {
   return Result.err(createProblem(`shortcuts.${issue}`, { detail }));
}

function unavailable(request: ShortcutRequest, issue: ShortcutIssue, detail?: string) {
   const preview: UnavailableShortcutPreview = {
      status: 'unavailable',
      kind: request.kind,
      targetId: request.targetId,
      installId: request.installId,
      issue
   };
   if (detail) preview.detail = detail;
   return preview;
}

function shortcutFileName(name: string) {
   const cleaned = singleLine(name)
      .replaceAll(/["*/:<>?\\|]/g, '-')
      .trim();

   return cleaned.slice(0, 80) || 'Beat Saber';
}

function desktopPathValue(path: string) {
   return path.replaceAll('\\', '\\\\').replaceAll('\n', '\\n').replaceAll('\r', '\\r').replaceAll('\t', '\\t');
}

function desktopExecArg(value: string) {
   return `"${value.replaceAll(/["`$\\]/g, '\\$&')}"`.replaceAll('\\', '\\\\').replaceAll('%', '%%');
}

function singleLine(value: string) {
   return replaceControlCharacters(value, ' ').trim();
}
