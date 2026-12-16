import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline, Text as SvgText } from 'react-native-svg';
import { Palette, Spacing, Typography } from '@/theme/tokens';
import type { StudentMarkTrendPoint } from '@/types/api';

/**
 * Renders chronological test percentages on a fixed 0%-100% scale
 * so performance trends are never visually exaggerated.
 */
export function MarksTrendChart({ data }: { data: StudentMarkTrendPoint[] }) {
  const [width, setWidth] = useState(300);

  if (data.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>No graded tests yet to chart progress.</Text>
      </View>
    );
  }

  const visible = data.slice(-8);
  const chartHeight = 164;
  const leftPad = 28;
  const rightPad = 14;
  const topPad = 18;
  const bottomPad = 28;
  const plotWidth = Math.max(120, width - leftPad - rightPad);
  const plotHeight = chartHeight - topPad - bottomPad;

  const points = visible.map((item, idx) => {
    const x =
      visible.length === 1
        ? leftPad + plotWidth / 2
        : leftPad + (idx / (visible.length - 1)) * plotWidth;
    const clamped = Math.max(0, Math.min(100, item.percent));
    const y = topPad + plotHeight - (clamped / 100) * plotHeight;
    return { x, y, item };
  });

  const polylinePoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <View
      style={styles.container}
      onLayout={(e) => setWidth(Math.max(220, e.nativeEvent.layout.width))}
    >
      <View style={styles.scaleRow}>
        <Text style={styles.scaleLabel}>Scale: 0% â€“ 100%</Text>
      </View>
      <Svg width="100%" height={chartHeight}>
        {[0, 50, 100].map((tick) => {
          const y = topPad + plotHeight - (tick / 100) * plotHeight;
          return (
            <React.Fragment key={tick}>
              <Line
                x1={leftPad}
                y1={y}
                x2={width - rightPad}
                y2={y}
                stroke={Palette.border}
                strokeDasharray={tick === 0 ? undefined : '4,4'}
                strokeWidth={1}
              />
              <SvgText
                x={leftPad - 6}
                y={y + 4}
                fontSize={11}
                fill={Palette.textMuted}
                textAnchor="end"
              >
                {tick}%
              </SvgText>
            </React.Fragment>
          );
        })}

        {points.length > 1 ? (
          <Polyline
            points={polylinePoints}
            fill="none"
            stroke={Palette.primaryBlue}
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ) : null}

        {points.map((pt, idx) => {
          const isLatest = idx === points.length - 1;
          const shortTitle =
            pt.item.subjectName.length > 5
              ? pt.item.subjectName.slice(0, 5)
              : pt.item.subjectName;
          return (
            <React.Fragment key={pt.item.assessmentId}>
              <Circle
                cx={pt.x}
                cy={pt.y}
                r={isLatest ? 5.5 : 4}
                fill={isLatest ? Palette.orange : Palette.primaryBlue}
                stroke={Palette.white}
                strokeWidth={1.5}
              />
              <SvgText
                x={pt.x}
                y={Math.max(12, pt.y - 8)}
                fontSize={11}
                fontWeight="700"
                fill={isLatest ? Palette.deepOrange : Palette.textPrimary}
                textAnchor="middle"
              >
                {Math.round(pt.item.percent)}%
              </SvgText>
              <SvgText
                x={pt.x}
                y={chartHeight - 6}
                fontSize={11}
                fill={Palette.textSecondary}
                textAnchor="middle"
              >
                {shortTitle}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.xs },
  scaleRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  scaleLabel: { ...Typography.micro, color: Palette.textSecondary },
  emptyBox: {
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surfaceMuted,
    borderRadius: 12,
    paddingHorizontal: Spacing.lg
  },
  emptyText: { ...Typography.caption, color: Palette.textSecondary, textAlign: 'center' }
});
