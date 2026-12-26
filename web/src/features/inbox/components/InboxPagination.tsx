import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button, Select } from '@/common/components';

export interface InboxPaginationProps {
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
  isFetching: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
}

const pageSizeOptions = [12, 24, 48] as const;

export function InboxPagination({
  page,
  pageSize,
  totalCount,
  totalPages,
  hasNextPage,
  isFetching,
  onPageChange,
  onPageSizeChange,
}: InboxPaginationProps) {
  if (totalCount === 0) return null;

  const start = (page - 1) * pageSize + 1;
  const end = Math.min(page * pageSize, totalCount);
  const safeTotalPages = Math.max(1, totalPages);
  const selectableSizes = pageSizeOptions.includes(pageSize as 12 | 24 | 48)
    ? pageSizeOptions
    : [pageSize, ...pageSizeOptions].sort((a, b) => a - b);

  return (
    <nav
      aria-label="Paginación de inbox"
      className="flex flex-col gap-3 border-t border-border-subtle pt-4 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
        <span className="tabular-nums">
          Mostrando {start} a {end} de {totalCount}
        </span>

        <label className="inline-flex items-center gap-2">
          <span className="text-text-muted">Por página</span>
          <Select
            aria-label="Ítems por página"
            value={String(pageSize)}
            disabled={isFetching}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
            className="h-8 w-20 text-xs tabular-nums"
          >
            {selectableSizes.map((size) => (
              <option key={size} value={String(size)}>
                {size}
              </option>
            ))}
          </Select>
        </label>
      </div>

      <div className="flex items-center gap-2">
        <Button
          variant="secondary"
          size="sm"
          disabled={page <= 1 || isFetching}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Anterior</span>
        </Button>

        <span className="px-2 text-xs text-text-secondary tabular-nums">
          Página {page} de {safeTotalPages}
        </span>

        <Button
          variant="secondary"
          size="sm"
          disabled={!hasNextPage || isFetching}
          onClick={() => onPageChange(page + 1)}
        >
          <span>Siguiente</span>
          <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </Button>
      </div>
    </nav>
  );
}