"use client";

import { useState } from "react";

export default function CookieBanner() {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="cookie" role="dialog" aria-label="Cookie notice">
      <span>We use cookies to improve your experience on our portal. By continuing you agree to our cookie policy.</span>
      <button type="button" onClick={() => setOpen(false)}>
        Accept and continue
      </button>
    </div>
  );
}
