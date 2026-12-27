export type UserRole = 'User' | 'Admin';
export type ItemType = 'Note' | 'Task' | 'Link';
export type ItemStatus = 'Pending' | 'Completed' | 'Archived';
export type ClassificationStatus = 'Pending' | 'Classified' | 'Fallback' | 'Manual';
export type MatchField = 'Content' | 'UrlDomain';

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
}

export interface RegisterRequest {
  email: string;
  password: string;
  timeZoneId: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface UserProfile {
  id: string;
  email: string;
  role: UserRole;
  timeZoneId: string;
  createdAtUtc: string;
}

export interface AuthResponse {
  accessToken: string;
  expiresAtUtc: string;
  user: UserProfile;
}

export interface TagItem {
  id: string;
  name: string;
  itemCount: number;
}

export interface CreateInboxItemRequest {
  rawContent: string | null;
  url: string | null;
}

export interface UpdateInboxItemRequest {
  title: string;
  summary: string | null;
  type: ItemType;
  status: ItemStatus;
  listName: string | null;
  dueDate: string | null;
  tags: string[];
}

export interface PatchItemStatusRequest {
  status: ItemStatus;
}

export interface InboxItem {
  id: string;
  rawContent: string;
  url: string | null;
  title: string;
  summary: string | null;
  type: ItemType;
  status: ItemStatus;
  classificationStatus: ClassificationStatus;
  listName: string | null;
  dueDateUtc: string | null;
  tags: string[];
  createdAtUtc: string;
  updatedAtUtc: string;
}

export interface PagedResponse<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalCount: number;
  totalPages: number;
  hasNextPage: boolean;
}

export interface TodayResponse {
  localDate: string;
  timeZoneId: string;
  overdue: InboxItem[];
  dueToday: InboxItem[];
}

export interface RuleRequest {
  name: string;
  priority: number;
  isEnabled: boolean;
  matchField: MatchField;
  matchPattern: string;
  overrideType: ItemType | null;
  assignTagName: string | null;
  assignListName: string | null;
}

export interface PatchRuleEnabledRequest {
  isEnabled: boolean;
}

export interface RuleItem {
  id: string;
  name: string;
  priority: number;
  isEnabled: boolean;
  matchField: MatchField;
  matchPattern: string;
  overrideType: ItemType | null;
  assignTagName: string | null;
  assignListName: string | null;
  createdAtUtc: string;
}

export interface TelegramStatusResponse {
  botConfigured: boolean;
  botUsername: string | null;
  linked: boolean;
  isEnabled: boolean;
  externalUsername: string | null;
  linkedAtUtc: string | null;
  lastTestSentAtUtc: string | null;
  hasPendingLink: boolean;
  pendingLinkExpiresAtUtc: string | null;
}

export interface TelegramLinkResponse {
  deepLink: string;
  expiresAtUtc: string;
}

export interface TelegramTestResponse {
  sentAtUtc: string;
  message: string;
}