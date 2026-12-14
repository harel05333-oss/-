import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { Image, View } from 'react-native';
import type { Exercise } from '../core/types';
import { useTr } from '../lib/i18n';
import { colors, radius } from '../lib/theme';
import { Button } from './ui';

const isFile = (url: string) => /\.(mp4|m3u8|mov|webm)(\?|$)/i.test(url);

function Player({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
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

/**
 * The exercise demo. A video file from the licensed library plays inline, on a loop
 * and without sound. Any other link (YouTube, for example) opens in the browser.
 */
export function ExerciseVideo({ exercise }: { exercise: Exercise | undefined }) {
  const tr = useTr();
  if (!exercise) return null;
  const url = exercise.video_url;
  if (url && isFile(url)) return <Player url={url} />;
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
