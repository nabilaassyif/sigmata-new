-- Run read-only against the SIGMATA database after its migrations have been applied.
-- Age is since original creation, not time spent in the current status.
SELECT status,
       count(*) AS jobs,
       round(EXTRACT(EPOCH FROM (now() - min(created_at)))::numeric, 1) AS oldest_job_age_seconds,
       count(*) FILTER (WHERE status IN ('queued', 'retrying') AND next_run_at <= now()) AS ready_to_run
FROM complaint_inference_jobs
WHERE status IN ('queued', 'retrying', 'running', 'failed')
GROUP BY status
ORDER BY status;
