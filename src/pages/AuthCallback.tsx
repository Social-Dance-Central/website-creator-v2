import { useEffect } from "react";
import { useNavigate } from "react-router";
import { getSupabaseClient } from "@/lib/supabase/client";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

const AuthCallback = () => {
  const navigate = useNavigate();

  useEffect(() => {
    const supabase = getSupabaseClient();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_IN" && session) {
          void navigate("/edit", { replace: true });
        }
      }
    );

    const hashParams = new URLSearchParams(window.location.hash.substring(1));
    const error = hashParams.get("error_description");
    if (error) {
      toast.error(decodeURIComponent(error));
      void navigate("/sign-in", { replace: true });
    }

    return () => { subscription.unsubscribe(); };
  }, [navigate]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background via-primary/5 to-accent/10">
      <div className="flex flex-col items-center gap-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-muted-foreground">Processing authentication...</p>
      </div>
    </div>
  );
};

export default AuthCallback;
