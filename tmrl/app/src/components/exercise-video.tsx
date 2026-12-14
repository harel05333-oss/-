import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import { createElement } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Exercise } from '../core/types';
import { parseVideoLink } from '../core/video';
import { useTr } from '../lib/i18n';
import { colors, radius } from '../lib/theme';
import { Button, T } from './ui';

const frame = { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.card } as const;

function FilePlayer({ url }: { url: string }) {
  const player = useVideoPlayer(url, (p) => {
    p.loop = true;
    p.muted = true;
    p.play();
  });
  return <VideoView player={player} style={frame} contentFit="contain" nativeControls={false} />;
}

/**
 * A YouTube or Vimeo embed, inside the app. On phones it sits in a WebView with
 * a real origin (YouTube refuses to play in a page without one).
 */
function EmbedPlayer({ src }: { src: string }) {
  if (Platform.OS === 'web') {
    return (
      <View style={frame}>
        {createElement('iframe', {
          src,
          style: { width: '100%', height: '100%', border: 0 },
          allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
          allowFullScreen: true,
        })}
      </View>
    );
  }
  const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:#111827}iframe{border:0;width:100%;height:100%}</style></head><body><iframe src="${src}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe></body></html>`;
  return (
    <View style={frame}>
      <WebView
        source={{ html, baseUrl: 'https://tmrl.app' }}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        allowsFullscreenVideo
        scrollEnabled={false}
        style={{ backgroundColor: colors.card }}
      />
    </View>
  );
}

/**
 * The exercise demo. YouTube, Vimeo and video files play inside the app, muted,
 * on a loop. Any other link opens in the browser.
 */
export function ExerciseVideo({ exercise }: { exercise: Exercise | undefined }) {
  const tr = useTr();
  if (!exercise) return null;
  const link = exercise.video_url ? parseVideoLink(exercise.video_url) : null;
  if (link?.kind === 'file') return <FilePlayer url={link.url} />;
  if (link?.kind === 'youtube' || link?.kind === 'vimeo') {
    // If the owner blocks playback inside apps, the athlete can still open it there.
    const original = exercise.video_url!;
    return (
      <View style={{ gap: 4 }}>
        <EmbedPlayer src={link.embed} />
        <Pressable onPress={() => WebBrowser.openBrowserAsync(original)} hitSlop={6}>
          <T kind="small" style={{ color: colors.textFaint }}>
            {link.kind === 'vimeo' ? tr('לא מתנגן? פתח ב-Vimeo', "Won't play? Open in Vimeo") : tr('לא מתנגן? פתח ביוטיוב', "Won't play? Open in YouTube")}
          </T>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      {exercise.image_url ? <Image source={{ uri: exercise.image_url }} style={frame} resizeMode="contain" /> : null}
      {link ? <Button kind="secondary" title={tr('▶ צפה בסרטון', '▶ Watch video')} onPress={() => WebBrowser.openBrowserAsync(link.url)} /> : null}
    </View>
  );
}
