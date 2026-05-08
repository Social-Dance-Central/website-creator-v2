interface SDCLoaderProps {
  size?: 'sm' | 'lg';
  showText?: boolean;
  text?: string;
}

export function SDCLoader({ 
  size = 'lg', 
  showText = false, 
  text = 'Loading...' 
}: SDCLoaderProps) {
  const sizeClasses = size === 'lg' ? 'h-16 w-16' : 'h-8 w-8';
  
  return (
    <div className="flex flex-col items-center justify-center gap-3">
      <img 
        src="/branding/sdc-symbol.png" 
        alt="Loading" 
        className={`${sizeClasses} animate-sdc-pulse`}
      />
      {showText && (
        <p className="text-sm text-muted-foreground animate-pulse">{text}</p>
      )}
    </div>
  );
}
