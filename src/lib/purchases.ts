import { Platform } from 'react-native';
import Purchases, { LOG_LEVEL, type PurchasesPackage } from 'react-native-purchases';

import { supabase } from '@/lib/supabase';

export type { PurchasesPackage };

// RevenueCat public SDK keys (safe in the app). Empty until the stores are set up.
const API_KEY =
  Platform.OS === 'ios'
    ? (process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY ?? '')
    : (process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ?? '');

/** False until RevenueCat keys are added: the app then shows "Premium is coming soon". */
export const purchasesAvailable = API_KEY.length > 0;

let configured = false;

/** Connects RevenueCat to the signed-in user, so purchases belong to their SpeakMate account. */
export async function identifyPurchaser(userId: string): Promise<void> {
  if (!purchasesAvailable) return;
  try {
    if (!configured) {
      if (__DEV__) Purchases.setLogLevel(LOG_LEVEL.WARN);
      Purchases.configure({ apiKey: API_KEY, appUserID: userId });
      configured = true;
    } else {
      await Purchases.logIn(userId);
    }
  } catch (e) {
    console.warn('RevenueCat setup failed', e);
  }
}

/** Call on sign-out so the next person on this phone does not inherit Premium. */
export async function resetPurchaser(): Promise<void> {
  if (!configured) return;
  try {
    await Purchases.logOut();
  } catch {
    // Already anonymous: nothing to do.
  }
}

/** The plans to show (monthly, yearly...), with prices from Google Play / the App Store. */
export async function getPackages(): Promise<PurchasesPackage[]> {
  if (!configured) return [];
  const offerings = await Purchases.getOfferings();
  return offerings.current?.availablePackages ?? [];
}

/** Asks our server to re-check Premium with RevenueCat right away. Returns true if active. */
async function syncPremium(): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke('sync-premium');
  if (error) throw new Error('Your purchase went through, but we could not update your account yet. Try "Restore purchases" in a minute.');
  return Boolean((data as { premium?: boolean })?.premium);
}

/** Buys a plan. Returns 'cancelled' if the user closed the store sheet. */
export async function buy(pkg: PurchasesPackage): Promise<'premium' | 'cancelled'> {
  try {
    await Purchases.purchasePackage(pkg);
  } catch (e) {
    if ((e as { userCancelled?: boolean }).userCancelled) return 'cancelled';
    throw new Error((e as Error).message || 'The purchase did not go through.');
  }
  await syncPremium();
  return 'premium';
}

/** Finds earlier purchases made with this Google / Apple account. Returns true if Premium is active. */
export async function restore(): Promise<boolean> {
  if (!configured) return false;
  await Purchases.restorePurchases();
  return syncPremium();
}
