"use client";

import { useEffect } from "react";

export default function PwaRegister() {
  useEffect(() => {
    // SW só funciona em HTTPS (ou localhost)
    if (!("serviceWorker" in navigator)) return;

    const register = async () => {
      try {
        await navigator.serviceWorker.register("/sw.js");
      } catch {
        // sem log para não poluir
      }
    };

    register();
  }, []);

  return null;
}
