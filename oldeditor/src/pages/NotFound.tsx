import { useLocation, Link } from "react-router-dom";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Home } from "lucide-react";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[hsl(222,47%,11%)] px-4">
      <div className="text-center animate-fade-in">
        {/* SDC Symbol */}
        <img 
          src="/branding/sdc-symbol.png" 
          alt="SDC" 
          className="h-16 w-16 mx-auto mb-8 animate-sdc-pulse"
        />
        
        {/* Gradient 404 text */}
        <h1 className="text-8xl md:text-9xl font-bold font-heading mb-4 bg-gradient-to-r from-[hsl(222,47%,50%)] to-[hsl(330,81%,60%)] bg-clip-text text-transparent">
          404
        </h1>
        
        {/* Friendly message */}
        <p className="text-xl md:text-2xl text-white/90 mb-2 font-heading">
          Looks like this page took a wrong turn on the dance floor!
        </p>
        <p className="text-white/60 mb-8">
          Don't worry, we'll get you back on track.
        </p>
        
        {/* Home button */}
        <Button asChild size="lg" className="gap-2">
          <Link to="/">
            <Home className="h-5 w-5" />
            Back to Home
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
