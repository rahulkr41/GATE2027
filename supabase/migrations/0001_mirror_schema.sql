-- GATE 2027 EE v5.0 — Supabase Postgres Mirror Schema (ap-south-1)
-- All tables are locked behind RLS with anon/authenticated revoked (accessed only via gate-mirror Edge Function).

CREATE TABLE IF NOT EXISTS public."ai_conversations" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "title" text NOT NULL,
  "mode" text NOT NULL DEFAULT 'beginner'::text,
  "length_mode" text NOT NULL DEFAULT 'short'::text,
  "pyq_id" text,
  "message_count" integer NOT NULL DEFAULT 0,
  "created_at" text,
  "updated_at" text
);
ALTER TABLE public."ai_conversations" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ai_conversations" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."ai_messages" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "conversation_id" text NOT NULL,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "citations_json" text NOT NULL DEFAULT '[]'::text,
  "mode" text NOT NULL DEFAULT 'beginner'::text,
  "length_mode" text NOT NULL DEFAULT 'short'::text,
  "provider" text,
  "created_at" text
);
ALTER TABLE public."ai_messages" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ai_messages" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."ai_usage_logs" (
  "id" text PRIMARY KEY,
  "user_id" text,
  "feature" text NOT NULL,
  "provider" text NOT NULL,
  "key_slot" text NOT NULL,
  "model" text NOT NULL,
  "status" text NOT NULL,
  "latency_ms" integer NOT NULL DEFAULT 0,
  "error_summary" text,
  "prompt_tokens" integer,
  "completion_tokens" integer,
  "total_tokens" integer,
  "created_at" text
);
ALTER TABLE public."ai_usage_logs" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."ai_usage_logs" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."chapters" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "subject_id" text NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "sort_order" integer NOT NULL DEFAULT 0,
  "priority" text NOT NULL DEFAULT 'medium'::text,
  "status" text NOT NULL DEFAULT 'not_started'::text,
  "created_at" text
);
ALTER TABLE public."chapters" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."chapters" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."concept_dependencies" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "pyq_id" text,
  "from_micro_id" text,
  "to_micro_id" text,
  "to_pyq_id" text,
  "relationship_label" text NOT NULL DEFAULT 'builds_to'::text,
  "explanation" text,
  "created_at" text
);
ALTER TABLE public."concept_dependencies" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."concept_dependencies" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."extraction_jobs" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "document_id" text,
  "exam_year" integer,
  "pdf_filename" text NOT NULL,
  "total_pages" integer NOT NULL DEFAULT 0,
  "pages_processed" integer NOT NULL DEFAULT 0,
  "questions_detected" integer NOT NULL DEFAULT 0,
  "questions_extracted" integer NOT NULL DEFAULT 0,
  "questions_classified" integer NOT NULL DEFAULT 0,
  "questions_with_keys" integer NOT NULL DEFAULT 0,
  "micro_questions_generated" integer NOT NULL DEFAULT 0,
  "failed_ocr_count" integer NOT NULL DEFAULT 0,
  "needs_review_count" integer NOT NULL DEFAULT 0,
  "duplicates_detected" integer NOT NULL DEFAULT 0,
  "ocr_used" integer NOT NULL DEFAULT 0,
  "has_official_key" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'pending'::text,
  "error_log_json" text NOT NULL DEFAULT '[]'::text,
  "started_at" text,
  "completed_at" text,
  "updated_at" text,
  "created_at" text
);
ALTER TABLE public."extraction_jobs" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."extraction_jobs" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."micro_path_sessions" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "pyq_id" text NOT NULL,
  "run_number" integer NOT NULL DEFAULT 1,
  "status" text NOT NULL DEFAULT 'active'::text,
  "total_questions" integer NOT NULL DEFAULT 0,
  "attempted" integer NOT NULL DEFAULT 0,
  "correct" integer NOT NULL DEFAULT 0,
  "incorrect" integer NOT NULL DEFAULT 0,
  "skipped" integer NOT NULL DEFAULT 0,
  "total_time_seconds" integer NOT NULL DEFAULT 0,
  "avg_time_seconds" double precision NOT NULL DEFAULT 0,
  "accuracy" double precision NOT NULL DEFAULT 0,
  "efficiency_score" double precision NOT NULL DEFAULT 0,
  "started_at" text,
  "completed_at" text,
  "active_elapsed_seconds" integer NOT NULL DEFAULT 0,
  "draft_answers_json" text NOT NULL DEFAULT '{}'::text,
  "submitted_at" text
);
ALTER TABLE public."micro_path_sessions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."micro_path_sessions" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."micro_questions" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "pyq_id" text NOT NULL,
  "subject_id" text,
  "chapter_id" text,
  "topic_id" text,
  "subtopic_id" text,
  "sequence_number" integer NOT NULL,
  "level_number" integer NOT NULL,
  "level_label" text NOT NULL,
  "question_statement" text NOT NULL,
  "question_type" text NOT NULL DEFAULT 'MCQ'::text,
  "options_json" text NOT NULL DEFAULT '[]'::text,
  "difficulty" text NOT NULL DEFAULT 'easy'::text,
  "prerequisite_concepts_json" text NOT NULL DEFAULT '[]'::text,
  "prerequisite_concept" text,
  "detailed_explanation" text NOT NULL,
  "relevant_formula" text,
  "formula_derivation" text,
  "step_by_step_solution" text NOT NULL,
  "one_shot_explanation" text NOT NULL,
  "connection_previous" text,
  "connection_next" text,
  "what_i_learned" text,
  "why_important" text,
  "common_mistakes" text,
  "hint_text" text,
  "final_answer" text NOT NULL,
  "time_target_seconds" integer NOT NULL DEFAULT 60,
  "is_adaptive_remedial" integer NOT NULL DEFAULT 0,
  "parent_micro_id" text,
  "is_validated" integer NOT NULL DEFAULT 1,
  "concept_tag" text,
  "created_at" text
);
ALTER TABLE public."micro_questions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."micro_questions" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."pyq_questions" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "document_id" text,
  "extracted_question_id" text,
  "subject_id" text,
  "chapter_id" text,
  "topic_id" text,
  "subtopic_id" text,
  "exam_year" integer NOT NULL,
  "question_number" text NOT NULL,
  "question_code" text,
  "section_name" text DEFAULT 'EE'::text,
  "question_text" text NOT NULL,
  "equations_json" text NOT NULL DEFAULT '[]'::text,
  "options_json" text NOT NULL DEFAULT '[]'::text,
  "question_type" text NOT NULL DEFAULT 'MCQ'::text,
  "marks" double precision NOT NULL DEFAULT 1,
  "negative_marks" double precision NOT NULL DEFAULT 0.33,
  "difficulty" text NOT NULL DEFAULT 'moderate'::text,
  "official_answer" text,
  "answer_verification_status" text NOT NULL DEFAULT 'missing'::text,
  "ai_suggested_answer" text,
  "detailed_solution" text,
  "key_concepts_json" text NOT NULL DEFAULT '[]'::text,
  "concept" text,
  "formula_text" text,
  "source_page" integer,
  "source_pdf_filename" text,
  "has_diagram" integer NOT NULL DEFAULT 0,
  "diagram_description" text,
  "target_time_seconds" integer NOT NULL DEFAULT 165,
  "micro_path_status" text NOT NULL DEFAULT 'not_generated'::text,
  "micro_question_count" integer NOT NULL DEFAULT 0,
  "review_status" text NOT NULL DEFAULT 'verified'::text,
  "review_notes" text,
  "is_duplicate_flag" integer NOT NULL DEFAULT 0,
  "duplicate_of_id" text,
  "is_buffer_question" integer NOT NULL DEFAULT 0,
  "sort_order" integer NOT NULL DEFAULT 0,
  "ocr_confidence" double precision NOT NULL DEFAULT 0.95,
  "created_at" text,
  "updated_at" text
);
ALTER TABLE public."pyq_questions" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."pyq_questions" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."question_attempts" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "pyq_id" text,
  "micro_question_id" text,
  "session_id" text,
  "subject_id" text,
  "chapter_id" text,
  "topic_id" text,
  "question_kind" text NOT NULL,
  "selected_answer" text,
  "correct_answer" text,
  "status" text NOT NULL,
  "time_taken_seconds" integer NOT NULL DEFAULT 0,
  "target_time_seconds" integer NOT NULL DEFAULT 90,
  "attempt_number" integer NOT NULL DEFAULT 1,
  "hints_used" integer NOT NULL DEFAULT 0,
  "solution_viewed" integer NOT NULL DEFAULT 0,
  "marked_for_review" integer NOT NULL DEFAULT 0,
  "difficulty" text NOT NULL DEFAULT 'moderate'::text,
  "attempted_at" text
);
ALTER TABLE public."question_attempts" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."question_attempts" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."subjects" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "section_number" integer NOT NULL DEFAULT 0,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "official_text" text,
  "is_general_aptitude" integer NOT NULL DEFAULT 0,
  "color_token" text NOT NULL DEFAULT '#2563eb'::text,
  "sort_order" integer NOT NULL DEFAULT 0,
  "status" text NOT NULL DEFAULT 'not_started'::text,
  "created_at" text
);
ALTER TABLE public."subjects" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."subjects" FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public."topics" (
  "id" text PRIMARY KEY,
  "user_id" text NOT NULL,
  "subject_id" text NOT NULL,
  "chapter_id" text NOT NULL,
  "name" text NOT NULL,
  "slug" text NOT NULL,
  "subtopics_json" text NOT NULL DEFAULT '[]'::text,
  "concepts_json" text NOT NULL DEFAULT '[]'::text,
  "priority" text NOT NULL DEFAULT 'medium'::text,
  "status" text NOT NULL DEFAULT 'not_started'::text,
  "sort_order" integer NOT NULL DEFAULT 0,
  "created_at" text
);
ALTER TABLE public."topics" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."topics" FROM anon, authenticated;

CREATE INDEX IF NOT EXISTS idx_pg_aiconv_user_upd ON public.ai_conversations USING btree (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_aimsg_conv_dt ON public.ai_messages USING btree (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_pg_aimsg_user ON public.ai_messages USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_pg_ai_created ON public.ai_usage_logs USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_ai_dt_st ON public.ai_usage_logs USING btree (created_at DESC, status);
CREATE INDEX IF NOT EXISTS idx_pg_ai_prov_model ON public.ai_usage_logs USING btree (provider, model);
CREATE INDEX IF NOT EXISTS idx_pg_deps_pyq ON public.concept_dependencies USING btree (user_id, pyq_id);
CREATE INDEX IF NOT EXISTS idx_pg_mps_user_pyq ON public.micro_path_sessions USING btree (user_id, pyq_id, run_number);
CREATE INDEX IF NOT EXISTS idx_pg_micro_pyq ON public.micro_questions USING btree (user_id, is_adaptive_remedial, pyq_id, sequence_number);
CREATE INDEX IF NOT EXISTS idx_pg_micro_topic_lvl ON public.micro_questions USING btree (user_id, topic_id, level_number);
CREATE INDEX IF NOT EXISTS idx_pg_pyq_ans_st ON public.pyq_questions USING btree (user_id, answer_verification_status);
CREATE INDEX IF NOT EXISTS idx_pg_pyq_subj ON public.pyq_questions USING btree (user_id, subject_id);
CREATE INDEX IF NOT EXISTS idx_pg_pyq_topic ON public.pyq_questions USING btree (user_id, topic_id);
CREATE INDEX IF NOT EXISTS idx_pg_pyq_user_yr_sort ON public.pyq_questions USING btree (user_id, exam_year DESC, sort_order);
CREATE INDEX IF NOT EXISTS idx_pg_pyq_yr_type_diff ON public.pyq_questions USING btree (user_id, exam_year, question_type, difficulty);
CREATE INDEX IF NOT EXISTS idx_pg_attempts_pyq ON public.question_attempts USING btree (user_id, pyq_id, micro_question_id);
CREATE INDEX IF NOT EXISTS idx_pg_attempts_sess ON public.question_attempts USING btree (user_id, session_id, micro_question_id);
CREATE INDEX IF NOT EXISTS idx_pg_attempts_subj_st ON public.question_attempts USING btree (user_id, subject_id, status);
CREATE INDEX IF NOT EXISTS idx_pg_attempts_user ON public.question_attempts USING btree (user_id, attempted_at DESC);
CREATE INDEX IF NOT EXISTS idx_pg_topics_ch ON public.topics USING btree (user_id, chapter_id, sort_order);
