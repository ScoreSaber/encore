import semver from 'semver';
import { z } from 'zod';

import { hasControlCharacter } from '@/lib/control-characters';
import { installIdSchema, type InstallId } from '@/modules/installs/contract';
import { operationSnapshotSchema } from '@/modules/operations/contract';
import { storeKindSchema } from '@/modules/stores/contract';
import type { TargetId } from '@/modules/targets/contract';

const protonIssueSchema = z.enum([
   'empty',
   'inspect-failed',
   'not-a-directory',
   'not-absolute',
   'not-found',
   'proton-arm64-required',
   'proton-binary-not-executable',
   'proton-binary-missing'
]);

const protonValidationSchema = z.discriminatedUnion('status', [
   z.object({
      status: z.literal('ok'),
      path: z.string(),
      protonBinaryPath: z.string()
   }),
   z.object({
      status: z.literal('invalid'),
      path: z.string(),
      issue: protonIssueSchema
   })
]);

const protonLaunchPlanSchema = z.object({
   protonBinaryPath: z.string(),
   compatDataPath: z.string(),
   steamClientPath: z.string(),
   steamRunWrapper: z.boolean(),
   flatpakHost: z.boolean(),
   steamFrame: z.boolean(),
   reaperPath: z.string().nullable().default(null),
   logPath: z.string().nullable()
});

const protonStateSchema = z.object({
   supported: z.boolean(),
   path: z.string().nullable(),
   validation: protonValidationSchema.nullable(),
   detectedPath: z.string().nullable(),
   nixOs: z.boolean(),
   flatpak: z.boolean()
});

export type ProtonIssue = z.infer<typeof protonIssueSchema>;
export type ProtonValidation = z.infer<typeof protonValidationSchema>;
export type ProtonLaunchPlan = z.infer<typeof protonLaunchPlanSchema>;
export type ProtonState = z.infer<typeof protonStateSchema>;

export type ProtonFolderChoice = { status: 'cancelled' } | { status: 'selected'; selected: ProtonValidation };

export const launchPlatformSchema = z.enum(['windows', 'linux', 'quest', 'other']);

export const launchFlagSchema = z.enum(['oculus-mode', 'fpfc', 'debug', 'skip-steam', 'editor', 'proton-logs', 'emulate-x64', 'foveated-rendering']);
export const launchFlags = launchFlagSchema.options;

const platformLaunchFlags = {
   windows: launchFlags.filter((flag) => flag !== 'proton-logs' && flag !== 'emulate-x64' && flag !== 'foveated-rendering'),
   linux: launchFlags.filter((flag) => flag !== 'skip-steam' && flag !== 'emulate-x64' && flag !== 'foveated-rendering'),
   quest: [],
   other: launchFlags
};
const steamFrameLaunchFlags: LaunchFlag[] = ['debug', 'proton-logs', 'emulate-x64', 'foveated-rendering'];

const launchArgSchema = z
   // arguments cross process boundaries; do not hand control characters to a launcher
   .string()
   .trim()
   .min(1)
   .max(256)
   .refine((value) => !hasControlCharacter(value));
export const launchArgsSchema = z.array(launchArgSchema).max(24);

const launchEnvironmentNameSchema = z
   .string()
   .max(128)
   .regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
const launchEnvironmentValueSchema = z
   .string()
   .max(2048)
   .refine((value) => !hasControlCharacter(value));
const launchEnvironmentSchema = z
   .record(launchEnvironmentNameSchema, launchEnvironmentValueSchema)
   .refine((environment) => Object.keys(environment).length <= 24);

export const launchOptionsSchema = z.object({
   frameAffinity: z.boolean().optional(),
   flags: z.array(launchFlagSchema).max(launchFlags.length),
   args: launchArgsSchema,
   wrapper: launchArgsSchema.default([]),
   environment: launchEnvironmentSchema.default({}),
   runAsAdmin: z.boolean(),
   closeEncore: z.boolean().default(false)
});

export const launchOptionsRequestSchema = z.object({
   installId: installIdSchema
});

export const launchRequestBodySchema = launchOptionsRequestSchema.extend({
   options: launchOptionsSchema
});

const launchIssueSchema = z.enum([
   'arm64-unsupported',
   'executable-missing',
   'inspect-failed',
   'invalid-options',
   'not-found',
   'proton-not-found',
   'proton-not-set',
   'store-client-missing',
   'unsupported-platform',
   'unsupported-target'
]);

const launchWarningSchema = z.enum(['admin-prompt', 'admin-unsupported', 'proton-logs', 'steam-skipped']);

const unavailableLaunchPreviewSchema = z.object({
   status: z.literal('unavailable'),
   installId: z.string(),
   issue: launchIssueSchema,
   detail: z.string().optional()
});

const readyLaunchPreviewSchema = z.object({
   status: z.literal('ok'),
   installId: z.string(),
   name: z.string(),
   store: storeKindSchema.nullable(),
   version: z.string().nullable(),
   executablePath: z.string(),
   frameAffinityAvailable: z.boolean().optional(),
   workingDirectory: z.string(),
   args: z.array(z.string()),
   options: launchOptionsSchema,
   proton: protonLaunchPlanSchema.nullable(),
   startClient: z.enum(['steam', 'oculus']).nullable(),
   warnings: z.array(launchWarningSchema)
});

export const launchPreviewSchema = z.discriminatedUnion('status', [unavailableLaunchPreviewSchema, readyLaunchPreviewSchema]);

export const launchRecordSchema = z.object({
   installId: z.string(),
   launchedAt: z.string(),
   options: launchOptionsSchema
});

const frameAffinityStatusSchema = z.enum(['checking', 'applied', 'skipped', 'incomplete']);
export type FrameAffinityResult = Exclude<z.infer<typeof frameAffinityStatusSchema>, 'checking'>;

export const launchStateSchema = z.object({
   platform: launchPlatformSchema,
   supported: z.boolean(),
   gameRunning: z.boolean().default(false),
   steamFrame: z.boolean().default(false),
   frameAffinity: z.object({ installId: installIdSchema, status: frameAffinityStatusSchema }).optional(),
   lastLaunch: launchRecordSchema.nullable()
});

export const launchResultSchema = z.union([
   z.object({ ok: z.literal(true), value: operationSnapshotSchema }),
   z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) })
]);

export const launchOptionsResultSchema = z.union([
   z.object({ ok: z.literal(true), value: launchOptionsSchema }),
   z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) })
]);

type LaunchPlatform = z.infer<typeof launchPlatformSchema>;
export type LaunchFlag = z.infer<typeof launchFlagSchema>;
export type LaunchEnvironment = z.infer<typeof launchEnvironmentSchema>;
export type LaunchOptions = z.infer<typeof launchOptionsSchema>;
export type LaunchOptionsRequest = z.infer<typeof launchOptionsRequestSchema>;
export type LaunchRequestBody = z.infer<typeof launchRequestBodySchema>;
export type LaunchIssue = z.infer<typeof launchIssueSchema>;
export type LaunchWarning = z.infer<typeof launchWarningSchema>;
type UnavailableLaunchPreview = z.infer<typeof unavailableLaunchPreviewSchema>;
export type ReadyLaunchPreview = z.infer<typeof readyLaunchPreviewSchema>;
export type LaunchPreview = z.infer<typeof launchPreviewSchema>;
export type LaunchRecord = z.infer<typeof launchRecordSchema>;
export type LaunchState = z.infer<typeof launchStateSchema>;
export type TargetUnavailableLaunchPreview = { targetId: TargetId } & UnavailableLaunchPreview;
export type TargetReadyLaunchPreview = { targetId: TargetId } & ReadyLaunchPreview;

export function launchPlatformFor(platform: NodeJS.Platform): LaunchPlatform {
   if (platform === 'win32') return 'windows';
   if (platform === 'linux') return 'linux';
   return 'other';
}

export function launchFlagsFor(platform: LaunchPlatform, steamFrame: boolean, version: string | null): readonly LaunchFlag[] {
   if (steamFrame) return steamFrameLaunchFlags;
   const flags = platformLaunchFlags[platform];
   const game = semver.coerce(version);
   return game && semver.gt(game, '1.29.1') ? flags.filter((flag) => flag !== 'oculus-mode') : flags;
}

export function createDefaultLaunchOptions(): LaunchOptions {
   return { flags: [], args: [], wrapper: [], environment: {}, runAsAdmin: false, closeEncore: false };
}

export function unavailableLaunchPreview(request: { installId: InstallId }, issue: LaunchIssue, detail?: string): UnavailableLaunchPreview {
   const preview: UnavailableLaunchPreview = { status: 'unavailable', installId: request.installId, issue };
   if (detail) preview.detail = detail;
   return preview;
}

export function parseLaunchArgs(input: string): string[] {
   const args: string[] = [];
   let current = '';
   let quote: '"' | "'" | null = null;
   let quoted = false;

   for (const character of input) {
      if (quote) {
         if (character === quote) quote = null;
         else current += character;
         continue;
      }

      if (character === '"' || character === "'") {
         quote = character;
         quoted = true;
         continue;
      }

      if (/\s/.test(character)) {
         if (current || quoted) args.push(current);
         current = '';
         quoted = false;
         continue;
      }

      current += character;
   }

   if (current || quoted) args.push(current);
   return args.filter((arg) => arg.length > 0);
}

export function formatLaunchArgs(args: readonly string[]) {
   return args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg)).join(' ');
}
