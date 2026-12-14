import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';
import type { StepResult, TrackPoint } from '../core/engine';
import type { FlatStep } from '../core/expand';
import { formatPace } from '../core/format';
import { colors } from '../lib/theme';
import { stepColor } from './workout-view';

function useWidth(initial = 320) {
  const [w, setW] = useState(initial);
  return [w, (e: LayoutChangeEvent) => setW(Math.round(e.nativeEvent.layout.width))] as const;
}

/** Which step a moment of the run belongs to. */
function stepAt(sec: number, results: StepResult[]): StepResult | undefined {
  return results.find((r) => sec >= r.start && sec <= r.end);
}

/** The route drawn from the GPS points, each step in its colour. No map tiles needed. */
export function RouteMap({ track, results, steps }: { track: TrackPoint[]; results: StepResult[]; steps: FlatStep[] }) {
  const [width, onLayout] = useWidth();
  if (track.length < 2) return null;
  const lats = track.map((p) => p[1]);
  const lons = track.map((p) => p[2]);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  const k = Math.cos(((minLat + maxLat) / 2) * (Math.PI / 180));
  const spanX = (maxLon - minLon) * k || 1e-6;
  const spanY = maxLat - minLat || 1e-6;
  const height = Math.min(320, Math.max(160, (width * spanY) / spanX));
  const pad = 12;
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);
  const x = (lon: number) => pad + ((lon - minLon) * k * scale) + (width - pad * 2 - spanX * scale) / 2;
  const y = (lat: number) => height - pad - (lat - minLat) * scale - (height - pad * 2 - spanY * scale) / 2;

  // Split the line where the step changes, so each piece gets its step colour.
  const pieces: { color: string; pts: string[] }[] = [];
  for (const p of track) {
    const r = stepAt(p[0], results);
    const color = r ? stepColor(steps[r.index]?.kind ?? 'interval') : colors.textFaint;
    const pt = `${x(p[2]).toFixed(1)},${y(p[1]).toFixed(1)}`;
    const last = pieces[pieces.length - 1];
    if (last && last.color === color) last.pts.push(pt);
    else pieces.push({ color, pts: last ? [last.pts[last.pts.length - 1], pt] : [pt] });
  }
  return (
    <View onLayout={onLayout} style={{ backgroundColor: colors.card, borderRadius: 12 }}>
      <Svg width={width} height={height}>
        {pieces.map((pc, i) => (
          <Polyline key={i} points={pc.pts.join(' ')} fill="none" stroke={pc.color} strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
        ))}
      </Svg>
    </View>
  );
}

/**
 * Pace over the run (top) and elevation (bottom), with the target pace window
 * of each step drawn as a band behind the line.
 */
export function PaceChart({ track, results, steps }: { track: TrackPoint[]; results: StepResult[]; steps: FlatStep[] }) {
  const [width, onLayout] = useWidth();
  if (track.length < 3) return null;
  const H = 180;
  const EH = 60;
  const left = 40;
  const total = track[track.length - 1][0] || 1;
  // Pace from the distance covered over ~20 s around each point.
  const paces: { t: number; pace: number }[] = [];
  for (let i = 0; i < track.length; i++) {
    const a = track[Math.max(0, i - 5)];
    const b = track[Math.min(track.length - 1, i + 5)];
    const d = b[4] - a[4];
    const dt = b[0] - a[0];
    if (d > 10 && dt > 0) paces.push({ t: track[i][0], pace: dt / (d / 1000) });
  }
  if (!paces.length) return null;
  const sorted = paces.map((p) => p.pace).sort((a, b) => a - b);
  const fast = Math.max(150, sorted[Math.floor(sorted.length * 0.02)] - 15);
  const slow = Math.min(720, sorted[Math.floor(sorted.length * 0.98)] + 15);
  const X = (t: number) => left + (t / total) * (width - left - 4);
  const Y = (p: number) => 8 + ((Math.min(slow, Math.max(fast, p)) - fast) / (slow - fast || 1)) * (H - 16);
  const line = paces.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(p.pace).toFixed(1)}`).join('');
  const alts = track.filter((p) => p[3] != null).map((p) => ({ t: p[0], a: p[3] as number }));
  const aMin = Math.min(...alts.map((a) => a.a));
  const aMax = Math.max(...alts.map((a) => a.a));
  const AY = (a: number) => H + 8 + EH - ((a - aMin) / (aMax - aMin || 1)) * (EH - 8);
  const elev = alts.length > 1 ? alts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${AY(p.a).toFixed(1)}`).join('') : '';
  const ticks = [fast, (fast + slow) / 2, slow];
  return (
    <View onLayout={onLayout}>
      <Svg width={width} height={H + EH + 12}>
        {results.map((r) => {
          const s = steps[r.index];
          if (!s) return null;
          const color = stepColor(s.kind);
          return (
            <Rect key={`bg${r.index}`} x={X(r.start)} y={0} width={Math.max(1, X(r.end) - X(r.start))} height={H} fill={color} opacity={0.08} />
          );
        })}
        {results.map((r) => {
          const s = steps[r.index];
          if (!s?.pace) return null;
          return (
            <Rect
              key={`t${r.index}`}
              x={X(r.start)}
              y={Y(s.pace.fast)}
              width={Math.max(1, X(r.end) - X(r.start))}
              height={Math.max(2, Y(s.pace.slow) - Y(s.pace.fast))}
              fill={stepColor(s.kind)}
              opacity={0.35}
            />
          );
        })}
        {ticks.map((p) => (
          <SvgText key={p} x={2} y={Y(p) + 4} fill={colors.textFaint} fontSize={10}>
            {formatPace(p)}
          </SvgText>
        ))}
        <Line x1={left} x2={width} y1={H} y2={H} stroke={colors.border} />
        <Path d={line} fill="none" stroke={colors.text} strokeWidth={1.5} />
        {elev ? <Path d={elev} fill="none" stroke={colors.textMuted} strokeWidth={1.5} /> : null}
        {alts.length > 1 ? (
          <SvgText x={2} y={H + 20} fill={colors.textFaint} fontSize={10}>
            {`${Math.round(aMax)}m`}
          </SvgText>
        ) : null}
      </Svg>
    </View>
  );
}

/** Weekly distance for the last weeks, as bars. */
export function VolumeBars({ data, unit }: { data: { label: string; value: number }[]; unit: string }) {
  const [width, onLayout] = useWidth();
  const H = 110;
  const max = Math.max(1, ...data.map((d) => d.value));
  const bw = (width - 8) / Math.max(1, data.length);
  return (
    <View onLayout={onLayout}>
      <Svg width={width} height={H + 30}>
        {data.map((d, i) => {
          const h = (d.value / max) * H;
          const last = i === data.length - 1;
          return (
            <Rect key={i} x={4 + i * bw + bw * 0.15} y={H - h + 14} width={bw * 0.7} height={Math.max(1, h)} rx={4} fill={last ? colors.accent : colors.border} />
          );
        })}
        {data.map((d, i) => (
          <SvgText key={`v${i}`} x={4 + i * bw + bw / 2} y={H - (d.value / max) * H + 10} fill={colors.textMuted} fontSize={10} textAnchor="middle">
            {d.value ? `${Math.round(d.value)}` : ''}
          </SvgText>
        ))}
        {data.map((d, i) => (
          <SvgText key={`l${i}`} x={4 + i * bw + bw / 2} y={H + 28} fill={colors.textFaint} fontSize={10} textAnchor="middle">
            {d.label}
          </SvgText>
        ))}
        <SvgText x={width - 4} y={10} fill={colors.textFaint} fontSize={10} textAnchor="end">
          {unit}
        </SvgText>
      </Svg>
    </View>
  );
}
