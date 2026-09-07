import { useLocation, useNavigate } from "react-router";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home } from "lucide-react";

const NotFound = () => {
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    // 404 Error: User attempted to access non-existent route: location.pathname
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[hsl(222,47%,11%)] px-4">
      <div className="text-center animate-fade-in">
        <img
          src="/branding/sdc-symbol.png"
          alt="SDC"
          width={238}
          height={256}
          className="h-16 w-16 mx-auto mb-8 animate-sdc-pulse"
        />

        <h1 className="text-8xl md:text-9xl font-bold font-heading mb-4 bg-gradient-to-r from-[hsl(222,47%,50%)] to-[hsl(330,81%,60%)] bg-clip-text text-transparent">
          404
        </h1>

        <p className="text-xl md:text-2xl text-white/90 mb-2 font-heading">
          Looks like this page took a wrong turn on the dance floor!
        </p>
        <p className="text-white/60 mb-8">
          Don't worry, we'll get you back on track.
        </p>

        <Button size="lg" className="gap-2" onClick={() => { void navigate("/"); }}>
          <Home className="h-5 w-5" />
          Back to Home
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
