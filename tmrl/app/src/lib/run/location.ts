// Background GPS for runs. The task must be defined when the JS bundle loads,
// so this file is imported by the root layout.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import type { GpsSample } from '../../core/engine';

export const RUN_TASK = 'tmrl-run-location';

type Listener = (samples: GpsSample[]) => void;
let listener: Listener | null = null;
let pending: GpsSample[] = [];

function toSample(l: Location.LocationObject): GpsSample {
  return {
    t: l.timestamp,
    lat: l.coords.latitude,
    lon: l.coords.longitude,
    alt: l.coords.altitude,
    accuracy: l.coords.accuracy,
  };
}

if (Platform.OS !== 'web') {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(RUN_TASK, async ({ data, error }) => {
    if (error || !data?.locations?.length) return;
    const samples = data.locations.map(toSample);
    if (listener) listener(samples);
    else pending.push(...samples);
  });
}

/** The run screen subscribes here. Samples that arrived while nobody listened are delivered first. */
export function onSamples(l: Listener | null) {
  listener = l;
  if (l && pending.length) {
    const p = pending;
    pending = [];
    l(p);
  }
}

export type TrackingResult = 'ok' | 'denied' | 'no-background';

// Demo build: a runner going round Park HaYarkon at about 5:00/km, one fix a second.
const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';
let demoTimer: ReturnType<typeof setInterval> | null = null;

function startDemoTrack() {
  if (demoTimer) clearInterval(demoTimer);
  let dist = 0;
  demoTimer = setInterval(() => {
    dist += 3.2 + Math.random() * 0.4;
    const th = (dist / 3200) * 2 * Math.PI;
    const sample: GpsSample = {
      t: Date.now(),
      lat: 32.1005 + 0.0045 * Math.sin(th),
      lon: 34.8085 + 0.0062 * Math.cos(th),
      alt: 12 + 6 * Math.sin(2 * th),
      accuracy: 5,
    };
    if (listener) listener([sample]);
    else pending.push(sample);
  }, 1000);
}

export async function startTracking(notificationTitle: string, notificationBody: string): Promise<TrackingResult> {
  if (DEMO) {
    pending = [];
    startDemoTrack();
    return 'ok';
  }
  if (Platform.OS === 'web') return 'denied';
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'denied';
  // "Always" lets the run continue with the screen locked. Without it we still run while the app is open.
  const bg = await Location.requestBackgroundPermissionsAsync().catch(() => null);
  pending = [];
  if (await Location.hasStartedLocationUpdatesAsync(RUN_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(RUN_TASK);
  }
  await Location.startLocationUpdatesAsync(RUN_TASK, {
    accuracy: Location.Accuracy.BestForNavigation,
    timeInterval: 1000,
    distanceInterval: 0,
    activityType: Location.LocationActivityType.Fitness,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle,
      notificationBody,
      notificationColor: '#2563eb',
      killServiceOnDestroy: false,
    },
  });
  return bg?.status === 'granted' ? 'ok' : 'no-background';
}

export async function stopTracking() {
  if (demoTimer) {
    clearInterval(demoTimer);
    demoTimer = null;
    pending = [];
    return;
  }
  if (Platform.OS === 'web') return;
  if (await Location.hasStartedLocationUpdatesAsync(RUN_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(RUN_TASK);
  }
  // The listener belongs to the run screen, which removes it itself. Clearing it
  // here cut the screen off whenever it restarted tracking.
  pending = [];
}
