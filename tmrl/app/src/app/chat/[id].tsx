import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Thread } from '../../components/bits';
import { supabase } from '../../lib/supabase';
import { colors } from '../../lib/theme';

/** The coach's general chat with one athlete. */
export default function Chat() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [name, setName] = useState('');
  useEffect(() => {
    supabase.from('profiles').select('full_name').eq('id', id).maybeSingle().then(({ data }) => setName(data?.full_name ?? ''));
  }, [id]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['left', 'right', 'bottom']}>
      {name ? <Stack.Screen options={{ title: name }} /> : null}
      <Thread athleteId={id} plannedId={null} />
    </SafeAreaView>
  );
}
