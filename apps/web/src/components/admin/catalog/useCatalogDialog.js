import { useRef, useState } from 'react';

export function useCatalogDialog() {
  const [dialog, setDialog] = useState(null);
  const addRef = useRef(null);
  const trigger = useRef(null);

  function openDialog(item, button) {
    trigger.current = button;
    setDialog(item);
  }

  function restoreFocus(event) {
    event.preventDefault();
    // A successful deletion or a change in sort order can remove the original row.
    const target = trigger.current?.isConnected ? trigger.current : addRef.current;
    target?.focus();
  }

  return {
    dialog,
    openDialog,
    addRef,
    dialogProps: { onClose: () => setDialog(null), onCloseAutoFocus: restoreFocus },
  };
}
