import * as Clipboard from 'expo-clipboard';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Power,
  Share2,
  ShieldCheck,
  X
} from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { UserFilterSearchBar } from '@/components/owner/UserFilterSearchBar';
import { AppButton } from '@/components/ui/AppButton';
import { SurfaceCard } from '@/components/ui/GlassCard';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/components/ui/StateView';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { useBranches, useClasses, useManagedUsers, useOwnerMutations } from '@/hooks/useOwnerData';
import { getErrorMessage } from '@/lib/apiClient';
import { ownerApi } from '@/services/ownerApi';
import { useAuthStore } from '@/store/authStore';
import { Palette, Radii, Spacing, Typography } from '@/theme/tokens';
import { sortUsersByLoginId } from '@/utils/format';
import type {
  ManagedCredentialStatus,
  ManagedUserItem,
  ManagedUserRole
} from '@/types/api';

const ROLE_BADGE_COLORS: Record<ManagedUserRole, { bg: string; fg: string; border: string }> = {
  STUDENT: {
    bg: Palette.softBlue,
    fg: Palette.primaryBlue,
    border: Palette.blueBorder
  },
  TEACHER: {
    bg: Palette.softOrange,
    fg: Palette.deepOrange,
    border: Palette.orangeBorder
  },
  PARENT: {
    bg: Palette.successSoft,
    fg: Palette.success,
    border: '#BDE7D4'
  }
};

function getStatusBadgeProps(status: ManagedCredentialStatus): {
  label: string;
  tone: BadgeTone;
} {
  switch (status) {
    case 'ACTIVE':
      return { label: 'ACTIVE', tone: 'success' };
    case 'TEMP_PASSWORD':
      return { label: 'TEMP PASSWORD', tone: 'warning' };
    case 'INACTIVE':
      return { label: 'INACTIVE', tone: 'error' };
    case 'NOT_SET':
    default:
      return { label: 'NOT SET', tone: 'neutral' };
  }
}

export default function OwnerUserManagementScreen() {
  const currentUser = useAuthStore((s) => s.user);
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const setSelectedBranchId = useAuthStore((s) => s.setSelectedBranchId);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<ManagedUserRole | 'ALL'>('ALL');
  const [statusFilter, setStatusFilter] = useState<ManagedCredentialStatus | 'ALL'>('ALL');
  const [classBatchId, setClassBatchId] = useState<string>('ALL');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [showAllPasswords, setShowAllPasswords] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);

  // Reset / Generate password modal state
  const [resetTarget, setResetTarget] = useState<ManagedUserItem | null>(null);
  const [customPassword, setCustomPassword] = useState('');
  const [resetBusy, setResetBusy] = useState(false);

  const { data: branches } = useBranches('ACTIVE');
  const { data: batches } = useClasses(selectedBranchId);

  const effectiveClassBatchId =
    classBatchId !== 'ALL' && batches && !batches.some((b) => b.id === classBatchId)
      ? 'ALL'
      : classBatchId;

  const { data, isLoading, isError, error, refetch, isRefetching } = useManagedUsers({
    role: roleFilter,
    classBatchId: effectiveClassBatchId,
    status: statusFilter,
    search,
    sortOrder
  });

  const { issueOrResetUserCredentials, updateUserStatus } = useOwnerMutations();

  const items = useMemo(
    () => sortUsersByLoginId(data?.items ?? [], sortOrder),
    [data?.items, sortOrder]
  );

  // Extra defense-in-depth guard in addition to (owner)/_layout.tsx
  if (currentUser?.role !== 'OWNER') {
    return (
      <SafeAreaView style={styles.safeArea} edges={['top']}>
        <View style={styles.pad}>
          <ErrorState
            title="Owner Access Required"
            message="Only institute owners can view and manage user credentials."
          />
        </View>
      </SafeAreaView>
    );
  }

  const handleCopy = async (value: string, key: string) => {
    try {
      await Clipboard.setStringAsync(value);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 1800);
    } catch {
      Alert.alert('Copy Unavailable', value);
    }
  };

  const toggleReveal = (itemId: string) => {
    setRevealedIds((prev) => ({
      ...prev,
      [itemId]: !prev[itemId]
    }));
  };

  const handleClearFilters = () => {
    setSearch('');
    setRoleFilter('ALL');
    setStatusFilter('ALL');
    setClassBatchId('ALL');
    setSelectedBranchId('ALL');
    setSortOrder('asc');
  };

  const handleShareUser = async (item: ManagedUserItem) => {
    const loginLine = item.loginId ?? item.email ?? 'Not set';
    const passwordLine = item.password ?? 'Not set / Reset required';
    const roleLabel =
      item.role === 'STUDENT' ? 'Student' : item.role === 'TEACHER' ? 'Teacher' : 'Parent';
    await Share.share({
      message: [
        `Keyspex Tutorials — ${roleLabel} Login Credentials`,
        `Name: ${item.name}`,
        `Login ID: ${loginLine}`,
        `Password: ${passwordLine}`,
        item.mustChangePassword
          ? 'Please change your temporary password after signing in.'
          : ''
      ]
        .filter(Boolean)
        .join('\n')
    });
  };

  const handleSubmitReset = async (useCustom: boolean) => {
    if (!resetTarget) return;
    const trimmed = customPassword.trim();
    if (useCustom && trimmed.length < 8) {
      Alert.alert('Invalid Password', 'Custom password must be at least 8 characters long.');
      return;
    }

    setResetBusy(true);
    try {
      const res = await issueOrResetUserCredentials.mutateAsync({
        role: resetTarget.role,
        userId: resetTarget.userId ?? undefined,
        studentId: resetTarget.studentId,
        teacherId: resetTarget.teacherId,
        sendVia: 'NONE',
        customPassword: useCustom ? trimmed : undefined
      });
      const targetId = resetTarget.id;
      setRevealedIds((prev) => ({ ...prev, [targetId]: true }));
      setResetTarget(null);
      setCustomPassword('');
      Alert.alert(
        'Credentials Updated',
        `Login ID: ${res.temporaryCredentialNotice.loginId}\nPassword: ${res.temporaryCredentialNotice.temporaryPassword}`
      );
    } catch (err) {
      Alert.alert('Credential Update Failed', getErrorMessage(err));
    } finally {
      setResetBusy(false);
    }
  };

  const handleToggleAccountStatus = (item: ManagedUserItem) => {
    if (!item.userId) return;
    const nextStatus = item.accountStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const actionWord = nextStatus === 'INACTIVE' ? 'Deactivate' : 'Activate';

    const execute = () => {
      void updateUserStatus
        .mutateAsync({ userId: item.userId!, status: nextStatus })
        .catch((err) => Alert.alert('Status Update Failed', getErrorMessage(err)));
    };

    if (Platform.OS === 'web') {
      execute();
      return;
    }

    Alert.alert(
      `${actionWord} Account?`,
      nextStatus === 'INACTIVE'
        ? `${item.name} will be signed out and blocked from logging in until reactivated.`
        : `${item.name} will be allowed to sign in again.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: actionWord,
          style: nextStatus === 'INACTIVE' ? 'destructive' : 'default',
          onPress: execute
        }
      ]
    );
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    try {
      const exportParams = {
        role: roleFilter,
        branchId: selectedBranchId,
        classBatchId: effectiveClassBatchId,
        status: statusFilter,
        search: search.trim() || undefined,
        sortOrder
      };

      if (Platform.OS === 'web') {
        const csvText = await ownerApi.exportManagedUsersCsvText(exportParams);
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'keyspex-user-credentials.csv';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
        return;
      }

      const info = await ownerApi.getManagedUsersExportInfo(exportParams);
      const target = new File(Paths.cache, 'keyspex-user-credentials.csv');
      const downloaded = await File.downloadFileAsync(info.url, target, {
        headers: info.headers,
        idempotent: true
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(downloaded.uri);
      } else {
        Alert.alert('Exported', `Saved credentials CSV to ${downloaded.uri}`);
      }
    } catch (err) {
      Alert.alert('Export Failed', getErrorMessage(err));
    } finally {
      setExportingCsv(false);
    }
  };

  const renderUserCard = ({ item }: { item: ManagedUserItem }) => {
    const roleColor = ROLE_BADGE_COLORS[item.role];
    const statusBadge = getStatusBadgeProps(item.credentialStatus);
    const isRevealed = showAllPasswords || Boolean(revealedIds[item.id]);
    const loginIdentifier = item.loginId ?? item.email ?? null;
    const loginCopyKey = `${item.id}:login`;
    const pwdCopyKey = `${item.id}:pwd`;

    return (
      <SurfaceCard style={styles.userCard}>
        <View style={styles.cardHeader}>
          <View style={styles.cardHeaderLeft}>
            <View style={styles.nameRow}>
              <View
                style={[
                  styles.rolePill,
                  {
                    backgroundColor: roleColor.bg,
                    borderColor: roleColor.border
                  }
                ]}
              >
                <Text style={[styles.rolePillText, { color: roleColor.fg }]}>{item.role}</Text>
              </View>
              <Text style={styles.userName} numberOfLines={1}>
                {item.name}
              </Text>
            </View>
            {item.metaText ? <Text style={styles.metaText}>{item.metaText}</Text> : null}
            {item.phone ? <Text style={styles.phoneText}>Phone: {item.phone}</Text> : null}
          </View>
          <StatusBadge label={statusBadge.label} tone={statusBadge.tone} />
        </View>

        <View style={styles.vaultBox}>
          <View style={styles.credRow}>
            <View style={styles.credValueCol}>
              <Text style={styles.credLabel}>
                {item.role === 'TEACHER' ? 'Login Email / ID' : 'Login ID'}
              </Text>
              <Text selectable style={styles.credValue}>
                {loginIdentifier ?? 'Not generated yet'}
              </Text>
            </View>
            {loginIdentifier ? (
              <TouchableOpacity
                onPress={() => void handleCopy(loginIdentifier, loginCopyKey)}
                accessibilityRole="button"
                accessibilityLabel={`Copy login ID for ${item.name}`}
                style={styles.iconActionBtn}
              >
                {copiedKey === loginCopyKey ? (
                  <Check size={15} color={Palette.success} />
                ) : (
                  <Copy size={15} color={Palette.primaryBlue} />
                )}
                <Text
                  style={[
                    styles.iconActionText,
                    copiedKey === loginCopyKey && { color: Palette.success }
                  ]}
                >
                  {copiedKey === loginCopyKey ? 'Copied' : 'Copy'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.divider} />

          <View style={styles.credRow}>
            <View style={styles.credValueCol}>
              <Text style={styles.credLabel}>Password</Text>
              {item.password ? (
                <Text selectable={isRevealed} style={styles.credValue}>
                  {isRevealed ? item.password : '••••••••••••'}
                </Text>
              ) : item.passwordResetRequired ? (
                <Text style={styles.credMuted}>
                  Reset once to store & view password in vault
                </Text>
              ) : (
                <Text style={styles.credMuted}>No password provisioned yet</Text>
              )}
            </View>

            {item.password ? (
              <View style={styles.pwdActions}>
                <TouchableOpacity
                  onPress={() => toggleReveal(item.id)}
                  accessibilityRole="button"
                  accessibilityLabel={isRevealed ? 'Hide password' : 'Reveal password'}
                  style={styles.iconActionBtn}
                >
                  {isRevealed ? (
                    <EyeOff size={15} color={Palette.textSecondary} />
                  ) : (
                    <Eye size={15} color={Palette.primaryBlue} />
                  )}
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void handleCopy(item.password!, pwdCopyKey)}
                  accessibilityRole="button"
                  accessibilityLabel={`Copy password for ${item.name}`}
                  style={styles.iconActionBtn}
                >
                  {copiedKey === pwdCopyKey ? (
                    <Check size={15} color={Palette.success} />
                  ) : (
                    <Copy size={15} color={Palette.primaryBlue} />
                  )}
                  <Text
                    style={[
                      styles.iconActionText,
                      copiedKey === pwdCopyKey && { color: Palette.success }
                    ]}
                  >
                    {copiedKey === pwdCopyKey ? 'Copied' : 'Copy'}
                  </Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.actionsRow}>
          <AppButton
            label={item.userId ? 'Reset Password' : 'Generate Login'}
            variant="primary"
            disabled={!item.canProvision}
            icon={<KeyRound size={14} color={Palette.white} />}
            onPress={() => {
              setCustomPassword('');
              setResetTarget(item);
            }}
            style={styles.primaryActionBtn}
          />

          {item.userId ? (
            <>
              <TouchableOpacity
                onPress={() => void handleShareUser(item)}
                accessibilityRole="button"
                accessibilityLabel={`Share credentials for ${item.name}`}
                style={styles.secondaryIconBtn}
              >
                <Share2 size={16} color={Palette.primaryBlue} />
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => handleToggleAccountStatus(item)}
                accessibilityRole="button"
                accessibilityLabel={
                  item.accountStatus === 'ACTIVE'
                    ? `Deactivate ${item.name}`
                    : `Activate ${item.name}`
                }
                style={[
                  styles.secondaryIconBtn,
                  item.accountStatus === 'ACTIVE' ? styles.deactivateBtn : styles.activateBtn
                ]}
              >
                <Power
                  size={16}
                  color={item.accountStatus === 'ACTIVE' ? Palette.error : Palette.success}
                />
              </TouchableOpacity>
            </>
          ) : null}
        </View>
      </SurfaceCard>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.headerTitleWrap}>
          <View style={styles.titleIconRow}>
            <ShieldCheck size={20} color={Palette.primaryBlue} />
            <Text style={styles.title}>User Management</Text>
          </View>
          <Text style={styles.subtitle}>
            Owner-only vault • {data?.pagination.total ?? 0} matching accounts
          </Text>
        </View>

        <AppButton
          label={exportingCsv ? 'Exporting...' : 'Export CSV'}
          variant="secondary"
          loading={exportingCsv}
          icon={<Download size={15} color={Palette.primaryBlue} />}
          onPress={() => void handleExportCsv()}
          style={styles.exportBtn}
        />
      </View>

      <UserFilterSearchBar
        search={search}
        onSearchChange={setSearch}
        roleFilter={roleFilter}
        onRoleChange={setRoleFilter}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        branchId={selectedBranchId}
        onBranchChange={setSelectedBranchId}
        branches={branches ?? []}
        classBatchId={effectiveClassBatchId}
        onClassBatchChange={setClassBatchId}
        batches={batches ?? []}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        summary={data?.summary}
        showAllPasswords={showAllPasswords}
        onToggleShowAllPasswords={() => setShowAllPasswords((prev) => !prev)}
        onClearFilters={handleClearFilters}
      />

      {isLoading ? (
        <View style={styles.pad}>
          <LoadingSkeleton count={4} />
        </View>
      ) : isError ? (
        <View style={styles.pad}>
          <ErrorState message={getErrorMessage(error)} onRetry={() => void refetch()} />
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderUserCard}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void refetch()}
              tintColor={Palette.primaryBlue}
            />
          }
          ListEmptyComponent={
            <EmptyState
              title="No users match your filters"
              message="Try clearing your search query or switching role, branch, batch, or status filters."
              actionLabel="Reset Filters"
              onAction={handleClearFilters}
            />
          }
        />
      )}

      <Modal
        visible={Boolean(resetTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!resetBusy) setResetTarget(null);
        }}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            if (!resetBusy) setResetTarget(null);
          }}
        >
          <Pressable style={styles.modalCard} onPress={() => undefined}>
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleRow}>
                <Lock size={18} color={Palette.primaryBlue} />
                <Text style={styles.modalTitle}>
                  {resetTarget?.userId ? 'Reset User Password' : 'Generate Login Credentials'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (!resetBusy) setResetTarget(null);
                }}
                hitSlop={8}
              >
                <X size={18} color={Palette.textSecondary} />
              </TouchableOpacity>
            </View>

            <Text style={styles.modalSub}>
              {resetTarget?.name} ({resetTarget?.role})
              {resetTarget?.loginId ? ` • ${resetTarget.loginId}` : ''}
            </Text>

            <AppButton
              label="Auto-Generate Secure Temp Password"
              variant="primary"
              loading={resetBusy}
              icon={<KeyRound size={15} color={Palette.white} />}
              onPress={() => void handleSubmitReset(false)}
            />

            <View style={styles.orRow}>
              <View style={styles.orLine} />
              <Text style={styles.orText}>OR SET CUSTOM PASSWORD</Text>
              <View style={styles.orLine} />
            </View>

            <TextInput
              value={customPassword}
              onChangeText={setCustomPassword}
              placeholder="Enter custom password (min 8 chars)"
              placeholderTextColor={Palette.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.modalInput}
            />

            <AppButton
              label="Save Custom Password"
              variant="secondary"
              loading={resetBusy}
              disabled={customPassword.trim().length < 8}
              onPress={() => void handleSubmitReset(true)}
            />
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: Palette.background
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm
  },
  headerTitleWrap: {
    flex: 1,
    gap: 2
  },
  titleIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  title: {
    ...Typography.title,
    color: Palette.textPrimary
  },
  subtitle: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  exportBtn: {
    minHeight: 38,
    paddingHorizontal: Spacing.md
  },
  pad: {
    padding: Spacing.lg
  },
  listContent: {
    padding: Spacing.lg,
    gap: Spacing.md,
    paddingBottom: Spacing.xxxl
  },
  userCard: {
    gap: Spacing.md
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  cardHeaderLeft: {
    flex: 1,
    gap: 4
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flexWrap: 'wrap'
  },
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: Radii.pill,
    borderWidth: 1
  },
  rolePillText: {
    ...Typography.micro,
    fontWeight: '700'
  },
  userName: {
    ...Typography.section,
    color: Palette.textPrimary,
    flexShrink: 1
  },
  metaText: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  phoneText: {
    ...Typography.caption,
    color: Palette.textMuted
  },
  vaultBox: {
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    borderRadius: Radii.md,
    padding: Spacing.md,
    gap: Spacing.sm
  },
  credRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.sm
  },
  credValueCol: {
    flex: 1,
    gap: 2
  },
  credLabel: {
    ...Typography.micro,
    color: Palette.textSecondary,
    textTransform: 'uppercase'
  },
  credValue: {
    ...Typography.bodyStrong,
    color: Palette.textPrimary,
    fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' })
  },
  credMuted: {
    ...Typography.caption,
    color: Palette.textSecondary,
    fontStyle: 'italic'
  },
  divider: {
    height: 1,
    backgroundColor: Palette.blueBorder
  },
  pwdActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6
  },
  iconActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: Radii.sm,
    backgroundColor: Palette.white,
    borderWidth: 1,
    borderColor: Palette.blueBorder
  },
  iconActionText: {
    ...Typography.micro,
    color: Palette.primaryBlue,
    fontWeight: '700'
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  primaryActionBtn: {
    flex: 1,
    minHeight: 40
  },
  secondaryIconBtn: {
    width: 40,
    height: 40,
    borderRadius: Radii.md,
    backgroundColor: Palette.softBlue,
    borderWidth: 1,
    borderColor: Palette.blueBorder,
    alignItems: 'center',
    justifyContent: 'center'
  },
  deactivateBtn: {
    backgroundColor: Palette.errorSoft,
    borderColor: '#F7C2C2'
  },
  activateBtn: {
    backgroundColor: Palette.successSoft,
    borderColor: '#BDE7D4'
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(18, 36, 66, 0.45)',
    justifyContent: 'center',
    padding: Spacing.lg
  },
  modalCard: {
    backgroundColor: Palette.white,
    borderRadius: Radii.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
    borderWidth: 1,
    borderColor: Palette.border
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8
  },
  modalTitle: {
    ...Typography.section,
    color: Palette.textPrimary
  },
  modalSub: {
    ...Typography.caption,
    color: Palette.textSecondary
  },
  orRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm
  },
  orLine: {
    flex: 1,
    height: 1,
    backgroundColor: Palette.border
  },
  orText: {
    ...Typography.micro,
    color: Palette.textMuted
  },
  modalInput: {
    borderWidth: 1,
    borderColor: Palette.border,
    borderRadius: Radii.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    ...Typography.body,
    color: Palette.textPrimary,
    backgroundColor: Palette.background
  }
});
