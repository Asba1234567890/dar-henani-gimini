"use client";

import { createContext, useContext } from "react";
import type { UserRole, Language } from "@prisma/client";
import type { PublicPropertySettings } from "@/lib/settings";

export type SessionUser = {
  id: string;
  name: string;
  username: string;
  email: string | null;
  role: UserRole;
  language: Language;
};

const DEFAULT_PROPERTY_SETTINGS: PublicPropertySettings = {
  propertyName: "Dar Henani",
  currency: "TND",
  checkInTime: "15:00",
  checkOutTime: "11:00",
  defaultDepositPercent: 30,
};

const SessionContext = createContext<SessionUser | null>(null);
const PropertySettingsContext = createContext<PublicPropertySettings>(DEFAULT_PROPERTY_SETTINGS);

export function SessionProvider({
  user,
  propertySettings,
  children,
}: {
  user: SessionUser;
  propertySettings?: PublicPropertySettings;
  children: React.ReactNode;
}) {
  return (
    <SessionContext.Provider value={user}>
      <PropertySettingsContext.Provider value={propertySettings ?? DEFAULT_PROPERTY_SETTINGS}>
        {children}
      </PropertySettingsContext.Provider>
    </SessionContext.Provider>
  );
}

export function useSession() {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within a SessionProvider");
  return ctx;
}

export function usePropertySettings() {
  return useContext(PropertySettingsContext);
}
