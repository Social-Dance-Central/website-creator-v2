import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase/externalClient";
import { SDCLoader } from "@/components/ui/sdc-loader";
import { EditorLayout } from "@/components/editor/EditorLayout";
import { AdminProvider } from "@/contexts/AdminContext";
import type { User } from "@supabase/supabase-js";

const Edit = () => {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const checkAuth = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (!session) {
        navigate("/sign-in");
        return;
      }
      
      setUser(session.user);
      setIsLoading(false);
    };

    checkAuth();

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!session) {
        navigate("/sign-in");
      } else {
        setUser(session.user);
      }
    });

    return () => subscription.unsubscribe();
  }, [navigate]);

  // Global error capture for debugging divider white-screen bug
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      console.error("=== GLOBAL ERROR ===");
      console.error("Message:", event.message);
      console.error("Filename:", event.filename);
      console.error("Line:", event.lineno, "Col:", event.colno);
      console.error("Error object:", event.error);
      console.error("Stack:", event.error?.stack);
      console.error("=== END GLOBAL ERROR ===");
    };

    const handleRejection = (event: PromiseRejectionEvent) => {
      console.error("=== UNHANDLED REJECTION ===");
      console.error("Reason:", event.reason);
      console.error("Stack:", event.reason?.stack);
      console.error("=== END UNHANDLED REJECTION ===");
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleRejection);

    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener("unhandledrejection", handleRejection);
    };
  }, []);

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <SDCLoader size="lg" showText />
      </div>
    );
  }

  return (
    <AdminProvider userId={user?.id || ""}>
      <EditorLayout userId={user?.id || ""} />
    </AdminProvider>
  );
};

export default Edit;