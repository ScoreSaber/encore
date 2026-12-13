import { z } from 'zod';

import { installIdSchema } from '@/modules/installs/contract';

export const profileFileSchema = z.enum(['PlayerData.dat', 'LocalLeaderboards.dat', 'LocalDailyLeaderboards.dat']);
export const profileRequestSchema = z.object({ installId: installIdSchema });
export const profileFileRequestSchema = profileRequestSchema.extend({ name: profileFileSchema });
export const profileWriteSchema = profileFileRequestSchema.extend({ expected: z.string() });
export const profileStatusSchema = z.object({ files: z.array(profileFileSchema), problem: z.string().nullable() });

export type ProfileFile = z.infer<typeof profileFileSchema>;
export type ProfileRequest = z.infer<typeof profileRequestSchema>;
export type ProfileFileRequest = z.infer<typeof profileFileRequestSchema>;
export type ProfileWrite = z.infer<typeof profileWriteSchema>;
export type ProfileStatus = z.infer<typeof profileStatusSchema>;
