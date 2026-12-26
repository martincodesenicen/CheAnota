import {
  Archive,
  Check,
  CheckSquare,
  Clock,
  Folder,
  Link2,
  RotateCcw,
  StickyNote,
  Tag,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router';
import type { InboxItem, ItemStatus, ItemType } from '@/common/api/types';
import { Badge, Button, Skeleton } from '@/common/components';
import {
  extractHostname,
  formatDateInTimeZone,
  isSafeHttpUrl,
} from '@/common/lib/format';
import {
  classificationStatusLabels,
  classificationStatusTones,
  itemStatusLabels,
  itemStatusTones,
  itemTypeLabels,
} from '../labels';
import type { InboxViewMode } from './InboxFiltersBar';

export interface PendingStatusAction {
  id: string;
  status: ItemStatus;
}

export interface InboxItemListProps {
  items: InboxItem[];
  viewMode: InboxViewMode;
  timeZoneId: string;
  pendingStatus: PendingStatusAction | null;
  deletingId: string | null;
  onChangeStatus: (id: string, status: ItemStatus) => void;
  onRequestDelete: (item: InboxItem) => void;
  onFilterByTag: (tag: string) => void;
  onFilterByList: (listName: string) => void;
}

function TypeIcon({ type }: { type: ItemType }) {
  if (type === 'Task') {
    return <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (type === 'Link') {
    return <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <StickyNote className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

function isItemOverdue(item: InboxItem): boolean {
  if (item.status !== 'Pending' || !item.dueDateUtc) return false;
  const dueMs = Date.parse(item.dueDateUtc);
  return !Number.isNaN(dueMs) && dueMs < Date.now();
}

function ItemActions({
  item,
  pendingStatus,
  deletingId,
  onChangeStatus,
  onRequestDelete,
}: {
  item: InboxItem;
  pendingStatus: PendingStatusAction | null;
  deletingId: string | null;
  onChangeStatus: (id: string, status: ItemStatus) => void;
  onRequestDelete: (item: InboxItem) => void;
}) {
  const isBusy = pendingStatus?.id === item.id || deletingId === item.id;
  const primaryStatus: ItemStatus = item.status === 'Pending' ? 'Completed' : 'Pending';
  const secondaryStatus: ItemStatus = item.status === 'Archived' ? 'Completed' : 'Archived';

  const isPrimaryLoading =
    pendingStatus?.id === item.id && pendingStatus.status === primaryStatus;
  const isSecondaryLoading =
    pendingStatus?.id === item.id && pendingStatus.status === secondaryStatus;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        variant="ghost"
        size="icon"
        disabled={isBusy}
        onClick={() => onRequestDelete(item)}
        aria-label={`Eliminar ${item.title}`}
        title="Eliminar"
        className="h-8 w-8 text-text-muted hover:text-danger-text"
      >
        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>

      <Button
        variant="ghost"
        size="sm"
        loading={isSecondaryLoading}
        disabled={isBusy}
        onClick={() => onChangeStatus(item.id, secondaryStatus)}
      >
        {!isSecondaryLoading &&
          (secondaryStatus === 'Archived' ? (
            <Archive className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ))}
        <span>{secondaryStatus === 'Archived' ? 'Archivar' : 'Completar'}</span>
      </Button>

      <Button
        variant="secondary"
        size="sm"
        loading={isPrimaryLoading}
        disabled={isBusy}
        onClick={() => onChangeStatus(item.id, primaryStatus)}
      >
        {!isPrimaryLoading &&
          (primaryStatus === 'Completed' ? (
            <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ))}
        <span>
          {primaryStatus === 'Completed'
            ? 'Completar'
            : item.status === 'Archived'
              ? 'Restaurar'
              : 'Reabrir'}
        </span>
      </Button>
    </div>
  );
}

function InboxGridCard({
  item,
  timeZoneId,
  pendingStatus,
  deletingId,
  onChangeStatus,
  onRequestDelete,
  onFilterByTag,
  onFilterByList,
}: {
  item: InboxItem;
  timeZoneId: string;
  pendingStatus: PendingStatusAction | null;
  deletingId: string | null;
  onChangeStatus: (id: string, status: ItemStatus) => void;
  onRequestDelete: (item: InboxItem) => void;
  onFilterByTag: (tag: string) => void;
  onFilterByList: (listName: string) => void;
}) {
  const safeUrl = isSafeHttpUrl(item.url) ? item.url : null;
  const hostname = extractHostname(safeUrl);
  const overdue = isItemOverdue(item);

  return (
    <article className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4 transition-colors hover:border-border-strong">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge tone="neutral" className="gap-1">
          <TypeIcon type={item.type} />
          <span>{itemTypeLabels[item.type]}</span>
        </Badge>

        {item.status !== 'Pending' && (
          <Badge tone={itemStatusTones[item.status]}>
            {itemStatusLabels[item.status]}
          </Badge>
        )}

        {item.classificationStatus !== 'Classified' && (
          <Badge tone={classificationStatusTones[item.classificationStatus]}>
            {classificationStatusLabels[item.classificationStatus]}
          </Badge>
        )}
      </div>

      <div className="space-y-1">
        <h2 className="text-sm font-semibold leading-snug text-text-primary">
          <Link
            to={`/inbox/${item.id}`}
            className="hover:text-accent-text hover:underline"
          >
            {item.title}
          </Link>
        </h2>
        {item.summary && (
          <p className="line-clamp-2 text-sm text-text-secondary">{item.summary}</p>
        )}
      </div>

      {safeUrl && hostname && (
        <a
          href={safeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex w-fit max-w-full items-center gap-1.5 font-mono text-xs text-accent-text hover:underline"
        >
          <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{hostname}</span>
        </a>
      )}

      {(item.dueDateUtc || item.listName || item.tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-secondary">
          {item.dueDateUtc && (
            <span
              className={
                overdue
                  ? 'inline-flex items-center gap-1 font-medium text-danger-text tabular-nums'
                  : 'inline-flex items-center gap-1 text-text-secondary tabular-nums'
              }
            >
              <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{formatDateInTimeZone(item.dueDateUtc, timeZoneId, true)}</span>
            </span>
          )}

          {item.listName && (
            <button
              type="button"
              onClick={() => onFilterByList(item.listName!)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-1.5 py-0.5 transition-colors hover:border-border-strong hover:text-text-primary cursor-pointer"
            >
              <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{item.listName}</span>
            </button>
          )}

          {item.tags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onFilterByTag(tag)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-hover px-1.5 py-0.5 transition-colors hover:border-border-strong hover:text-text-primary cursor-pointer"
            >
              <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{tag}</span>
            </button>
          ))}

          {item.tags.length > 4 && (
            <span className="text-xs text-text-muted tabular-nums">
              +{item.tags.length - 4}
            </span>
          )}
        </div>
      )}

      <div className="mt-auto flex items-center justify-end border-t border-border-subtle pt-3">
        <ItemActions
          item={item}
          pendingStatus={pendingStatus}
          deletingId={deletingId}
          onChangeStatus={onChangeStatus}
          onRequestDelete={onRequestDelete}
        />
      </div>
    </article>
  );
}

function InboxListRow({
  item,
  timeZoneId,
  pendingStatus,
  deletingId,
  onChangeStatus,
  onRequestDelete,
  onFilterByTag,
  onFilterByList,
}: {
  item: InboxItem;
  timeZoneId: string;
  pendingStatus: PendingStatusAction | null;
  deletingId: string | null;
  onChangeStatus: (id: string, status: ItemStatus) => void;
  onRequestDelete: (item: InboxItem) => void;
  onFilterByTag: (tag: string) => void;
  onFilterByList: (listName: string) => void;
}) {
  const safeUrl = isSafeHttpUrl(item.url) ? item.url : null;
  const hostname = extractHostname(safeUrl);
  const overdue = isItemOverdue(item);

  return (
    <article className="flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-hover/40 lg:flex-row lg:items-center lg:justify-between lg:gap-4">
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" className="gap-1">
            <TypeIcon type={item.type} />
            <span>{itemTypeLabels[item.type]}</span>
          </Badge>

          <Link
            to={`/inbox/${item.id}`}
            className="min-w-0 truncate text-sm font-semibold text-text-primary hover:text-accent-text hover:underline"
          >
            {item.title}
          </Link>

          {item.status !== 'Pending' && (
            <Badge tone={itemStatusTones[item.status]}>
              {itemStatusLabels[item.status]}
            </Badge>
          )}

          {item.classificationStatus !== 'Classified' && (
            <Badge tone={classificationStatusTones[item.classificationStatus]}>
              {classificationStatusLabels[item.classificationStatus]}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-text-secondary">
          {safeUrl && hostname && (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-mono text-accent-text hover:underline"
            >
              <Link2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{hostname}</span>
            </a>
          )}

          {item.dueDateUtc && (
            <span
              className={
                overdue
                  ? 'inline-flex items-center gap-1 font-medium text-danger-text tabular-nums'
                  : 'inline-flex items-center gap-1 tabular-nums'
              }
            >
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{formatDateInTimeZone(item.dueDateUtc, timeZoneId, true)}</span>
            </span>
          )}

          {item.listName && (
            <button
              type="button"
              onClick={() => onFilterByList(item.listName!)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-canvas px-1.5 py-0.5 transition-colors hover:border-border-strong hover:text-text-primary cursor-pointer"
            >
              <Folder className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{item.listName}</span>
            </button>
          )}

          {item.tags.slice(0, 4).map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onFilterByTag(tag)}
              className="inline-flex items-center gap-1 rounded border border-border-subtle bg-hover px-1.5 py-0.5 transition-colors hover:border-border-strong hover:text-text-primary cursor-pointer"
            >
              <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{tag}</span>
            </button>
          ))}

          {item.tags.length > 4 && (
            <span className="text-text-muted tabular-nums">+{item.tags.length - 4}</span>
          )}

          <span className="text-text-muted tabular-nums">
            {formatDateInTimeZone(item.createdAtUtc, timeZoneId, false)}
          </span>
        </div>
      </div>

      <div className="shrink-0">
        <ItemActions
          item={item}
          pendingStatus={pendingStatus}
          deletingId={deletingId}
          onChangeStatus={onChangeStatus}
          onRequestDelete={onRequestDelete}
        />
      </div>
    </article>
  );
}

export function InboxItemList({
  items,
  viewMode,
  timeZoneId,
  pendingStatus,
  deletingId,
  onChangeStatus,
  onRequestDelete,
  onFilterByTag,
  onFilterByList,
}: InboxItemListProps) {
  if (viewMode === 'list') {
    return (
      <div className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface">
        {items.map((item) => (
          <InboxListRow
            key={item.id}
            item={item}
            timeZoneId={timeZoneId}
            pendingStatus={pendingStatus}
            deletingId={deletingId}
            onChangeStatus={onChangeStatus}
            onRequestDelete={onRequestDelete}
            onFilterByTag={onFilterByTag}
            onFilterByList={onFilterByList}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {items.map((item) => (
        <InboxGridCard
          key={item.id}
          item={item}
          timeZoneId={timeZoneId}
          pendingStatus={pendingStatus}
          deletingId={deletingId}
          onChangeStatus={onChangeStatus}
          onRequestDelete={onRequestDelete}
          onFilterByTag={onFilterByTag}
          onFilterByList={onFilterByList}
        />
      ))}
    </div>
  );
}

export function InboxListSkeleton({ viewMode }: { viewMode: InboxViewMode }) {
  if (viewMode === 'list') {
    return (
      <div
        aria-busy="true"
        aria-label="Cargando elementos del inbox"
        className="divide-y divide-border-subtle rounded-lg border border-border-subtle bg-surface"
      >
        {[0, 1, 2, 3, 4, 5].map((index) => (
          <div
            key={index}
            className="flex flex-col gap-3 px-4 py-3.5 lg:flex-row lg:items-center lg:justify-between"
          >
            <div className="flex-1 space-y-2">
              <div className="flex items-center gap-2">
                <Skeleton className="h-5 w-16" />
                <Skeleton className="h-4 w-56" />
              </div>
              <div className="flex items-center gap-3">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-3.5 w-20" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-8 w-8" />
              <Skeleton className="h-8 w-24" />
              <Skeleton className="h-8 w-28" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      aria-busy="true"
      aria-label="Cargando elementos del inbox"
      className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div
          key={index}
          className="space-y-3 rounded-lg border border-border-subtle bg-surface p-4"
        >
          <div className="flex items-center gap-2">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-20" />
          </div>
          <div className="space-y-2">
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-2/3" />
          </div>
          <div className="flex justify-end gap-2 border-t border-border-subtle pt-3">
            <Skeleton className="h-8 w-8" />
            <Skeleton className="h-8 w-24" />
            <Skeleton className="h-8 w-28" />
          </div>
        </div>
      ))}
    </div>
  );
}