import { useState } from 'react'
import { Button, Card, H2, Input, Paragraph, Separator, SizableText, XStack, YStack } from 'tamagui'
import CyclicForm from '../components/CyclicForm.jsx'
import SummaryCard from '../components/SummaryCard.jsx'
import { amountIn, isActiveIn, withAmountChange, withoutAmountChange } from '../cyclic.js'
import { amountText, money, monthName, monthOf, today } from '../format.js'

/** When the rule applies, e.g. "בכל 10 לחודש · מנובמבר 2026 · עד ינואר 2027". */
function scheduleText(rule) {
  const parts = [`בכל ${rule.dayOfMonth} לחודש`, `מ${monthName(rule.startMonth)}`]
  if (rule.endMonth) parts.push(`עד ${monthName(rule.endMonth)}`)
  return parts.join(' · ')
}

/** Inline form: a new amount that applies from a chosen month onward. */
function AmountChangeForm({ rule, currentMonth, onSave, onCancel }) {
  const [amount, setAmount] = useState('')
  const [fromMonth, setFromMonth] = useState(currentMonth > rule.startMonth ? currentMonth : rule.startMonth)
  const value = Number(amount)
  const afterEnd = Boolean(rule.endMonth) && fromMonth > rule.endMonth
  const valid = value > 0 && Boolean(fromMonth) && !afterEnd
  const laterChanges = (rule.amountChanges ?? []).filter((c) => c.fromMonth > fromMonth).length

  const save = () => valid && onSave(value, fromMonth)

  return (
    <Card padding="$3" gap="$2" borderWidth={1} borderColor="$border-color">
      <SizableText size="$3" fontWeight="700">
        עדכון סכום מחודש מסוים
      </SizableText>
      <XStack gap="$2" flexWrap="wrap">
        <YStack flex={1} minWidth={120} gap="$1">
          <SizableText size="$2" color="$color-10">
            סכום חדש
          </SizableText>
          <Input
            placeholder="סכום ₪"
            inputMode="decimal"
            value={amount}
            onChangeText={(text) => setAmount(amountText(text))}
            onSubmitEditing={save}
          />
        </YStack>
        <YStack flex={1} minWidth={150} gap="$1">
          <SizableText size="$2" color="$color-10">
            החל מחודש
          </SizableText>
          <Input type="month" value={fromMonth} onChangeText={setFromMonth} />
        </YStack>
      </XStack>
      {afterEnd ? (
        <Paragraph size="$2" theme="red" color="$color-10">
          התנועה מסתיימת ב{monthName(rule.endMonth)}, לכן אי אפשר לעדכן את הסכום אחרי החודש הזה.
        </Paragraph>
      ) : fromMonth && fromMonth <= rule.startMonth ? (
        <Paragraph size="$2" color="$color-10">
          החודש הוא תחילת התנועה או לפניה, לכן הסכום החדש יחול על כל החודשים.
        </Paragraph>
      ) : fromMonth ? (
        <Paragraph size="$2" color="$color-10">
          {`עד ${monthName(fromMonth)} (לא כולל) הסכום לא ישתנה.`}
          {laterChanges > 0 ? ' עדכוני סכום מאוחרים יותר יימחקו.' : ''}
        </Paragraph>
      ) : null}
      <XStack gap="$2">
        <Button size="sm" theme="accent" disabled={!valid} opacity={valid ? 1 : 0.5} onPress={save}>
          שמור
        </Button>
        <Button size="sm" variant="outlined" onPress={onCancel}>
          ביטול
        </Button>
      </XStack>
    </Card>
  )
}

/** The rule's amounts over time, e.g. "30 ₪ מנובמבר 2026", "50 ₪ מינואר 2027", each change removable. */
function AmountHistory({ rule, onRemoveChange }) {
  return (
    <YStack gap="$1">
      <SizableText size="$2" color="$color-10">
        {`${money.format(rule.amount)} מ${monthName(rule.startMonth)}`}
      </SizableText>
      {rule.amountChanges.map((change) => (
        <XStack key={change.fromMonth} gap="$2" alignItems="center">
          <SizableText size="$2" color="$color-10">
            {`${money.format(change.amount)} מ${monthName(change.fromMonth)}`}
          </SizableText>
          <Button
            size="sm"
            variant="outlined"
            onPress={() => onRemoveChange(change.fromMonth)}
            aria-label={`בטל את עדכון הסכום מ${monthName(change.fromMonth)}`}
          >
            ✕
          </Button>
        </XStack>
      ))}
    </YStack>
  )
}

function CyclicRow({ rule, currentMonth, onEdit, onUpdate, onStop, onResume, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [changingAmount, setChangingAmount] = useState(false)
  const isIncome = rule.type === 'income'
  const ended = Boolean(rule.endMonth) && rule.endMonth < currentMonth
  const notStarted = rule.startMonth > currentMonth

  return (
    <YStack paddingVertical="$3" gap="$2" opacity={ended ? 0.65 : 1}>
      <XStack alignItems="center" gap="$3">
        <YStack flex={1}>
          <XStack gap="$2" alignItems="center" flexWrap="wrap">
            <SizableText fontWeight="600">{rule.description || rule.category}</SizableText>
            {notStarted && (
              <SizableText size="$1" color="$color-10">
                (טרם התחילה)
              </SizableText>
            )}
          </XStack>
          <SizableText size="$2" color="$color-10">
            {rule.category} · {scheduleText(rule)}
          </SizableText>
        </YStack>
        <SizableText theme={isIncome ? 'green' : 'red'} color="$color-10" fontWeight="700">
          {isIncome ? '+' : '−'}
          {money.format(amountIn(rule, currentMonth))}
        </SizableText>
      </XStack>

      {rule.amountChanges?.length ? (
        <AmountHistory rule={rule} onRemoveChange={(fromMonth) => onUpdate(withoutAmountChange(rule, fromMonth))} />
      ) : null}

      {changingAmount && (
        <AmountChangeForm
          rule={rule}
          currentMonth={currentMonth}
          onSave={(amount, fromMonth) => {
            onUpdate(withAmountChange(rule, fromMonth, amount))
            setChangingAmount(false)
          }}
          onCancel={() => setChangingAmount(false)}
        />
      )}

      {confirmDelete ? (
        <Card theme="red" padding="$3" gap="$2" borderWidth={1} borderColor="$border-color">
          <Paragraph size="$2">
            למחוק את התנועה הקבועה? היא תיעלם גם מכל החודשים הקודמים. כדי לשמור את ההיסטוריה – בחר "הפסק" במקום.
          </Paragraph>
          <XStack gap="$2">
            <Button size="sm" theme="red" onPress={() => onDelete(rule.id)}>
              מחק לצמיתות
            </Button>
            <Button size="sm" variant="outlined" onPress={() => setConfirmDelete(false)}>
              ביטול
            </Button>
          </XStack>
        </Card>
      ) : (
        <XStack gap="$2" flexWrap="wrap">
          <Button size="sm" variant="outlined" onPress={() => onEdit(rule.id)}>
            ✎ ערוך
          </Button>
          {!changingAmount && (
            <Button size="sm" variant="outlined" onPress={() => setChangingAmount(true)}>
              ₪ עדכן סכום
            </Button>
          )}
          {rule.endMonth ? (
            <Button size="sm" variant="outlined" onPress={() => onResume(rule.id)}>
              ▶ חדש
            </Button>
          ) : (
            <Button size="sm" variant="outlined" onPress={() => onStop(rule.id)}>
              ⏸ הפסק מהחודש הבא
            </Button>
          )}
          <Button size="sm" variant="outlined" theme="red" onPress={() => setConfirmDelete(true)}>
            🗑 מחק
          </Button>
        </XStack>
      )}
    </YStack>
  )
}

function RuleList({ title, rules, emptyText, ...rowProps }) {
  return (
    <Card padding="$4" borderWidth={1} borderColor="$border-color">
      <SizableText size="$5" fontWeight="700">
        {title}
      </SizableText>
      {rules.length === 0 ? (
        <Paragraph color="$color-10" marginTop="$2">
          {emptyText}
        </Paragraph>
      ) : (
        rules.map((rule, i) => (
          <YStack key={rule.id}>
            {i > 0 && <Separator />}
            <CyclicRow rule={rule} {...rowProps} />
          </YStack>
        ))
      )}
    </Card>
  )
}

/** Manage the cyclic (fixed monthly) incomes and expenses. */
export default function CyclicPage({ rules, onAdd, onUpdate, onDelete }) {
  const [editingId, setEditingId] = useState(null)
  const currentMonth = monthOf(today())
  const editing = rules.find((r) => r.id === editingId)

  // Totals of the rules that apply this month
  const activeNow = rules.filter((r) => isActiveIn(r, currentMonth))
  const income = activeNow.filter((r) => r.type === 'income').reduce((s, r) => s + amountIn(r, currentMonth), 0)
  const expense = activeNow.filter((r) => r.type === 'expense').reduce((s, r) => s + amountIn(r, currentMonth), 0)

  // Incomes first, then expenses; each by day of the month
  const order = (a, b) => b.type.localeCompare(a.type) || a.dayOfMonth - b.dayOfMonth
  const isEnded = (r) => Boolean(r.endMonth) && r.endMonth < currentMonth
  const ongoing = rules.filter((r) => !isEnded(r)).sort(order)
  const ended = rules.filter(isEnded).sort(order)

  const ruleById = (id) => rules.find((r) => r.id === id)
  const rowProps = {
    currentMonth,
    onEdit: setEditingId,
    onUpdate,
    // Stopping keeps the rule (and its past months) and ends it after this month
    onStop: (id) => onUpdate({ ...ruleById(id), endMonth: currentMonth }),
    onResume: (id) => onUpdate({ ...ruleById(id), endMonth: null }),
    onDelete: (id) => {
      if (id === editingId) setEditingId(null)
      onDelete(id)
    },
  }

  return (
    <YStack gap="$4">
      <YStack gap="$1">
        <H2 size="$8">תנועות קבועות</H2>
        <Paragraph color="$color-10">
          הכנסות והוצאות שחוזרות כל חודש באותו סכום ובאותו יום. הן נוספות אוטומטית לכל חודש בלוח הבקרה.
        </Paragraph>
      </YStack>

      <XStack gap="$3" flexWrap="wrap">
        <SummaryCard title="הכנסות קבועות החודש" amount={income} theme="green" />
        <SummaryCard title="הוצאות קבועות החודש" amount={expense} theme="red" />
        <SummaryCard title="נטו קבוע" amount={income - expense} theme={income - expense < 0 ? 'red' : 'accent'} />
      </XStack>

      {editing ? (
        <CyclicForm
          key={editing.id}
          initial={editing}
          onSubmit={(rule) => {
            onUpdate(rule)
            setEditingId(null)
          }}
          onCancel={() => setEditingId(null)}
        />
      ) : (
        <CyclicForm onSubmit={onAdd} />
      )}

      <RuleList title="פעילות" rules={ongoing} emptyText="אין עדיין תנועות קבועות." {...rowProps} />
      {ended.length > 0 && <RuleList title="הסתיימו" rules={ended} emptyText="" {...rowProps} />}
    </YStack>
  )
}
