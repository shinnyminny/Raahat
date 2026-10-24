// Insurers and hospitals the caregiver can pick. Only Kavach (insurer) and Sunrise (hospital)
// have sandbox websites Raahat can work on; the rest are listed for the demo and fall back to
// manual steps (the caregiver reads the query and sends a drafted letter to the hospital).
// All names are fictional.

export interface CatalogEntry {
  id: string;
  name: string;
  city?: string;
  portalName?: string;
  live: boolean;
  portalUrl: string | null;
}

const url = (v: string | undefined) => v?.replace(/\/$/, "") || null;

export function insurers(): CatalogEntry[] {
  return [
    { id: "kavach", name: "Kavach Health Insurance", portalName: "Kavach customer portal", live: Boolean(url(process.env.PORTAL_URL)), portalUrl: url(process.env.PORTAL_URL) },
    { id: "suraksha", name: "Suraksha General Health", live: false, portalUrl: null },
    { id: "arogya-plus", name: "Arogya Plus Insurance", live: false, portalUrl: null },
    { id: "navjeevan", name: "Navjeevan Assurance", live: false, portalUrl: null },
  ];
}

export function hospitals(): CatalogEntry[] {
  return [
    { id: "sunrise", name: "Sunrise Multispeciality Hospital", city: "Delhi", portalName: "Sunrise MyRecords", live: Boolean(url(process.env.HOSPITAL_URL)), portalUrl: url(process.env.HOSPITAL_URL) },
    { id: "lotus-care", name: "Lotus Care Hospital", city: "Gurugram", live: false, portalUrl: null },
    { id: "city-care", name: "City Care Hospital", city: "Noida", live: false, portalUrl: null },
    { id: "meridian-heart", name: "Meridian Heart Institute", city: "Pune", live: false, portalUrl: null },
    { id: "riverbend-children", name: "Riverbend Children's Hospital", city: "Kochi", live: false, portalUrl: null },
  ];
}

export const findInsurer = (id: string | null | undefined) => insurers().find((i) => i.id === id) ?? null;
export const findHospital = (id: string | null | undefined) => hospitals().find((h) => h.id === id) ?? null;
