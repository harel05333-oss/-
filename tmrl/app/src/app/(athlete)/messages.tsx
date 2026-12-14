import { SafeAreaView } from 'react-native-safe-area-context';
import { Thread } from '../../components/bits';
import { Loading } from '../../components/ui';
import { useSession } from '../../lib/session';
import { colors } from '../../lib/theme';

/** The general chat with the coach. */
export default function Messages() {
  const { profile } = useSession();
  if (!profile) return <Loading />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['left', 'right']}>
      <Thread athleteId={profile.id} plannedId={null} />
    </SafeAreaView>
  );
}
