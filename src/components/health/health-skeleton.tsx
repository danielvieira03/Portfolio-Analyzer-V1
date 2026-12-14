import { PageHeader } from "@/components/shared/page-header";

const bar = "animate-pulse rounded-sm bg-muted motion-reduce:animate-none";

/** Shown while the browser's saved portfolio is being read: the same shape as the finished page. */
export function HealthSkeleton() {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading portfolio health">
      <PageHeader title="Portfolio Health" subtitle="How balanced, costly and income-dependent your portfolio is" />
      <div className="panel grid gap-6 p-4 md:grid-cols-[340px_1fr] md:items-center">
        <div className={`${bar} mx-auto h-40 w-full max-w-[340px]`} />
        <div className="space-y-2">
          <div className={`${bar} h-4 w-2/3`} />
          <div className={`${bar} h-3 w-full`} />
          <div className={`${bar} h-3 w-5/6`} />
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel space-y-3 p-3">
            <div className={`${bar} h-3 w-1/3`} />
            <div className={`${bar} h-6 w-1/2`} />
            <div className={`${bar} h-3 w-full`} />
            <div className={`${bar} h-6 w-24`} />
          </div>
        ))}
      </div>
    </div>
  );
}
