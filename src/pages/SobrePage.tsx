import { useEffect } from "react";
import Navbar from "@/components/Navbar";
import SiteFooter from "@/components/SiteFooter";
import ChaveDaCasa from "@/components/sobre/ChaveDaCasa";
import { UnitsSection } from "@/components/home/Sections";
import { BRAND_LEGAL_NAME } from "@/lib/brand";

/**
 * Nossa história: uma travessia guiada pela rolagem. A chave da MAFUZ gira
 * enquanto a história é contada e, no fim, abre a porta para o filme da casa.
 * Depois, os três endereços.
 */
const SobrePage = () => {
  useEffect(() => {
    document.title = `Nossa história · ${BRAND_LEGAL_NAME}`;
  }, []);

  return (
    <div className="min-h-screen bg-background">
      <Navbar />
      <ChaveDaCasa />
      <UnitsSection />
      <SiteFooter />
    </div>
  );
};

export default SobrePage;
