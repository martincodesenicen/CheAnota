import { apiRequest } from '@/common/api/client';
import type {
  CreateInboxItemRequest,
  InboxItem,
  PatchItemStatusRequest,
  TodayResponse,
} from '@/common/api/types';

export const inboxQueryKeys = {
  all: ['inbox'] as const,
  today: ['inbox', 'today'] as const,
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

export function patchInboxItemStatus(
  id: string,
  payload: PatchItemStatusRequest,
): Promise<InboxItem> {
  return apiRequest<InboxItem>(`/api/inbox/${id}/status`, {
    method: 'PATCH',
    body: payload,
  });
}