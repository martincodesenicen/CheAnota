import { apiRequest } from '@/common/api/client';
import type { TagItem } from '@/common/api/types';

export const tagsQueryKeys = {
  all: ['tags'] as const,
  list: ['tags', 'list'] as const,
};

export function getTags(signal?: AbortSignal): Promise<TagItem[]> {
  return apiRequest<TagItem[]>('/api/tags', { signal });
}