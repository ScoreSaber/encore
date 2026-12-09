'use client';

import { useRef, useState, type CSSProperties } from 'react';

import {
   columnResizingFeature,
   columnSizingFeature,
   createSortedRowModel,
   flexRender,
   functionalUpdate,
   metaHelper,
   rowSortingFeature,
   sortFns,
   tableFeatures,
   useTable,
   type ColumnDef,
   type Row,
   type RowData,
   type SortingState
} from '@tanstack/react-table';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';

import { TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/components/utils';

import { readTableSorting, writeTableSorting } from '@/renderer/collection/table-sort';

type DataTableColumnMeta = { className?: string; cellClassName?: string; flex?: boolean; control?: boolean };
type DataTableStyle = CSSProperties & {
   '--data-table-height'?: string;
   '--data-table-min-width'?: string;
   '--data-table-column-width'?: string;
};

const features = tableFeatures({
   columnMeta: metaHelper<DataTableColumnMeta>(),
   columnResizingFeature,
   columnSizingFeature,
   rowSortingFeature,
   sortFns,
   sortedRowModel: createSortedRowModel()
});

export type DataTableColumn<T extends RowData> = ColumnDef<typeof features, T>;

type SortLabel = NonNullable<React.AriaAttributes['aria-sort']>;

type SortLabels = {
   asc: SortLabel;
   desc: SortLabel;
   false: SortLabel;
};

const sortLabels: SortLabels = {
   asc: 'ascending',
   desc: 'descending',
   false: 'none'
};

export function DataTable<T extends RowData>({
   columns,
   data,
   getRowId,
   label,
   tableId,
   defaultSorting = [],
   rowHeight = 48,
   rowProps,
   virtual = true,
   className
}: {
   columns: DataTableColumn<T>[];
   data: T[];
   getRowId: (item: T) => string;
   label: string;
   tableId?: string;
   defaultSorting?: SortingState;
   rowHeight?: number;
   rowProps?: (item: T) => Omit<React.ComponentProps<'tr'>, 'style'>;
   virtual?: boolean;
   className?: string;
}) {
   const scrollRef = useRef<HTMLDivElement>(null);
   const [sorting, setSorting] = useState<SortingState>(() => {
      const remembered = tableId ? readTableSorting(tableId) : [];
      return remembered.length > 0 ? remembered : defaultSorting;
   });
   const table = useTable({
      features,
      data,
      columns,
      state: { sorting },
      onSortingChange: (updater) => {
         const next = functionalUpdate(updater, sorting);

         setSorting(next);
         if (tableId) writeTableSorting(tableId, next);
         scrollRef.current?.scrollTo({ top: 0 });
      },
      getRowId,
      columnResizeMode: 'onChange',
      defaultColumn: { size: 160, minSize: 64 }
   });
   const rows = table.getRowModel().rows;
   const leafColumns = table.getAllLeafColumns();
   const resizing = table.state.columnResizing.isResizingColumn !== false;

   const virtualizer = useVirtualizer({
      count: virtual ? rows.length : 0,
      getScrollElement: () => scrollRef.current,
      estimateSize: () => rowHeight,
      overscan: 12
   });
   const virtualRows = virtualizer.getVirtualItems();
   const lastRow = virtualRows.at(-1);
   const paddingTop = virtualRows[0]?.start ?? 0;
   const paddingBottom = lastRow ? virtualizer.getTotalSize() - lastRow.end : 0;
   const paddingTopStyle: DataTableStyle = { '--data-table-height': `${paddingTop}px` };
   const paddingBottomStyle: DataTableStyle = { '--data-table-height': `${paddingBottom}px` };
   const tableStyle: DataTableStyle = { '--data-table-min-width': `${table.getTotalSize()}px` };

   const renderRow = (row: Row<typeof features, T>, height: number | undefined) => {
      const extra = rowProps?.(row.original);
      const rowStyle: DataTableStyle = { '--data-table-height': height === undefined ? undefined : `${height}px` };

      return (
         <TableRow key={row.id} {...extra} className={cn('h-(--data-table-height)', extra?.className)} style={rowStyle}>
            {row.getAllCells().map((cell) => {
               const meta = cell.column.columnDef.meta;

               return (
                  <TableCell key={cell.id} className={cn(meta?.control ? undefined : 'truncate', meta?.className, meta?.cellClassName)}>
                     {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
               );
            })}
         </TableRow>
      );
   };

   return (
      <div ref={scrollRef} className={cn('overflow-auto rounded-md border', virtual && 'min-h-0 flex-1', className)}>
         <table
            data-slot="table"
            aria-label={label}
            className={cn('w-full min-w-(--data-table-min-width) table-fixed caption-bottom text-sm', resizing && 'select-none')}
            style={tableStyle}
         >
            <colgroup>
               {leafColumns.map((column) => {
                  const columnStyle: DataTableStyle = {
                     '--data-table-column-width': column.columnDef.meta?.flex ? undefined : `${column.getSize()}px`
                  };
                  return <col key={column.id} className="w-(--data-table-column-width)" style={columnStyle} />;
               })}
            </colgroup>

            <TableHeader className="bg-card sticky top-0 z-10">
               {table.getHeaderGroups().map((group) => (
                  <TableRow key={group.id}>
                     {group.headers.map((header) => {
                        const direction = header.column.getIsSorted();

                        return (
                           <TableHead
                              key={header.id}
                              aria-sort={header.column.getCanSort() ? sortLabels[`${direction}`] : undefined}
                              className={cn(
                                 'relative',
                                 header.column.columnDef.meta?.control ? undefined : 'truncate',
                                 header.column.columnDef.meta?.className
                              )}
                           >
                              {header.isPlaceholder ? null : header.column.getCanSort() ? (
                                 <button
                                    type="button"
                                    className="hover:text-foreground/70 inline-flex max-w-full cursor-default items-center gap-1"
                                    onClick={header.column.getToggleSortingHandler()}
                                 >
                                    <span className="truncate">{flexRender(header.column.columnDef.header, header.getContext())}</span>
                                    {direction === 'asc' ? (
                                       <ArrowUp className="size-3.5 shrink-0" />
                                    ) : direction === 'desc' ? (
                                       <ArrowDown className="size-3.5 shrink-0" />
                                    ) : (
                                       <ChevronsUpDown className="size-3.5 shrink-0 opacity-30" />
                                    )}
                                 </button>
                              ) : (
                                 flexRender(header.column.columnDef.header, header.getContext())
                              )}

                              {header.column.getCanResize() ? (
                                 <span
                                    role="separator"
                                    aria-orientation="vertical"
                                    aria-label={`${label}: resize column`}
                                    tabIndex={0}
                                    data-resizing={header.column.getIsResizing() ? '' : undefined}
                                    className="hover:bg-primary data-[resizing]:bg-primary absolute inset-y-1 right-0 w-1.5 cursor-col-resize touch-none rounded-full select-none"
                                    onMouseDown={header.getResizeHandler()}
                                    onTouchStart={header.getResizeHandler()}
                                    onDoubleClick={() => header.column.resetSize()}
                                 />
                              ) : null}
                           </TableHead>
                        );
                     })}
                  </TableRow>
               ))}
            </TableHeader>

            <TableBody>
               {paddingTop > 0 ? (
                  <tr aria-hidden="true">
                     <td colSpan={leafColumns.length} className="h-(--data-table-height)" style={paddingTopStyle} />
                  </tr>
               ) : null}

               {virtual
                  ? virtualRows.map((virtualRow) => {
                       const row = rows[virtualRow.index];

                       return row ? renderRow(row, rowHeight) : null;
                    })
                  : rows.map((row) => renderRow(row, undefined))}

               {paddingBottom > 0 ? (
                  <tr aria-hidden="true">
                     <td colSpan={leafColumns.length} className="h-(--data-table-height)" style={paddingBottomStyle} />
                  </tr>
               ) : null}
            </TableBody>
         </table>
      </div>
   );
}
