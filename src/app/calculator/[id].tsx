import { useLocalSearchParams } from 'expo-router';

import { CalculatorScreen } from '@/features/calculator/CalculatorScreen';

export default function CalculatorRoute() {
  const { id, savedId } = useLocalSearchParams<{ id: string; savedId?: string }>();
  // Re-mount when switching calculators or saved scenarios so form state never leaks between them.
  return <CalculatorScreen key={`${id}:${savedId ?? ''}`} id={String(id)} savedId={savedId ? String(savedId) : undefined} />;
}
