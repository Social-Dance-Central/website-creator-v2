SELECT test_support.assert_true(
  (SELECT count(*) = 1 AND bool_and(observed) FROM test_support.collision_observed),
  'a real concurrent unique-key conflict must have been observed'
);
SELECT test_support.assert_true(
  (SELECT label = 'Concurrent B original' AND page_id = '20000000-0000-4000-8000-000000000002'
   FROM sections WHERE id = '30000000-0000-4000-8000-000000000003'),
  'concurrent foreign insert must remain unchanged'
);
SELECT test_support.assert_true(
  (SELECT meta_title = 'Admin saved' FROM page_settings WHERE page_id = '20000000-0000-4000-8000-000000000001'),
  'failed concurrent save must roll back its preceding settings update'
);
