SELECT
  git_repository_id,
  max(finished_at) AS last_synced_at
FROM
  sync_run
WHERE
  ((STATUS) :: text = 'SUCCEEDED' :: text)
GROUP BY
  git_repository_id;