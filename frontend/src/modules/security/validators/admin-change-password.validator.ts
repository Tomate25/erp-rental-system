import { z } from 'zod';
import { maxLen } from '../../../shared/validation/helpers';
import { LIMITS } from '../../../shared/validation/limits';

const L = LIMITS.usuario.cambioPassword;

/**
 * Cambio de contraseña de cualquier usuario por un ADMIN.
 * Reutiliza las mismas reglas de complejidad del cambio de contraseña propio.
 */
export const adminChangePasswordSchema = z
  .object({
    password: z
      .string()
      .min(1, { message: 'La nueva contraseña es requerida' })
      .refine((value) => value.trim().length > 0, {
        message: 'La nueva contraseña no puede estar vacía',
      })
      .min(L.newPassword.min, {
        message: `La nueva contraseña debe tener al menos ${L.newPassword.min} caracteres`,
      })
      .max(L.newPassword.max, maxLen('La nueva contraseña', L.newPassword.max))
      .regex(/[a-z]/, { message: 'Incluye una letra minúscula' })
      .regex(/[A-Z]/, { message: 'Incluye una letra mayúscula' })
      .regex(/\d/, { message: 'Incluye un número' })
      .regex(/[^A-Za-z0-9]/, { message: 'Incluye un carácter especial' }),
    confirmPassword: z
      .string()
      .min(1, { message: 'La confirmación de la contraseña es requerida' })
      .refine((value) => value.trim().length > 0, {
        message: 'La confirmación de la contraseña no puede estar vacía',
      })
      .max(L.newPassword.max, maxLen('La confirmación de la contraseña', L.newPassword.max)),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Las contraseñas no coinciden',
    path: ['confirmPassword'],
  });

export type AdminChangePasswordFormValues = z.infer<typeof adminChangePasswordSchema>;
