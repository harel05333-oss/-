import { useVideoPlayer, VideoView, type VideoSource } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import type { Exercise } from '../core/types';
import { useTr } from '../lib/i18n';
import { supabase, supabaseUrl } from '../lib/supabase';
import { colors, radius } from '../lib/theme';
import { Button, Choice, T } from './ui';

const isFile = (url: string) => /\.(mp4|m3u8|mov|webm)(\?|$)/i.test(url);

function Player({ source }: { source: VideoSource }) {
  const player = useVideoPlayer(source, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return (
    <VideoView
      player={player}
      style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: colors.card }}
      contentFit="contain"
      nativeControls={false}
    />
  );
}

/** A MuscleWiki demo, streamed through our server so the library key stays secret. */
function MuscleWikiPlayer({ exercise }: { exercise: Exercise }) {
  const tr = useTr();
  const [angle, setAngle] = useState<'front' | 'side'>('front');
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setToken(data.session?.access_token ?? null));
  }, []);
  if (!token) return <View style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: colors.card }} />;
  const uri = `${supabaseUrl}/functions/v1/musclewiki?exercise=${encodeURIComponent(exercise.id)}&angle=${angle}&token=${encodeURIComponent(token)}`;
  return (
    <View style={{ gap: 6 }}>
      <Player key={angle} source={{ uri, headers: { Authorization: `Bearer ${token}` }, contentType: 'progressive' }} />
      <Choice
        options={[
          { value: 'front', label: tr('מלפנים', 'Front') },
          { value: 'side', label: tr('מהצד', 'Side') },
        ]}
        value={angle}
        onChange={setAngle}
      />
      <T kind="small" style={{ color: colors.textFaint }}>
        {tr('סרטון: MuscleWiki.com', 'Video: MuscleWiki.com')}
      </T>
    </View>
  );
}

/**
 * The exercise demo. A MuscleWiki-linked exercise streams its studio video;
 * a direct video file plays inline (looped, muted); any other link opens in the browser.
 */
export function ExerciseVideo({ exercise }: { exercise: Exercise | undefined }) {
  const tr = useTr();
  if (!exercise) return null;
  const url = exercise.video_url;
  if (url && isFile(url)) return <Player source={url} />;
  if (exercise.musclewiki_id && supabaseUrl) return <MuscleWikiPlayer exercise={exercise} />;
  return (
    <View style={{ gap: 8 }}>
      {exercise.image_url ? (
        <Image
          source={{ uri: exercise.image_url }}
          style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, backgroundColor: colors.card }}
          resizeMode="contain"
        />
      ) : null}
      {url ? <Button kind="secondary" title={tr('▶ צפה בסרטון', '▶ Watch video')} onPress={() => WebBrowser.openBrowserAsync(url)} /> : null}
    </View>
  );
}
