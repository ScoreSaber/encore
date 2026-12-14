import { defineDomainApi, targetDownload, targetProcedure, targetUpload } from '@/lib/api';
import { profileFileRequestSchema, profileRequestSchema, profileStatusSchema, profileWriteSchema } from '@/modules/profile/contract';

export const profileApi = defineDomainApi(
   'profile',
   { status: targetProcedure({ capability: 'manage-maps', input: profileRequestSchema, output: profileStatusSchema }) },
   {
      uploads: { write: targetUpload({ capability: 'manage-maps', input: profileWriteSchema }) },
      downloads: { read: targetDownload({ capability: 'manage-maps', input: profileFileRequestSchema }) }
   }
);
