import { ApiStatus } from '@/components/ApiStatus';
const stages = ['Accounts and secure sessions', 'Semesters, courses, and assignments', 'Availability and study recommendations', 'Schedule upload with preview'];
export default function Home() {
  return <main className="mx-auto max-w-4xl px-6 py-16">
    <p className="mb-3 text-sm uppercase tracking-widest text-blue-300">CSCI 4250 · Development starter</p>
    <h1 className="text-4xl font-bold">Scholar Arena</h1>
    <p className="my-6 max-w-2xl text-lg text-slate-300">Your team workspace is ready to build. This starter connects the frontend, API, and database. Student features are planned and are not implemented yet.</p>
    <ApiStatus />
    <h2 className="mb-4 mt-10 text-2xl font-semibold">Build milestones</h2>
    <ol className="grid gap-3 sm:grid-cols-2">{stages.map((stage, i) => <li key={stage} className="rounded-xl bg-slate-800 p-5"><span className="text-blue-300">0{i + 1} / Planned</span><p className="mt-2 font-semibold">{stage}</p></li>)}</ol>
    <p className="mt-8 text-sm text-slate-400">Start with docs/setup.md and docs/backlog.md in the repository.</p>
  </main>;
}
