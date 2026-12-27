import { Button, Input, SizableText, XStack, YStack } from 'tamagui'
import { FALLBACK_CATEGORY, categoryNames } from '../categories.js'
import { amountText, money } from '../format.js'
import { isRowComplete } from '../importTransactions.js'
import { CategoryPicker, TypeToggle } from './FormParts.jsx'
import ImportDestination from './ImportDestination.jsx'

const DUPLICATE_LABELS = {
  existing: 'אולי כבר קיימת',
  cyclic: 'אולי תנועה קבועה',
  repeated: 'חוזרת בקובץ',
}

const PROBLEM_LABELS = {
  'no-rule': 'צריך לבחור תנועה קבועה שפעילה בחודש הזה',
  'month-taken': 'שורה אחרת כבר שויכה לתנועה הקבועה הזו באותו חודש',
}

const shortDate = (date) => new Date(date).toLocaleDateString('he-IL')

/** "אולי כבר קיימת · דומה ל: סופר, ₪120, 14.12.2026" */
const duplicateText = ({ kind, tx }) =>
  `${DUPLICATE_LABELS[kind]} · דומה ל: ${tx.description || tx.category}, ${money.format(tx.amount)}, ${shortDate(tx.date)}`

/**
 * One purchase from an import file: a tick for adding it, and its details. Tapping the details opens its fields.
 * `duplicate` is its entry from findDuplicates, if any, and `selected` and `problem` come from resolveRows.
 * `onChange` receives the changed fields.
 */
export default function ImportRow({
  row,
  duplicate,
  selected,
  problem,
  open,
  onToggleOpen,
  onChange,
  categories,
  rules,
  transactions,
}) {
  const complete = isRowComplete(row)
  const ready = complete && !problem
  const assignedRule = row.destination === 'cyclic' && !problem ? rules.find((rule) => rule.id === row.cyclicId) : null
  // Being like a recurring transaction is no longer a warning once the row is assigned to one
  const warning = row.destination === 'cyclic' && duplicate?.kind === 'cyclic' ? null : duplicate
  // The rule it resembles, unless that rule is only being created by another row of this file
  const suggestedRule = warning?.kind === 'cyclic' ? rules.find((rule) => rule.id === warning.tx.cyclicId) : null
  const names = categoryNames(row.type, categories.list)
  // The category may have been deleted during the review
  const category = names.includes(row.category) ? row.category : FALLBACK_CATEGORY
  const title = row.description || 'ללא שם'

  return (
    <YStack gap="$2" paddingVertical="$2">
      <XStack gap="$2" alignItems="center">
        <Button
          size="sm"
          role="checkbox"
          aria-checked={selected}
          aria-label={`הוסף את ${title}`}
          theme={selected ? 'accent' : undefined}
          variant={selected ? undefined : 'outlined'}
          disabled={!ready}
          opacity={ready ? 1 : 0.4}
          width={36}
          onPress={() => onChange({ selected: !selected })}
        >
          {selected ? '✓' : ' '}
        </Button>
        <XStack
          flex={1}
          minWidth={0}
          gap="$2"
          alignItems="center"
          cursor="pointer"
          role="button"
          aria-expanded={open}
          onPress={onToggleOpen}
          opacity={selected || !complete ? 1 : 0.6}
        >
          <YStack flex={1} minWidth={0}>
            <SizableText fontWeight="600">{title}</SizableText>
            <SizableText size="$2" color="$color-10">
              {category} · {row.date ? shortDate(row.date) : 'חסר תאריך'}
            </SizableText>
          </YStack>
          <SizableText theme={row.type === 'income' ? 'green' : 'red'} color="$color-10" fontWeight="700">
            {Number(row.amount) > 0
              ? `${row.type === 'income' ? '+' : '−'}${money.format(Number(row.amount))}`
              : 'חסר סכום'}
          </SizableText>
          <SizableText color="$color-10">{open ? '▴' : '✎'}</SizableText>
        </XStack>
      </XStack>

      {!complete && (
        <SizableText size="$2" theme="red" color="$color-10">
          צריך להשלים פרטים כדי להוסיף את השורה
        </SizableText>
      )}
      {problem && (
        <SizableText size="$2" theme="red" color="$color-10">
          {PROBLEM_LABELS[problem]}
        </SizableText>
      )}
      {row.destination === 'new-cyclic' && (
        <SizableText size="$2" color="$color-10">
          🔁 תנועה קבועה חדשה
        </SizableText>
      )}
      {assignedRule && (
        <SizableText size="$2" color="$color-10">
          🔁 שייכת לתנועה הקבועה: {assignedRule.description || assignedRule.category}
        </SizableText>
      )}
      {warning && (
        <SizableText size="$2" theme="accent" color="$color-10">
          ⚠ {duplicateText(warning)}
        </SizableText>
      )}
      {suggestedRule && (
        <Button
          size="sm"
          variant="outlined"
          alignSelf="flex-start"
          onPress={() => {
            onChange({ destination: 'cyclic', cyclicId: suggestedRule.id, selected: true })
            if (!open) onToggleOpen()
          }}
        >
          {`🔁 שייך ל${suggestedRule.description || suggestedRule.category}`}
        </Button>
      )}

      {open && (
        <YStack gap="$3" paddingBottom="$2">
          <TypeToggle
            type={row.type}
            onChange={(type) => type !== row.type && onChange({ type, category: categoryNames(type, categories.list)[0] })}
          />
          <XStack gap="$2" flexWrap="wrap">
            <Input
              flex={1}
              minWidth={120}
              placeholder="סכום ₪"
              aria-label="סכום"
              inputMode="decimal"
              value={row.amount}
              onChangeText={(text) => onChange({ amount: amountText(text) })}
            />
            <Input
              flex={1}
              minWidth={140}
              type="date"
              aria-label="תאריך"
              value={row.date}
              onChangeText={(date) => onChange({ date })}
            />
          </XStack>
          <Input
            placeholder="תיאור (לא חובה)"
            aria-label="תיאור"
            value={row.description}
            onChangeText={(description) => onChange({ description })}
          />
          <CategoryPicker
            type={row.type}
            category={category}
            onChange={(name) => onChange({ category: name })}
            categories={categories}
          />
          <ImportDestination
            row={row}
            rules={rules}
            transactions={transactions}
            problem={problem}
            onChange={onChange}
          />
        </YStack>
      )}
    </YStack>
  )
}
