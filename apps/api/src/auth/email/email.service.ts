import { Injectable } from "@nestjs/common";
import { Resend } from "resend";

import { env } from "@app/shared/server";

import { logger } from "../../lib/logger";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

type EmailKind = "verification" | "password reset" | "organization invitation";
type EmailTransport = "console" | "resend";

@Injectable()
export class EmailService {
  private resend: Resend | null = null;
  private fromEmail = env.EMAIL_FROM || "AI Sales <noreply@ai-sales.app>";
  private transportOverride?: EmailTransport;
  private nodeEnvOverride?: string;

  constructor() {
    if (env.RESEND_API_KEY) {
      this.resend = new Resend(env.RESEND_API_KEY);
    }
  }

  static withClient(
    resendClient: Resend | null,
    fromEmail?: string,
    options?: { transport?: EmailTransport; nodeEnv?: string },
  ): EmailService {
    const instance = new EmailService();
    instance.resend = resendClient;
    if (fromEmail) {
      instance.fromEmail = fromEmail;
    }
    instance.transportOverride = options?.transport;
    instance.nodeEnvOverride = options?.nodeEnv;
    return instance;
  }

  private getEffectiveNodeEnv(): string {
    return this.nodeEnvOverride ?? env.NODE_ENV ?? "development";
  }

  private getEffectiveTransport(): EmailTransport | undefined {
    if (this.transportOverride) {
      return this.transportOverride;
    }
    if (this.getEffectiveNodeEnv() === "test") {
      return undefined;
    }
    return env.EMAIL_TRANSPORT;
  }

  private logConsoleEmail(
    kind: EmailKind,
    payload: { to: string; subject: string; actionUrl: string },
  ): boolean {
    logger.info(
      {
        transport: "console",
        from: this.fromEmail,
        to: payload.to,
        subject: payload.subject,
        url: payload.actionUrl,
      },
      `[EmailService:console] ${kind} email`,
    );
    return true;
  }

  private async sendEmail(
    kind: EmailKind,
    payload: { to: string; subject: string; html: string; text: string; actionUrl: string },
  ): Promise<boolean> {
    const transport = this.getEffectiveTransport();
    const isDevelopment = this.getEffectiveNodeEnv() === "development";

    if (transport === "console" || (isDevelopment && transport !== "resend" && !this.resend)) {
      return this.logConsoleEmail(kind, payload);
    }

    if (!this.resend) {
      logger.warn({ kind }, "[EmailService] RESEND_API_KEY is unset; cannot send auth email");
      return false;
    }

    try {
      const result = await this.resend.emails.send({
        from: this.fromEmail,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
        text: payload.text,
      });
      if (result && typeof result === "object" && "error" in result && result.error) {
        logger.error({ kind, error: result.error }, "[EmailService] Resend rejected auth email");
        if (isDevelopment && transport !== "resend") {
          return this.logConsoleEmail(kind, payload);
        }
        return false;
      }
      return true;
    } catch (err) {
      logger.error({ kind, err }, "[EmailService] Failed to send auth email");
      if (isDevelopment && transport !== "resend") {
        return this.logConsoleEmail(kind, payload);
      }
      return false;
    }
  }

  async sendVerificationEmail(options: {
    to: string;
    url: string;
    name?: string;
  }): Promise<boolean> {
    const rawName = options.name || "there";
    const safeName = escapeHtml(rawName);
    const safeUrl = escapeHtml(options.url);
    return this.sendEmail("verification", {
      to: options.to,
      subject: "Verify your email / Vérifiez votre e-mail - AI Sales",
      html: `<p>Bonjour ${safeName},</p><p>Veuillez vérifier votre adresse e-mail en cliquant sur le lien ci-dessous (valable 24 heures) :</p><p><a href="${safeUrl}">Vérifier mon e-mail</a></p>`,
      text: `Bonjour ${rawName},\n\nVeuillez vérifier votre adresse e-mail via ce lien (valable 24 heures) :\n${options.url}\n`,
      actionUrl: options.url,
    });
  }

  async sendResetPasswordEmail(options: {
    to: string;
    url: string;
    name?: string;
  }): Promise<boolean> {
    const rawName = options.name || "there";
    const safeName = escapeHtml(rawName);
    const safeUrl = escapeHtml(options.url);
    return this.sendEmail("password reset", {
      to: options.to,
      subject: "Reset your password / Réinitialisation du mot de passe - AI Sales",
      html: `<p>Bonjour ${safeName},</p><p>Vous avez demandé la réinitialisation de votre mot de passe. Cliquez sur le lien ci-dessous (valable 1 heure) :</p><p><a href="${safeUrl}">Réinitialiser le mot de passe</a></p>`,
      text: `Bonjour ${rawName},\n\nRéinitialisez votre mot de passe via ce lien (valable 1 heure) :\n${options.url}\n`,
      actionUrl: options.url,
    });
  }

  async sendOrganizationInvitationEmail(options: {
    to: string;
    organizationName: string;
    inviterName: string;
    inviteLink: string;
    role?: string;
  }): Promise<boolean> {
    const safeOrgName = escapeHtml(options.organizationName);
    const safeInviterName = escapeHtml(options.inviterName);
    const safeRole = escapeHtml(options.role || "member");
    const safeInviteLink = escapeHtml(options.inviteLink);
    return this.sendEmail("organization invitation", {
      to: options.to,
      subject: `Invitation à rejoindre ${options.organizationName} - AI Sales`,
      html: `<p>Bonjour,</p><p>${safeInviterName} vous invite à rejoindre <strong>${safeOrgName}</strong> en tant que <strong>${safeRole}</strong> (lien valable 7 jours).</p><p><a href="${safeInviteLink}">Accepter l'invitation</a></p>`,
      text: `Bonjour,\n\n${options.inviterName} vous invite à rejoindre ${options.organizationName} (${options.role || "member"}) via ce lien (valable 7 jours) :\n${options.inviteLink}\n`,
      actionUrl: options.inviteLink,
    });
  }
}

export const emailService = new EmailService();
