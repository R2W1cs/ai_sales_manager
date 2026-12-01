"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Building2, Loader2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import React, { useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";

import {
  type IdempotencyRecord,
  provisionBusinessSafe,
  resolveIdempotencyKey,
} from "@/components/operator/operator-helpers";
import { ProvisionClientSuccess } from "@/components/operator/provision-client-success";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CANONICAL_PLANS, type PlanTier, type ProvisionBusinessResponse } from "@app/shared";

interface ProvisionClientDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onProvisioned?: (result: ProvisionBusinessResponse) => void;
}

type TranslateFn = (key: string, values?: Record<string, string | number>) => string;

function createProvisionFormSchema(t: TranslateFn) {
  return z.object({
    name: z
      .string()
      .trim()
      .min(1, t("validationStoreNameRequired"))
      .max(100, t("validationStoreNameMax")),
    ownerEmail: z
      .string()
      .trim()
      .min(1, t("validationOwnerEmailRequired"))
      .max(255, t("validationOwnerEmailInvalid"))
      .pipe(z.email(t("validationOwnerEmailInvalid"))),
    industry: z.string().trim().min(1, t("validationIndustryRequired")).max(80),
    defaultLanguage: z.enum(["fr", "ar"]),
    planCode: z.enum(["starter", "growth", "scale"]),
    trialDays: z.number().int().min(7, t("validationTrialDays")).max(365, t("validationTrialDays")),
  });
}

type ProvisionFormData = z.infer<ReturnType<typeof createProvisionFormSchema>>;

const DEFAULT_VALUES: ProvisionFormData = {
  name: "",
  ownerEmail: "",
  industry: "fashion",
  defaultLanguage: "fr",
  planCode: "starter",
  trialDays: 30,
};

function ProvisionClientForm({
  onCancel,
  onSuccess,
}: {
  onCancel: () => void;
  onSuccess: (result: ProvisionBusinessResponse) => void;
}): React.ReactElement {
  const t = useTranslations("operator");
  const tLanguages = useTranslations("languages");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [selectedPlanCode, setSelectedPlanCode] = useState<PlanTier>("starter");
  const idempotencyRef = useRef<IdempotencyRecord | null>(null);

  const schema = useMemo(() => createProvisionFormSchema(t), [t]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProvisionFormData>({
    resolver: zodResolver(schema),
    defaultValues: DEFAULT_VALUES,
  });

  const selectedPlan = CANONICAL_PLANS[selectedPlanCode] ?? CANONICAL_PLANS.starter;

  async function submitProvision(data: ProvisionFormData) {
    setSubmitError(null);
    const payload = {
      name: data.name.trim(),
      ownerEmail: data.ownerEmail.trim().toLowerCase(),
      industry: data.industry.trim() || "fashion",
      country: "TN",
      currency: "TND",
      timezone: "Africa/Tunis",
      defaultLanguage: data.defaultLanguage,
      planCode: data.planCode,
      trialDays: data.trialDays,
    };

    const resolved = resolveIdempotencyKey(
      idempotencyRef.current,
      JSON.stringify(payload),
      "operator-provision",
    );
    idempotencyRef.current = resolved.record;

    const result = await provisionBusinessSafe(payload, resolved.key, t("provisionError"));
    if (result.error) {
      setSubmitError(result.error);
      return;
    }
    if (result.data) {
      onSuccess(result.data);
    }
  }

  return (
    <>
      <DialogPrimitive.Description className="pb-4 text-xs text-muted-foreground">
        {t("provisionSubtitle")}
      </DialogPrimitive.Description>

      {submitError ? (
        <div
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      ) : null}

      <form
        onSubmit={(e) => void handleSubmit(submitProvision)(e)}
        className="space-y-4"
        noValidate
      >
        <div className="space-y-1.5 text-start">
          <Label htmlFor="provision-store-name">{t("storeNameLabel")}</Label>
          <Input
            id="provision-store-name"
            data-testid="provision-store-name-input"
            dir="auto"
            placeholder={t("storeNamePlaceholder")}
            disabled={isSubmitting}
            {...register("name")}
          />
          {errors.name ? <p className="text-xs text-destructive">{errors.name.message}</p> : null}
        </div>

        <div className="space-y-1.5 text-start">
          <Label htmlFor="provision-owner-email">{t("ownerEmailLabel")}</Label>
          <Input
            id="provision-owner-email"
            data-testid="provision-owner-email-input"
            type="email"
            dir="ltr"
            placeholder={t("ownerEmailPlaceholder")}
            disabled={isSubmitting}
            {...register("ownerEmail")}
          />
          {errors.ownerEmail ? (
            <p className="text-xs text-destructive">{errors.ownerEmail.message}</p>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 text-start">
            <Label htmlFor="provision-industry">{t("industryLabel")}</Label>
            <Input
              id="provision-industry"
              data-testid="provision-industry-input"
              dir="auto"
              placeholder={t("industryPlaceholder")}
              disabled={isSubmitting}
              {...register("industry")}
            />
            {errors.industry ? (
              <p className="text-xs text-destructive">{errors.industry.message}</p>
            ) : null}
          </div>

          <div className="space-y-1.5 text-start">
            <Label htmlFor="provision-language">{t("languageLabel")}</Label>
            <select
              id="provision-language"
              data-testid="provision-language-select"
              disabled={isSubmitting}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
              {...register("defaultLanguage")}
            >
              <option value="fr">{tLanguages("fr")}</option>
              <option value="ar">{tLanguages("ar")}</option>
            </select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 text-start">
            <Label htmlFor="provision-plan">{t("planLabel")}</Label>
            <select
              id="provision-plan"
              data-testid="provision-plan-select"
              disabled={isSubmitting}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs transition-colors outline-none focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring"
              {...register("planCode", {
                onChange: (e: React.ChangeEvent<HTMLSelectElement>) =>
                  setSelectedPlanCode(e.target.value as PlanTier),
              })}
            >
              <option value="starter">{CANONICAL_PLANS.starter.name}</option>
              <option value="growth">{CANONICAL_PLANS.growth.name}</option>
              <option value="scale">{CANONICAL_PLANS.scale.name}</option>
            </select>
            <p className="text-[11px] text-muted-foreground">
              {t("planLimitsHint", {
                seats: selectedPlan.limits.seats,
                channels: selectedPlan.limits.channel_accounts,
                messages: selectedPlan.limits.ai_messages_per_month,
              })}
            </p>
          </div>

          <div className="space-y-1.5 text-start">
            <Label htmlFor="provision-trial-days">{t("trialDaysLabel")}</Label>
            <Input
              id="provision-trial-days"
              data-testid="provision-trial-days-input"
              type="number"
              min={7}
              max={365}
              dir="ltr"
              disabled={isSubmitting}
              {...register("trialDays", { valueAsNumber: true })}
            />
            {errors.trialDays ? (
              <p className="text-xs text-destructive">{errors.trialDays.message}</p>
            ) : null}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
            {t("close")}
          </Button>
          <Button type="submit" data-testid="provision-submit-button" disabled={isSubmitting}>
            {isSubmitting ? (
              <>
                <Loader2 className="me-2 size-4 animate-spin" aria-hidden="true" />
                <span>{t("provisioning")}</span>
              </>
            ) : (
              t("provisionSubmit")
            )}
          </Button>
        </div>
      </form>
    </>
  );
}

export function ProvisionClientDialog({
  open,
  onOpenChange,
  onProvisioned,
}: ProvisionClientDialogProps): React.ReactElement {
  const t = useTranslations("operator");
  const [provisioned, setProvisioned] = useState<ProvisionBusinessResponse | null>(null);
  const [formKey, setFormKey] = useState(0);

  function handleDialogOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setProvisioned(null);
      setFormKey((k) => k + 1);
    }
    onOpenChange(nextOpen);
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={handleDialogOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-background/80 backdrop-blur-xs transition-opacity" />
        <DialogPrimitive.Popup
          data-testid="provision-client-dialog"
          className="fixed inset-s-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 rounded-lg border border-border bg-card p-6 shadow-2xl transition-opacity outline-none rtl:translate-x-1/2"
        >
          <div className="flex items-center justify-between pb-3">
            <div className="flex items-center gap-2 text-primary">
              <Building2 className="size-5" aria-hidden="true" />
              <DialogPrimitive.Title className="text-base font-bold text-foreground">
                {provisioned ? t("provisionSuccessTitle") : t("provisionTitle")}
              </DialogPrimitive.Title>
            </div>
            <DialogPrimitive.Close
              aria-label={t("close")}
              className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>

          {provisioned ? (
            <ProvisionClientSuccess
              provisioned={provisioned}
              onOnboardAnother={() => {
                setProvisioned(null);
                setFormKey((k) => k + 1);
              }}
              onClose={() => handleDialogOpenChange(false)}
            />
          ) : (
            <ProvisionClientForm
              key={formKey}
              onCancel={() => handleDialogOpenChange(false)}
              onSuccess={(result) => {
                setProvisioned(result);
                onProvisioned?.(result);
              }}
            />
          )}
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
