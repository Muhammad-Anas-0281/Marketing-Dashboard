export default function Loading() {
  const box = "animate-pulse rounded-2xl bg-slate-200/70 dark:bg-white/5";
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className={`${box} h-8 w-56`} />
      <div className={`${box} h-10 w-full max-w-3xl`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, i) => <div key={i} className={`${box} h-28`} />)}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <div className={`${box} h-80 xl:col-span-2`} />
        <div className={`${box} h-80`} />
      </div>
    </div>
  );
}
