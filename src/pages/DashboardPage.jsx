import { useCallback, useMemo, useState } from 'react'
import { Button, Card, H2, Input, Paragraph, Separator, SizableText, XStack, YStack } from 'tamagui'
import CategoryPie from '../CategoryPie.jsx'
import { buildCategoryBreakdown } from '../categorySeries.js'
import TrendChart from '../TrendChart.jsx'
import AmountEditForm from '../components/AmountEditForm.jsx'
import Popup from '../components/Popup.jsx'
import SummaryCard from '../components/SummaryCard.jsx'
import TransactionForm from '../components/TransactionForm.jsx'
import TransactionRow from '../components/TransactionRow.jsx'
import { monthOf } from '../format.js'

/**
 * The selected month: totals, the trend chart, the month's expenses by category and the month's list. Adding a transaction and editing a
 * one-time transaction's amount open in a popup. Tapping a pie slice shows only that category's expenses in the list.
 * `transactions` already includes the occurrences generated from the cyclic rules.
 * `categories` (the category list and its actions) is passed on to the form's category picker.
 */
export default function DashboardPage({
  transactions,
  month,
  onMonthChange,
  categories,
  onAdd,
  onUpdateAmount,
  onDelete,
  onManageCyclic,
}) {
  // The open popup: null | { kind: 'add' } | { kind: 'amount', id }
  const [popup, setPopup] = useState(null)
  const closePopup = useCallback(() => setPopup(null), [])
  const monthTx = useMemo(
    () =>
      transactions
        .filter((t) => monthOf(t.date) === month)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, month],
  )

  // The pie slice tapped (its category label), or null for the whole list. Only a slice that exists this
  // month counts, so changing month or deleting the category's last expense shows everything again.
  const [pieCategory, setPieCategory] = useState(null)
  const selectedSlice = useMemo(
    () => buildCategoryBreakdown(monthTx).slices.find((s) => s.category === pieCategory) ?? null,
    [monthTx, pieCategory],
  )
  const listTx = selectedSlice
    ? monthTx.filter((t) => t.type === 'expense' && selectedSlice.categories.includes(t.category))
    : monthTx
  const changeMonth = (value) => {
    setPieCategory(null)
    onMonthChange(value)
  }

  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const balance = income - expense
  const editingTx = popup?.kind === 'amount' ? transactions.find((t) => t.id === popup.id) : null

  return (
    <YStack gap="$4">
      <XStack justifyContent="space-between" alignItems="center" flexWrap="wrap" gap="$3">
        <H2 size="$8">לוח בקרה</H2>
        <XStack gap="$2" alignItems="center" flexWrap="wrap">
          {/* Clearing the field would leave no month to center the chart on, so an empty value is ignored */}
          <Input
            width={170}
            type="month"
            value={month}
            onChangeText={(value) => value && changeMonth(value)}
            aria-label="חודש"
          />
          <Button theme="accent" onPress={() => setPopup({ kind: 'add' })}>
            + תנועה חדשה
          </Button>
        </XStack>
      </XStack>

      <XStack gap="$3" flexWrap="wrap">
        <SummaryCard title="הכנסות" amount={income} theme="green" />
        <SummaryCard title="הוצאות" amount={expense} theme="red" />
        <SummaryCard title="יתרה" amount={balance} theme={balance < 0 ? 'red' : 'accent'} />
      </XStack>

      <Card padding="$4" gap="$3" borderWidth={1} borderColor="$border-color">
        <SizableText size="$5" fontWeight="700">
          מגמה חודשית
        </SizableText>
        <TrendChart transactions={transactions} selectedMonth={month} onSelectMonth={changeMonth} />
      </Card>

      <Card padding="$4" gap="$3" borderWidth={1} borderColor="$border-color">
        <SizableText size="$5" fontWeight="700">
          הוצאות לפי קטגוריה
        </SizableText>
        <CategoryPie transactions={monthTx} selected={selectedSlice?.category ?? null} onSelect={setPieCategory} />
      </Card>

      <Card padding="$4" borderWidth={1} borderColor="$border-color">
        <XStack justifyContent="space-between" alignItems="center" gap="$2" flexWrap="wrap" marginBottom="$2">
          <SizableText size="$5" fontWeight="700">
            {selectedSlice ? `תנועות החודש – ${selectedSlice.category}` : 'תנועות החודש'}
          </SizableText>
          {selectedSlice && (
            <Button size="sm" variant="outlined" onPress={() => setPieCategory(null)}>
              הצג את כל התנועות
            </Button>
          )}
        </XStack>
        {listTx.length === 0 ? (
          <Paragraph color="$color-10">אין עדיין תנועות בחודש הזה.</Paragraph>
        ) : (
          listTx.map((tx, i) => (
            <YStack key={tx.id}>
              {i > 0 && <Separator />}
              <TransactionRow
                tx={tx}
                onEditAmount={(id) => setPopup({ kind: 'amount', id })}
                onDelete={onDelete}
                onManageCyclic={onManageCyclic}
              />
            </YStack>
          ))
        )}
      </Card>

      {popup?.kind === 'add' && (
        <Popup title="תנועה חדשה" onClose={closePopup}>
          <TransactionForm
            categories={categories}
            onAdd={(tx) => {
              onAdd(tx)
              closePopup()
            }}
          />
        </Popup>
      )}
      {editingTx && (
        <Popup title="עריכת סכום" onClose={closePopup}>
          <AmountEditForm
            key={editingTx.id}
            tx={editingTx}
            onSave={(amount) => {
              onUpdateAmount(editingTx.id, amount)
              closePopup()
            }}
          />
        </Popup>
      )}
    </YStack>
  )
}
