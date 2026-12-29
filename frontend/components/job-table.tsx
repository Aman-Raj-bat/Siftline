"use client";

import { Card } from "@astryxdesign/core/Card";
import { Table } from "@astryxdesign/core/Table";

import { formatNumber, relativeTime } from "@/lib/format";
import type { Job } from "@/types/api";

const STATUS = {
  queued: { label: "Waiting", className: "text-muted-foreground" },
  running: { label: "Collecting", className: "text-foreground" },
  succeeded: { label: "Done", className: "text-muted-foreground" },
  failed: { label: "Failed", className: "text-destructive" },
};

export function JobStatus({ status }: { status: Job["status"] }) {
  const { label, className } = STATUS[status];
  return <span className={className}>{label}</span>;
}

const When = ({ job }: { job: Job }) => <>{relativeTime(job.finished_at ?? job.started_at ?? job.created_at)}{job.trigger === "manual" && ", by you"}</>;

export function JobTable({ jobs, showSource = true }: { jobs: Job[]; showSource?: boolean }) {
  return (
    <>
      {/* Six columns do not fit beside the sidebar on a small screen, so each run becomes two lines there. */}
      <ul className="divide-y rounded-xl bg-card px-4 text-sm lg:hidden">
        {jobs.map((job) => (
          <li key={job.id} className="py-3">
            <p className="flex justify-between gap-4">
              {showSource && <span className="min-w-0 truncate">{job.source_name}</span>}
              <JobStatus status={job.status} />
            </p>
            {job.error && <p className="mt-1 text-muted-foreground">{job.error}</p>}
            <p className="mt-0.5 flex flex-wrap justify-between gap-x-4 text-muted-foreground">
              <span>{formatNumber(job.fetched)} checked, {formatNumber(job.created)} new, {formatNumber(job.duplicates + job.updated)} known</span>
              <span><When job={job} /></span>
            </p>
          </li>
        ))}
      </ul>
      <Card padding={0} className="max-lg:hidden">
        <Table<Job & Record<string, unknown>>
          data={jobs as (Job & Record<string, unknown>)[]} idKey="id" density="compact"
          columns={[
            ...(showSource ? [{ key: "source_name", header: "Source", renderCell: (job: Job) => job.source_name }] : []),
            { key: "status", header: "Status", renderCell: (job: Job) => <><JobStatus status={job.status} />{job.error && <p className="mt-1 text-sm text-muted-foreground">{job.error}</p>}</> },
            { key: "fetched", header: "Checked", align: "end" as const, renderCell: (job: Job) => <span className="figures">{formatNumber(job.fetched)}</span> },
            { key: "created", header: "New", align: "end" as const, renderCell: (job: Job) => <span className="figures">{formatNumber(job.created)}</span> },
            { key: "known", header: "Known", align: "end" as const, renderCell: (job: Job) => <span className="figures text-muted-foreground">{formatNumber(job.duplicates + job.updated)}</span> },
            { key: "when", header: "When", renderCell: (job: Job) => <span className="text-muted-foreground"><When job={job} /></span> },
          ]}
        />
      </Card>
    </>
  );
}
