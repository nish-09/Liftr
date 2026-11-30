import { cn } from "@/lib/utils";

function SkeletonBlock({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "rounded-xl bg-[#142746]/10 animate-pulse",
        className
      )}
    />
  );
}

function SkeletonCard({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-2xl bg-white border-[1.5px] border-[#142746]/25 shadow-neo-sm p-4 sm:p-5",
        className
      )}
    >
      {children}
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Overview">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <SkeletonBlock className="h-8 w-64" />
        <div className="flex flex-wrap gap-2">
          <SkeletonBlock className="h-11 w-56" />
          <SkeletonBlock className="h-11 w-36" />
          <SkeletonBlock className="h-11 w-32" />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} className="space-y-3">
            <div className="flex justify-between">
              <SkeletonBlock className="h-4 w-24" />
              <SkeletonBlock className="h-4 w-4" />
            </div>
            <SkeletonBlock className="h-8 w-20" />
            <SkeletonBlock className="h-2.5 w-full" />
          </SkeletonCard>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <SkeletonCard className="lg:col-span-7 space-y-4">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-[220px] w-full" />
        </SkeletonCard>
        <SkeletonCard className="lg:col-span-5 space-y-4">
          <SkeletonBlock className="h-5 w-32" />
          <SkeletonBlock className="h-[220px] w-full" />
        </SkeletonCard>
        <SkeletonCard className="lg:col-span-7 space-y-3">
          <SkeletonBlock className="h-5 w-36" />
          {[0, 1, 2].map((i) => (
            <SkeletonBlock key={i} className="h-16 w-full" />
          ))}
        </SkeletonCard>
        <div className="lg:col-span-5 space-y-4">
          <SkeletonCard className="space-y-3 bg-[#F2FA91]/40">
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-7 w-44" />
            <SkeletonBlock className="h-2.5 w-full" />
          </SkeletonCard>
          <SkeletonCard className="flex items-center justify-between">
            <div className="space-y-2">
              <SkeletonBlock className="h-4 w-16" />
              <SkeletonBlock className="h-7 w-24" />
            </div>
            <SkeletonBlock className="h-10 w-24" />
          </SkeletonCard>
        </div>
      </div>
    </div>
  );
}

export function WorkoutsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Workouts">
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-8 w-44" />
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {[0, 1].map((i) => (
          <SkeletonCard key={i} className="space-y-6 p-6">
            <div className="space-y-3">
              <SkeletonBlock className="h-11 w-11" />
              <SkeletonBlock className="h-6 w-40" />
              <SkeletonBlock className="h-4 w-64" />
            </div>
            <SkeletonBlock className="h-12 w-full" />
          </SkeletonCard>
        ))}
      </div>
    </div>
  );
}

export function PlansSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Workout Plans">
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-8 w-48" />
        <SkeletonBlock className="h-11 w-32" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 space-y-3">
          {[0, 1, 2].map((i) => (
            <SkeletonCard key={i} className="space-y-3">
              <SkeletonBlock className="h-4 w-20" />
              <SkeletonBlock className="h-5 w-44" />
              <SkeletonBlock className="h-4 w-32" />
            </SkeletonCard>
          ))}
        </div>
        <SkeletonCard className="lg:col-span-8 space-y-5">
          <div className="flex flex-wrap gap-3 justify-between">
            <SkeletonBlock className="h-10 w-64" />
            <SkeletonBlock className="h-10 w-36" />
          </div>
          <div className="flex gap-2">
            {[0, 1, 2].map((i) => (
              <SkeletonBlock key={i} className="h-9 w-28" />
            ))}
          </div>
          {[0, 1, 2].map((i) => (
            <SkeletonBlock key={i} className="h-28 w-full" />
          ))}
        </SkeletonCard>
      </div>
    </div>
  );
}

export function ExercisesSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Exercises">
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-8 w-40" />
        <SkeletonBlock className="h-11 w-36" />
      </div>
      <SkeletonCard className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <SkeletonBlock className="h-11 flex-1" />
          <SkeletonBlock className="h-11 w-36" />
          <SkeletonBlock className="h-11 w-24" />
        </div>
        <div className="flex gap-2 overflow-hidden">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <SkeletonBlock key={i} className="h-8 w-20 shrink-0" />
          ))}
        </div>
      </SkeletonCard>
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <SkeletonCard key={i} className="space-y-3">
            <SkeletonBlock className="h-3.5 w-28" />
            <SkeletonBlock className="h-5 w-44" />
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-8 w-full mt-2" />
          </SkeletonCard>
        ))}
      </div>
    </div>
  );
}

export function ProgressSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Strength Analytics">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <SkeletonBlock className="h-8 w-52" />
        <SkeletonBlock className="h-11 w-72" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <SkeletonCard key={i} className="space-y-2">
            <SkeletonBlock className="h-4 w-24" />
            <SkeletonBlock className="h-8 w-28" />
          </SkeletonCard>
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <SkeletonCard className="space-y-3">
          <SkeletonBlock className="h-5 w-40" />
          <SkeletonBlock className="h-60 w-full" />
        </SkeletonCard>
        <SkeletonCard className="space-y-3">
          <SkeletonBlock className="h-5 w-44" />
          <SkeletonBlock className="h-60 w-full" />
        </SkeletonCard>
      </div>
      <SkeletonCard className="space-y-3">
        <SkeletonBlock className="h-5 w-48" />
        <SkeletonBlock className="h-64 w-full" />
      </SkeletonCard>
    </div>
  );
}

export function HistorySkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Workout History">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SkeletonBlock className="h-8 w-44" />
        <div className="flex gap-2">
          <SkeletonBlock className="h-11 w-32" />
          <SkeletonBlock className="h-11 w-32" />
        </div>
      </div>
      <SkeletonCard className="flex flex-col sm:flex-row gap-3">
        <SkeletonBlock className="h-11 flex-1" />
        <SkeletonBlock className="h-11 w-44" />
      </SkeletonCard>
      <SkeletonCard className="space-y-3">
        <SkeletonBlock className="h-10 w-full" />
        {[0, 1, 2, 3, 4].map((i) => (
          <SkeletonBlock key={i} className="h-12 w-full" />
        ))}
      </SkeletonCard>
    </div>
  );
}

export function BodyMetricsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Body Metrics">
      <div className="flex items-center justify-between">
        <SkeletonBlock className="h-8 w-48" />
        <SkeletonBlock className="h-11 w-36" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => (
          <SkeletonCard key={i} className="space-y-2">
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-8 w-24" />
          </SkeletonCard>
        ))}
      </div>
      <SkeletonCard className="space-y-3">
        <SkeletonBlock className="h-5 w-40" />
        <SkeletonBlock className="h-60 w-full" />
      </SkeletonCard>
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading Settings">
      <SkeletonBlock className="h-8 w-36" />
      {[0, 1, 2].map((i) => (
        <SkeletonCard key={i} className="space-y-4">
          <SkeletonBlock className="h-5 w-44" />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SkeletonBlock className="h-11 w-full" />
            <SkeletonBlock className="h-11 w-full" />
          </div>
        </SkeletonCard>
      ))}
    </div>
  );
}
