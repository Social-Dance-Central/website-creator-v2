import { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { supabase } from "@/lib/supabase/externalClient";

interface AdminContextType {
  isAdmin: boolean;
  isLoadingAdminStatus: boolean;
}

const AdminContext = createContext<AdminContextType>({
  isAdmin: false,
  isLoadingAdminStatus: true,
});

interface AdminProviderProps {
  children: ReactNode;
  userId: string;
}

export function AdminProvider({ children, userId }: AdminProviderProps) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoadingAdminStatus, setIsLoadingAdminStatus] = useState(true);

  useEffect(() => {
    async function checkAdminStatus() {
      if (!userId) {
        setIsLoadingAdminStatus(false);
        return;
      }

      try {
        // Query: SELECT role FROM user_roles WHERE user_id = $userId AND role = 'admin'
        const { data } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "admin")
          .maybeSingle();

        const adminResult = !!data;
        setIsAdmin(adminResult);
      } catch (err) {
        console.error("[AdminContext] Failed to check admin status:", err);
        setIsAdmin(false);
      } finally {
        setIsLoadingAdminStatus(false);
      }
    }

    checkAdminStatus();
  }, [userId]);

  return (
    <AdminContext.Provider value={{ isAdmin, isLoadingAdminStatus }}>
      {children}
    </AdminContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useAdmin = () => useContext(AdminContext);
