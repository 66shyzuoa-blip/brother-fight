'use client';
import type { ShopItem } from '@genex-ai/embed-sdk';
// The standalone game has no external account or payment service.
export function useArmoryShop() {
  return {
    item: null as ShopItem | null, guest: true, owned: false, loading: false, buying: false,
    message: 'The online shop is disabled in this standalone build.',
    refresh: async (): Promise<boolean> => false,
    purchase: () => {},
  };
}
export type ArmoryShop = ReturnType<typeof useArmoryShop>;
