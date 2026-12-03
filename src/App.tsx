import { TrainFront } from 'lucide-react';

export default function App() {
  return (
    <main className="mx-auto max-w-4xl p-6">
      <h1 className="flex items-center gap-2 text-2xl font-bold">
        <TrainFront aria-hidden="true" className="h-6 w-6" />
        TrainJapan Planner <span lang="ja">時刻表</span>
      </h1>
      <p className="mt-2 text-sm">
        Curated representative offline reference timetable. Not an official timetable or fare source.
      </p>
    </main>
  );
}
