import type { ClassificationStatus, ItemStatus, ItemType } from '@/common/api/types';
import type { BadgeTone } from '@/common/components';

export const itemTypeOptions: readonly ItemType[] = ['Note', 'Task', 'Link'];
export const itemStatusOptions: readonly ItemStatus[] = ['Pending', 'Completed', 'Archived'];
export const classificationStatusOptions: readonly ClassificationStatus[] = [
  'Pending',
  'Classified',
  'Fallback',
  'Manual',
];

export const itemTypeLabels: Record<ItemType, string> = {
  Note: 'Nota',
  Task: 'Tarea',
  Link: 'Link',
};

export const itemStatusLabels: Record<ItemStatus, string> = {
  Pending: 'Pendiente',
  Completed: 'Completado',
  Archived: 'Archivado',
};

export const itemStatusTones: Record<ItemStatus, BadgeTone> = {
  Pending: 'neutral',
  Completed: 'ok',
  Archived: 'neutral',
};

export const classificationStatusLabels: Record<ClassificationStatus, string> = {
  Pending: 'En proceso',
  Classified: 'Clasificado',
  Fallback: 'Sin clasificar',
  Manual: 'Manual',
};

export const classificationStatusTones: Record<ClassificationStatus, BadgeTone> = {
  Pending: 'neutral',
  Classified: 'ok',
  Fallback: 'warn',
  Manual: 'neutral',
};