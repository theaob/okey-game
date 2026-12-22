import { Capacitor } from "@capacitor/core";
import { COIN_PACKS } from "../core/economy";

export interface CoinOffer {
  productId: string;
  coins: number;
  price: string;
}

const native = () => Capacitor.getPlatform() === "android";

/** Coin packs with store prices. On the web (dev) they are test purchases. */
export async function coinOffers(): Promise<CoinOffer[]> {
  if (!native()) return COIN_PACKS.map((p) => ({ ...p, price: "TEST" }));
  const { NativePurchases, PURCHASE_TYPE } = await import("@capgo/native-purchases");
  const { products } = await NativePurchases.getProducts({
    productIdentifiers: COIN_PACKS.map((p) => p.productId),
    productType: PURCHASE_TYPE.INAPP,
  });
  return COIN_PACKS.flatMap((p) => {
    const prod = products.find((x) => x.identifier === p.productId);
    // The UI font lacks some currency symbols, so show e.g. "49.99 TRY".
    return prod ? [{ ...p, price: `${prod.price.toFixed(2)} ${prod.currencyCode}` }] : [];
  });
}

/** Runs the Play purchase flow. Returns the purchase token for the server to verify. */
export async function buyCoinPack(productId: string): Promise<string | null> {
  if (!native()) return `test-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  const { NativePurchases, PURCHASE_TYPE } = await import("@capgo/native-purchases");
  const tx = await NativePurchases.purchaseProduct({
    productIdentifier: productId,
    productType: PURCHASE_TYPE.INAPP,
    isConsumable: true,
  });
  return tx.purchaseToken ?? null;
}
