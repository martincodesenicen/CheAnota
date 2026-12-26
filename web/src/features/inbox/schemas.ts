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