import type { MetadataRoute } from "next";
import {
  getPublicCatalogSnapshot,
  getPublicClinics,
  getPublicDoctors,
} from "@/lib/public-catalog";
import { absoluteSiteUrl } from "@/lib/site-config";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const snapshot = getPublicCatalogSnapshot();
  const lastModified = new Date(snapshot.generated_at);

  return [
    { url: absoluteSiteUrl().toString(), lastModified },
    { url: absoluteSiteUrl("list/").toString(), lastModified },
    ...getPublicDoctors().map((doctor) => ({
      url: absoluteSiteUrl(
        "doctor/" + encodeURIComponent(doctor.slug) + "/",
      ).toString(),
      lastModified,
    })),
    ...getPublicClinics().map((clinic) => ({
      url: absoluteSiteUrl(
        "clinic/" + encodeURIComponent(clinic.slug) + "/",
      ).toString(),
      lastModified,
    })),
  ];
}
