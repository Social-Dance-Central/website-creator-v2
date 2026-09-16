SELECT test_support.assert_true(
  (SELECT reader_waited FROM test_support.collab_activation_observed),
  'legacy writer must wait for the atomic collaboration activation lock'
);
SELECT test_support.assert_true(
  (SELECT version = observed.page_version
   FROM public.pages_v2 page
   CROSS JOIN test_support.collab_activation_observed observed
   WHERE page.id = '20000000-0000-4000-8000-000000000001'),
  'rejected legacy writer must not change the normalized page revision'
);
SELECT test_support.assert_true(
  (SELECT active AND authority_epoch = 3
   FROM public.page_ydoc
   WHERE page_id = '20000000-0000-4000-8000-000000000001'),
  'activation must establish the next collaboration authority epoch'
);
