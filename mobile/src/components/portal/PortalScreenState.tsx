import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PortalHeader } from '@/components/portal/PortalHeader';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { usePortalSession } from '@/hooks/usePortalData';
import { getErrorMessage } from '@/lib/apiClient';
import { Palette, Spacing } from '@/theme/tokens';

interface PortalScreenStateProps {
  title: string;
  subtitle?: string;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  hasData?: boolean;
  onRetry: () => void;
  children: React.ReactNode;
}

/**
 * Encapsulates common portal screen guards (context loading, missing linked child,
 * query error, and loading skeleton) so individual tab screens stay focused on content.
 */
export function PortalScreenState({
  title,
  subtitle,
  isLoading,
  isError,
  error,
  hasData = true,
  onRetry,
  children
}: PortalScreenStateProps) {
  const { isParent, activeChild, contextQuery } = usePortalSession();

  if (contextQuery.isLoading || ((isParent ? Boolean(activeChild) : true) && isLoading)) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <PortalHeader title={title} subtitle={subtitle} />
          <LoadingSkeleton count={4} />
        </View>
      </SafeAreaView>
    );
  }

  if (contextQuery.isError || isError) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <PortalHeader title={title} subtitle={subtitle} />
          <ErrorState
            message={getErrorMessage(contextQuery.error ?? error)}
            onRetry={() => {
              void contextQuery.refetch();
              onRetry();
            }}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (isParent && !activeChild) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <PortalHeader title={title} subtitle={subtitle} />
          <EmptyState
            title="No linked child found"
            message="Ask your coaching institute owner to link your parent login to your child."
          />
        </View>
      </SafeAreaView>
    );
  }

  if (!hasData) {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <PortalHeader title={title} subtitle={subtitle} />
          <EmptyState
            title="Nothing to show yet"
            message="Pull down to refresh once new records are published."
          />
        </View>
      </SafeAreaView>
    );
  }

  return <>{children}</>;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: Palette.background },
  pad: { flex: 1, padding: Spacing.lg }
});
