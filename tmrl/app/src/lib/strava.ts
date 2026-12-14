import * as WebBrowser from 'expo-web-browser';
import { callFunction } from './supabase';

const STRAVA_REDIRECT = 'tmrl://tmrl.app/strava';

/** Opens Strava's consent screen and links the account. */
export async function connectStrava(): Promise<boolean> {
  const clientId = process.env.EXPO_PUBLIC_STRAVA_CLIENT_ID;
  if (!clientId) throw new Error('EXPO_PUBLIC_STRAVA_CLIENT_ID is not set');
  const url =
    'https://www.strava.com/oauth/mobile/authorize' +
    `?client_id=${encodeURIComponent(clientId)}` +
    `&redirect_uri=${encodeURIComponent(STRAVA_REDIRECT)}` +
    '&response_type=code&approval_prompt=auto&scope=activity:write,read';
  const res = await WebBrowser.openAuthSessionAsync(url, STRAVA_REDIRECT);
  if (res.type !== 'success') return false;
  const params = new URL(res.url).searchParams;
  if (params.get('error')) return false;
  const code = params.get('code');
  if (!code) return false;
  await callFunction('strava-connect', { code, scope: params.get('scope') ?? '' });
  return true;
}

