import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const AIAssistantButton = () => {
  const handleClick = () => {
    window.open('https://aihelper.socialdancecentral.com/', '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="fixed bottom-6 right-6 z-50">
      <Button
        onClick={handleClick}
        size="lg"
        className="shadow-lg hover:shadow-xl transition-all duration-200 bg-[#1B62F3] hover:bg-[#1B62F3]/90 text-white gap-2 group"
      >
        <Sparkles className="h-5 w-5 transition-transform duration-300 group-hover:rotate-12" />
        AI Assistant
      </Button>
    </div>
  );
};
