export interface PasswordResetEmailTemplateParams {
  nombre: string;
  enlace: string;
  ttlMinutos: number;
}

export interface RenderedEmailContent {
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Renderiza el correo de recuperación de contraseña (HTML + texto plano) con la identidad de Biblio-TK.
 */
export function renderPasswordResetEmail({
  nombre,
  enlace,
  ttlMinutos,
}: PasswordResetEmailTemplateParams): RenderedEmailContent {
  const safeNombre = escapeHtml(nombre.trim() || 'usuario');
  const safeEnlace = escapeHtml(enlace);
  const subject = 'Restablece tu contraseña en Biblio-TK';

  const html = `<!DOCTYPE html>
<html lang="es">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f4f6f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background-color:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background-color:#0f4c81;padding:24px 32px;">
                <h1 style="margin:0;font-size:20px;line-height:1.3;color:#ffffff;font-weight:700;">Biblio-TK</h1>
                <p style="margin:4px 0 0;font-size:13px;color:#dbeafe;">Sistema Integral de Gestión Bibliotecaria</p>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h2 style="margin:0 0 16px;font-size:18px;color:#0f172a;">Recuperación de contraseña</h2>
                <p style="margin:0 0 16px;font-size:15px;line-height:1.6;">
                  Hola, <strong>${safeNombre}</strong>:
                </p>
                <p style="margin:0 0 24px;font-size:15px;line-height:1.6;">
                  Recibimos una solicitud para restablecer la contraseña de tu cuenta en <strong>Biblio-TK</strong>. Haz clic en el siguiente botón para definir una nueva contraseña:
                </p>
                <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                  <tr>
                    <td style="border-radius:8px;background-color:#0f4c81;">
                      <a href="${safeEnlace}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 24px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">
                        Restablecer contraseña
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#475569;">
                  Este enlace es de un solo uso y expirará en <strong>${ttlMinutos} minutos</strong>.
                </p>
                <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#64748b;">
                  Si el botón no funciona, copia y pega este enlace en tu navegador:
                </p>
                <p style="margin:0 0 24px;font-size:12px;line-height:1.5;word-break:break-all;color:#0f4c81;">
                  <a href="${safeEnlace}" target="_blank" rel="noopener noreferrer" style="color:#0f4c81;">${safeEnlace}</a>
                </p>
                <hr style="border:none;border-top:1px solid #e2e8f0;margin:24px 0;" />
                <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
                  Si no solicitaste este cambio, puedes ignorar este mensaje. Tu contraseña actual seguirá funcionando sin cambios.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    'Biblio-TK - Sistema Integral de Gestión Bibliotecaria',
    '',
    `Hola, ${nombre.trim() || 'usuario'}:`,
    '',
    'Recibimos una solicitud para restablecer la contraseña de tu cuenta en Biblio-TK.',
    'Abre el siguiente enlace en tu navegador para definir una nueva contraseña:',
    '',
    enlace,
    '',
    `Este enlace es de un solo uso y expirará en ${ttlMinutos} minutos.`,
    '',
    'Si no solicitaste este cambio, puedes ignorar este correo.',
  ].join('\n');

  return { subject, html, text };
}
