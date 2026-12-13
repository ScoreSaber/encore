import { Result } from 'better-result';
import { z } from 'zod';

import { createProblem, type Problem } from '@/lib/errors';
import type { ProfileFile } from '@/modules/profile/contract';
import { mergePlayerData, parsePlayerData } from '@/modules/quest/main/quest-player-data';

import { isDeepStrictEqual } from 'node:util';

const leaderboardSize = 10;
const maxProfileBytes = 64 * 1024 * 1024;

const scoreSchema = z.looseObject({ _score: z.number() });
const leaderboardsSchema = z.looseObject({
   _leaderboardsData: z.array(z.looseObject({ _leaderboardId: z.string(), _scores: z.array(scoreSchema) }))
});

type Leaderboards = z.infer<typeof leaderboardsSchema>;
type Texts = { ancestor: string | null; base: string; incoming: string };

export async function receiveProfile(name: ProfileFile, source: AsyncIterable<Uint8Array>): Promise<Result<Buffer, Problem>> {
   const chunks: Uint8Array[] = [];
   let bytes = 0;
   for await (const chunk of source) {
      bytes += chunk.byteLength;
      if (bytes > maxProfileBytes) return Result.err(createProblem('profile.invalid', { path: name }));
      chunks.push(chunk);
   }
   const contents = Buffer.concat(chunks);
   const text = contents.toString('utf8');
   const valid = name === 'PlayerData.dat' ? Result.isOk(parsePlayerData(text)) : Result.isOk(parseLeaderboards(text));
   return valid ? Result.ok(contents) : Result.err(createProblem('profile.invalid', { path: name }));
}

export function mergeProfile(name: ProfileFile, texts: Texts) {
   if (name === 'PlayerData.dat') {
      const base = parsePlayerData(texts.base);
      const incoming = parsePlayerData(texts.incoming);
      if (Result.isError(base) || Result.isError(incoming)) return null;
      const ancestor = texts.ancestor === null ? null : parsePlayerData(texts.ancestor).unwrapOr(null);
      return finishMerge(texts.base, JSON.stringify(mergePlayerData(base.value, incoming.value, ancestor ? { ancestor } : 'base')));
   }

   const base = parseLeaderboards(texts.base);
   const incoming = parseLeaderboards(texts.incoming);
   if (Result.isError(base) || Result.isError(incoming)) return null;
   return finishMerge(texts.base, JSON.stringify(mergeLeaderboards(base.value, incoming.value)));
}

function finishMerge(baseText: string, text: string) {
   return { text, matchesBase: isDeepStrictEqual(JSON.parse(text), JSON.parse(withoutBom(baseText))) };
}

function parseLeaderboards(text: string) {
   return Result.try(() => leaderboardsSchema.parse(JSON.parse(withoutBom(text))));
}

function mergeLeaderboards(base: Leaderboards, incoming: Leaderboards): Leaderboards {
   const boards = new Map(base._leaderboardsData.map((board) => [board._leaderboardId, board]));
   for (const board of incoming._leaderboardsData) {
      const existing = boards.get(board._leaderboardId);
      if (!existing) {
         boards.set(board._leaderboardId, board);
         continue;
      }
      const scores = new Map([...existing._scores, ...board._scores].map((score) => [JSON.stringify(score), score]));
      boards.set(board._leaderboardId, {
         ...existing,
         _scores: [...scores.values()].sort((first, second) => second._score - first._score).slice(0, leaderboardSize)
      });
   }
   return { ...base, _leaderboardsData: [...boards.values()] };
}

function withoutBom(text: string) {
   return text.replace(/^\uFEFF/, '');
}
