-- The names of an event's courses, kept from its document by the database, so lists of events can
-- show them without loading every document.

alter table public.events
  add column course_names jsonb not null generated always as (jsonb_path_query_array(doc, '$.courses[*].name')) stored;

comment on column public.events.course_names is 'Names of the courses in doc, in order (generated).';
