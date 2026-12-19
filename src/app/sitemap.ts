import type { MetadataRoute } from "next";

const BASE = "https://www.weldrank.xyz";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: `${BASE}/`, changeFrequency: "hourly", priority: 1 },
    { url: `${BASE}/rankings`, changeFrequency: "hourly", priority: 0.9 },
    { url: `${BASE}/about`, changeFrequency: "monthly", priority: 0.8 },
    { url: `${BASE}/discuss`, changeFrequency: "daily", priority: 0.7 },
  ];
}
