import { apiRequest } from '@/common/api/client';
import type {
  TelegramLinkResponse,
  TelegramStatusResponse,
  TelegramTestResponse,
} from '@/common/api/types';

export const settingsQueryKeys = {
  telegram: ['notifications', 'telegram'] as const,
};

export function getTelegramStatus(signal?: AbortSignal): Promise<TelegramStatusResponse> {
  return apiRequest<TelegramStatusResponse>('/api/notifications/telegram', { signal });
}

export function createTelegramLink(): Promise<TelegramLinkResponse> {
  return apiRequest<TelegramLinkResponse>('/api/notifications/telegram/link', {
    method: 'POST',
  });
}

export function sendTelegramTest(): Promise<TelegramTestResponse> {
  return apiRequest<TelegramTestResponse>('/api/notifications/telegram/test', {
    method: 'POST',
  });
}

export function unlinkTelegram(): Promise<void> {
  return apiRequest<void>('/api/notifications/telegram', {
    method: 'DELETE',
  });
}