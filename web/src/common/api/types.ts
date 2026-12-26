export type ItemType = 'Note' | 'Task' | 'Link';
export type ItemStatus = 'Pending' | 'Completed' | 'Archived';
export type ClassificationStatus = 'Classified' | 'Fallback' | 'Manual';
export type RuleMatchType = 'Content' | 'UrlDomain';
export type UserRole = 'User' | 'Admin';

export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  instance?: string;
  errors?: Record<string, string[]>;
}

export interface UserProfile {
  email: string;
  role: UserRole;
  timeZoneId: string;
  createdAtUtc: string;
}

export interface TagItem {
  id: string;
  name: string;
  itemCount: number;
}

export interface InboxItem {
  id: string;
  title: string;
  summary: string | null;
  rawContent: string | null;
  url: string | null;
  type: ItemType;
  status: ItemStatus;
  classificationStatus: ClassificationStatus;
  listName: string | null;
  dueDateUtc: string | null;
  tags: string[];
  createdAtUtc: string;
}

export interface PagedResponse<T> {
  items: T[];
  totalCount: number;
  page: number;
  pageSize: number;
}

export interface TodayResponse {
  localDate: string;
  timeZoneId: string;
  overdue: InboxItem[];
  dueToday: InboxItem[];
}

export interface RuleItem {
  id: string;
  name: string;
  priority: number;
  isEnabled: boolean;
  matchType: RuleMatchType;
  pattern: string;
  overrideType: ItemType | null;
  assignTagName: string | null;
  assignListName: string | null;
}