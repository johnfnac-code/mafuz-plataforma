import { Skeleton } from "@/components/ui/skeleton";

const PropertyCardSkeleton = () => (
  <div className="rounded-2xl overflow-hidden border border-border/40 bg-card/30 backdrop-blur-sm">
    <Skeleton className="aspect-[4/3] w-full" />
    <div className="p-5 space-y-3">
      <Skeleton className="h-4 w-3/4" />
      <Skeleton className="h-3 w-1/2" />
      <div className="flex gap-2 pt-2">
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-12" />
        <Skeleton className="h-3 w-12" />
      </div>
      <Skeleton className="h-5 w-2/3 mt-3" />
    </div>
  </div>
);

export default PropertyCardSkeleton;
