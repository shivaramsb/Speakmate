// Subscriptions are bought in the phone app (Google Play / App Store), not on the web.
export type PurchasesPackage = {
  identifier: string;
  packageType: string;
  product: { title: string; priceString: string; description: string };
};

export const purchasesAvailable = false;
export async function identifyPurchaser(_userId: string): Promise<void> {}
export async function resetPurchaser(): Promise<void> {}
export async function getPackages(): Promise<PurchasesPackage[]> {
  return [];
}
export async function buy(_pkg: PurchasesPackage): Promise<'premium' | 'cancelled'> {
  return 'cancelled';
}
export async function restore(): Promise<boolean> {
  return false;
}
