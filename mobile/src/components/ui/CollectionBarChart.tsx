import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { Palette, Spacing, Typography } from '@/theme/tokens';
import { formatInrFromPaise } from '@/utils/format';

export interface BarDatum {
  label: string;
  valuePaise: number;
  highlight?: boolean;
}

export function CollectionBarChart({
  data,
  emptyLabel = 'No collection entries in this period yet'
}: {
  data: BarDatum[];
  emptyLabel?: string;
}) {
  const [width, setWidth] = useState(300);

  if (data.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>{emptyLabel}</Text>
      </View>
    );
  }

  const chartHeight = 160;
  const topPad = 18;
  const bottomPad = 26;
  const plotHeight = chartHeight - topPad - bottomPad;

  // Always start scale at 0 so bars never exaggerate small differences (Context.md §5.10)
  const maxVal = Math.max(...data.map((d) => d.valuePaise), 100);
  const count = data.length;
  const slotWidth = Math.max(36, (width - 16) / count);
  const barWidth = Math.min(34, Math.max(16, slotWidth * 0.56));

  return (
    <View
      style={styles.container}
      onLayout={(e) => setWidth(Math.max(220, e.nativeEvent.layout.width))}
    >
      <View style={styles.scaleRow}>
        <Text style={styles.scaleLabel}>Scale: ₹0 – {formatInrFromPaise(maxVal)}</Text>
      </View>
      <Svg width="100%" height={chartHeight}>
        <Line
          x1={8}
          y1={topPad + plotHeight}
          x2={width - 8}
          y2={topPad + plotHeight}
          stroke={Palette.border}
          strokeWidth={1}
        />
        <Line
          x1={8}
          y1={topPad + plotHeight / 2}
          x2={width - 8}
          y2={topPad + plotHeight / 2}
          stroke={Palette.border}
          strokeDasharray="4,4"
          strokeWidth={1}
        />
        {data.slice(-8).map((item, idx, visible) => {
          const vCount = visible.length;
          const vSlot = (width - 16) / vCount;
          const x = 8 + idx * vSlot + (vSlot - barWidth) / 2;
          const barH = Math.max(3, (item.valuePaise / maxVal) * plotHeight);
          const y = topPad + plotHeight - barH;

          return (
            <React.Fragment key={`${item.label}-${idx}`}>
              <Rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={6}
                fill={item.highlight ? Palette.orange : Palette.primaryBlue}
              />
              <SvgText
                x={x + barWidth / 2}
                y={chartHeight - 8}
                fontSize={10}
                fill={Palette.textSecondary}
                textAnchor="middle"
              >
                {item.label.slice(0, 7)}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.xs
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end'
  },
  scaleLabel: {
    ...Typography.micro,
    color: Palette.textSecondary
  },
  emptyBox: {
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Palette.surfaceMuted,
    borderRadius: 12,
    paddingHorizontal: Spacing.lg
  },
  emptyText: {
    ...Typography.caption,
    color: Palette.textSecondary,
    textAlign: 'center'
  }
});
