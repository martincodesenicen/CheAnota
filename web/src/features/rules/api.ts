import { apiRequest } from '@/common/api/client';
import type {
  PatchRuleEnabledRequest,
  RuleItem,
  RuleRequest,
} from '@/common/api/types';

export const rulesQueryKeys = {
  all: ['rules'] as const,
  list: ['rules', 'list'] as const,
};

export function listRules(signal?: AbortSignal): Promise<RuleItem[]> {
  return apiRequest<RuleItem[]>('/api/rules', { signal });
}

export function createRule(payload: RuleRequest): Promise<RuleItem> {
  return apiRequest<RuleItem>('/api/rules', {
    method: 'POST',
    body: payload,
  });
}

export function updateRule(id: string, payload: RuleRequest): Promise<RuleItem> {
  return apiRequest<RuleItem>(`/api/rules/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: payload,
  });
}

export function patchRuleEnabled(
  id: string,
  payload: PatchRuleEnabledRequest,
): Promise<RuleItem> {
  return apiRequest<RuleItem>(`/api/rules/${encodeURIComponent(id)}/enabled`, {
    method: 'PATCH',
    body: payload,
  });
}

export function deleteRule(id: string): Promise<void> {
  return apiRequest<void>(`/api/rules/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}