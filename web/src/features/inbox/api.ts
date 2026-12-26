import { apiRequest } from '@/common/api/client';
import type {
  ClassificationStatus,
  CreateInboxItemRequest,
  InboxItem,
  ItemStatus,
  ItemType,
  PagedResponse,
  PatchItemStatusRequest,
  TodayResponse,
  UpdateInboxItemRequest,
} from '@/common/api/types';

export interface InboxListFilters {
  type?: ItemType;
  status?: ItemStatus;
  classificationStatus?: ClassificationStatus;
  tag?: string;
  list?: string;
  q?: string;
  page: number;
  pageSize: number;
}

export const inboxQueryKeys = {
  all: ['inbox'] as const,
  today: ['inbox', 'today'] as const,
  lists: ['inbox', 'list'] as const,
  list: (filters: InboxListFilters) => ['inbox', 'list', filters] as const,
  detail: (id: string) => ['inbox', 'detail', id] as const,
};

export function captureInboxItem(payload: CreateInboxItemRequest): Promise<InboxItem> {
  return apiRequest<InboxItem>('/api/inbox', {
    method: 'POST',
    body: payload,
  });
}

export function getTodayItems(signal?: AbortSignal): Promise<TodayResponse> {
  return apiRequest<TodayResponse>('/api/inbox/today', { signal });
}

export function listInboxItems(
  filters: InboxListFilters,
  signal?: AbortSignal,
): Promise<PagedResponse<InboxItem>> {
  const params = new URLSearchParams();
  if (filters.type) params.set('type', filters.type);
  if (filters.status) params.set('status', filters.status);
  if (filters.classificationStatus) {
    params.set('classificationStatus', filters.classificationStatus);
  }
  if (filters.tag) params.set('tag', filters.tag);
  if (filters.list) params.set('list', filters.list);
  if (filters.q) params.set('q', filters.q);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));

  return apiRequest<PagedResponse<InboxItem>>(`/api/inbox?${params.toString()}`, {
    signal,
  });
}

export function getInboxItem(id: string, signal?: AbortSignal): Promise<InboxItem> {
  return apiRequest<InboxItem>(`/api/inbox/${encodeURIComponent(id)}`, { signal });
}

export function updateInboxItem(
  id: string,
  payload: UpdateInboxItemRequest,
): Promise<InboxItem> {
  return apiRequest<InboxItem>(`/api/inbox/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: payload,
  });
}

export function patchInboxItemStatus(
  id: string,
  payload: PatchItemStatusRequest,
): Promise<InboxItem> {
  return apiRequest<InboxItem>(`/api/inbox/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteInboxItem(id: string): Promise<void> {
  return apiRequest<void>(`/api/inbox/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function reclassifyInboxItem(id: string): Promise<InboxItem> {
  return apiRequest<InboxItem>(`/api/inbox/${encodeURIComponent(id)}/reclassify`, {
    method: 'POST',
  });
}