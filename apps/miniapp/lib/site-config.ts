export const SITE_BASE_URL = new URL(
  "https://ai-nikitka93.github.io/medsearchrb/",
);

export function absoluteSiteUrl(path = "") {
  return new URL(path.replace(/^\/+/, ""), SITE_BASE_URL);
}
