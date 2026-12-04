SELECT
  c.id AS commit_id,
  COALESCE(lga.user_id, cec.user_id) AS author_user_id
FROM
  (
    (
      (
        git_commit c
        JOIN git_repository r ON ((r.id = c.git_repository_id))
      )
      LEFT JOIN linked_github_account lga ON (
        (
          (lga.github_login) :: text = (c.author_login) :: text
        )
      )
    )
    LEFT JOIN commit_email_claim cec ON (
      (
        (cec.group_id = r.group_id)
        AND ((cec.email) :: text = (c.author_email) :: text)
        AND ((cec.status) :: text = 'APPROVED' :: text)
      )
    )
  );