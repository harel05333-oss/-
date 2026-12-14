import { Redirect } from 'expo-router';
import { Empty, Loading, Screen } from '../components/ui';
import { deviceLocale } from '../lib/i18n';
import { useSession } from '../lib/session';
import { configured } from '../lib/supabase';

/** Sends everyone to the right place: sign in, join a coach, or their home. */
export default function Index() {
  const { session, profile, loading } = useSession();
  if (!configured) {
    return (
      <Screen>
        <Empty
          text={
            deviceLocale() === 'he'
              ? 'האפליקציה עדיין לא מחוברת ל-Supabase. ראה SETUP.md.'
              : 'The app is not connected to Supabase yet. See SETUP.md.'
          }
        />
      </Screen>
    );
  }
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/sign-in" />;
  if (!profile) return <Loading />;
  if (profile.role === 'coach') return <Redirect href="/dashboard" />;
  if (!profile.coach_id) return <Redirect href="/join" />;
  return <Redirect href="/today" />;
}
