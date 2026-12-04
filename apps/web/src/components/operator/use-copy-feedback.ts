"use client";

import { useEffect, useRef, useState } from "react";

export function useCopyWithFeedback(): {
  copiedKey: string | null;
  copyText: (key: string, value: string) => Promise<void>;
} {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  async function copyText(key: string, value: string) {
    if (!value || typeof navigator === "undefined" || !navigator.clipboard) {
      return;
    }
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // Clipboard write may fail without browser permission
    }
  }

  return { copiedKey, copyText };
}
