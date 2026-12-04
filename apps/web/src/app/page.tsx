import React from "react";

import { BentoFeatures } from "@/components/marketing/bento-features";
import { InteractiveChatDemo } from "@/components/marketing/interactive-chat-demo";
import { LandingHero } from "@/components/marketing/landing-hero";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";

export default function Home(): React.ReactElement {
  return (
    <div className="relative min-h-svh overflow-x-clip bg-background text-foreground selection:bg-primary/30 selection:text-foreground">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,color-mix(in_oklch,var(--primary)_18%,transparent),transparent_55%),radial-gradient(ellipse_at_bottom_right,color-mix(in_oklch,var(--success)_12%,transparent),transparent_50%)]"
      />
      <MarketingHeader />
      <main>
        <LandingHero />
        <InteractiveChatDemo />
        <BentoFeatures />
      </main>
      <MarketingFooter />
    </div>
  );
}
