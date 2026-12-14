// Voice and vibration during workouts.
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';
import { Platform, Vibration } from 'react-native';
import type { Buzz, Cue } from '../../core/cues';
import type { Locale } from '../../core/types';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Android vibration patterns: [wait, buzz, wait, buzz, ...] in ms.
const ANDROID: Record<Buzz, number[]> = {
  long: [0, 700],
  double: [0, 200, 150, 200],
  triple: [0, 200, 120, 200, 120, 200],
  tick: [0, 60],
  warning: [0, 120, 80, 120, 80, 400],
};

export async function buzz(kind: Buzz) {
  if (Platform.OS === 'web') return;
  if (Platform.OS === 'android') {
    Vibration.vibrate(ANDROID[kind]);
    return;
  }
  // iOS has no long vibration API; strong taps in a pattern stand in for it.
  try {
    switch (kind) {
      case 'long':
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await wait(150);
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case 'double':
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        await wait(180);
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case 'triple':
        for (let i = 0; i < 3; i++) {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
          await wait(150);
        }
        break;
      case 'tick':
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case 'warning':
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
    }
  } catch {
    // Haptics are best effort.
  }
}

let voiceOn = true;
export function setVoice(on: boolean) {
  voiceOn = on;
  if (!on) Speech.stop();
}

export function speak(text: string, locale: Locale, interrupt = false) {
  if (!voiceOn || !text) return;
  if (interrupt) Speech.stop();
  Speech.speak(text, {
    language: locale === 'he' ? 'he-IL' : 'en-US',
    rate: Platform.OS === 'ios' ? 0.52 : 1.0,
    // Lets the voice play over music and with the screen locked.
    useApplicationAudioSession: false,
  });
}

export function play(cue: Cue | null, locale: Locale) {
  if (!cue) return;
  if (cue.buzz) buzz(cue.buzz);
  // Step changes cut off anything still being said; countdowns never queue up.
  speak(cue.text, locale, cue.buzz === 'long' || cue.buzz === 'double' || cue.buzz === 'triple' || cue.buzz === 'tick');
}
