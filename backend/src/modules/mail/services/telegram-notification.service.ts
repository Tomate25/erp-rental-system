import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as https from 'node:https';

/**
 * Host fijo autorizado para notificaciones salientes de Telegram.
 * Decisión 0029: no se aceptan URLs dinámicas ni datos controlados por el usuario
 * como destino HTTP para prevenir riesgos SSRF.
 */
const TELEGRAM_API_HOST = 'api.telegram.org';
const TELEGRAM_REQUEST_TIMEOUT_MS = 8000;

export interface QuotationPendingApprovalPayload {
  numeroCotizacion: string;
  version?: number;
  estadoLabel?: string | null;
  clienteNombre: string;
  asesorNombre?: string | null;
  proyecto?: string | null;
  itemsCount?: number;
  condicionPago?: string | null;
  total: number;
  notasRevision?: string | null;
  esNuevaVersion?: boolean;
}

export interface TelegramSendResult {
  sent: number;
  failed: number;
  skipped?: boolean;
}

@Injectable()
export class TelegramNotificationService {
  private readonly logger = new Logger(TelegramNotificationService.name);

  constructor(@Optional() private readonly configService?: ConfigService) {}

  private getEnv(key: string): string {
    const fromConfig = this.configService?.get<string>(key);
    if (typeof fromConfig === 'string') return fromConfig.trim();
    return (process.env[key] || '').trim();
  }

  getChatIds(): string[] {
    return this.getEnv('TELEGRAM_CHAT_ID')
      .split(',')
      .map((id) => id.trim())
      .filter((id) => /^-?\d+$/.test(id));
  }

  isEnabled(): boolean {
    const flag = this.getEnv('TELEGRAM_ENABLED').toLowerCase();
    if (flag === 'false' || flag === '0' || flag === 'no') return false;
    const token = this.getEnv('TELEGRAM_BOT_TOKEN');
    const chatIds = this.getChatIds();
    return Boolean(token && chatIds.length > 0);
  }

  escapeHtml(text: string): string {
    return String(text ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  formatQuotationPendingMessage(payload: QuotationPendingApprovalPayload): string {
    const baseUrl = (
      this.getEnv('FRONTEND_PUBLIC_URL') || 'https://bmconstruccionesnic.digital'
    ).replace(/\/$/, '');

    const totalNum = Number(payload.total);
    const totalFormatted = Number.isFinite(totalNum)
      ? `C$ ${totalNum.toLocaleString('es-NI', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      : 'C$ 0.00';

    const versionLabel = payload.version ? ` v${payload.version}` : '';
    const title = payload.esNuevaVersion
      ? 'Nueva versión de cotización por aprobar'
      : 'Nueva cotización por aprobar';

    const lines: string[] = [
      `<b>🔔 ${this.escapeHtml(title)}</b>`,
      '',
      `<b>Folio:</b> <code>${this.escapeHtml(payload.numeroCotizacion)}${this.escapeHtml(versionLabel)}</code>`,
    ];

    if (payload.estadoLabel) {
      lines.push(`<b>Estado:</b> ${this.escapeHtml(payload.estadoLabel)}`);
    }

    lines.push(
      `<b>Cliente:</b> ${this.escapeHtml(payload.clienteNombre || 'Cliente')}`,
    );

    if (payload.asesorNombre) {
      lines.push(`<b>Asesor:</b> ${this.escapeHtml(payload.asesorNombre)}`);
    }
    if (payload.proyecto) {
      lines.push(`<b>Proyecto:</b> ${this.escapeHtml(payload.proyecto)}`);
    }
    if (payload.condicionPago) {
      lines.push(`<b>Condición de pago:</b> ${this.escapeHtml(payload.condicionPago)}`);
    }
    if (typeof payload.itemsCount === 'number' && payload.itemsCount >= 0) {
      lines.push(
        `<b>Equipos / líneas:</b> ${payload.itemsCount} ${payload.itemsCount === 1 ? 'ítem' : 'ítems'}`,
      );
    }

    lines.push(`<b>Total:</b> <b>${this.escapeHtml(totalFormatted)}</b>`);

    if (payload.notasRevision) {
      lines.push(`<b>Notas:</b> ${this.escapeHtml(payload.notasRevision.slice(0, 300))}`);
    }

    lines.push('', `🔗 <a href="${this.escapeHtml(baseUrl)}">Abrir BM ERP para aprobar</a>`);
    return lines.join('\n');
  }

  protected async postToTelegramApi(
    token: string,
    chatId: string,
    htmlText: string,
  ): Promise<boolean> {
    const body = JSON.stringify({
      chat_id: chatId,
      text: htmlText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
    });

    return new Promise<boolean>((resolve) => {
      const req = https.request(
        {
          hostname: TELEGRAM_API_HOST,
          port: 443,
          path: `/bot${token}/sendMessage`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(body, 'utf8'),
          },
          timeout: TELEGRAM_REQUEST_TIMEOUT_MS,
        },
        (res) => {
          let responseData = '';
          res.on('data', (chunk) => {
            if (responseData.length < 2048) responseData += String(chunk);
          });
          res.on('end', () => {
            const okStatus = Boolean(res.statusCode && res.statusCode >= 200 && res.statusCode < 300);
            if (!okStatus) {
              this.logger.warn(
                `Telegram API devolvió HTTP ${res.statusCode ?? 'desconocido'} para chat ${chatId}.`,
              );
            }
            resolve(okStatus);
          });
        },
      );

      req.on('timeout', () => {
        req.destroy();
        this.logger.warn(`Tiempo de espera agotado al notificar chat ${chatId} por Telegram.`);
        resolve(false);
      });

      req.on('error', () => {
        this.logger.warn(`Error de red al notificar chat ${chatId} por Telegram.`);
        resolve(false);
      });

      req.write(body);
      req.end();
    });
  }

  async sendMessage(htmlText: string): Promise<TelegramSendResult> {
    if (!this.isEnabled()) {
      return { sent: 0, failed: 0, skipped: true };
    }

    const token = this.getEnv('TELEGRAM_BOT_TOKEN');
    const chatIds = this.getChatIds();
    let sent = 0;
    let failed = 0;

    for (const chatId of chatIds) {
      const ok = await this.postToTelegramApi(token, chatId, htmlText);
      if (ok) sent += 1;
      else failed += 1;
    }

    return { sent, failed };
  }

  async notifyQuotationPendingApproval(
    payload: QuotationPendingApprovalPayload,
  ): Promise<TelegramSendResult> {
    try {
      const message = this.formatQuotationPendingMessage(payload);
      const res = await this.sendMessage(message);
      this.logger.log(
        `Telegram cotización ${payload.numeroCotizacion}: sent=${res.sent}, failed=${res.failed}${res.skipped ? ' (skipped)' : ''}`,
      );
      return res;
    } catch {
      this.logger.warn('No fue posible enviar la notificación de cotización por Telegram.');
      return { sent: 0, failed: 1 };
    }
  }
}
