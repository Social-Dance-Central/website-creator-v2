import { useState, useEffect } from "react";
import { useNavigate } from "react-router";
import { getSupabaseClient } from "@/lib/supabase/client";
import { getEditorBaseOrigin } from "@/lib/editor/canonical-origin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { KineticDecorBackground } from "@/components/editor/shared/KineticDecor";
import { toast } from "sonner";
import { ArrowLeft, Mail, Loader2, Sparkles } from "lucide-react";
import { getErrorMessage } from "@/lib/errors";

/** Stacked SOCIAL / DANCE / CENTRAL wordmark in Unbounded, with a kinetic
 *  gradient underline accent beneath "DANCE" (cosmetic gradient only). */
function BrandWordmark() {
  return (
    <div className="font-heading font-bold leading-none tracking-tight text-foreground text-center text-lg">
      <div>SOCIAL</div>
      <div className="relative inline-block">
        DANCE
        <span
          className="absolute -bottom-1 left-0 h-1.5 w-full rounded-full opacity-80"
          style={{ background: "var(--gradient-hero)" }}
        />
      </div>
      <div>CENTRAL</div>
    </div>
  );
}

const SignIn = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  useEffect(() => {
    const supabase = getSupabaseClient();
    const checkUser = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        void navigate("/edit");
      }
    };
    void checkUser();
  }, [navigate]);

  const handleMagicLink = async (e: React.SyntheticEvent) => {
    e.preventDefault();
    setIsLoading(true);
    const supabase = getSupabaseClient();

    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          // Pin to the canonical editor origin so the magic link always lands on
          // ONE host. Supabase stores the session in per-origin localStorage; if
          // the link returned to a non-canonical host (which Cloudflare then
          // 301-redirects), the session would be written to the wrong origin and
          // lost. Falls back to the current origin in local dev (var unset).
          emailRedirectTo: `${getEditorBaseOrigin()}/auth/callback`,
          // Sign-in is invite-only: never auto-create an auth.users row for an
          // unknown email. Users must be provisioned in Supabase beforehand.
          shouldCreateUser: false,
        },
      });

      if (error) throw error;

      setEmailSent(true);
      toast.success("Check your email for the sign-in link");
    } catch (error: unknown) {
      // With shouldCreateUser:false, an unregistered email fails with
      // AuthApiError code "otp_disabled" ("Signups not allowed for otp").
      const code =
        error && typeof error === "object" && "code" in error
          ? (error as { code?: string }).code
          : undefined;
      const msg = getErrorMessage(error);
      if (code === "otp_disabled" || /signups? not allowed/i.test(msg)) {
        toast.error("This email isn't registered — contact support for access.");
      } else {
        toast.error(msg);
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (emailSent) {
    return (
      <div className="relative min-h-screen flex items-center justify-center bg-background p-4 overflow-hidden">
        <KineticDecorBackground />
        <div
          className="glass-surface relative z-10 w-full max-w-md rounded-3xl p-8 md:p-10 text-center"
          style={{ boxShadow: "var(--shadow-elegant)" }}
        >
          <div className="flex items-center justify-center mb-4">
            <Mail className="h-12 w-12 text-primary" />
          </div>
          <h1 className="font-heading text-2xl font-bold mb-2">Check your email</h1>
          <p className="text-muted-foreground mb-6">
            We&apos;ve sent a magic link to {email}
          </p>
          <p className="text-sm text-muted-foreground mb-6">
            Click the link in the email to sign in. The link will expire in 1 hour.
          </p>
          <Button
            variant="outline"
            className="w-full h-12"
            onClick={() => {
              setEmailSent(false);
              setEmail("");
            }}
          >
            Use different email
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-background p-4 overflow-hidden">
      <KineticDecorBackground />
      <div
        className="glass-surface relative z-10 w-full max-w-md rounded-3xl p-8 md:p-10"
        style={{ boxShadow: "var(--shadow-elegant)" }}
      >
        {/* Back */}
        <button
          type="button"
          onClick={() => { void navigate("/"); }}
          className="group flex items-center gap-2 mb-8 text-sm font-semibold text-muted-foreground hover:text-primary transition-colors"
        >
          <ArrowLeft className="h-4 w-4 transition-transform group-hover:-translate-x-1" />
          Back
        </button>

        {/* Brand + heading */}
        <div className="flex flex-col items-center text-center mb-8">
          <div className="mb-6">
            <BrandWordmark />
          </div>
          <h1 className="font-heading text-2xl font-bold mb-2">Owner Access</h1>
          <p className="text-muted-foreground max-w-[280px]">
            Sign in to manage your vibrant kinetic community.
          </p>
        </div>

        {/* Form */}
        <form onSubmit={(e) => { void handleMagicLink(e); }} className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="email" className="ml-1">Email</Label>
            <div className="relative">
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); }}
                required
                disabled={isLoading}
                className="h-12 pr-11 rounded-xl"
              />
              <div className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-muted-foreground">
                <Mail className="h-4 w-4" />
              </div>
            </div>
          </div>
          <Button
            type="submit"
            className="w-full h-12 rounded-xl"
            disabled={isLoading}
          >
            {isLoading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" />
                Send Magic Link
              </>
            )}
          </Button>
        </form>

        {/* Help */}
        <div className="mt-8 pt-6 border-t text-center">
          <p className="text-xs text-muted-foreground">
            Need help? Contact{" "}
            <a
              href="https://socialdancecentral.com/contact"
              className="font-semibold text-primary hover:underline"
            >
              Support
            </a>
          </p>
        </div>
      </div>
    </div>
  );
};

export default SignIn;
