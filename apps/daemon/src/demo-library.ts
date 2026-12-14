import type { InstallDetail } from '@/modules/installs/contract';
import { createDefaultLaunchOptions } from '@/modules/launch/contract';
import type { BeatSaverMapSummary, LocalMapSummary } from '@/modules/maps/contract';
import type { CatalogModelSummary, LocalModelSummary } from '@/modules/models/contract';
import type { ModIndex } from '@/modules/mods/main/mod-index';
import type { ModScan } from '@/modules/mods/main/mod-scan';
import type { PlaylistDetail } from '@/modules/playlists/contract';

export const installRoot = 'C:\\Games\\Beat Saber';
export const gameVersion = '1.40.8';

export function createDemoLibrary() {
   const now = new Date().toISOString();
   const installs = [1, 2].map((number) => {
      const path = installRoot + '\\' + number;
      const detail: InstallDetail = {
         id: 'demo-' + number,
         name: number === 1 ? gameVersion : gameVersion + ' (2)',
         version: gameVersion,
         store: 'steam',
         source: 'store',
         path,
         color: null,
         pinned: false,
         status: 'ready',
         aliases: [],
         createdAt: now,
         updatedAt: now
      };
      const scan: ModScan = { installed: new Map(), external: [], bsipaInstalled: false };
      const tracks = new Map<string, BeatSaverMapSummary>();
      const mapsPath = path + '\\Beat Saber_Data\\CustomLevels';
      const playlistsPath = path + '\\Playlists';
      const lists = new Map<string, PlaylistDetail>();

      function maps() {
         return [...tracks.values()].map<LocalMapSummary>((track) => ({
            id: track.hash,
            hash: track.hash,
            title: track.title,
            subTitle: track.subTitle,
            artist: track.artist,
            mappers: [track.mapper],
            bpm: track.bpm,
            durationSeconds: track.durationSeconds,
            difficulties: track.difficulties,
            path: mapsPath + '\\' + track.key,
            folderName: track.key,
            coverFileName: track.coverUrl ? track.hash : null,
            sizeBytes: 0,
            updatedAt: track.publishedAt ?? now,
            isDuplicate: false
         }));
      }

      function playlists() {
         return [...lists.values()].map((list) => {
            const songs = list.songs.map((song) => ({ ...song, installed: song.hash !== null && tracks.has(song.hash) }));
            return { ...list, songs, missingCount: songs.filter((song) => !song.installed).length };
         });
      }

      return {
         detail,
         options: createDefaultLaunchOptions(),
         scan,
         tracks,
         mapsPath,
         maps,
         models: new Map<string, LocalModelSummary>(),
         modelResults: new Map<string, CatalogModelSummary>(),
         playlistsPath,
         lists,
         playlists
      };
   });
   let index: ModIndex | undefined;

   function install(installId: string) {
      const entry = installs.find((item) => item.detail.id === installId);
      if (!entry) throw new Error('Unknown demo installation');
      return entry;
   }

   function modContext(installId: string) {
      if (!index) throw new Error('No mod catalogue loaded');
      return { ...install(installId), index };
   }

   return {
      installs,
      install,
      modContext,
      setIndex(next: ModIndex) {
         index = next;
      }
   };
}
