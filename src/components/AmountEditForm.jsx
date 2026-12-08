import { useState } from 'react'
import { Button, Input, SizableText, YStack } from 'tamagui'
import { amountText } from '../format.js'

/**
 * Changes the amount of a one-time transaction; its other fields stay as they are.
 * Shown inside a Popup. `onSave` receives the new amount.
 */
export default function AmountEditForm({ tx, onSave }) {
  const [amount, setAmount] = useState(String(tx.amount))
  const value = Number(amount)
  const valid = value > 0

  const save = () => valid && onSave(value)

  return (
    <YStack gap="$3">
      <YStack>
        <SizableText fontWeight="600">{tx.description || tx.category}</SizableText>
        <SizableText size="$2" color="$color-10">
          {tx.type === 'income' ? 'הכנסה' : 'הוצאה'} · {tx.category} · {new Date(tx.date).toLocaleDateString('he-IL')}
        </SizableText>
      </YStack>
      <YStack gap="$1">
        <SizableText size="$2" color="$color-10">
          סכום
        </SizableText>
        <Input
          autoFocus
          placeholder="סכום ₪"
          inputMode="decimal"
          value={amount}
          onChangeText={(text) => setAmount(amountText(text))}
          onSubmitEditing={save}
        />
      </YStack>
      <Button theme="accent" disabled={!valid} opacity={valid ? 1 : 0.5} onPress={save}>
        שמור
      </Button>
    </YStack>
  )
}
