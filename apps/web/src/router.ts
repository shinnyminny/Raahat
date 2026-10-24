import { useEffect, useState } from "react";

// Hash routes: #/ (cases), #/new, #/cases/:id
export function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash.replace(/^#/, "") || "/";
}

export const navigate = (path: string) => {
  window.location.hash = path;
};
