import { z } from 'zod';
import { normalizeTagInput } from '@/common/lib/format';
import { normalizeRulePattern } from './engine';

export const ruleFormSchema = z
  .object({
    name: z
      .string()
      .refine((value) => value.trim().length > 0, {
        message: 'El nombre es obligatorio.',
      })
      .refine((value) => value.trim().length <= 120, {
        message: 'El nombre no puede superar los 120 caracteres.',
      }),
    priority: z
      .string()
      .refine((value) => /^\d+$/.test(value.trim()), {
        message: 'La prioridad debe ser un número entero entre 0 y 1000.',
      })
      .refine(
        (value) => {
          const parsed = Number.parseInt(value.trim(), 10);
          return parsed >= 0 && parsed <= 1000;
        },
        {
          message: 'La prioridad debe estar entre 0 y 1000.',
        },
      ),
    isEnabled: z.boolean(),
    matchField: z.enum(['Content', 'UrlDomain']),
    matchPattern: z
      .string()
      .max(200, 'El patrón no puede superar los 200 caracteres.')
      .refine((value) => value.trim().length > 0, {
        message: 'El patrón de coincidencia es obligatorio.',
      }),
    overrideType: z.enum(['', 'Note', 'Task', 'Link']),
    assignTagName: z
      .string()
      .max(64, 'La etiqueta no puede superar los 64 caracteres.'),
    assignListName: z
      .string()
      .max(100, 'El nombre de la lista no puede superar los 100 caracteres.'),
  })
  .superRefine((values, ctx) => {
    const normalizedPattern = normalizeRulePattern(values.matchField, values.matchPattern);
    if (normalizedPattern.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['matchPattern'],
        message: 'Ingresá al menos un término válido.',
      });
    }

    const normalizedTag = normalizeTagInput(values.assignTagName);
    const hasAction =
      values.overrideType !== '' ||
      normalizedTag.length > 0 ||
      values.assignListName.trim().length > 0;

    if (!hasAction) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['overrideType'],
        message: 'Definí al menos una acción: tipo, etiqueta o lista.',
      });
    }
  });

export type RuleFormValues = z.infer<typeof ruleFormSchema>;