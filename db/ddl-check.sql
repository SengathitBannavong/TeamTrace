-- Smoke test of the business constraints in ddl.sql. Run after ddl.sql; expected errors are caught, anything else RAISEs.
DO $$
DECLARE u1 UUID; u2 UUID; p UUID; g UUID; m1 UUID; m2 UUID; t UUID; c UUID;
BEGIN
  INSERT INTO app_user(name,email,password_hash) VALUES ('A','a@x','h') RETURNING id INTO u1;
  INSERT INTO app_user(name,email,password_hash) VALUES ('B','b@x','h') RETURNING id INTO u2;
  INSERT INTO project(name,term,course_code,class_code,start_date,end_date,join_code) VALUES ('P','20261','IT4490','157240','2026-09-01','2026-12-31','ABCD1234') RETURNING id INTO p;
  INSERT INTO student_group(project_id,name) VALUES (p,'G1') RETURNING id INTO g;
  INSERT INTO group_member(group_id,user_id,is_leader) VALUES (g,u1,TRUE) RETURNING id INTO m1;
  INSERT INTO group_member(group_id,user_id) VALUES (g,u2) RETURNING id INTO m2;

  BEGIN INSERT INTO project(name,term,course_code,class_code,start_date,end_date,join_code) VALUES ('Q','20264','IT4490','1','2026-09-01','2026-12-31','ABCD1235');
        RAISE EXCEPTION 'FAIL: term 20264'; EXCEPTION WHEN check_violation THEN END;
  BEGIN INSERT INTO group_member(group_id,user_id,is_leader) VALUES (g,u2,TRUE);
        RAISE EXCEPTION 'FAIL: 2 leader'; EXCEPTION WHEN unique_violation THEN END;
  BEGIN INSERT INTO task(group_id,title,deadline,complexity_points) VALUES (g,'t',now(),4);
        RAISE EXCEPTION 'FAIL: points 4'; EXCEPTION WHEN check_violation THEN END;
  BEGIN INSERT INTO task(group_id,title,deadline,complexity_points,status) VALUES (g,'t',now(),3,'DONE');
        RAISE EXCEPTION 'FAIL: DONE without done_at'; EXCEPTION WHEN check_violation THEN END;
  INSERT INTO task(group_id,title,deadline,complexity_points) VALUES (g,'Commented task',now(),3)
    RETURNING id INTO t;
  INSERT INTO task_comment(task_id,author_id,content) VALUES (t,u1,'Review these links')
    RETURNING id INTO c;
  INSERT INTO task_comment_link(task_comment_id,position,url)
    VALUES (c,0,'https://example.com/one'),(c,1,'https://example.com/two');
  IF (SELECT count(*) FROM task_comment_link WHERE task_comment_id = c) <> 2 THEN
    RAISE EXCEPTION 'FAIL: multiple Task comment links';
  END IF;
  INSERT INTO contribution_flag(group_member_id,source,explanation) VALUES (m2,'RULE','I1 = 0.2');
  BEGIN INSERT INTO contribution_flag(group_member_id,source,explanation) VALUES (m2,'MODEL','x');
        RAISE EXCEPTION 'FAIL: 2 undecided flags'; EXCEPTION WHEN unique_violation THEN END;
  INSERT INTO analysis_run(project_id,trigger) VALUES (p,'SCHEDULED');
  BEGIN INSERT INTO analysis_run(project_id,trigger) VALUES (p,'SCHEDULED');
        RAISE EXCEPTION 'FAIL: 2 running analyses'; EXCEPTION WHEN unique_violation THEN END;
  BEGIN INSERT INTO peer_rating(submission_id,ratee_member_id,score,comment) VALUES (gen_random_uuid(),m1,6,'ok');
        RAISE EXCEPTION 'FAIL: score 6'; EXCEPTION WHEN check_violation OR foreign_key_violation OR not_null_violation THEN END;
  DELETE FROM project WHERE id = p;           -- FR41: CASCADE removes Groups, members, Tasks, flags…
  RAISE NOTICE 'ddl-check: OK';
END $$;
