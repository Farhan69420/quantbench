"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  clearStoredAuthToken,
  fetchCurrentUserApi,
  getStoredAuthToken,
  loginAccountApi,
  logoutAccountApi,
  registerAccountApi,
  setStoredAuthToken,
} from "@/lib/api";
import type { AuthUser } from "@/lib/types";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AuthUser>;
  signUp: (email: string, password: string, fullName: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshSession = useCallback(async () => {
    const token = getStoredAuthToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }
    try {
      const res = await fetchCurrentUserApi();
      setUser(res.user);
    } catch {
      clearStoredAuthToken();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const signIn = useCallback(async (email: string, password: string): Promise<AuthUser> => {
    const res = await loginAccountApi(email, password);
    setStoredAuthToken(res.access_token);
    setUser(res.user);
    return res.user;
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string): Promise<AuthUser> => {
      const res = await registerAccountApi(email, password, fullName);
      setStoredAuthToken(res.access_token);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const signOut = useCallback(async () => {
    try {
      await logoutAccountApi();
    } catch {
      // Ignore network errors on logout
    }
    clearStoredAuthToken();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, signIn, signUp, signOut, refreshSession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
