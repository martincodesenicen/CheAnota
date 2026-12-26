import { apiRequest } from '@/common/api/client';
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  UserProfile,
} from '@/common/api/types';

export const authQueryKeys = {
  me: ['auth', 'me'] as const,
};

export function loginRequest(payload: LoginRequest): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
    skipAuth: true,
  });
}

export function registerRequest(payload: RegisterRequest): Promise<AuthResponse> {
  return apiRequest<AuthResponse>('/api/auth/register', {
    method: 'POST',
    body: payload,
    skipAuth: true,
  });
}

export function getCurrentUser(signal?: AbortSignal): Promise<UserProfile> {
  return apiRequest<UserProfile>('/api/auth/me', { signal });
}