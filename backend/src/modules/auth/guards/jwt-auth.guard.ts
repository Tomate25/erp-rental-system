import {
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Rutas permitidas mientras el usuario tenga una contraseña temporal pendiente de cambio. */
const PASSWORD_CHANGE_ALLOWED = [
  /^users\/change-password\/?$/,
  /^auth\/(me|logout|refresh)\/?$/,
];

function normalizePath(raw?: string): string {
  return (raw || '')
    .split('?')[0]
    .replace(/^\/+/, '')
    .replace(/^api\/v\d+\//i, '')
    .toLowerCase();
}

@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const ok = (await super.canActivate(context)) as boolean;
    if (!ok) return false;

    const request = context.switchToHttp().getRequest<{
      user?: { requiereCambioPassword?: boolean };
      originalUrl?: string;
      url?: string;
    }>();

    // El cambio obligatorio de contraseña se exige en el servidor, no solo en la interfaz.
    if (request?.user?.requiereCambioPassword) {
      const path = normalizePath(request.originalUrl || request.url);
      if (!PASSWORD_CHANGE_ALLOWED.some((re) => re.test(path))) {
        throw new ForbiddenException(
          'Debe cambiar su contraseña temporal antes de continuar.',
        );
      }
    }
    return true;
  }
}
