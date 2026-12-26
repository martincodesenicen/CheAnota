import { z } from 'zod';
import { isValidTimeZoneId } from '@/common/lib/format';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const loginSchema = z.object({
  email: z
    .string()
    .min(1, 'El email es obligatorio.')
    .max(256, 'El email no puede superar los 256 caracteres.')
    .refine((value) => emailPattern.test(value.trim()), {
      message: 'El email no tiene un formato válido.',
    }),
  password: z
    .string()
    .min(1, 'La contraseña es obligatoria.')
    .max(128, 'La contraseña no puede superar los 128 caracteres.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  email: z
    .string()
    .min(1, 'El email es obligatorio.')
    .max(256, 'El email no puede superar los 256 caracteres.')
    .refine((value) => emailPattern.test(value.trim()), {
      message: 'El email no tiene un formato válido.',
    }),
  password: z
    .string()
    .min(1, 'La contraseña es obligatoria.')
    .min(8, 'La contraseña debe tener al menos 8 caracteres.')
    .max(128, 'La contraseña no puede superar los 128 caracteres.'),
  timeZoneId: z
    .string()
    .max(100, 'La zona horaria no puede superar los 100 caracteres.')
    .refine((value) => value.trim() === '' || isValidTimeZoneId(value), {
      message: "La zona horaria no es válida (ejemplo: 'America/Argentina/Buenos_Aires').",
    }),
});

export type RegisterFormValues = z.infer<typeof registerSchema>;