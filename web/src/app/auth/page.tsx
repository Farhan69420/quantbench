"use client";

import React, { useEffect } from "react";
import { useRouter } from "next/navigation";
import AuthGateScreen from "@/components/AuthGateScreen";
import { useAuth } from "@/components/AuthProvider";

export default function AuthPage() {
  const router = useRouter();
  const { user, loading } = useAuth();

  useEffect(() => {
    if (!loading && user) {
      router.replace("/workbench");
    }
  }, [loading, user, router]);

  return <AuthGateScreen onSuccess={() => router.replace("/workbench")} />;
}
