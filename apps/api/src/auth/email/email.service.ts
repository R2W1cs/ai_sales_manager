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
    payload: { to: string; subject: string; html: string; actionUrl: string },
  ): Promise<boolean> {
    const transport = this.getEffectiveTransport();
    const isDevelopment = this.getEffectiveNodeEnv() === "development";

    if (transport === "console" || (isDevelopment && transport !== "resend" && !this.resend)) {
      return this.logConsoleEmail(kind, payload);
    }

    if (!this.resend) {
      console.warn(
        `[EmailService] RESEND_API_KEY is unset; cannot send ${kind} email to: ${payload.to}`,
      );
      return false;
    }

    try {
      const result = await this.resend.emails.send({
        from: this.fromEmail,
        to: payload.to,
        subject: payload.subject,
        html: payload.html,
      });
      if (result && typeof result === "object" && "error" in result && result.error) {
        console.error(`[EmailService] Resend rejected ${kind} email:`, result.error);
        if (isDevelopment && transport !== "resend") {
          return this.logConsoleEmail(kind, payload);
        }
        return false;
      }
      return true;
    } catch (err) {
      console.error(`[EmailService] Failed to send ${kind} email:`, err);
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
    const safeName = escapeHtml(options.name || "there");
    const safeUrl = escapeHtml(options.url);
    return this.sendEmail("verification", {
      to: options.to,
      subject: "Verify your email - AI Sales",
      html: `<p>Hi ${safeName},</p><p>Please verify your email by clicking the link below:</p><p><a href="${safeUrl}">Verify Email</a></p>`,
      actionUrl: options.url,
    });
  }

  async sendResetPasswordEmail(options: {
    to: string;
    url: string;
    name?: string;
  }): Promise<boolean> {
    const safeName = escapeHtml(options.name || "there");
    const safeUrl = escapeHtml(options.url);
    return this.sendEmail("password reset", {
      to: options.to,
      subject: "Reset your password - AI Sales",
      html: `<p>Hi ${safeName},</p><p>You requested a password reset. Click the link below to set a new password:</p><p><a href="${safeUrl}">Reset Password</a></p>`,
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
      subject: `You've been invited to join ${options.organizationName} on AI Sales`,
      html: `<p>Hi,</p><p>${safeInviterName} has invited you to join <strong>${safeOrgName}</strong> as a <strong>${safeRole}</strong>.</p><p><a href="${safeInviteLink}">Accept Invitation</a></p>`,
      actionUrl: options.inviteLink,
    });
  }
}

export const emailService = new EmailService();
