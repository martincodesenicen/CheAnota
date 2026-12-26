import type { ClassificationStatus, ItemStatus, ItemType } from '@/common/api/types';
import type { BadgeTone } from '@/common/components';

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