import { useCallback, useMemo, useState } from 'react'
import { Button, Card, H2, Input, Paragraph, Separator, SizableText, XStack, YStack } from 'tamagui'
import CategoryPie from '../CategoryPie.jsx'
import { buildCategoryBreakdown } from '../categorySeries.js'
import TrendChart from '../TrendChart.jsx'
import AmountEditForm from '../components/AmountEditForm.jsx'
import ImportReview from '../components/ImportReview.jsx'
import Notification from '../components/Notification.jsx'
import Popup from '../components/Popup.jsx'
import SummaryCard from '../components/SummaryCard.jsx'
import TransactionForm from '../components/TransactionForm.jsx'
import TransactionRow from '../components/TransactionRow.jsx'
import { monthName, monthOf } from '../format.js'

/** The message after an import: how many transactions were added and to which months, and the recurring ones. */
function importNotice(rows) {
  const ofKind = (destination) => rows.filter((row) => row.destination === destination)
  const oneTime = ofKind('transaction')
  const countByMonth = new Map()
  for (const row of oneTime) countByMonth.set(monthOf(row.date), (countByMonth.get(monthOf(row.date)) ?? 0) + 1)
  const details = [...countByMonth].sort().map(([month, count]) => `${monthName(month)}: ${count}`)
  const newRules = ofKind('new-cyclic').length
  const assigned = ofKind('cyclic').length
  if (newRules > 0) details.push(`תנועות קבועות חדשות: ${newRules}`)
  if (assigned > 0) details.push(`שויכו לתנועות קבועות: ${assigned}`)
  const title =
    oneTime.length === 0 ? 'הייבוא הסתיים' : oneTime.length === 1 ? 'נוספה תנועה אחת' : `נוספו ${oneTime.length} תנועות`
  return { theme: 'green', title, message: details.join(' · ') || 'לא נוספו תנועות.' }
}

/**
 * The selected month: totals, the trend chart, the month's expenses by category and the month's list. Adding a transaction and editing a
 * one-time transaction's amount open in a popup. Tapping a pie slice shows only that category's expenses in the list.
 * `transactions` already includes the occurrences generated from the cyclic rules.
 * `cyclicRules` are the recurring rules, which imported rows can be assigned to.
 * `claudeImport` (from useClaudeImport) shows a banner when a file from Claude waits for review.
 * `categories` (the category list and its actions) is passed on to the form's category picker.
 * The month's list can be limited to incomes (its button) or to one category's expenses (a pie slice), one at a
 * time; the summary cards and the charts always cover the whole month.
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
  cyclicRules,
  claudeImport,
  onOpenImportSettings,
}) {
  const [notice, setNotice] = useState(null)
  const closeNotice = useCallback(() => setNotice(null), [])
  // The open popup: null | { kind: 'add' } | { kind: 'import' } | { kind: 'amount', id }
  const [popup, setPopup] = useState(null)
  const closePopup = useCallback(() => setPopup(null), [])
  const monthTx = useMemo(
    () =>
      transactions
        .filter((t) => monthOf(t.date) === month)
        .sort((a, b) => b.date.localeCompare(a.date)),
    [transactions, month],
  )

  // What the month's list is limited to: null (everything) | { kind: 'income' } | { kind: 'category', category },
  // where `category` is the label of the pie slice tapped. One state, so the two filters can never combine.
  const [listFilter, setListFilter] = useState(null)
  const incomeOnly = listFilter?.kind === 'income'
  const pieCategory = listFilter?.kind === 'category' ? listFilter.category : null
  // Only a slice that exists this month counts, so deleting the category's last expense shows everything again
  const selectedSlice = useMemo(
    () => buildCategoryBreakdown(monthTx).slices.find((s) => s.category === pieCategory) ?? null,
    [monthTx, pieCategory],
  )
  const listTx = incomeOnly
    ? monthTx.filter((t) => t.type === 'income')
    : selectedSlice
      ? monthTx.filter((t) => t.type === 'expense' && selectedSlice.categories.includes(t.category))
      : monthTx
  const listFilterName = incomeOnly ? 'הכנסות' : selectedSlice?.category
  const selectPieCategory = (category) => setListFilter(category === null ? null : { kind: 'category', category })
  const changeMonth = (value) => {
    setListFilter(null)
    onMonthChange(value)
  }

  const income = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0)
  const expense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0)
  const balance = income - expense
  const editingTx = popup?.kind === 'amount' ? transactions.find((t) => t.id === popup.id) : null

  return (
    <YStack gap="$4">
      {notice && <Notification notice={notice} onClose={closeNotice} />}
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

      {(claudeImport.pending || claudeImport.status === 'needs-permission') && (
        <Card theme="accent" padding="$3" borderWidth={1} borderColor="$border-color">
          <XStack gap="$3" alignItems="center" justifyContent="space-between" flexWrap="wrap">
            <YStack flex={1} minWidth={180}>
              <SizableText fontWeight="700">
                {claudeImport.pending ? '📥 ייבוא חדש מ-Claude' : 'הייבוא מ-Claude מושהה'}
              </SizableText>
              <SizableText size="$2" color="$color-10">
                {!claudeImport.pending
                  ? 'צריך לאשר שוב את ההרשאה ל-Drive'
                  : claudeImport.pending.error
                    ? 'יש בעיה בקובץ'
                    : `${claudeImport.pending.rows.length} רכישות מחכות לאישור`}
              </SizableText>
            </YStack>
            <Button
              size="sm"
              onPress={() => (claudeImport.pending ? setPopup({ kind: 'import' }) : onOpenImportSettings())}
            >
              {claudeImport.pending ? 'בדוק ואשר' : 'להגדרות'}
            </Button>
          </XStack>
        </Card>
      )}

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
        <CategoryPie transactions={monthTx} selected={selectedSlice?.category ?? null} onSelect={selectPieCategory} />
      </Card>

      <Card padding="$4" borderWidth={1} borderColor="$border-color">
        <XStack justifyContent="space-between" alignItems="center" gap="$2" flexWrap="wrap" marginBottom="$2">
          <SizableText size="$5" fontWeight="700">
            {listFilterName ? `תנועות החודש – ${listFilterName}` : 'תנועות החודש'}
          </SizableText>
          <XStack gap="$2" flexWrap="wrap">
            {selectedSlice && (
              <Button size="sm" variant="outlined" onPress={() => setListFilter(null)}>
                הצג את כל התנועות
              </Button>
            )}
            {/* The theme stays constant: switching it remounts the button, which would lose keyboard focus */}
            <Button
              size="sm"
              theme="green"
              variant={incomeOnly ? undefined : 'outlined'}
              aria-pressed={incomeOnly}
              onPress={() => setListFilter(incomeOnly ? null : { kind: 'income' })}
            >
              הכנסות
            </Button>
          </XStack>
        </XStack>
        {listTx.length === 0 ? (
          <Paragraph color="$color-10">
            {incomeOnly ? 'אין הכנסות בחודש הזה.' : 'אין עדיין תנועות בחודש הזה.'}
          </Paragraph>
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
      {popup?.kind === 'import' && claudeImport.pending && (
        <Popup title="ייבוא מ-Claude" onClose={closePopup}>
          <ImportReview
            key={claudeImport.pending.file.id}
            claudeImport={claudeImport}
            transactions={transactions}
            rules={cyclicRules}
            categories={categories}
            onAccept={(file, rows) => {
              claudeImport.accept(file, rows)
              setNotice(importNotice(rows))
              closePopup()
            }}
            onDismiss={(file) => {
              claudeImport.dismiss(file)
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
