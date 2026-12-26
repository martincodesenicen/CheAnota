import { z } from 'zod';
import { isSafeHttpUrl } from '@/common/lib/format';

export const captureItemSchema = z
  .object({
    rawContent: z
      .string()
      .max(4000, 'El texto no puede superar los 4000 caracteres.'),
    url: z
      .string()
      .max(2048, 'La URL no puede superar los 2048 caracteres.')
      .refine((value) => value.trim() === '' || isSafeHttpUrl(value), {
        message: 'La URL debe ser válida y usar esquema http o https.',
      }),
  })
  .refine(
    (values) => values.rawContent.trim().length > 0 || values.url.trim().length > 0,
    {
      message: 'Debés enviar texto, una URL o ambos.',
      path: ['rawContent'],
    },
  );

export type CaptureItemFormValues = z.infer<typeof captureItemSchema>;

const dateTimeLocalPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export const updateItemSchema = z.object({
  title: z
    .string()
    .refine((value) => value.trim().length > 0, {
      message: 'El título es obligatorio.',
    })
    .refine((value) => value.trim().length <= 200, {
      message: 'El título no puede superar los 200 caracteres.',
    }),
  summary: z
    .string()
    .max(1000, 'El resumen no puede superar los 1000 caracteres.'),
  type: z.enum(['Note', 'Task', 'Link']),
  status: z.enum(['Pending', 'Completed', 'Archived']),
  listName: z
    .string()
    .max(100, 'El nombre de la lista no puede superar los 100 caracteres.'),
  dueDateLocal: z
    .string()
    .refine((value) => value.trim() === '' || dateTimeLocalPattern.test(value.trim()), {
      message: 'Ingresá una fecha y hora válidas.',
    }),
  tags: z
    .array(
      z
        .string()
        .min(1, 'Cada etiqueta debe tener al menos 1 carácter.')
        .max(64, 'Cada etiqueta no puede superar los 64 caracteres.'),
    )
    .max(20, 'Podés asignar hasta 20 etiquetas por ítem.'),
});

export type UpdateItemFormValues = z.infer<typeof updateItemSchema>;