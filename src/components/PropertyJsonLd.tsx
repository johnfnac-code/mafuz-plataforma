import { useEffect } from "react";
import { BRAND_LEGAL_NAME } from "@/lib/brand";

interface PropertyJsonLdProps {
  id: string;
  title: string;
  description: string;
  image: string;
  price: number;
  neighborhood: string;
  city: string;
  state?: string;
  bedrooms?: number;
  bathrooms?: number;
  area?: number;
  url?: string;
}

/**
 * Injects Schema.org/RealEstateListing JSON-LD into <head> for SEO.
 * Removes itself on unmount.
 */
const PropertyJsonLd = ({
  id, title, description, image, price, neighborhood, city, state = "MG",
  bedrooms, bathrooms, area, url,
}: PropertyJsonLdProps) => {
  useEffect(() => {
    const canonical = url || (typeof window !== "undefined" ? window.location.href : "");
    const data = {
      "@context": "https://schema.org",
      "@type": "RealEstateListing",
      "@id": canonical,
      name: title,
      description,
      url: canonical,
      image: [image],
      datePosted: new Date().toISOString(),
      offers: {
        "@type": "Offer",
        price,
        priceCurrency: "BRL",
        availability: "https://schema.org/InStock",
      },
      address: {
        "@type": "PostalAddress",
        addressLocality: city,
        addressRegion: state,
        addressCountry: "BR",
        streetAddress: neighborhood,
      },
      ...(bedrooms && { numberOfRooms: bedrooms }),
      ...(bathrooms && { numberOfBathroomsTotal: bathrooms }),
      ...(area && {
        floorSize: { "@type": "QuantitativeValue", value: area, unitCode: "MTK" },
      }),
      brand: { "@type": "RealEstateAgent", name: BRAND_LEGAL_NAME },
    };

    const script = document.createElement("script");
    script.type = "application/ld+json";
    script.id = `jsonld-${id}`;
    script.textContent = JSON.stringify(data);
    document.head.appendChild(script);

    return () => {
      const existing = document.getElementById(`jsonld-${id}`);
      if (existing) existing.remove();
    };
  }, [id, title, description, image, price, neighborhood, city, state, bedrooms, bathrooms, area, url]);

  return null;
};

export default PropertyJsonLd;
