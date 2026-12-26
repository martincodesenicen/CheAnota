import { LayoutGrid, List, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type {
  ClassificationStatus,
  ItemStatus,
  ItemType,
  TagItem,
} from '@/common/api/types';
import { Button, Input, Label, Select } from '@/common/components';
import { cn } from '@/common/lib/cn';
import { normalizeTagInput } from '@/common/lib/format';
import type { InboxListFilters } from '../api';
import {
  classificationStatusLabels,
  classificationStatusOptions,
  itemStatusLabels,
  itemStatusOptions,
  itemTypeLabels,
  itemTypeOptions,
} from '../labels';

export type InboxViewMode = 'grid' | 'list';

export interface InboxFiltersBarProps {
  filters: InboxListFilters;
  tags: TagItem[];
  viewMode: InboxViewMode;
  onViewModeChange: (mode: InboxViewMode) => void;
  onUpdateFilters: (patch: Partial<InboxListFilters>) => void;
  onClearAll: () => void;
}

interface FilterChip {
  key: string;
  label: string;
  onRemove: () => void;
}

export function InboxFiltersBar({
  filters,
  tags,
  viewMode,
  onViewModeChange,
  onUpdateFilters,
  onClearAll,
}: InboxFiltersBarProps) {
  const [tagDraft, setTagDraft] = useState(filters.tag ?? '');
  const [listDraft, setListDraft] = useState(filters.list ?? '');
  const tagTimerRef = useRef<number | null>(null);
  const listTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (tagTimerRef.current !== null) {
      window.clearTimeout(tagTimerRef.current);
      tagTimerRef.current = null;
    }
    setTagDraft(filters.tag ?? '');
  }, [filters.tag]);

  useEffect(() => {
    if (listTimerRef.current !== null) {
      window.clearTimeout(listTimerRef.current);
      listTimerRef.current = null;
    }
    setListDraft(filters.list ?? '');
  }, [filters.list]);

  useEffect(() => {
    return () => {
      if (tagTimerRef.current !== null) window.clearTimeout(tagTimerRef.current);
      if (listTimerRef.current !== null) window.clearTimeout(listTimerRef.current);
    };
  }, []);

  function commitTag(raw: string) {
    const normalized = normalizeTagInput(raw).slice(0, 64);
    const current = filters.tag ?? '';
    if (normalized === current) return;
    onUpdateFilters({ tag: normalized || undefined, page: 1 });
  }

  function commitList(raw: string) {
    const trimmed = raw.trim().slice(0, 100);
    const current = filters.list ?? '';
    if (trimmed === current) return;
    onUpdateFilters({ list: trimmed || undefined, page: 1 });
  }

  function handleTagChange(value: string) {
    setTagDraft(value);
    if (tagTimerRef.current !== null) window.clearTimeout(tagTimerRef.current);

    const normalized = normalizeTagInput(value);
    const matchesKnownTag =
      normalized.length > 0 && tags.some((tag) => tag.name === normalized);

    if (value.trim() === '' || matchesKnownTag) {
      commitTag(value);
      return;
    }

    tagTimerRef.current = window.setTimeout(() => {
      commitTag(value);
      tagTimerRef.current = null;
    }, 350);
  }

  function handleListChange(value: string) {
    setListDraft(value);
    if (listTimerRef.current !== null) window.clearTimeout(listTimerRef.current);

    if (value.trim() === '') {
      commitList('');
      return;
    }

    listTimerRef.current = window.setTimeout(() => {
      commitList(value);
      listTimerRef.current = null;
    }, 350);
  }

  function handleTagKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (tagTimerRef.current !== null) {
        window.clearTimeout(tagTimerRef.current);
        tagTimerRef.current = null;
      }
      commitTag(tagDraft);
    }
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (listTimerRef.current !== null) {
        window.clearTimeout(listTimerRef.current);
        listTimerRef.current = null;
      }
      commitList(listDraft);
    }
  }

  const activeChips: FilterChip[] = [];
  if (filters.q) {
    activeChips.push({
      key: 'q',
      label: `Búsqueda: ${filters.q}`,
      onRemove: () => onUpdateFilters({ q: undefined, page: 1 }),
    });
  }
  if (filters.type) {
    activeChips.push({
      key: 'type',
      label: `Tipo: ${itemTypeLabels[filters.type]}`,
      onRemove: () => onUpdateFilters({ type: undefined, page: 1 }),
    });
  }
  if (filters.status) {
    activeChips.push({
      key: 'status',
      label: `Estado: ${itemStatusLabels[filters.status]}`,
      onRemove: () => onUpdateFilters({ status: undefined, page: 1 }),
    });
  }
  if (filters.classificationStatus) {
    activeChips.push({
      key: 'classificationStatus',
      label: `Clasificación: ${classificationStatusLabels[filters.classificationStatus]}`,
      onRemove: () => onUpdateFilters({ classificationStatus: undefined, page: 1 }),
    });
  }
  if (filters.tag) {
    activeChips.push({
      key: 'tag',
      label: `Etiqueta: ${filters.tag}`,
      onRemove: () => onUpdateFilters({ tag: undefined, page: 1 }),
    });
  }
  if (filters.list) {
    activeChips.push({
      key: 'list',
      label: `Lista: ${filters.list}`,
      onRemove: () => onUpdateFilters({ list: undefined, page: 1 }),
    });
  }

  return (
    <section
      aria-label="Filtros y vista de inbox"
      className="space-y-3 rounded-lg border border-border-subtle bg-surface p-3.5"
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(5,minmax(0,1fr))_auto] lg:items-end">
        <div className="space-y-1">
          <Label htmlFor="filter-type">Tipo</Label>
          <Select
            id="filter-type"
            value={filters.type ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              onUpdateFilters({
                type: value ? (value as ItemType) : undefined,
                page: 1,
              });
            }}
          >
            <option value="">Todos</option>
            {itemTypeOptions.map((option) => (
              <option key={option} value={option}>
                {itemTypeLabels[option]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-status">Estado</Label>
          <Select
            id="filter-status"
            value={filters.status ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              onUpdateFilters({
                status: value ? (value as ItemStatus) : undefined,
                page: 1,
              });
            }}
          >
            <option value="">Todos</option>
            {itemStatusOptions.map((option) => (
              <option key={option} value={option}>
                {itemStatusLabels[option]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-classification">Clasificación</Label>
          <Select
            id="filter-classification"
            value={filters.classificationStatus ?? ''}
            onChange={(event) => {
              const value = event.target.value;
              onUpdateFilters({
                classificationStatus: value ? (value as ClassificationStatus) : undefined,
                page: 1,
              });
            }}
          >
            <option value="">Todas</option>
            {classificationStatusOptions.map((option) => (
              <option key={option} value={option}>
                {classificationStatusLabels[option]}
              </option>
            ))}
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-tag">Etiqueta</Label>
          <Input
            id="filter-tag"
            type="text"
            maxLength={64}
            list="inbox-tag-filter-options"
            placeholder="Ejemplo: finanzas"
            value={tagDraft}
            onChange={(event) => handleTagChange(event.target.value)}
            onKeyDown={handleTagKeyDown}
            onBlur={() => commitTag(tagDraft)}
          />
          <datalist id="inbox-tag-filter-options">
            {tags.map((tag) => (
              <option key={tag.id} value={tag.name} />
            ))}
          </datalist>
        </div>

        <div className="space-y-1">
          <Label htmlFor="filter-list">Lista</Label>
          <Input
            id="filter-list"
            type="text"
            maxLength={100}
            placeholder="Ejemplo: lectura"
            value={listDraft}
            onChange={(event) => handleListChange(event.target.value)}
            onKeyDown={handleListKeyDown}
            onBlur={() => commitList(listDraft)}
          />
        </div>

        <div
          role="group"
          aria-label="Modo de visualización"
          className="inline-flex h-9 w-fit items-center gap-1 rounded-md border border-border-subtle bg-canvas p-0.5"
        >
          <button
            type="button"
            onClick={() => onViewModeChange('grid')}
            aria-pressed={viewMode === 'grid'}
            aria-label="Vista en grilla"
            title="Vista en grilla"
            className={cn(
              'inline-flex h-7 w-8 items-center justify-center rounded transition-colors cursor-pointer',
              viewMode === 'grid'
                ? 'bg-elevated text-text-primary'
                : 'text-text-muted hover:text-text-primary',
            )}
          >
            <LayoutGrid className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => onViewModeChange('list')}
            aria-pressed={viewMode === 'list'}
            aria-label="Vista en lista"
            title="Vista en lista"
            className={cn(
              'inline-flex h-7 w-8 items-center justify-center rounded transition-colors cursor-pointer',
              viewMode === 'list'
                ? 'bg-elevated text-text-primary'
                : 'text-text-muted hover:text-text-primary',
            )}
          >
            <List className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-t border-border-subtle pt-3">
          {activeChips.map((chip) => (
            <button
              key={chip.key}
              type="button"
              onClick={chip.onRemove}
              aria-label={`Quitar filtro ${chip.label}`}
              className="inline-flex items-center gap-1.5 rounded-md border border-border-subtle bg-hover px-2 py-1 text-xs text-text-primary transition-colors hover:border-border-strong cursor-pointer"
            >
              <span className="max-w-[200px] truncate">{chip.label}</span>
              <X className="h-3 w-3 shrink-0 text-text-muted" aria-hidden="true" />
            </button>
          ))}
          <Button variant="ghost" size="sm" onClick={onClearAll}>
            Limpiar filtros
          </Button>
        </div>
      )}
    </section>
  );
}