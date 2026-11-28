import React from "react";

import { BentoFeatures } from "@/components/marketing/bento-features";
import { InteractiveChatDemo } from "@/components/marketing/interactive-chat-demo";
import { LandingHero } from "@/components/marketing/landing-hero";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { MarketingHeader } from "@/components/marketing/marketing-header";

export default function Home(): React.ReactElement {
  return (
    <div className="dark min-h-svh overflow-x-clip bg-background text-foreground selection:bg-primary selection:text-primary-foreground">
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
