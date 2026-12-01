import { BadRequestException } from "@nestjs/common";

import { RegisterRequestSchema } from "@app/shared";

import { BusinessesService } from "../src/businesses/workspace/businesses.service";
import { createMockPrisma, TEST_BETTER_AUTH_SECRET } from "./test-helpers";

describe("Wave 1 Negative, Boundary & Fuzz Testing Suite (W1-NEGATIVE-FUZZ)", () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = {
      ...originalEnv,
      BETTER_AUTH_SECRET: TEST_BETTER_AUTH_SECRET,
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  describe("1. Password Policy Boundaries (FR-AUTH-002 / 13 §4)", () => {
    test("Rejects password with 9 characters (below minimum 10)", () => {
      const result = RegisterRequestSchema.safeParse({
        email: "sub10@test.com",
        password: "123456789",
        name: "Sub 10 User",
      });
      expect(result.success).toBe(false);
    });

    test("Accepts password with exactly 10 characters", () => {
      const result = RegisterRequestSchema.safeParse({
        email: "exact10@test.com",
        password: "1234567890",
        name: "Exact 10 User",
      });
      expect(result.success).toBe(true);
    });

    test("Accepts password with exactly 128 characters", () => {
      const result = RegisterRequestSchema.safeParse({
        email: "max128@test.com",
        password: "A".repeat(128),
        name: "Max 128 User",
      });
      expect(result.success).toBe(true);
    });

    test("Rejects password with 129 characters (above maximum 128)", () => {
      const result = RegisterRequestSchema.safeParse({
        email: "over128@test.com",
        password: "A".repeat(129),
        name: "Over Max User",
      });
      expect(result.success).toBe(false);
    });

    test("Supports UTF-8, symbols, and emoji in passwords", () => {
      const result = RegisterRequestSchema.safeParse({
        email: "unicode@test.com",
        password: "MotDePasse🔒123!_Tunisie",
        name: "Unicode User",
      });
      expect(result.success).toBe(true);
    });
  });

  describe("2. Payload Fuzzing & SQL/XSS Injection Resistance", () => {
    test("Safely handles XSS payloads in business name", async () => {
      const { prisma } = createMockPrisma();
      const service = new BusinessesService(prisma);

      const xssPayload = "<script>alert('xss')</script>";

      const res = await service.createBusiness("user-xss-1", {
        name: xssPayload,
        currency: "TND",
      });

      expect(res.business.name).toBe(xssPayload);
    });

    test("Rejects empty and whitespace-only business names with 400 Bad Request", async () => {
      const { prisma } = createMockPrisma();
      const service = new BusinessesService(prisma);

      await expect(
        service.createBusiness("user-1", {
          name: "    ",
          currency: "TND",
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });
});
