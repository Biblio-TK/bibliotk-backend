export const MAIL_TRANSPORTER = Symbol('MAIL_TRANSPORTER');

export interface EnviarRecuperacionPasswordInput {
  para: string;
  nombre: string;
  enlace: string;
  ttlMinutos: number;
}
