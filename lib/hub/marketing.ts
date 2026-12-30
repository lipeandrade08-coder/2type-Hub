export const marketingFormats = { video: "Vídeo", photo: "Fotos", post: "Post" } as const;
export type MarketingFormat = keyof typeof marketingFormats;
export type MarketingClient = { id: string; name: string; plan: string };

export function isMarketingFormat(value: unknown): value is MarketingFormat {
  return typeof value === "string" && Object.hasOwn(marketingFormats, value);
}
