import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

const Index = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#0a0f1a] relative overflow-hidden">
      {/* Animated background stars */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {/* Bright tiny stars */}
        {[...Array(30)].map((_, i) => (
          <div
            key={`bright-${i}`}
            className="absolute rounded-full"
            style={{
              width: '2px',
              height: '2px',
              left: `${Math.random() * 100}%`,
              top: `${Math.random() * 100}%`,
              backgroundColor: 'white',
              boxShadow: '0 0 4px 1px rgba(255,255,255,0.6), 0 0 8px 2px rgba(55,219,224,0.3)',
              animation: `pulse ${1.5 + Math.random() * 2}s ease-in-out infinite`,
              animationDelay: `${Math.random() * 2}s`,
            }}
          />
        ))}
        {/* Medium tiny stars */}
        {[...Array(60)].map((_, i) => (
          <div
            key={`medium-${i}`}
            className="absolute rounded-full"
            style={{
              width: '1.5px',
              height: '1.5px',
              left: `${Math.random() * 100}%`,
              top: `${Math.random() * 100}%`,
              backgroundColor: 'rgba(255,255,255,0.8)',
              boxShadow: '0 0 3px 0.5px rgba(255,255,255,0.5)',
              animation: `pulse ${2 + Math.random() * 2}s ease-in-out infinite`,
              animationDelay: `${Math.random() * 3}s`,
            }}
          />
        ))}
        {/* Faint tiny stars */}
        {[...Array(80)].map((_, i) => (
          <div
            key={`faint-${i}`}
            className="absolute rounded-full"
            style={{
              width: '1px',
              height: '1px',
              left: `${Math.random() * 100}%`,
              top: `${Math.random() * 100}%`,
              backgroundColor: 'rgba(255,255,255,0.5)',
              animation: `pulse ${2.5 + Math.random() * 2}s ease-in-out infinite`,
              animationDelay: `${Math.random() * 4}s`,
            }}
          />
        ))}
        
        {/* Radial fade overlay - stars fade to darkness at edges */}
        <div 
          className="absolute inset-0"
          style={{
            background: 'radial-gradient(ellipse at center, transparent 0%, transparent 30%, #0a0f1a 70%, #0a0f1a 100%)',
          }}
        />
      </div>

      {/* Header */}
      <header className="relative z-10 flex items-center justify-between px-6 py-4 md:px-12">
        <div className="flex items-center gap-3">
          <img 
            src="/branding/sdc-symbol.png" 
            alt="SDC" 
            className="h-8 w-auto"
          />
          <span className="text-white font-heading font-semibold text-lg">
            Social Dance Central
          </span>
        </div>
      </header>

      {/* Hero Section */}
      <main className="relative z-10 flex flex-col items-center justify-center min-h-[calc(100vh-80px)] px-6 text-center">
        {/* Logo Symbol */}
        <div className="mb-8">
          <img 
            src="/branding/sdc-symbol.png" 
            alt="SDC Symbol" 
            className="h-20 w-auto mx-auto"
          />
        </div>

        {/* Main Title with Gradient */}
        <h1 className="font-heading text-5xl md:text-7xl lg:text-8xl font-bold tracking-tight mb-6">
          <span className="text-white">SOCIAL </span>
          <span className="bg-gradient-to-r from-[#37DBE0] via-[#1B62F3] to-[#E992F0] bg-clip-text text-transparent">
            DANCE
          </span>
          <br />
          <span className="text-white">CENTRAL</span>
        </h1>

        {/* Taglines */}
        <p className="text-gray-400 text-lg md:text-xl mb-2 max-w-2xl">
          Digital tools for the social dance world.
        </p>
        <p className="text-gray-500 text-base md:text-lg mb-4 max-w-2xl">
          Built for Bachata, WCS, Salsa, Kizomba, Zouk, Tango and more.
        </p>
        <p className="text-gray-300 text-lg md:text-xl italic mb-10 max-w-2xl">
          You dream it. You need it. We create it.
        </p>

        {/* CTA Button */}
        <Button
          onClick={() => navigate("/sign-in")}
          size="lg"
          className="bg-[#1B62F3] hover:bg-[#1B62F3]/90 text-white px-8 py-6 text-lg font-semibold rounded-lg shadow-lg shadow-[#1B62F3]/30 transition-all duration-300 hover:shadow-xl hover:shadow-[#1B62F3]/40 hover:scale-105"
        >
          Log In into your Landing Creator
          <ArrowRight className="ml-2 h-5 w-5" />
        </Button>

        {/* Subtext */}
        <p className="text-gray-500 text-sm mt-6 max-w-md">
          Access your dashboard to manage your landing page.
        </p>

        {/* Waitlist link */}
        <p className="text-gray-600 text-sm mt-4">
          Not registered yet?{" "}
          <a 
            href="https://socialdancecentral.com/" 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-[#37DBE0] hover:text-[#37DBE0]/80 underline underline-offset-2 transition-colors"
          >
            Join the waitlist here
          </a>
        </p>
      </main>

      {/* Gradient overlay at bottom */}
      <div className="absolute bottom-0 left-0 right-0 h-32 bg-gradient-to-t from-[#0a0f1a] to-transparent pointer-events-none" />
    </div>
  );
};

export default Index;
