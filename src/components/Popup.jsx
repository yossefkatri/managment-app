import { useEffect } from 'react'
import { Button, Card, ScrollView, SizableText, XStack, YStack, useMedia } from 'tamagui'

/**
 * A popup for forms: a bottom sheet on phones and a centered dialog on wider screens.
 * Closes with the ✕ button, a click on the dimmed backdrop, or the Escape key.
 */
export default function Popup({ title, onClose, children }) {
  const wide = useMedia().md

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  // Phones: full width, glued to the bottom, rounded only at the top
  const shape = wide
    ? { maxWidth: 520, maxHeight: '85vh' }
    : { maxHeight: '90vh', borderBottomLeftRadius: 0, borderBottomRightRadius: 0, borderBottomWidth: 0 }

  return (
    <YStack
      position="fixed"
      top={0}
      bottom={0}
      left={0}
      right={0}
      zIndex={950}
      alignItems="center"
      justifyContent={wide ? 'center' : 'flex-end'}
      padding={wide ? '$4' : 0}
    >
      <YStack
        position="absolute"
        top={0}
        bottom={0}
        left={0}
        right={0}
        backgroundColor="rgba(0,0,0,0.4)"
        onPress={onClose}
        aria-label="סגור"
      />
      <Card
        role="dialog"
        aria-modal
        aria-label={title}
        width="100%"
        borderWidth={1}
        borderColor="$border-color"
        elevation="$4"
        overflow="hidden"
        {...shape}
      >
        {!wide && (
          <YStack alignSelf="center" width={40} height={4} borderRadius={2} marginTop="$2" backgroundColor="$color-6" />
        )}
        <XStack alignItems="center" gap="$2" paddingHorizontal="$4" paddingTop="$3" paddingBottom="$2">
          <SizableText flex={1} size="$6" fontWeight="700">
            {title}
          </SizableText>
          <Button size="sm" backgroundColor="transparent" onPress={onClose} aria-label="סגור">
            ✕
          </Button>
        </XStack>
        <ScrollView flexShrink={1}>
          <YStack paddingHorizontal="$4" paddingBottom="$4" paddingTop="$1">
            {children}
          </YStack>
        </ScrollView>
      </Card>
    </YStack>
  )
}
