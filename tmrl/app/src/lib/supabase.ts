import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

/** The demo build answers from sample data on the device, with no server. */
export const demo = process.env.EXPO_PUBLIC_DEMO === '1';

export const configured = demo || Boolean(url && key);

export const supabase: SupabaseClient = demo
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('./demo/client').demoClient as unknown as SupabaseClient)
  : createClient(url || 'https://not-configured.supabase.co', key || 'not-configured', {
      auth: {
        storage: Platform.OS === 'web' ? undefined : AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });

// Keep the session fresh only while the app is in front (Supabase's advice for React Native).
if (Platform.OS !== 'web' && !demo) {
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

/** Calls an Edge Function with the signed-in user's token. */
export async function callFunction<T = unknown>(name: string, body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body });
  if (error) throw error;
  return data as T;
}
