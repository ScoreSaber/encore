import { useRef, type CSSProperties } from 'react';

import { useQuery } from '@tanstack/react-query';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Download } from 'lucide-react';
import { useTranslations } from 'use-intl';

import { ErrorPanel, LoadingPanel } from '@/components/state/state-panel';
import { Button } from '@/components/ui/button';
import { Dialog, DialogCloseButton, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

import type { TargetPlaylistCollectionRequest } from '@/modules/playlists/api';
import type { PlaylistId, PlaylistSongRef } from '@/modules/playlists/contract';
import { playlistDetailQueryOptions } from '@/modules/playlists/renderer/playlist-queries';

export function PlaylistDetailDialog({
   request,
   playlistId,
   onOpenChange,
   onInstallMissing
}: {
   request: TargetPlaylistCollectionRequest;
   playlistId: PlaylistId | null;
   onOpenChange: (open: boolean) => void;
   onInstallMissing: (playlistId: PlaylistId) => void;
}) {
   if (playlistId === null) return null;

   return <OpenPlaylistDetailDialog request={request} playlistId={playlistId} onOpenChange={onOpenChange} onInstallMissing={onInstallMissing} />;
}

function OpenPlaylistDetailDialog({
   request,
   playlistId,
   onOpenChange,
   onInstallMissing
}: {
   request: TargetPlaylistCollectionRequest;
   playlistId: PlaylistId;
   onOpenChange: (open: boolean) => void;
   onInstallMissing: (playlistId: PlaylistId) => void;
}) {
   const t = useTranslations('playlists.detail');
   const { targetId, installId } = request;
   const detailQuery = useQuery(playlistDetailQueryOptions({ targetId, installId, playlistId }));
   const detail = detailQuery.data;
   const status = detailQuery.isError || detail === null ? 'error' : detailQuery.isPending ? 'loading' : 'ready';

   return (
      <Dialog open onOpenChange={onOpenChange}>
         <DialogContent className="flex h-[85dvh] flex-col overflow-hidden sm:grid sm:h-auto sm:max-w-2xl sm:overflow-y-auto">
            <DialogHeader className="shrink-0">
               <DialogTitle>{detail?.title || t('title')}</DialogTitle>
               <DialogDescription>{detail ? t('by', { author: detail.author || t('unknownAuthor') }) : t('description')}</DialogDescription>
            </DialogHeader>

            <div className="flex min-h-0 flex-1 flex-col gap-2 sm:h-96 sm:flex-none">
               {status === 'loading' ? (
                  <LoadingPanel />
               ) : status === 'error' || !detail ? (
                  <ErrorPanel message={t('loadError')} onRetry={() => void detailQuery.refetch()} />
               ) : (
                  <>
                     {detail.description ? <p className="text-muted-foreground shrink-0 text-sm break-words">{detail.description}</p> : null}
                     {detail.problem ? <p className="shrink-0 text-sm break-words">{detail.problem.message}</p> : null}

                     <p className="text-muted-foreground shrink-0 text-sm">
                        {t('summary', { count: detail.songCount, missing: detail.missingCount })}
                     </p>

                     <VirtualSongList songs={detail.songs} />
                  </>
               )}
            </div>

            <DialogFooter className="shrink-0">
               {status === 'ready' && detail && detail.missingCount > 0 ? (
                  <Button
                     type="button"
                     size="sm"
                     className="sm:mr-auto"
                     disabled={detailQuery.isFetching}
                     onClick={() => onInstallMissing(detail.id)}
                  >
                     <Download data-icon="inline-start" />
                     {t('installMissing', { count: detail.missingCount })}
                  </Button>
               ) : null}

               <DialogCloseButton onClick={() => onOpenChange(false)} />
            </DialogFooter>
         </DialogContent>
      </Dialog>
   );
}

function VirtualSongList({ songs }: { songs: PlaylistSongRef[] }) {
   const scrollRef = useRef<HTMLDivElement>(null);
   const virtualizer = useVirtualizer({
      count: songs.length,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => 58,
      getItemKey: (index) => `${songs[index]?.hash ?? songs[index]?.key ?? 'song'}-${index}`,
      overscan: 8
   });

   const listStyle: CSSProperties & { '--virtual-height': string } = {
      '--virtual-height': `${virtualizer.getTotalSize()}px`
   };

   return (
      <div ref={scrollRef} className="min-h-0 flex-1 overflow-y-auto sm:max-h-72">
         <div className="h-virtual relative w-full" style={listStyle}>
            {virtualizer.getVirtualItems().map((item) => {
               const song = songs[item.index];
               if (!song) return null;
               const itemStyle: CSSProperties & { '--virtual-start': string } = {
                  '--virtual-start': `${item.start}px`
               };

               return (
                  <div
                     key={item.key}
                     ref={virtualizer.measureElement}
                     data-index={item.index}
                     className="translate-y-virtual absolute top-0 left-0 w-full pb-2"
                     style={itemStyle}
                  >
                     <SongRow song={song} />
                  </div>
               );
            })}
         </div>
      </div>
   );
}

function SongRow({ song }: { song: PlaylistSongRef }) {
   const t = useTranslations('playlists.detail');

   return (
      <div className="flex items-center gap-3 rounded-md border p-2">
         <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
               <span className="font-medium">{song.songName || song.key || song.hash || t('unknownSong')}</span>
               {song.installed ? null : <span className="text-status-warning text-xs">{t('missing')}</span>}
               {!song.installed && !song.hash ? <span className="text-muted-foreground text-xs">{t('noHash')}</span> : null}
            </div>
            <div className="text-muted-foreground truncate text-xs">
               {song.levelAuthorName || t('unknownMapper')}
               {song.difficulties.length > 0 ? ` - ${t('difficulties', { count: song.difficulties.length })}` : ''}
            </div>
         </div>
      </div>
   );
}
