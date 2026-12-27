import { useState } from 'react'
import { Button, Card, Paragraph, SizableText, TextArea, XStack } from 'tamagui'
import { buildProjectInstructions } from '../importTransactions.js'

const STATUS_TEXT = {
  idle: 'הייבוא פעיל. קובץ חדש יופיע בלוח הבקרה.',
  checking: 'בודק אם יש קובץ חדש…',
  'needs-permission': 'צריך לאשר שוב את ההרשאה ל-Drive כדי להמשיך לייבא.',
}

/** Turns the import from Claude on or off, and copies the instructions for the user's Claude project. */
export default function ImportSettings({ claudeImport, categories }) {
  const { enabled, status, error, pending, check, enable, disable } = claudeImport
  const [copied, setCopied] = useState(false)
  // Shown for copying by hand when the browser blocks the clipboard
  const [manualText, setManualText] = useState(null)

  const copyInstructions = async () => {
    const text = buildProjectInstructions(categories.list)
    try {
      await navigator.clipboard.writeText(text)
      setCopied(true)
      setManualText(null)
    } catch {
      setManualText(text)
    }
  }

  return (
    <Card padding="$5" gap="$3" borderWidth={1} borderColor="$border-color">
      <SizableText size="$5" fontWeight="700">
        ייבוא הוצאות מ-Claude
      </SizableText>
      <Paragraph size="$3" color="$color-10">
        מעלים צילומי מסך של חיובי האשראי לפרויקט ב-Claude, הוא שומר קובץ ב-Google Drive, וכאן בודקים ומאשרים את
        התנועות לפני שהן נוספות.
      </Paragraph>

      {!enabled && (
        <Paragraph size="$2" color="$color-10">
          כדי למצוא את הקובץ ולהעביר אותו לאשפה אחרי הייבוא, Google תבקש הרשאה מלאה לכל הקבצים ב-Drive שלך.
          האפליקציה משתמשת בה רק לקבצים ששמם מתחיל ב-budget-import. אפשר לכבות את הייבוא בכל רגע.
        </Paragraph>
      )}
      {enabled && STATUS_TEXT[status] && (
        <SizableText size="$3">{pending ? 'יש קובץ חדש שמחכה לאישור בלוח הבקרה.' : STATUS_TEXT[status]}</SizableText>
      )}
      {error && (
        <Paragraph size="$3" theme="red" color="$color-10">
          {error}
        </Paragraph>
      )}

      <XStack gap="$2" flexWrap="wrap">
        {(!enabled || status === 'needs-permission') && (
          <Button theme="accent" onPress={enable}>
            {enabled ? 'אשר הרשאה' : 'הפעל ייבוא'}
          </Button>
        )}
        <Button variant="outlined" onPress={copyInstructions}>
          {copied ? '✓ ההוראות הועתקו' : 'העתק הוראות לפרויקט'}
        </Button>
        {enabled && (
          <>
            <Button variant="outlined" disabled={status === 'checking'} onPress={check}>
              בדוק שוב
            </Button>
            <Button variant="outlined" onPress={disable}>
              כבה ייבוא
            </Button>
          </>
        )}
      </XStack>
      {manualText && (
        <TextArea readOnly value={manualText} height={200} aria-label="הוראות לפרויקט" style={{ direction: 'ltr' }} />
      )}
      <Paragraph size="$2" color="$color-10">
        ההוראות כוללות את הקטגוריות שלך. אחרי שינוי קטגוריות כדאי להעתיק אותן שוב לפרויקט.
      </Paragraph>
    </Card>
  )
}
