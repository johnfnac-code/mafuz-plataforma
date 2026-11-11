import { Inbox } from "lucide-react";

export function EmptyState({ title = "Sem dados", description }: { title?: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <Inbox className="w-8 h-8 text-muted-foreground/60 mb-2" aria-hidden />
      <p className="font-display text-base text-foreground">{title}</p>
      {description && <p className="text-xs text-muted-foreground mt-1 max-w-sm">{description}</p>}
    </div>
  );
}

export default EmptyState;
