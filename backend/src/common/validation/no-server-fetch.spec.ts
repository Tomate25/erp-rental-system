import * as fs from 'fs';
import * as path from 'path';

/**
 * Guardia de la decision 0029 (comprobanteUrl sin lista de hosts): mientras el
 * backend no haga peticiones HTTP salientes, una URL guardada no puede
 * convertirse en SSRF. Si este test falla porque se agrego un cliente HTTP o
 * un generador de PDF, revisar antes si alguno toca comprobanteUrl o cualquier
 * otra URL que venga del usuario y reabrir la decision.
 */
describe('el backend no hace peticiones HTTP salientes (decision 0029)', () => {
  const SALIENTE = new RegExp(
    [
      "from '(axios|node-fetch|undici|got|request|superagent|needle)'",
      "require\\('(axios|node-fetch|undici|got|request|superagent|needle)'\\)",
      '@nestjs/axios',
      "from '(node:)?https?'",
      "require\\('(node:)?https?'\\)",
      '\\bfetch\\(',
      'puppeteer|playwright|pdfkit|pdfmake|jspdf|html-pdf',
    ].join('|'),
  );

  const recorrer = (dir: string, acumulado: string[] = []): string[] => {
    for (const entrada of fs.readdirSync(dir, { withFileTypes: true })) {
      const ruta = path.join(dir, entrada.name);
      if (entrada.isDirectory()) recorrer(ruta, acumulado);
      else if (/\.ts$/.test(entrada.name) && !/\.spec\.ts$/.test(entrada.name)) {
        acumulado.push(ruta);
      }
    }
    return acumulado;
  };

  const ALLOWED_OUTBOUND_FILES = new Set([
    'modules/mail/services/telegram-notification.service.ts',
  ]);

  it('src/ no importa clientes HTTP ni generadores de PDF y no llama a fetch() fuera de la lista permitida', () => {
    const src = path.resolve(__dirname, '..', '..');
    const infractores = recorrer(src)
      .filter((f) => {
        const rel = path.relative(src, f).replace(/\\/g, '/');
        if (ALLOWED_OUTBOUND_FILES.has(rel)) return false;
        return SALIENTE.test(fs.readFileSync(f, 'utf8'));
      })
      .map((f) => path.relative(src, f));
    expect(infractores).toEqual([]);
  });

  it('telegram-notification.service.ts solo usa host fijo api.telegram.org y no referencia comprobanteUrl ni fetch()', () => {
    const src = path.resolve(__dirname, '..', '..');
    const file = path.join(src, 'modules', 'mail', 'services', 'telegram-notification.service.ts');
    const content = fs.readFileSync(file, 'utf8');
    expect(content).toContain("const TELEGRAM_API_HOST = 'api.telegram.org';");
    expect(content).toContain('hostname: TELEGRAM_API_HOST');
    expect(content).not.toMatch(/comprobanteUrl/);
    expect(content).not.toMatch(/\bfetch\(/);
  });
});
