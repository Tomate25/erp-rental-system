import { UsersController } from './users.controller';
import { UsersService } from '../services/users.service';
import { ROLES_KEY } from '../../auth/decorators/roles.decorator';

describe('UsersController — cambio de contraseña por ADMIN', () => {
  let controller: UsersController;
  let usersService: { adminChangePassword: jest.Mock };

  beforeEach(() => {
    usersService = {
      adminChangePassword: jest.fn().mockResolvedValue({
        success: true,
        message: 'La contraseña del usuario ha sido actualizada con éxito.',
      }),
    };
    controller = new UsersController(usersService as unknown as UsersService);
  });

  it('restringe el endpoint de cambio de contraseña de otro usuario a ADMIN', () => {
    const method = Object.getOwnPropertyDescriptor(
      UsersController.prototype,
      'adminChangePassword',
    )?.value as object;
    expect(Reflect.getMetadata(ROLES_KEY, method)).toEqual(['ADMIN']);
  });

  it('delega el cambio de contraseña al servicio con tenant y roles del solicitante', async () => {
    const dto = {
      newPassword: 'NuevaClave2@',
      confirmPassword: 'NuevaClave2@',
    };

    await expect(
      controller.adminChangePassword(
        '11111111-1111-1111-1111-111111111111',
        dto,
        'empresa-a',
        'admin-1',
        ['ADMIN'],
      ),
    ).resolves.toMatchObject({ success: true });

    expect(usersService.adminChangePassword).toHaveBeenCalledWith(
      '11111111-1111-1111-1111-111111111111',
      'NuevaClave2@',
      'empresa-a',
      'admin-1',
      ['ADMIN'],
    );
  });
});
