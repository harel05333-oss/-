import { useVideoPlayer, VideoView } from 'expo-video';
import * as WebBrowser from 'expo-web-browser';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createElement, useEffect, useState } from 'react';
import { Image, Platform, Pressable, View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Exercise } from '../core/types';
import { parseVideoLink } from '../core/video';
import { useTr } from '../lib/i18n';
import { colors, radius } from '../lib/theme';
import { Button, Chip, Row, T } from './ui';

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
function EmbedPlayer({ src, original, label }: { src: string; original: string; label: string }) {
  if (Platform.OS === 'web' && process.env.EXPO_PUBLIC_DEMO === '1') {
    // The demo page may not embed other sites, so it links out instead.
    return (
      <View style={[frame, { alignItems: 'center', justifyContent: 'center' }]}>
        {createElement(
          'a',
          {
            href: original,
            target: '_blank',
            rel: 'noopener',
            style: { color: '#fff', fontSize: 18, fontWeight: 700, textDecoration: 'none', padding: 16, textAlign: 'center', fontFamily: 'system-ui, sans-serif' },
          },
          `▶ ${label}`,
        )}
      </View>
    );
  }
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
const DEMO_KEY = 'tmrl.demo';
type Demo = 'male' | 'female';
let savedDemo: Demo | null = null;

/** Who demonstrates: remembered on the phone, shared by every exercise. */
function useDemo(): [Demo, (d: Demo) => void] {
  const [demo, setDemo] = useState<Demo>(savedDemo ?? 'male');
  useEffect(() => {
    if (savedDemo) return;
    AsyncStorage.getItem(DEMO_KEY).then((v) => {
      savedDemo = v === 'female' ? 'female' : 'male';
      setDemo(savedDemo);
    });
  }, []);
  return [
    demo,
    (d) => {
      savedDemo = d;
      setDemo(d);
      AsyncStorage.setItem(DEMO_KEY, d);
    },
  ];
}

export function ExerciseVideo({ exercise }: { exercise: Exercise | undefined }) {
  const tr = useTr();
  const [demo, setDemo] = useDemo();
  if (!exercise) return null;
  const both = !!exercise.video_url && !!exercise.video_url_female;
  const url = demo === 'female' && exercise.video_url_female ? exercise.video_url_female : exercise.video_url;
  const switcher = both ? (
    <Row style={{ gap: 8 }}>
      <Chip label={tr('גבר', 'Man')} selected={demo === 'male'} onPress={() => setDemo('male')} />
      <Chip label={tr('אישה', 'Woman')} selected={demo === 'female'} onPress={() => setDemo('female')} />
    </Row>
  ) : null;
  const link = url ? parseVideoLink(url) : null;
  if (link?.kind === 'file')
    return (
      <View style={{ gap: 6 }}>
        {switcher}
        <FilePlayer key={link.url} url={link.url} />
      </View>
    );
  if (link?.kind === 'youtube' || link?.kind === 'vimeo') {
    // If the owner blocks playback inside apps, the athlete can still open it there.
    const original = url!;
    return (
      <View style={{ gap: 4 }}>
        {switcher}
        <EmbedPlayer
          key={link.embed}
          src={link.embed}
          original={original}
          label={link.kind === 'vimeo' ? tr('צפה בסרטון ב-Vimeo', 'Watch on Vimeo') : tr('צפה בסרטון ביוטיוב', 'Watch on YouTube')}
        />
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
