-- GATE 2027 EE v5.0 — Live Cloudflare D1 Schema Snapshot (92 objects: tables + indexes)
-- Note: Apply to DB, DB_BANK, and DB_LOGS as needed.

CREATE TABLE ai_conversations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'beginner',
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    , length_mode TEXT NOT NULL DEFAULT 'short', message_count INTEGER NOT NULL DEFAULT 0, updated_at TEXT);

CREATE TABLE ai_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      conversation_id TEXT NOT NULL REFERENCES ai_conversations(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      citations_json TEXT NOT NULL DEFAULT '[]',
      mode TEXT NOT NULL DEFAULT 'beginner',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    , length_mode TEXT NOT NULL DEFAULT 'short', provider TEXT);

CREATE TABLE ai_model_budgets (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        allocated_quota_tokens INTEGER,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, provider, model)
      );

CREATE TABLE ai_provider_configs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        base_url TEXT,
        api_key_enc TEXT NOT NULL,
        key_masked TEXT NOT NULL,
        allocated_quota_tokens INTEGER,
        is_enabled INTEGER NOT NULL DEFAULT 1,
        priority INTEGER NOT NULL DEFAULT 10,
        last_status TEXT,
        last_error TEXT,
        last_tested_at TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

CREATE TABLE ai_usage_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        feature TEXT NOT NULL,
        provider TEXT NOT NULL,
        key_slot TEXT NOT NULL,
        model TEXT NOT NULL,
        status TEXT NOT NULL,
        latency_ms INTEGER NOT NULL DEFAULT 0,
        error_summary TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      , prompt_tokens INTEGER, completion_tokens INTEGER, total_tokens INTEGER);

CREATE TABLE app_assets (key TEXT PRIMARY KEY, content_b64 TEXT NOT NULL, version TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE auth_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE bookmarks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      title TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, entity_type, entity_id)
    );

CREATE TABLE cache_epochs (domain TEXT PRIMARY KEY, epoch INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE chapters (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'not_started',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, subject_id, slug)
    );

CREATE TABLE concept_dependencies (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      from_micro_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      to_micro_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      to_pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      relationship_label TEXT NOT NULL DEFAULT 'builds_to',
      explanation TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE document_chunks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      page_number INTEGER NOT NULL DEFAULT 1,
      chunk_index INTEGER NOT NULL DEFAULT 0,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE document_file_chunks (
      id TEXT PRIMARY KEY,
      document_id TEXT NOT NULL REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chunk_index INTEGER NOT NULL,
      data_base64 TEXT NOT NULL,
      UNIQUE(document_id, chunk_index)
    );

CREATE TABLE extracted_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT NOT NULL REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      exam_year INTEGER,
      page_number INTEGER,
      question_number TEXT,
      raw_text TEXT NOT NULL,
      question_text TEXT NOT NULL,
      equations_json TEXT NOT NULL DEFAULT '[]',
      options_json TEXT NOT NULL DEFAULT '[]',
      question_type TEXT NOT NULL DEFAULT 'MCQ',
      marks REAL NOT NULL DEFAULT 1,
      official_answer TEXT,
      suggested_subject TEXT,
      suggested_chapter TEXT,
      suggested_topic TEXT,
      confidence_score REAL NOT NULL DEFAULT 0.5,
      needs_manual_review INTEGER NOT NULL DEFAULT 0,
      review_reason TEXT,
      is_duplicate INTEGER NOT NULL DEFAULT 0,
      duplicate_of_id TEXT,
      review_status TEXT NOT NULL DEFAULT 'pending',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE extraction_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      exam_year INTEGER,
      pdf_filename TEXT NOT NULL,
      total_pages INTEGER NOT NULL DEFAULT 0,
      pages_processed INTEGER NOT NULL DEFAULT 0,
      questions_detected INTEGER NOT NULL DEFAULT 0,
      questions_extracted INTEGER NOT NULL DEFAULT 0,
      questions_classified INTEGER NOT NULL DEFAULT 0,
      questions_with_keys INTEGER NOT NULL DEFAULT 0,
      micro_questions_generated INTEGER NOT NULL DEFAULT 0,
      failed_ocr_count INTEGER NOT NULL DEFAULT 0,
      needs_review_count INTEGER NOT NULL DEFAULT 0,
      duplicates_detected INTEGER NOT NULL DEFAULT 0,
      ocr_used INTEGER NOT NULL DEFAULT 0,
      has_official_key INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending',
      error_log_json TEXT NOT NULL DEFAULT '[]',
      started_at TEXT,
      completed_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE micro_path_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pyq_id TEXT NOT NULL REFERENCES pyq_questions(id) ON DELETE CASCADE,
    run_number INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    total_questions INTEGER NOT NULL DEFAULT 0,
    attempted INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0,
    incorrect INTEGER NOT NULL DEFAULT 0,
    skipped INTEGER NOT NULL DEFAULT 0,
    total_time_seconds INTEGER NOT NULL DEFAULT 0,
    avg_time_seconds REAL NOT NULL DEFAULT 0,
    accuracy REAL NOT NULL DEFAULT 0,
    efficiency_score REAL NOT NULL DEFAULT 0,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    completed_at TEXT
  , active_elapsed_seconds INTEGER NOT NULL DEFAULT 0, draft_answers_json TEXT NOT NULL DEFAULT '{}', submitted_at TEXT);

CREATE TABLE micro_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT NOT NULL REFERENCES pyq_questions(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
      topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
      sequence_number INTEGER NOT NULL,
      level_number INTEGER NOT NULL,
      level_label TEXT NOT NULL,
      question_statement TEXT NOT NULL,
      question_type TEXT NOT NULL DEFAULT 'MCQ',
      options_json TEXT NOT NULL DEFAULT '[]',
      difficulty TEXT NOT NULL DEFAULT 'easy',
      prerequisite_concepts_json TEXT NOT NULL DEFAULT '[]',
      detailed_explanation TEXT NOT NULL,
      relevant_formula TEXT,
      step_by_step_solution TEXT NOT NULL,
      one_shot_explanation TEXT NOT NULL,
      connection_previous TEXT,
      connection_next TEXT,
      what_i_learned TEXT,
      why_important TEXT,
      common_mistakes TEXT,
      hint_text TEXT,
      final_answer TEXT NOT NULL,
      time_target_seconds INTEGER NOT NULL DEFAULT 60,
      is_adaptive_remedial INTEGER NOT NULL DEFAULT 0,
      parent_micro_id TEXT,
      is_validated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    , subtopic_id TEXT REFERENCES subtopics(id) ON DELETE SET NULL, prerequisite_concept TEXT, formula_derivation TEXT, concept_tag TEXT);

CREATE TABLE mistake_notebook (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      attempt_id TEXT REFERENCES question_attempts(id) ON DELETE SET NULL,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      question_preview TEXT NOT NULL,
      wrong_answer TEXT,
      correct_answer TEXT,
      category TEXT NOT NULL DEFAULT 'conceptual',
      notes TEXT,
      is_resolved INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE performance_snapshots (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      snapshot_date TEXT NOT NULL,
      total_attempts INTEGER NOT NULL DEFAULT 0,
      correct_attempts INTEGER NOT NULL DEFAULT 0,
      accuracy REAL NOT NULL DEFAULT 0,
      avg_time_seconds REAL NOT NULL DEFAULT 0,
      first_attempt_accuracy REAL NOT NULL DEFAULT 0,
      hint_independence REAL NOT NULL DEFAULT 100,
      efficiency_score REAL NOT NULL DEFAULT 0,
      study_minutes INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, snapshot_date)
    );

CREATE TABLE processing_jobs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES uploaded_documents(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'completed',
      progress_pct INTEGER NOT NULL DEFAULT 0,
      message TEXT,
      error_message TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE pyq_questions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      document_id TEXT REFERENCES uploaded_documents(id) ON DELETE SET NULL,
      extracted_question_id TEXT REFERENCES extracted_questions(id) ON DELETE SET NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
      topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
      exam_year INTEGER NOT NULL,
      question_number TEXT NOT NULL,
      question_text TEXT NOT NULL,
      equations_json TEXT NOT NULL DEFAULT '[]',
      options_json TEXT NOT NULL DEFAULT '[]',
      question_type TEXT NOT NULL DEFAULT 'MCQ',
      marks REAL NOT NULL DEFAULT 1,
      negative_marks REAL NOT NULL DEFAULT 0.33,
      difficulty TEXT NOT NULL DEFAULT 'moderate',
      official_answer TEXT,
      detailed_solution TEXT,
      key_concepts_json TEXT NOT NULL DEFAULT '[]',
      source_page INTEGER,
      target_time_seconds INTEGER NOT NULL DEFAULT 165,
      micro_path_status TEXT NOT NULL DEFAULT 'not_generated',
      micro_question_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    , question_code TEXT, subtopic_id TEXT REFERENCES subtopics(id) ON DELETE SET NULL, concept TEXT, section_name TEXT DEFAULT 'EE', has_diagram INTEGER NOT NULL DEFAULT 0, diagram_description TEXT, answer_verification_status TEXT NOT NULL DEFAULT 'missing', ai_suggested_answer TEXT, source_pdf_filename TEXT, review_status TEXT NOT NULL DEFAULT 'verified', review_notes TEXT, is_duplicate_flag INTEGER NOT NULL DEFAULT 0, duplicate_of_id TEXT, is_buffer_question INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, formula_text TEXT, ocr_confidence REAL NOT NULL DEFAULT 0.95, updated_at TEXT);

CREATE TABLE question_answers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      answer_value TEXT,
      answer_source TEXT NOT NULL DEFAULT 'missing',
      verification_status TEXT NOT NULL DEFAULT 'missing',
      explanation TEXT,
      source_reference TEXT,
      verified_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE question_attempts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE SET NULL,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE SET NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      chapter_id TEXT REFERENCES chapters(id) ON DELETE SET NULL,
      topic_id TEXT REFERENCES topics(id) ON DELETE SET NULL,
      question_kind TEXT NOT NULL,
      selected_answer TEXT,
      correct_answer TEXT,
      status TEXT NOT NULL,
      time_taken_seconds INTEGER NOT NULL DEFAULT 0,
      target_time_seconds INTEGER NOT NULL DEFAULT 90,
      attempt_number INTEGER NOT NULL DEFAULT 1,
      hints_used INTEGER NOT NULL DEFAULT 0,
      solution_viewed INTEGER NOT NULL DEFAULT 0,
      marked_for_review INTEGER NOT NULL DEFAULT 0,
      difficulty TEXT NOT NULL DEFAULT 'moderate',
      attempted_at TEXT NOT NULL DEFAULT (datetime('now'))
    , session_id TEXT);

CREATE TABLE question_bookmarks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      note TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE question_options (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      option_label TEXT NOT NULL,
      option_text TEXT NOT NULL,
      is_correct INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

CREATE TABLE revision_items (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      item_type TEXT NOT NULL,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      summary TEXT,
      formula_latex TEXT,
      derivation TEXT,
      common_mistakes TEXT,
      personal_notes TEXT,
      repetitions INTEGER NOT NULL DEFAULT 0,
      interval_days INTEGER NOT NULL DEFAULT 1,
      ease_factor REAL NOT NULL DEFAULT 2.5,
      priority_score INTEGER NOT NULL DEFAULT 50,
      next_review_date TEXT NOT NULL,
      last_reviewed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE study_plans (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL DEFAULT '2027-01-31',
      daily_hours REAL NOT NULL DEFAULT 6.0,
      strategy_summary TEXT,
      used_ai INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE study_tasks (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      study_plan_id TEXT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      task_date TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      task_type TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      priority TEXT NOT NULL DEFAULT 'high',
      status TEXT NOT NULL DEFAULT 'pending',
      completed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE subjects (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      section_number INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      official_text TEXT,
      is_general_aptitude INTEGER NOT NULL DEFAULT 0,
      color_token TEXT NOT NULL DEFAULT '#2563eb',
      sort_order INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'not_started',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, slug)
    );

CREATE TABLE subtopics (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      topic_id TEXT NOT NULL REFERENCES topics(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, topic_id, slug)
    );

CREATE TABLE sync_outbox (id TEXT PRIMARY KEY, user_id TEXT, target_backend TEXT NOT NULL, entity_table TEXT NOT NULL, entity_id TEXT NOT NULL, operation TEXT NOT NULL DEFAULT 'upsert', payload_json TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT, next_retry_at TEXT NOT NULL DEFAULT (datetime('now')), created_at TEXT NOT NULL DEFAULT (datetime('now')), synced_at TEXT);

CREATE TABLE sync_state (key TEXT PRIMARY KEY, value_text TEXT, updated_at TEXT NOT NULL DEFAULT (datetime('now')));

CREATE TABLE test_answers (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      test_session_id TEXT NOT NULL REFERENCES test_sessions(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE SET NULL,
      question_order INTEGER NOT NULL,
      question_source TEXT NOT NULL DEFAULT 'pyq',
      question_snapshot_json TEXT NOT NULL,
      selected_answer TEXT,
      correct_answer TEXT,
      is_correct INTEGER,
      is_marked_for_review INTEGER NOT NULL DEFAULT 0,
      marks_awarded REAL NOT NULL DEFAULT 0,
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      UNIQUE(test_session_id, question_order)
    );

CREATE TABLE test_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      test_type TEXT NOT NULL,
      difficulty_level INTEGER,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      exam_year INTEGER,
      total_questions INTEGER NOT NULL DEFAULT 0,
      duration_seconds INTEGER NOT NULL DEFAULT 1800,
      elapsed_seconds INTEGER NOT NULL DEFAULT 0,
      total_marks REAL NOT NULL DEFAULT 0,
      scored_marks REAL NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      incorrect_count INTEGER NOT NULL DEFAULT 0,
      skipped_count INTEGER NOT NULL DEFAULT 0,
      accuracy REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'in_progress',
      started_at TEXT NOT NULL DEFAULT (datetime('now')),
      submitted_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE topics (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      slug TEXT NOT NULL,
      subtopics_json TEXT NOT NULL DEFAULT '[]',
      concepts_json TEXT NOT NULL DEFAULT '[]',
      priority TEXT NOT NULL DEFAULT 'medium',
      status TEXT NOT NULL DEFAULT 'not_started',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, chapter_id, slug)
    );

CREATE TABLE uploaded_documents (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      original_filename TEXT NOT NULL,
      category TEXT NOT NULL,
      subject_id TEXT REFERENCES subjects(id) ON DELETE SET NULL,
      exam_year INTEGER,
      storage_backend TEXT NOT NULL DEFAULT 'd1',
      storage_key TEXT,
      mime_type TEXT NOT NULL DEFAULT 'application/pdf',
      file_size_bytes INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER,
      upload_status TEXT NOT NULL DEFAULT 'uploaded',
      processing_status TEXT NOT NULL DEFAULT 'pending',
      ocr_used INTEGER NOT NULL DEFAULT 0,
      extracted_text_preview TEXT,
      extracted_question_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      processed_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      password_salt TEXT NOT NULL,
      full_name TEXT,
      exam_name TEXT NOT NULL DEFAULT 'GATE 2027',
      branch TEXT NOT NULL DEFAULT 'Electrical Engineering (EE)',
      knowledge_level TEXT NOT NULL DEFAULT 'beginner',
      prep_deadline TEXT NOT NULL DEFAULT '2027-01-31T23:59:59+05:30',
      exam_date TEXT NOT NULL DEFAULT '2027-02-07T09:30:00+05:30',
      daily_study_hours REAL NOT NULL DEFAULT 6.0,
      current_streak INTEGER NOT NULL DEFAULT 0,
      longest_streak INTEGER NOT NULL DEFAULT 0,
      last_study_date TEXT,
      theme_preference TEXT NOT NULL DEFAULT 'system',
      onboarding_completed INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE verification_records (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      pyq_id TEXT REFERENCES pyq_questions(id) ON DELETE CASCADE,
      micro_question_id TEXT REFERENCES micro_questions(id) ON DELETE CASCADE,
      field_name TEXT NOT NULL,
      previous_value TEXT,
      new_value TEXT,
      verification_status TEXT NOT NULL DEFAULT 'verified',
      notes TEXT,
      verified_by TEXT NOT NULL DEFAULT 'system',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE INDEX idx_ai_usage_created ON ai_usage_logs(created_at DESC);

CREATE INDEX idx_ai_usage_dt_st ON ai_usage_logs(created_at DESC, status);

CREATE INDEX idx_ai_usage_prov_model ON ai_usage_logs(provider, model, created_at DESC);

CREATE INDEX idx_ai_usage_slot ON ai_usage_logs(key_slot, provider);

CREATE INDEX idx_aiconv_user_upd ON ai_conversations(user_id, updated_at DESC);

CREATE INDEX idx_aimsg_conv_dt ON ai_messages(conversation_id, created_at ASC);

CREATE INDEX idx_attempts_user ON question_attempts(user_id, attempted_at DESC);

CREATE INDEX idx_attempts_user_micro ON question_attempts(user_id, micro_question_id);

CREATE INDEX idx_attempts_user_micro_st ON question_attempts(user_id, micro_question_id, status);

CREATE INDEX idx_attempts_user_pyq ON question_attempts(user_id, pyq_id);

CREATE INDEX idx_attempts_user_pyq_kind ON question_attempts(user_id, pyq_id, micro_question_id, attempted_at DESC);

CREATE INDEX idx_attempts_user_pyq_st ON question_attempts(user_id, pyq_id, status);

CREATE INDEX idx_attempts_user_sess_micro ON question_attempts(user_id, session_id, micro_question_id, status);

CREATE INDEX idx_attempts_user_subj_st ON question_attempts(user_id, subject_id, status);

CREATE INDEX idx_bm_user_micro ON question_bookmarks(user_id, micro_question_id);

CREATE INDEX idx_bm_user_pyq ON question_bookmarks(user_id, pyq_id);

CREATE INDEX idx_bm_user_pyq_null ON question_bookmarks(user_id, micro_question_id, pyq_id);

CREATE INDEX idx_chapters_user_subj ON chapters(user_id, subject_id, sort_order);

CREATE INDEX idx_deps_user_pyq ON concept_dependencies(user_id, pyq_id);

CREATE INDEX idx_doc_chunks_user ON document_chunks(user_id, document_id, page_number);

CREATE INDEX idx_docs_user ON uploaded_documents(user_id, category, created_at DESC);

CREATE INDEX idx_docs_user_yr_cat ON uploaded_documents(user_id, exam_year, category);

CREATE INDEX idx_ej_doc ON extraction_jobs(document_id);

CREATE INDEX idx_extracted_user ON extracted_questions(user_id, review_status, exam_year);

CREATE INDEX idx_micro_pyq ON micro_questions(user_id, pyq_id, sequence_number);

CREATE INDEX idx_micro_topic ON micro_questions(user_id, topic_id);

CREATE INDEX idx_micro_user_pyq_rem ON micro_questions(user_id, is_adaptive_remedial, pyq_id, sequence_number);

CREATE INDEX idx_micro_user_topic_lvl ON micro_questions(user_id, topic_id, level_number);

CREATE INDEX idx_mistake_user_res_dt ON mistake_notebook(user_id, is_resolved, created_at DESC);

CREATE INDEX idx_mps_user_pyq ON micro_path_sessions(user_id, pyq_id, run_number);

CREATE INDEX idx_outbox_status ON sync_outbox(status, next_retry_at);

CREATE INDEX idx_pyq_chapter ON pyq_questions(user_id, chapter_id);

CREATE INDEX idx_pyq_diff ON pyq_questions(user_id, difficulty);

CREATE INDEX idx_pyq_review ON pyq_questions(user_id, review_status);

CREATE INDEX idx_pyq_subject ON pyq_questions(user_id, subject_id);

CREATE INDEX idx_pyq_topic ON pyq_questions(user_id, topic_id);

CREATE INDEX idx_pyq_type ON pyq_questions(user_id, question_type);

CREATE INDEX idx_pyq_user_ans_st ON pyq_questions(user_id, answer_verification_status);

CREATE UNIQUE INDEX idx_pyq_user_code ON pyq_questions(user_id, question_code);

CREATE INDEX idx_pyq_user_micro_cnt ON pyq_questions(user_id, micro_question_count, updated_at DESC);

CREATE INDEX idx_pyq_user_yr_sort ON pyq_questions(user_id, exam_year DESC, sort_order ASC);

CREATE INDEX idx_pyq_user_yr_type_diff ON pyq_questions(user_id, exam_year, question_type, difficulty);

CREATE INDEX idx_pyq_year ON pyq_questions(user_id, exam_year);

CREATE INDEX idx_pyqs_user ON pyq_questions(user_id, exam_year DESC, subject_id);

CREATE INDEX idx_qa_session ON question_attempts(session_id);

CREATE INDEX idx_qans_pyq ON question_answers(pyq_id);

CREATE INDEX idx_qopt_pyq ON question_options(pyq_id);

CREATE INDEX idx_rev_user_type_dt ON revision_items(user_id, item_type, next_review_date);

CREATE INDEX idx_revision_user ON revision_items(user_id, next_review_date);

CREATE INDEX idx_sessions_user ON auth_sessions(user_id);

CREATE INDEX idx_subjects_user ON subjects(user_id, sort_order);

CREATE INDEX idx_tasks_user_date ON study_tasks(user_id, task_date);

CREATE INDEX idx_tasks_user_plan_dt ON study_tasks(user_id, study_plan_id, task_date);

CREATE INDEX idx_topics_user_ch ON topics(user_id, chapter_id, sort_order);
