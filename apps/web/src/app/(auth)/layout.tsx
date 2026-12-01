import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import React from "react";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return {
    title: t("layoutTitle"),
    description: t("layoutDescription"),
  };
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-svh w-full bg-background text-foreground">{children}</div>;
}
