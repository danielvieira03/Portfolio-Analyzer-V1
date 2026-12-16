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
      <div className="panel space-y-2 p-4">
        <div className={`${bar} h-3 w-1/5`} />
        <div className={`${bar} h-5 w-full`} />
        <div className={`${bar} h-5 w-full`} />
      </div>
      <div className="space-y-3">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="panel flex items-start justify-between gap-6 p-4">
            <div className="flex-1 space-y-3">
              <div className={`${bar} h-3 w-1/4`} />
              <div className={`${bar} h-6 w-1/3`} />
              <div className={`${bar} h-3 w-2/3`} />
            </div>
            <div className={`${bar} h-8 w-36`} />
          </div>
        ))}
      </div>
    </div>
  );
}
