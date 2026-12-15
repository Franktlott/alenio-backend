import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";

type Lock = (locked: boolean) => void;

const FormScrollLockContext = createContext<Lock>(() => undefined);

/**
 * A screen's ScrollView turns paging off while a field (like the signature pad)
 * is capturing a drag, so drawing never also scrolls the page.
 */
export function useFormScrollLockState() {
  const [locked, setLocked] = useState(false);
  return { scrollEnabled: !locked, setLocked };
}

export function FormScrollLockProvider({ setLocked, children }: { setLocked: Lock; children: ReactNode }) {
  return <FormScrollLockContext.Provider value={setLocked}>{children}</FormScrollLockContext.Provider>;
}

/** Returns a function a field calls with true on touch start and false on release. */
export function useFormScrollLock(): Lock {
  const lock = useContext(FormScrollLockContext);
  const held = useRef(false);
  // Never leave the page frozen if the field unmounts mid-stroke.
  useEffect(() => () => { if (held.current) lock(false); }, [lock]);
  return (locked) => {
    if (held.current === locked) return;
    held.current = locked;
    lock(locked);
  };
}
