import nodemailer, { type Transporter } from "nodemailer";

export type Mail = { to: string; subject: string; text: string; html: string };
export type SendMail = (mail: Mail) => Promise<void>;

let transport: Transporter | undefined;

/** SMTP from env (Mailpit in dev). Created on first send so imports never open connections. */
export const sendMail: SendMail = async (mail) => {
  transport ??= nodemailer.createTransport({
    host: process.env.SMTP_HOST ?? "localhost",
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: process.env.SMTP_SECURE === "true",
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD } : undefined,
  });
  await transport.sendMail({ from: process.env.MAIL_FROM ?? "Orbit <no-reply@orbit.local>", ...mail });
};

const escape = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Plain text + minimal HTML with one link. */
export function linkMail(to: string, subject: string, intro: string, url: string): Mail {
  return {
    to,
    subject,
    text: `${intro}\n\n${url}\n\nIf you did not request this, you can ignore this email.`,
    html: `<p>${escape(intro)}</p><p><a href="${escape(url)}">${escape(url)}</a></p><p>If you did not request this, you can ignore this email.</p>`,
  };
}
