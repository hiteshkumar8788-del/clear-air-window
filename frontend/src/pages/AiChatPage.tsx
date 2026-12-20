import { AiChatWidget } from '../components/assistant/AiChatWidget';
import { LocationHeader } from '../components/layout/LocationHeader';

export function AiChatPage() {
  return (
    <div className="space-y-6 sm:space-y-8">
      <LocationHeader />
      <AiChatWidget variant="page" />
    </div>
  );
}
