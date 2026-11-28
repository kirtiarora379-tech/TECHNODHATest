import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors } from '../theme/colors';
import type { PaymentStatus } from '../types/order';

const statusAppearance = {
  PENDING: {
    label: 'Pending',
    foreground: colors.pending,
    background: colors.pendingSoft,
  },
  PROCESSING: {
    label: 'Processing',
    foreground: colors.pressed,
    background: colors.primarySoft,
  },
  SUCCESS: {
    label: 'Successful',
    foreground: colors.success,
    background: colors.successSoft,
  },
  FAILED: {
    label: 'Failed',
    foreground: colors.error,
    background: colors.errorSoft,
  },
  CANCELLED: {
    label: 'Cancelled',
    foreground: colors.secondary,
    background: colors.subtle,
  },
} satisfies Record<
  PaymentStatus,
  { label: string; foreground: string; background: string }
>;

export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  const { label, foreground, background } = statusAppearance[status];

  return (
    <View style={[styles.badge, { backgroundColor: background }]}>
      <View style={[styles.dot, { backgroundColor: foreground }]} />
      <Text
        accessibilityLiveRegion="polite"
        style={[styles.label, { color: foreground }]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 100,
    paddingVertical: 6,
    paddingHorizontal: 10,
    gap: 6,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
  label: { flexShrink: 1, fontSize: 13, fontWeight: '700' },
});
