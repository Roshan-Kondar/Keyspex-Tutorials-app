import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import React, { useMemo } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { AnimatedPressable } from '@/components/ui/AnimatedPressable';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import {
  buildCalendarMonthCells,
  CALENDAR_WEEKDAY_HEADERS,
  formatMonthTitle,
  shiftMonthKey,
  type CalendarCell
} from '@/utils/studentHelpers';

export interface CalendarLegendItem {
  label: string;
  color: string;
}

interface CalendarGridProps {
  monthKey: string;
  selectedDateKey: string;
  todayDateKey?: string;
  onSelectDate: (dateKey: string) => void;
  onChangeMonth: (nextMonthKey: string) => void;
  getDayDots: (dateKey: string) => string[];
  legend?: CalendarLegendItem[];
}

export function CalendarGrid({
  monthKey,
  selectedDateKey,
  todayDateKey,
  onSelectDate,
  onChangeMonth,
  getDayDots,
  legend
}: CalendarGridProps) {
  const { width } = useWindowDimensions();
  const calendarCircleSize = Math.min(50, Math.max(36, Math.floor(((width - 72) / 7) * 0.78)));
  const calendarDayFontSize = width < 360 ? 14 : width >= 600 ? 16 : 15;
  const cells = useMemo(() => buildCalendarMonthCells(monthKey), [monthKey]);
  const rows = useMemo(() => {
    const chunked: CalendarCell[][] = [];
    for (let i = 0; i < cells.length; i += 7) {
      chunked.push(cells.slice(i, i + 7));
    }
    return chunked;
  }, [cells]);

  const monthTitle = useMemo(() => formatMonthTitle(monthKey), [monthKey]);
  const isCurrentMonthSelected = todayDateKey ? todayDateKey.startsWith(`${monthKey}-`) : false;

  return (
    <SurfaceCard style={styles.card}>
      <View style={styles.headerRow}>
        <AnimatedPressable
          onPress={() => onChangeMonth(shiftMonthKey(monthKey, -1))}
          accessibilityRole="button"
          accessibilityLabel="Previous month"
          style={styles.navBtn}
        >
          <ChevronLeft size={20} color={Palette.primaryBlue} />
        </AnimatedPressable>

        <View style={styles.titleCenter}>
          <Text style={styles.monthTitle}>{monthTitle}</Text>
          {todayDateKey && (!isCurrentMonthSelected || selectedDateKey !== todayDateKey) ? (
            <AnimatedPressable
              onPress={() => {
                onChangeMonth(todayDateKey.slice(0, 7));
                onSelectDate(todayDateKey);
              }}
              style={styles.todayPill}
            >
              <Text style={styles.todayPillText}>Today</Text>
            </AnimatedPressable>
          ) : null}
        </View>

        <AnimatedPressable
          onPress={() => onChangeMonth(shiftMonthKey(monthKey, 1))}
          accessibilityRole="button"
          accessibilityLabel="Next month"
          style={styles.navBtn}
        >
          <ChevronRight size={20} color={Palette.primaryBlue} />
        </AnimatedPressable>
      </View>

      <View style={styles.weekRow}>
        {CALENDAR_WEEKDAY_HEADERS.map((label, idx) => (
          <View key={`${label}-${idx}`} style={styles.weekCell}>
            <Text style={styles.weekText}>{label}</Text>
          </View>
        ))}
      </View>

      <View style={styles.grid}>
        {rows.map((row, rIdx) => (
          <View key={`row-${rIdx}`} style={styles.dayRow}>
            {row.map((cell, cIdx) => {
              if (!cell.dateKey || !cell.day) {
                return <View key={`empty-${rIdx}-${cIdx}`} style={styles.dayCell} />;
              }

              const dateKey = cell.dateKey;
              const isSelected = dateKey === selectedDateKey;
              const isToday = dateKey === todayDateKey;
              const dots = getDayDots(dateKey).slice(0, 3);

              return (
                <AnimatedPressable
                  key={dateKey}
                  onPress={() => onSelectDate(dateKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${dateKey}`}
                  style={styles.dayCell}
                >
                  <View
                    style={[
                      styles.dayCircle,
                      {
                        width: calendarCircleSize,
                        height: calendarCircleSize,
                        borderRadius: calendarCircleSize / 2
                      },
                      isToday && !isSelected && styles.todayCircle,
                      isSelected && styles.selectedCircle
                    ]}
                  >
                    <Text
                      style={[
                        styles.dayNumber,
                        {
                          fontSize: calendarDayFontSize,
                          lineHeight: calendarDayFontSize + 4
                        },
                        (isToday || isSelected) && styles.dayNumberEmphasis,
                        isToday && !isSelected && styles.todayNumber,
                        isSelected && styles.selectedNumber
                      ]}
                    >
                      {cell.day}
                    </Text>
                  </View>
                  <View style={styles.dotRow}>
                    {dots.map((color, dIdx) => (
                      <View
                        key={`${dateKey}-dot-${dIdx}`}
                        style={[
                          styles.dot,
                          { backgroundColor: isSelected ? Palette.primaryBlue : color }
                        ]}
                      />
                    ))}
                  </View>
                </AnimatedPressable>
              );
            })}
          </View>
        ))}
      </View>

      {legend && legend.length > 0 ? (
        <View style={styles.legendRow}>
          {legend.map((item) => (
            <View key={item.label} style={styles.legendItem}>
              <View style={[styles.legendDot, { backgroundColor: item.color }]} />
              <Text style={styles.legendText}>{item.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: Spacing.lg,
    gap: Spacing.md
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm,
    marginBottom: Spacing.xs
  },
  navBtn: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0
  },
  titleCenter: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: Spacing.sm
  },
  monthTitle: {
    ...Typography.title,
    color: Palette.textPrimary,
    textAlign: 'center'
  },
  todayPill: {
    paddingHorizontal: Spacing.md,
    paddingVertical: 4,
    borderRadius: Radii.pill,
    backgroundColor: Palette.softOrange,
    borderWidth: 1,
    borderColor: Palette.orangeBorder
  },
  todayPillText: {
    ...Typography.caption,
    fontWeight: '700',
    color: Palette.deepOrange
  },
  weekRow: {
    flexDirection: 'row',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Palette.border
  },
  weekCell: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center'
  },
  weekText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: Palette.textSecondary
  },
  grid: {
    gap: Spacing.xs
  },
  dayRow: {
    flexDirection: 'row'
  },
  dayCell: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 4
  },
  dayCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  },
  todayCircle: {
    borderWidth: 1.5,
    borderColor: Palette.blueBorder,
    backgroundColor: Palette.softBlue
  },
  selectedCircle: {
    backgroundColor: Palette.primaryBlue
  },
  dayNumber: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '600',
    color: Palette.textPrimary
  },
  dayNumberEmphasis: {
    fontWeight: '700'
  },
  todayNumber: {
    color: Palette.primaryBlue
  },
  selectedNumber: {
    color: Palette.white
  },
  dotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 8
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: Spacing.md,
    paddingTop: Spacing.md,
    marginTop: Spacing.xs,
    borderTopWidth: 1,
    borderTopColor: Palette.border
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: 4
  },
  legendText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: Palette.textSecondary
  }
});
