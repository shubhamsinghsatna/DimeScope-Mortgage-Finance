import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { acceptStoreUpdate, dismissOptionalUpdate, useStoreUpdate } from '@/services/updates/storeUpdate';

const noop = () => undefined;

/** Update prompt driven by Remote Config. A required update can't be dismissed. */
export function StoreUpdateDialog() {
  const { kind, title, message } = useStoreUpdate();
  if (!kind) return null;
  const required = kind === 'required';
  return (
    <Dialog
      visible
      title={title}
      onClose={required ? noop : () => void dismissOptionalUpdate()}
      actions={
        <>
          {required ? null : <Button label="Not now" variant="ghost" onPress={() => void dismissOptionalUpdate()} compact />}
          <Button label="Update" variant="primary" onPress={() => void acceptStoreUpdate()} compact />
        </>
      }
    >
      <AppText color="secondary">{message}</AppText>
    </Dialog>
  );
}
