import { Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AdBanner } from '@/components/ads/AdBanner';
import { AppText } from '@/components/ui/AppText';
import { Button, IconButton } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ListRow, SectionHeader } from '@/components/ui/Controls';
import { ConfirmDialog, Dialog } from '@/components/ui/Dialog';
import { Screen } from '@/components/ui/Screen';
import { EmptyState } from '@/components/ui/States';
import { toast } from '@/components/ui/Toast';
import { type LoanAccount, type PaymentRecord, addPayment, deleteLoanAccount, deletePayment, listLoanAccounts, listPayments, upsertLoanAccount } from '@/database/repositories/planning';
import { amortizingPayment } from '@/domain/calculations/amortization';
import { roundMoney } from '@/domain/math/decimal';
import { formatDate, formatValue } from '@/domain/formatting/format';
import { todayISO } from '@/domain/math/dates';
import { CountField, DateField, MoneyField, NameField, ProgressBar, RateField } from '@/features/planning/PlanningFields';
import { useAppStore } from '@/stores/appStore';
import { useTheme } from '@/theme/ThemeProvider';

type LoanDraft = { id?: string; name: string; initialBalance: number; interestRate: number; paymentAmount: number; startDate: string; termMonths: number };
type PaymentDraft = { loan: LoanAccount; paymentDate: string; principalPaid: number; interestPaid: number; extraPrincipal: number };

const money = (n: number) => formatValue(n, 'currency');

export default function LoanTracker() {
  const { spacing } = useTheme();
  const revision = useAppStore((s) => s.dataRevision);
  const bumpData = useAppStore((s) => s.bumpData);
  const [loans, setLoans] = useState<LoanAccount[]>([]);
  const [payments, setPayments] = useState<Record<string, PaymentRecord[]>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loanDraft, setLoanDraft] = useState<LoanDraft | null>(null);
  const [payDraft, setPayDraft] = useState<PaymentDraft | null>(null);
  const [deleting, setDeleting] = useState<LoanAccount | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useFocusEffect(
    useCallback(() => {
      listLoanAccounts()
        .then(async (ls) => {
          setLoans(ls);
          const entries = await Promise.all(ls.map(async (l) => [l.id, await listPayments(l.id)] as const));
          setPayments(Object.fromEntries(entries));
        })
        .catch(() => toast('Loan data is unavailable right now.', 'error'));
    }, [revision]), // eslint-disable-line react-hooks/exhaustive-deps
  );

  const saveLoan = async () => {
    if (!loanDraft) return;
    const e: Record<string, string> = {};
    if (!loanDraft.name.trim()) e.name = 'Enter a name.';
    if (!(loanDraft.initialBalance > 0)) e.balance = 'Enter a balance greater than zero.';
    if (!(loanDraft.interestRate >= 0)) e.rate = 'Enter an interest rate.';
    if (!(loanDraft.termMonths > 0)) e.term = 'Enter a term greater than zero.';
    setErrors(e);
    if (Object.keys(e).length) return;
    const payment = loanDraft.paymentAmount > 0 ? loanDraft.paymentAmount : roundMoney(amortizingPayment(loanDraft.initialBalance, loanDraft.interestRate, 12, loanDraft.termMonths));
    await upsertLoanAccount({ ...loanDraft, paymentAmount: payment });
    setLoanDraft(null);
    bumpData();
  };

  const startPayment = (loan: LoanAccount) => {
    // Suggest the split for a regular monthly payment on the current balance.
    const interest = roundMoney(loan.currentBalance * (loan.interestRate / 1200));
    const principal = Math.max(0, Math.min(loan.currentBalance, roundMoney(loan.paymentAmount - interest)));
    setErrors({});
    setPayDraft({ loan, paymentDate: todayISO(), principalPaid: principal, interestPaid: interest, extraPrincipal: 0 });
  };

  const savePayment = async () => {
    if (!payDraft) return;
    const p = [payDraft.principalPaid, payDraft.interestPaid, payDraft.extraPrincipal].map((x) => (Number.isFinite(x) ? x : 0));
    if (p.some((x) => x < 0) || p.every((x) => x === 0)) {
      setErrors({ payment: 'Enter the amounts from your statement.' });
      return;
    }
    await addPayment({ loanAccountId: payDraft.loan.id, paymentDate: payDraft.paymentDate, principalPaid: p[0]!, interestPaid: p[1]!, extraPrincipal: p[2]! });
    setPayDraft(null);
    bumpData();
    toast('Payment recorded');
  };

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: 'Loan tracker' }} />
      <AppText color="muted" style={{ paddingTop: spacing.lg }}>
        Record payments from your statements to follow your actual payoff progress. Balances are calculated from what you record.
      </AppText>
      <Button label="Add a loan" icon="plus" onPress={() => { setErrors({}); setLoanDraft({ name: '', initialBalance: Number.NaN, interestRate: Number.NaN, paymentAmount: 0, startDate: todayISO(), termMonths: 360 }); }} />
      {loans.length === 0 ? (
        <EmptyState icon="creditCard" title="No loans yet" message="Add a mortgage, car loan, or other loan to record payments." />
      ) : (
        loans.map((l) => {
          const paid = l.initialBalance - l.currentBalance;
          const list = payments[l.id] ?? [];
          const open = expanded === l.id;
          return (
            <Card key={l.id} style={{ gap: spacing.sm }}>
              <View style={styles.row}>
                <View style={styles.flex}>
                  <AppText variant="subheading">{l.name}</AppText>
                  <AppText variant="caption" color="muted">
                    {formatValue(l.interestRate, 'percent', { digits: 3 })} · {money(l.paymentAmount)}/mo · since {formatDate(l.startDate)}
                  </AppText>
                </View>
                <IconButton icon="pencil" size={18} label={`Edit ${l.name}`} onPress={() => { setErrors({}); setLoanDraft({ ...l }); }} />
                <IconButton icon="trash" size={18} label={`Delete ${l.name}`} onPress={() => setDeleting(l)} />
              </View>
              <ProgressBar fraction={l.initialBalance > 0 ? paid / l.initialBalance : 0} tone={l.currentBalance <= 0 ? 'success' : 'primary'} label={`${l.name} repaid`} />
              <AppText variant="caption" color="secondary">
                {money(l.currentBalance)} remaining of {money(l.initialBalance)} · {list.length} payment{list.length === 1 ? '' : 's'} recorded
              </AppText>
              <View style={[styles.row, { gap: spacing.sm }]}>
                <Button label="Record payment" icon="plus" compact onPress={() => startPayment(l)} style={styles.flex} />
                <Button label={open ? 'Hide history' : 'History'} compact variant="secondary" onPress={() => setExpanded(open ? null : l.id)} style={styles.flex} />
              </View>
              {open ? (
                <View style={{ marginHorizontal: -16 }}>
                  <SectionHeader title="Payments" />
                  {list.length === 0 ? (
                    <AppText color="muted" style={{ paddingHorizontal: spacing.lg }}>
                      No payments recorded yet.
                    </AppText>
                  ) : (
                    list.map((p) => (
                      <ListRow
                        key={p.id}
                        title={`${money(p.recordedAmount)} on ${formatDate(p.paymentDate)}`}
                        subtitle={`Principal ${money(p.principalPaid)} · Interest ${money(p.interestPaid)}${p.extraPrincipal ? ` · Extra ${money(p.extraPrincipal)}` : ''}`}
                        right={
                          <IconButton
                            icon="trash"
                            size={18}
                            label="Delete payment"
                            onPress={async () => {
                              await deletePayment(p.id, l.id);
                              bumpData();
                            }}
                          />
                        }
                      />
                    ))
                  )}
                </View>
              ) : null}
            </Card>
          );
        })
      )}
      {loans.length > 0 ? <AdBanner placement="loans" /> : null}

      <Dialog
        visible={!!loanDraft}
        onClose={() => setLoanDraft(null)}
        title={loanDraft?.id ? 'Edit loan' : 'Add loan'}
        actions={
          <>
            <Button label="Cancel" variant="ghost" compact onPress={() => setLoanDraft(null)} />
            <Button label="Save" compact onPress={() => void saveLoan()} />
          </>
        }
      >
        {loanDraft ? (
          <View style={{ gap: spacing.md }}>
            <NameField label="Loan name" value={loanDraft.name} onChange={(name) => setLoanDraft({ ...loanDraft, name })} error={errors.name} />
            <MoneyField label="Starting balance" value={loanDraft.initialBalance} onChange={(initialBalance) => setLoanDraft({ ...loanDraft, initialBalance })} error={errors.balance} />
            <RateField label="Interest rate" value={loanDraft.interestRate} onChange={(interestRate) => setLoanDraft({ ...loanDraft, interestRate })} error={errors.rate} />
            <CountField label="Term" suffix="months" value={loanDraft.termMonths} onChange={(termMonths) => setLoanDraft({ ...loanDraft, termMonths })} error={errors.term} />
            <MoneyField label="Monthly payment (0 = calculate)" value={loanDraft.paymentAmount} onChange={(paymentAmount) => setLoanDraft({ ...loanDraft, paymentAmount })} />
            <DateField label="Start date" value={loanDraft.startDate} onChange={(startDate) => setLoanDraft({ ...loanDraft, startDate })} />
          </View>
        ) : null}
      </Dialog>

      <Dialog
        visible={!!payDraft}
        onClose={() => setPayDraft(null)}
        title={`Record payment · ${payDraft?.loan.name ?? ''}`}
        actions={
          <>
            <Button label="Cancel" variant="ghost" compact onPress={() => setPayDraft(null)} />
            <Button label="Save" compact onPress={() => void savePayment()} />
          </>
        }
      >
        {payDraft ? (
          <View style={{ gap: spacing.md }}>
            <AppText variant="caption" color="muted">
              Amounts are suggested from your balance and rate. Use the figures from your statement if they differ.
            </AppText>
            <DateField label="Payment date" value={payDraft.paymentDate} onChange={(paymentDate) => setPayDraft({ ...payDraft, paymentDate })} />
            <MoneyField label="Principal" value={payDraft.principalPaid} onChange={(principalPaid) => setPayDraft({ ...payDraft, principalPaid })} error={errors.payment} />
            <MoneyField label="Interest" value={payDraft.interestPaid} onChange={(interestPaid) => setPayDraft({ ...payDraft, interestPaid })} />
            <MoneyField label="Extra principal" value={payDraft.extraPrincipal} onChange={(extraPrincipal) => setPayDraft({ ...payDraft, extraPrincipal })} />
          </View>
        ) : null}
      </Dialog>

      <ConfirmDialog
        visible={!!deleting}
        title="Delete loan?"
        message={`“${deleting?.name ?? ''}” and all of its recorded payments will be removed from this device.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleting(null)}
        onConfirm={async () => {
          if (deleting) await deleteLoanAccount(deleting.id);
          setDeleting(null);
          bumpData();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({ flex: { flex: 1 }, row: { flexDirection: 'row', alignItems: 'center' } });
