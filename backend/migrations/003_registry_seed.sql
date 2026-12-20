-- Only create children for parents inserted by this migration.
INSERT INTO website_registry_state(revision) VALUES (1) ON CONFLICT DO NOTHING;
WITH seed(key,name,enabled,ord,pattern,param,prefixes,scopes) AS (VALUES
  ('linkedin', 'LinkedIn', true, 1, '^https?://([a-z0-9-]+\.)?linkedin\.com/jobs/view/', NULL, 'linkedin.com/jobs', 'linkedin.com/jobs'),
  ('indeed', 'Indeed', true, 2, '^https?://([a-z0-9-]+\.)?indeed\.com/(viewjob|rc/clk)', 'jk', 'indeed.com', 'indeed.com'),
  ('glassdoor', 'Glassdoor', true, 3, '/job-listing/', 'jl', 'glassdoor.com', 'glassdoor.com, glassdoor.co.in'),
  ('greenhouse', 'Greenhouse', true, 4, '^https?://(boards|job-boards)\.greenhouse\.io/[^/]+/jobs/\d+', NULL, 'boards.greenhouse.io, job-boards.greenhouse.io', 'boards.greenhouse.io, job-boards.greenhouse.io'),
  ('lever', 'Lever', true, 5, '^https?://jobs\.lever\.co/[^/]+/[0-9a-f-]{36}', NULL, 'jobs.lever.co', 'jobs.lever.co'),
  ('ashby', 'Ashby', true, 6, '^https?://jobs\.ashbyhq\.com/[^/]+/[0-9a-f-]{36}', NULL, 'jobs.ashbyhq.com', 'jobs.ashbyhq.com'),
  ('workday', 'Workday', true, 7, '/job/', NULL, 'myworkdayjobs.com', 'myworkdayjobs.com'),
  ('bamboohr', 'BambooHR', true, 8, '/careers/\d+', NULL, 'bamboohr.com/careers', 'bamboohr.com/careers'),
  ('teamtailor', 'Teamtailor', true, 9, '/jobs/\d+', NULL, 'teamtailor.com/jobs', 'teamtailor.com/jobs'),
  ('smartrecruiters', 'SmartRecruiters', true, 10, '^https?://(jobs|careers)\.smartrecruiters\.com/[^/]+/\d+', NULL, 'smartrecruiters.com', 'smartrecruiters.com'),
  ('icims', 'iCIMS', true, 11, '/jobs/\d+', NULL, 'icims.com', 'icims.com'),
  ('naukri', 'Naukri', false, 12, '/job-listings-', NULL, 'naukri.com', 'naukri.com'),
  ('internshala', 'Internshala', false, 13, '/(job|internship)/detail/', NULL, 'internshala.com', 'internshala.com'),
  ('wellfound', 'Wellfound', false, 14, '/jobs/\d+', NULL, 'wellfound.com', 'wellfound.com'),
  ('foundit', 'Foundit', false, 15, '/job/', NULL, 'foundit.in', 'foundit.in')
), added AS (
  INSERT INTO website_sources(key,name,enabled,sort_order,job_url_patterns,preserved_query_params)
  SELECT key,name,enabled,ord,ARRAY[pattern],array_remove(ARRAY[param],NULL) FROM seed
  ON CONFLICT (key) DO NOTHING RETURNING id,key
), domains AS (
  INSERT INTO website_search_domains(website_id,search_prefix,enabled,sort_order)
  SELECT id,prefix,true,position FROM added JOIN seed USING(key)
  CROSS JOIN LATERAL unnest(string_to_array(prefixes,', ')) WITH ORDINALITY AS d(prefix,position)
)
INSERT INTO website_url_scopes(website_id,hostname,path_prefix,allow_subdomains)
SELECT id,split_part(scope,'/',1),coalesce(nullif(substr(scope,length(split_part(scope,'/',1))+1),''),'/'),true
FROM added JOIN seed USING(key) CROSS JOIN LATERAL unnest(string_to_array(scopes,', ')) AS s(scope);
