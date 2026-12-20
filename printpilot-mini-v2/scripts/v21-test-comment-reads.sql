CREATE TABLE IF NOT EXISTS job_comment_reads (
 email TEXT NOT NULL REFERENCES users(email) ON DELETE CASCADE,
 comment_id TEXT NOT NULL REFERENCES job_comments(id) ON DELETE CASCADE,
 PRIMARY KEY(email,comment_id)
);
