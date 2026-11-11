import { useEffect, useState } from "react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import IntroAnimation from "@/components/IntroAnimation";
import FloatingWhatsApp from "@/components/FloatingWhatsApp";
import FeaturedEditorial from "@/components/home/FeaturedEditorial";
import HeroVideo from "@/components/home/HeroVideo";
import AdvancedSearch from "@/components/home/AdvancedSearch";
import RegionsIndex from "@/components/home/RegionsIndex";
import { AssinaturaSection, GabiSection, MarqueeBand, SellSection, UnitsSection } from "@/components/home/Sections";
import { trackPageView } from "@/lib/analytics";
import { storageKey } from "@/lib/brand";

const Index = () => {
  const [showIntro, setShowIntro] = useState(() => {
    try {
      return !sessionStorage.getItem(storageKey("intro-played"));
    } catch {
      return false;
    }
  });

  useEffect(() => {
    trackPageView("/");
  }, []);

  return (
    <div className="min-h-screen bg-background">
      {showIntro && (
        <IntroAnimation
          onComplete={() => {
            try {
              sessionStorage.setItem(storageKey("intro-played"), "1");
            } catch {
              /* navegação privada */
            }
            setShowIntro(false);
          }}
        />
      )}

      <Navbar />
      <main>
        <HeroVideo />
        <AdvancedSearch />

        <FeaturedEditorial />
        <MarqueeBand />
        <RegionsIndex />
        <AssinaturaSection />
        <GabiSection />
        <SellSection />
        <UnitsSection />
      </main>
      <SiteFooter />
      <FloatingWhatsApp />
    </div>
  );
};

export default Index;
