import { TelegramNotificationService } from './telegram-notification.service';

describe('TelegramNotificationService', () => {
  const savedEnv = { ...process.env };

  beforeEach(() => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_CHAT_ID;
    delete process.env.TELEGRAM_ENABLED;
    delete process.env.FRONTEND_PUBLIC_URL;
  });

  afterAll(() => {
    process.env = savedEnv;
  });

  it('se mantiene deshabilitado si falta token o chat_id, o si TELEGRAM_ENABLED=false', async () => {
    const svc = new TelegramNotificationService();
    expect(svc.isEnabled()).toBe(false);
    await expect(svc.sendMessage('hola')).resolves.toEqual({
      sent: 0,
      failed: 0,
      skipped: true,
    });

    process.env.TELEGRAM_BOT_TOKEN = 'dummy-token';
    process.env.TELEGRAM_CHAT_ID = '123456';
    process.env.TELEGRAM_ENABLED = 'false';
    expect(svc.isEnabled()).toBe(false);
  });

  it('parsea múltiples chat_ids válidos e ignora entradas inválidas', () => {
    process.env.TELEGRAM_BOT_TOKEN = 'dummy-token';
    process.env.TELEGRAM_CHAT_ID = '5930000658, -1001234567890, invalido, ';
    const svc = new TelegramNotificationService();
    expect(svc.getChatIds()).toEqual(['5930000658', '-1001234567890']);
    expect(svc.isEnabled()).toBe(true);
  });

  it('formatea el mensaje escapando HTML e incluyendo datos clave', () => {
    process.env.FRONTEND_PUBLIC_URL = 'https://erp.ejemplo.test/';
    const svc = new TelegramNotificationService();
    const html = svc.formatQuotationPendingMessage({
      numeroCotizacion: 'COT-2026-0045',
      version: 2,
      estadoLabel: 'Borrador (pendiente de aprobación)',
      clienteNombre: 'Constructora <A & B>',
      asesorNombre: 'Carlos Sánchez',
      proyecto: 'Ampliación Nave > Norte',
      condicionPago: 'CRÉDITO 30 DIAS',
      itemsCount: 3,
      total: 15420.5,
      notasRevision: 'Aplicar tarifa especial',
      esNuevaVersion: true,
    });

    expect(html).toContain('Nueva versión de cotización por aprobar');
    expect(html).toContain('COT-2026-0045 v2');
    expect(html).toContain('Borrador (pendiente de aprobación)');
    expect(html).toContain('Constructora &lt;A &amp; B&gt;');
    expect(html).toContain('Carlos Sánchez');
    expect(html).toContain('Ampliación Nave &gt; Norte');
    expect(html).toContain('CRÉDITO 30 DIAS');
    expect(html).toContain('3 ítems');
    expect(html).toContain('C$ 15,420.50');
    expect(html).toContain('Aplicar tarifa especial');
    expect(html).toContain('href="https://erp.ejemplo.test"');
  });

  it('envía a todos los chats y no lanza excepción si uno falla', async () => {
    process.env.TELEGRAM_BOT_TOKEN = 'dummy-token';
    process.env.TELEGRAM_CHAT_ID = '111,222';
    const svc = new TelegramNotificationService();
    const postSpy = jest
      .spyOn(svc as any, 'postToTelegramApi')
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    const res = await svc.notifyQuotationPendingApproval({
      numeroCotizacion: 'COT-2026-0099',
      clienteNombre: 'Cliente Demo',
      total: 1000,
    });

    expect(postSpy).toHaveBeenCalledTimes(2);
    expect(res).toEqual({ sent: 1, failed: 1 });
  });
});
