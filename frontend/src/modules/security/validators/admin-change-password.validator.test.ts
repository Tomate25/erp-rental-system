import { describe, expect, it } from 'vitest';
import { adminChangePasswordSchema } from './admin-change-password.validator';

const valido = {
  password: 'Abcdef1!',
  confirmPassword: 'Abcdef1!',
};

const mensajes = (input: unknown): string[] => {
  const r = adminChangePasswordSchema.safeParse(input);
  return r.success ? [] : r.error.issues.map((i) => i.message);
};

describe('adminChangePasswordSchema', () => {
  it('acepta una contraseña válida con confirmación coincidente', () => {
    expect(adminChangePasswordSchema.safeParse(valido).success).toBe(true);
  });

  it('rechaza contraseña vacía', () => {
    expect(mensajes({ password: '', confirmPassword: '' })).toContain(
      'La nueva contraseña es requerida',
    );
  });

  it('rechaza contraseña en blanco (solo espacios)', () => {
    expect(mensajes({ password: '        ', confirmPassword: '        ' })).toContain(
      'La nueva contraseña no puede estar vacía',
    );
  });

  it('rechaza contraseña corta', () => {
    expect(mensajes({ password: 'Ab1!', confirmPassword: 'Ab1!' })).toContain(
      'La nueva contraseña debe tener al menos 8 caracteres',
    );
  });

  it('rechaza confirmación que no coincide', () => {
    expect(mensajes({ ...valido, confirmPassword: 'Abcdef1?' })).toContain(
      'Las contraseñas no coinciden',
    );
  });
});
