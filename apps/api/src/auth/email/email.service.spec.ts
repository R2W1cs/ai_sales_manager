import type { Resend } from "resend";

import { logger } from "../../lib/logger";
import { EmailService } from "../email/email.service";

describe("EmailService", () => {
  it("returns false and logs warning via Pino logger without PII when RESEND_API_KEY is unset in test/non-dev env", async () => {
    const service = EmailService.withClient(null, undefined, { nodeEnv: "test" });
    const warnSpy = jest.spyOn(logger, "warn").mockImplementation(() => undefined);

    const verifyResult = await service.sendVerificationEmail({
      to: "user@example.com",
      url: "https://example.com/verify",
      name: "User",
    });
    expect(verifyResult).toBe(false);
    expect(warnSpy).toHaveBeenCalledWith(
      { kind: "verification" },
      expect.stringContaining("[EmailService] RESEND_API_KEY is unset"),
    );

    const resetResult = await service.sendResetPasswordEmail({
      to: "user@example.com",
      url: "https://example.com/reset",
      name: "User",
    });
    expect(resetResult).toBe(false);

    const inviteResult = await service.sendOrganizationInvitationEmail({
      to: "user@example.com",
      organizationName: "Acme Corp",
      inviterName: "Alice",
      inviteLink: "https://example.com/invite",
    });
    expect(inviteResult).toBe(false);

    warnSpy.mockRestore();
  });

  it("logs verification/invite links to console and returns true when console transport is active", async () => {
    const resendMock = {
      emails: { send: jest.fn() },
    } as unknown as Resend;
    const service = EmailService.withClient(resendMock, "AI Sales <noreply@ai-sales.app>", {
      transport: "console",
      nodeEnv: "development",
    });
    const infoSpy = jest.spyOn(logger, "info").mockImplementation(() => undefined);

    const sent = await service.sendVerificationEmail({
      to: "owner@store.tn",
      url: "http://localhost:3000/verify-email?token=tok123",
      name: "Owner",
    });

    expect(sent).toBe(true);
    expect(resendMock.emails.send).not.toHaveBeenCalled();
    expect(infoSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        transport: "console",
        to: "owner@store.tn",
        url: "http://localhost:3000/verify-email?token=tok123",
      }),
      "[EmailService:console] verification email",
    );

    infoSpy.mockRestore();
  });

  it("returns false and logs error via Pino logger when Resend SDK returns an API error object", async () => {
    const resendMock = {
      emails: {
        send: jest.fn().mockResolvedValue({
          data: null,
          error: { statusCode: 403, name: "validation_error", message: "Domain not verified" },
        }),
      },
    } as unknown as Resend;
    const service = EmailService.withClient(resendMock, "AI Sales <noreply@ai-sales.app>", {
      transport: "resend",
      nodeEnv: "production",
    });
    const errorSpy = jest.spyOn(logger, "error").mockImplementation(() => undefined);

    const sent = await service.sendVerificationEmail({
      to: "user@example.com",
      url: "https://example.com/verify?token=abc",
      name: "<Alice>",
    });

    expect(sent).toBe(false);
    expect(errorSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "verification",
        error: expect.objectContaining({ message: "Domain not verified" }),
      }),
      "[EmailService] Resend rejected auth email",
    );
    expect(resendMock.emails.send).toHaveBeenCalledWith(
      expect.objectContaining({
        html: expect.stringContaining("&lt;Alice&gt;"),
        text: expect.stringContaining("https://example.com/verify?token=abc"),
      }),
    );

    errorSpy.mockRestore();
  });
});
