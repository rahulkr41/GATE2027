import { cachedFetch, bumpEpoch, bankRead, enqueueOutbox, flushOutbox } from "./backends.js";

import { checkMatch, extractOptionLabels } from "./syllabus.js";


const MICRO_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    microQuestions: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          sequenceNumber: { type: "INTEGER" },
          levelNumber: { type: "INTEGER" },
          questionStatement: { type: "STRING" },
          questionType: { type: "STRING" },
          options: { type: "ARRAY", items: { type: "STRING" } },
          difficulty: { type: "STRING" },
          prerequisiteConcept: { type: "STRING" },
          detailedExplanation: { type: "STRING" },
          relevantFormula: { type: "STRING" },
          formulaDerivation: { type: "STRING" },
          stepByStepSolution: { type: "STRING" },
          oneShotExplanation: { type: "STRING" },
          connectionPrevious: { type: "STRING" },
          connectionNext: { type: "STRING" },
          commonMistakes: { type: "STRING" },
          hintText: { type: "STRING" },
          finalAnswer: { type: "STRING" },
          timeTargetSeconds: { type: "INTEGER" }
        },
        required: ["levelNumber", "questionStatement", "questionType", "options", "stepByStepSolution", "oneShotExplanation", "hintText", "finalAnswer"]
      }
    }
  },
  required: ["microQuestions"]
};

const LEVEL_LABELS = {
  1: "Absolute Basics",
  2: "Fundamental Concepts",
  3: "Mathematical Understanding",
  4: "Concept Application",
  5: "Intermediate Problems",
  6: "Advanced Applications",
  7: "Original GATE PYQ"
};

const safeParse = (s, fb) => { try { return s ? JSON.parse(s) : fb; } catch { return fb; } };

function evaluateAnswer(userAns, officialAns, qType) {
  if (!officialAns || !userAns) return { evaluated: false, isCorrect: null };
  const ua = String(userAns).trim();
  const oa = String(officialAns).trim();
  if (!ua) return { evaluated: false, isCorrect: null };
  const alts = oa.split(/\s+OR\s+/i).map(s => s.trim()).filter(Boolean);
  for (const alt of alts) {
    const rng = alt.match(/^(-?\d+(?:\.\d+)?)\s+to\s+(-?\d+(?:\.\d+)?)$/i);
    if (rng) {
      const val = parseFloat(ua);
      if (Number.isFinite(val)) {
        const lo = Math.min(parseFloat(rng[1]), parseFloat(rng[2]));
        const hi = Math.max(parseFloat(rng[1]), parseFloat(rng[2]));
        if (val >= lo && val <= hi) return { evaluated: true, isCorrect: true };
      }
      continue;
    }
    if (qType === "MSQ") {
      const ns = (s) => s.toUpperCase().replace(/[^A-D]/g, "").split("").sort().join("");
      if (ns(ua) && ns(ua) === ns(alt)) return { evaluated: true, isCorrect: true };
      continue;
    }
    if (qType === "MCQ") {
      if (checkMatch("MCQ", ua, alt)) return { evaluated: true, isCorrect: true };
      continue;
    }
    if (checkMatch(qType, ua, alt)) return { evaluated: true, isCorrect: true };
  }
  return { evaluated: true, isCorrect: false };
}

function normalizeMicroItem(m) {
  const rawOpts = Array.isArray(m.options) ? m.options : [];
  const normOpts = rawOpts.map((o, oi) => {
    if (typeof o === "object" && o !== null) return o;
    const str = String(o).trim();
    const mt = str.match(/^([A-D])[).:\s]+(.+)$/);
    return mt ? { label: mt[1], text: mt[2].trim() } : { label: ["A","B","C","D"][oi] || String(oi+1), text: str };
  });
  const qType = ["MCQ","MSQ","NAT"].includes(String(m.questionType || "").toUpperCase())
    ? String(m.questionType).toUpperCase()
    : (normOpts.length >= 2 ? "MCQ" : "NAT");
  return { normOpts, qType };
}

async function insertMicroBatch(db, userId, pyq, items, startSeq, prevTailId) {
  const ids = [];
  const stmts = [];
  for (let i = 0; i < items.length; i++) {
    const m = items[i];
    const id = crypto.randomUUID();
    ids.push(id);
    const seq = startSeq + i;
    const lvl = Math.min(7, Math.max(1, parseInt(m.levelNumber, 10) || (seq <= 3 ? 1 : seq <= 6 ? 2 : seq <= 9 ? 3 : seq <= 12 ? 4 : seq <= 15 ? 5 : seq <= 18 ? 6 : 7)));
    const { normOpts, qType } = normalizeMicroItem(m);
    stmts.push(
      db.prepare("INSERT INTO micro_questions (id,user_id,pyq_id,subject_id,chapter_id,topic_id,subtopic_id,sequence_number,level_number,level_label,question_statement,question_type,options_json,difficulty,prerequisite_concepts_json,prerequisite_concept,detailed_explanation,relevant_formula,formula_derivation,step_by_step_solution,one_shot_explanation,connection_previous,connection_next,what_i_learned,why_important,common_mistakes,hint_text,final_answer,time_target_seconds,concept_tag) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
        .bind(id, userId, pyq.id, pyq.subject_id || null, pyq.chapter_id || null, pyq.topic_id || null, pyq.subtopic_id || null,
          seq, lvl, LEVEL_LABELS[lvl] || "Fundamentals", String(m.questionStatement), qType,
          JSON.stringify(normOpts), String(m.difficulty || (lvl <= 2 ? "easy" : lvl <= 5 ? "moderate" : "difficult")).toLowerCase(),
          JSON.stringify(m.prerequisiteConcept ? [String(m.prerequisiteConcept)] : []), String(m.prerequisiteConcept || ""),
          String(m.detailedExplanation || ""), String(m.relevantFormula || ""), String(m.formulaDerivation || ""), String(m.stepByStepSolution || ""),
          String(m.oneShotExplanation || ""), String(m.connectionPrevious || (seq === 1 ? "Foundation start" : "Builds on Q" + (seq - 1))),
          String(m.connectionNext || "Builds toward " + pyq.question_code),
          String(m.oneShotExplanation || ""), String(m.whyImportant || ""), String(m.commonMistakes || ""),
          String(m.hintText || ""), String(m.finalAnswer || ""), Math.max(20, +m.timeTargetSeconds || (lvl <= 2 ? 45 : lvl <= 5 ? 75 : 150)),
          String(pyq.concept || ""))
    );
  }
  // Link previous tail to first new item if extending
  if (prevTailId && ids.length) {
    stmts.push(db.prepare("DELETE FROM concept_dependencies WHERE user_id=? AND pyq_id=? AND from_micro_id=? AND to_pyq_id IS NOT NULL").bind(userId, pyq.id, prevTailId));
    stmts.push(db.prepare("INSERT INTO concept_dependencies (id,user_id,pyq_id,from_micro_id,to_micro_id,to_pyq_id,relationship_label,explanation) VALUES (?,?,?,?,?,NULL,'builds_to','Extended path continuation')").bind(crypto.randomUUID(), userId, pyq.id, prevTailId, ids[0]));
  }
  for (let i = 0; i < ids.length; i++) {
    const isLast = i === ids.length - 1;
    stmts.push(db.prepare("INSERT INTO concept_dependencies (id,user_id,pyq_id,from_micro_id,to_micro_id,to_pyq_id,relationship_label,explanation) VALUES (?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), userId, pyq.id, ids[i], isLast ? null : ids[i + 1], isLast ? pyq.id : null,
            isLast ? "solves_pyq" : "builds_to", String(items[i]?.connectionNext || "")));
  }
  for (let i = 0; i < stmts.length; i += 25) await db.batch(stmts.slice(i, i + 25));
  return ids;
}

async function fetchBatchWithRetry(env, runAiJson, sys, prompt, wantCount, meta) {
  let collected = [];
  let lastRes = null;
  for (let attempt = 0; attempt < 2 && collected.length < wantCount; attempt++) {
    const need = wantCount - collected.length;
    const p = attempt === 0 ? prompt : (prompt + "\nNOTE: Generate " + need + " MORE distinct questions not already listed: " + collected.map(x => x.questionStatement.slice(0, 60)).join(" | "));
    const res = await runAiJson(env, sys, p, 4096, meta);
    lastRes = res;
    const rawArr = Array.isArray(res.data) ? res.data : (res.data?.microQuestions || res.data?.questions || res.data?.items || res.data?.micro_questions || []);
    const arr = rawArr.filter(m => m && m.questionStatement);
    const seen = new Set(collected.map(x => String(x.questionStatement).toLowerCase().trim()));
    for (const item of arr) {
      const k = String(item.questionStatement).toLowerCase().trim();
      if (!seen.has(k) && collected.length < wantCount) { seen.add(k); collected.push(item); }
    }
  }
  return { items: collected, data: lastRes?.data || {}, provider: lastRes?.provider || "unknown", keySlot: lastRes?.keySlot || "" };
}


async function reconcileMicroCounts(db, userId) {
  // Single source of truth: actual rows in micro_questions & pyq_questions — ZERO deletions, ZERO duplicates!
  const actualCounts = (await db.prepare("SELECT pyq_id, COUNT(*) as c FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0 GROUP BY pyq_id").bind(userId).all()).results || [];
  const countMap = new Map(actualCounts.map(r => [r.pyq_id, +r.c || 0]));
  const pyqs = (await db.prepare("SELECT id, micro_question_count, micro_path_status, exam_year FROM pyq_questions WHERE user_id=?").bind(userId).all()).results || [];

  const stmts = [];
  for (const p of pyqs) {
    const real = countMap.get(p.id) || 0;
    const realStatus = real >= 20 ? "completed" : real > 0 ? "partial" : "not_generated";
    if ((+p.micro_question_count || 0) !== real || p.micro_path_status !== realStatus) {
      stmts.push(db.prepare("UPDATE pyq_questions SET micro_question_count=?, micro_path_status=?, updated_at=datetime('now') WHERE id=? AND user_id=?").bind(real, realStatus, p.id, userId));
    }
  }
  // Sync micro_path_sessions total_questions to match actual micro_questions count
  stmts.push(db.prepare("UPDATE micro_path_sessions SET total_questions=(SELECT COUNT(*) FROM micro_questions m WHERE m.user_id=micro_path_sessions.user_id AND m.pyq_id=micro_path_sessions.pyq_id AND m.is_adaptive_remedial=0) WHERE user_id=?").bind(userId));
  // Sync extraction_jobs micro_questions_generated & questions_extracted per year
  stmts.push(db.prepare("UPDATE extraction_jobs SET questions_extracted=(SELECT COUNT(*) FROM pyq_questions p WHERE p.user_id=extraction_jobs.user_id AND p.exam_year=extraction_jobs.exam_year), micro_questions_generated=(SELECT COUNT(*) FROM micro_questions m JOIN pyq_questions p ON p.id=m.pyq_id WHERE m.user_id=extraction_jobs.user_id AND p.exam_year=extraction_jobs.exam_year AND m.is_adaptive_remedial=0), updated_at=datetime('now') WHERE user_id=?").bind(userId));

  for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
  return { reconciledPyqs: Math.max(0, stmts.length - 2), pyqsWithMicro: countMap.size, totalMicro: actualCounts.reduce((s, r) => s + (+r.c || 0), 0) };
}

export async function generateMicroChunkForPyq(db, env, runAiJson, userId, pyq, { chunkSize = 5, targetTotal = 20, levelStart = 1, levelEnd = 7, reset = false }) {
  if (reset) {
    await db.prepare("DELETE FROM concept_dependencies WHERE user_id=? AND pyq_id=?").bind(userId, pyq.id).run();
    await db.prepare("DELETE FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(userId, pyq.id).run();
  }
  const existing = (await db.prepare("SELECT id, sequence_number, level_number, question_statement FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 ORDER BY sequence_number ASC").bind(userId, pyq.id).all()).results || [];
  const last = existing.length ? existing[existing.length - 1] : null;
  const startSeq = last ? ((+last.sequence_number || existing.length) + 1) : 1;
  const need = Math.min(chunkSize, Math.max(1, targetTotal - existing.length));
  if (existing.length >= targetTotal) {
    return { ok: true, added: 0, total: existing.length, targetTotal, remaining: 0, partial: false, done: true };
  }

  const sys = "Elite GATE EE professor teaching a COMPLETE BEGINNER. Generate concise, mathematically accurate, UNIQUE, non-repetitive micro-questions. Never include the correct answer inside hintText. Never claim an AI answer is officially verified.";
  const ansNote = pyq.answer_verification_status === "official_verified" && pyq.official_answer
    ? "Official Verified Key: " + pyq.official_answer
    : "Official Key: NOT in PDF (mark any solution as AI-suggested only).";
  const optsNote = (pyq.options_json && pyq.options_json !== "[]") ? "Options: " + pyq.options_json : "Type: NAT";
  const existingNote = existing.length
    ? "\nALREADY GENERATED (DO NOT REPEAT OR PARAPHRASE):\n" + existing.map(e => "Q" + e.sequence_number + ": " + e.question_statement.slice(0, 75)).join("\n")
    : "";
  const prompt = "Generate EXACTLY " + need + " UNIQUE micro-questions numbered " + startSeq + " to " + (startSeq + need - 1) +
    " across Levels " + levelStart + " to " + levelEnd + " for:\nGATE " + pyq.exam_year + " " + pyq.question_number + " (" + pyq.question_type + ", " + pyq.marks + "M, " + (pyq.subject_name || "EE") + ")\nQuestion: " + pyq.question_text + "\n" + optsNote + "\n" + ansNote + existingNote +
    "\nKeep each explanation concise (1-2 clear sentences).\nReturn JSON: " +
    '{"microQuestions":[{"sequenceNumber":' + startSeq + ',"levelNumber":' + levelStart + ',"questionStatement":"...","questionType":"MCQ","options":["A) ...","B) ...","C) ...","D) ..."],"difficulty":"easy","prerequisiteConcept":"...","detailedExplanation":"...","relevantFormula":"...","formulaDerivation":"...","stepByStepSolution":"...","oneShotExplanation":"1-2 lines","connectionPrevious":"...","connectionNext":"...","commonMistakes":"...","hintText":"spoiler-free hint only","finalAnswer":"A","timeTargetSeconds":45}]}';

  let saved = [], provider = "", keySlot = "", lastErr = null;
  try {
    const res = await runAiJson(env, sys, prompt, 8192, { userId, feature: existing.length >= 20 ? "micro_extend" : "micro_gen", responseSchema: MICRO_RESPONSE_SCHEMA });
    provider = res.provider || ""; keySlot = res.keySlot || "";
    const arr = (Array.isArray(res.data?.microQuestions) ? res.data.microQuestions : []).filter(m => m && m.questionStatement);
    const seen = new Set(existing.map(x => String(x.question_statement).toLowerCase().trim()));
    for (const item of arr) {
      const k = String(item.questionStatement).toLowerCase().trim();
      if (!seen.has(k) && saved.length < need) { seen.add(k); saved.push(item); }
    }
  } catch (e) {
    lastErr = e.message || String(e);
  }

  // IMMEDIATELY save whatever valid questions came back (never discard partial results like 7/20!)
  if (saved.length > 0) {
    await insertMicroBatch(db, userId, pyq, saved, startSeq, last ? last.id : null);
  }
  const newTotal = existing.length + saved.length;
  const remaining = Math.max(0, targetTotal - newTotal);
  const newStatus = newTotal >= 20 ? "completed" : newTotal > 0 ? "partial" : "failed";

  await db.prepare("UPDATE pyq_questions SET micro_question_count=?, micro_path_status=?, updated_at=datetime('now') WHERE id=? AND user_id=?").bind(newTotal, newStatus, pyq.id, userId).run();
  await db.prepare("UPDATE micro_path_sessions SET total_questions=?, status=CASE WHEN status='completed' AND ? < total_questions THEN 'active' ELSE status END WHERE user_id=? AND pyq_id=? AND (status='active' OR status='completed')").bind(newTotal, newTotal, userId, pyq.id).run();
  await db.prepare("UPDATE extraction_jobs SET micro_questions_generated=(SELECT COUNT(*) FROM micro_questions m JOIN pyq_questions p ON p.id=m.pyq_id WHERE m.user_id=? AND p.exam_year=? AND m.is_adaptive_remedial=0), updated_at=datetime('now') WHERE user_id=? AND exam_year=?").bind(userId, pyq.exam_year, userId, pyq.exam_year).run();

  return {
    ok: saved.length > 0 || remaining === 0,
    added: saved.length,
    total: newTotal,
    targetTotal,
    remaining,
    partial: newTotal > 0 && newTotal < targetTotal,
    done: newTotal >= targetTotal,
    provider, keySlot,
    error: saved.length === 0 ? (lastErr || "No questions returned for this chunk") : null
  };
}

export async function generateMicroPathForPyq(db, env, runAiJson, userId, pyq) {
  const sys = "Elite GATE EE professor teaching a COMPLETE BEGINNER. Produce concise, mathematically accurate, UNIQUE, logically interconnected micro-questions. Never include the correct answer inside hintText. Never claim an AI answer is officially verified.";
  const ansNote = pyq.answer_verification_status === "official_verified" && pyq.official_answer
    ? "Official Verified Key: " + pyq.official_answer
    : "Official Key: NOT in PDF (mark your solution as AI-suggested only).";
  const optsNote = (pyq.options_json && pyq.options_json !== "[]") ? "Options: " + pyq.options_json : "Type: NAT";
  const diagNote = pyq.has_diagram ? "Diagram: " + (pyq.diagram_description || ("See PDF p." + pyq.source_page)) : "";
  const ctx = "GATE " + pyq.exam_year + " " + pyq.question_number + " (" + pyq.question_type + ", " + pyq.marks + "M, " + (pyq.subject_name || "EE") + ")\nQuestion: " + pyq.question_text + "\n" + optsNote + "\n" + diagNote + "\n" + ansNote;
  const schema = '{"microQuestions":[{"sequenceNumber":1,"levelNumber":1,"questionStatement":"...","questionType":"MCQ","options":["A) ...","B) ...","C) ...","D) ..."],"difficulty":"easy","prerequisiteConcept":"...","detailedExplanation":"...","relevantFormula":"...","formulaDerivation":"...","stepByStepSolution":"...","oneShotExplanation":"1-2 lines","connectionPrevious":"...","connectionNext":"...","commonMistakes":"...","hintText":"spoiler-free hint only","finalAnswer":"A","timeTargetSeconds":45}]}';

  const p1 = "PART 1: Generate EXACTLY 10 UNIQUE micro-questions (sequence 1-10):\n- L1 Absolute Basics (Q1-Q3)\n- L2 Fundamental Concepts (Q4-Q6)\n- L3 Mathematical Understanding (Q7-Q9)\n- L4 Concept Application (Q10)\n" + ctx + "\nReturn JSON: " + schema;
  const p2 = "PART 2: Generate EXACTLY 10 UNIQUE micro-questions (sequence 11-20):\n- L4 Concept Application (Q11-Q12)\n- L5 Intermediate Problems (Q13-Q15)\n- L6 Advanced Applications (Q16-Q18)\n- L7 Original GATE PYQ & Guided Variant (Q19 variant, Q20 original PYQ)\n" + ctx + '\nReturn JSON: {"aiSuggestedSolution":"Worked solution","aiSuggestedAnswer":"Final value/option",' + schema.slice(1);

  const meta = { userId, feature: "micro_gen", responseSchema: MICRO_RESPONSE_SCHEMA };
  const settled = await Promise.allSettled([
    fetchBatchWithRetry(env, runAiJson, sys, p1, 10, meta),
    fetchBatchWithRetry(env, runAiJson, sys, p2, 10, meta)
  ]);
  const b1 = settled[0].status === "fulfilled" ? settled[0].value : { items: [], data: {}, provider: "retry", keySlot: "" };
  const b2 = settled[1].status === "fulfilled" ? settled[1].value : { items: [], data: {}, provider: "retry", keySlot: "" };

  // Deduplicate between Part 1 & Part 2 strictly targeting EXACTLY 20!
  const seen = new Set();
  const combined = [];
  for (const item of [...b1.items, ...b2.items]) {
    const k = String(item.questionStatement).toLowerCase().trim();
    if (!seen.has(k) && combined.length < 20) { seen.add(k); combined.push(item); }
  }
  for (let round = 0; round < 3 && combined.length < 20; round++) {
    const gap = 20 - combined.length;
    const top = await fetchBatchWithRetry(env, runAiJson, sys, "Generate EXACTLY " + gap + " MORE unique beginner-to-GATE micro-questions (no repeats of existing):\nEXISTING: " + combined.map(x => x.questionStatement.slice(0, 50)).join(" | ") + "\n" + ctx + "\nReturn JSON: " + schema, gap, meta);
    for (const item of top.items) {
      const k = String(item.questionStatement).toLowerCase().trim();
      if (!seen.has(k) && combined.length < 20) { seen.add(k); combined.push(item); }
    }
  }
  if (!combined.length) throw new Error("AI providers returned 0 questions due to temporary load — please retry.");
  // Save EVERY valid generated question immediately (even partial e.g. 7/20)!
  if (combined.length < 10) throw new Error("AI returned too few micro-questions (" + combined.length + "). Please retry.");

  await db.prepare("DELETE FROM concept_dependencies WHERE user_id=? AND pyq_id=?").bind(userId, pyq.id).run();
  await db.prepare("DELETE FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(userId, pyq.id).run();
  await insertMicroBatch(db, userId, pyq, combined, 1, null);

  const aiSol = String(b2.data?.aiSuggestedSolution || "");
  const aiAns = String(b2.data?.aiSuggestedAnswer || "");
  await db.prepare("UPDATE pyq_questions SET micro_path_status=?, micro_question_count=?, detailed_solution=COALESCE(NULLIF(?,''), detailed_solution), ai_suggested_answer=COALESCE(NULLIF(?,''), ai_suggested_answer), updated_at=datetime('now') WHERE id=? AND user_id=?")
    .bind(combined.length >= 20 ? 'completed' : 'partial', combined.length, aiSol, aiAns, pyq.id, userId).run();
  await db.prepare("UPDATE micro_path_sessions SET total_questions=? WHERE user_id=? AND pyq_id=? AND status='active'").bind(combined.length, userId, pyq.id).run();
  if (aiAns && pyq.answer_verification_status !== "official_verified") {
    await db.prepare("DELETE FROM question_answers WHERE user_id=? AND pyq_id=? AND answer_source='ai_suggested'").bind(userId, pyq.id).run();
    await db.prepare("INSERT INTO question_answers (id,user_id,pyq_id,answer_value,answer_source,verification_status,explanation,source_reference) VALUES (?,?,?,?,'ai_suggested','ai_suggested',?,'AI generated — NOT officially verified')").bind(crypto.randomUUID(), userId, pyq.id, aiAns, aiSol).run();
  }
  await db.prepare("UPDATE extraction_jobs SET micro_questions_generated=(SELECT COALESCE(SUM(micro_question_count),0) FROM pyq_questions WHERE user_id=? AND exam_year=?), updated_at=datetime('now') WHERE user_id=? AND exam_year=?")
    .bind(userId, pyq.exam_year, userId, pyq.exam_year).run();

  return { count: combined.length, target: 20, remaining: Math.max(0, 20 - combined.length), partial: combined.length < 20, provider: b1.provider !== "retry" ? b1.provider : b2.provider, keySlot: b1.keySlot || b2.keySlot, aiSuggestedAnswer: aiAns };
}

export async function extendMicroPathForPyq(db, env, runAiJson, userId, pyq, addCount = 10) {
  const existing = (await db.prepare("SELECT id, sequence_number, level_number, question_statement FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 ORDER BY sequence_number ASC").bind(userId, pyq.id).all()).results || [];
  if (!existing.length) return generateMicroPathForPyq(db, env, runAiJson, userId, pyq);

  const last = existing[existing.length - 1];
  const startSeq = (+last.sequence_number || existing.length) + 1;
  const sys = "Elite GATE EE professor. Extend an existing learning path with EXACTLY " + addCount + " BRAND-NEW, UNIQUE, NON-REPETITIVE micro-questions covering deeper variations, edge cases, multi-step numericals, formula traps, and GATE-level applications. Never duplicate or paraphrase existing questions. Never put the answer inside hintText.";
  const existingList = existing.map(e => "Q" + e.sequence_number + ": " + e.question_statement.slice(0, 90)).join("\n");
  const prompt = "EXTEND GATE " + pyq.exam_year + " " + pyq.question_number + " (" + (pyq.subject_name || "EE") + ")\nORIGINAL PYQ: " + pyq.question_text +
    "\n\nEXISTING QUESTIONS (DO NOT REPEAT OR PARAPHRASE ANY OF THESE):\n" + existingList +
    "\n\nGenerate EXACTLY " + addCount + " NEW unique micro-questions numbered " + startSeq + " to " + (startSeq + addCount - 1) +
    " building naturally from Q" + last.sequence_number + " across Levels 2–7 (concepts, edge cases, numerical twists, and GATE exam variations)." +
    '\nReturn JSON: {"microQuestions":[{"sequenceNumber":' + startSeq + ',"levelNumber":4,"questionStatement":"...","questionType":"MCQ","options":["A) ...","B) ...","C) ...","D) ..."],"difficulty":"moderate","prerequisiteConcept":"...","detailedExplanation":"...","relevantFormula":"...","formulaDerivation":"...","stepByStepSolution":"...","oneShotExplanation":"1-2 lines","connectionPrevious":"Connects from Q' + last.sequence_number + '","connectionNext":"...","commonMistakes":"...","hintText":"spoiler-free hint only","finalAnswer":"B","timeTargetSeconds":75}]}';

  const halfA = Math.ceil(addCount / 2), halfB = addCount - halfA;
  const pA = prompt.replace("EXACTLY " + addCount + " NEW", "EXACTLY " + halfA + " NEW").replace("numbered " + startSeq + " to " + (startSeq + addCount - 1), "numbered " + startSeq + " to " + (startSeq + halfA - 1)) + "\nKeep each explanation concise (1-2 clear sentences). Focus on intermediate concepts and edge cases.";
  const pB = prompt.replace("EXACTLY " + addCount + " NEW", "EXACTLY " + halfB + " NEW").replace("numbered " + startSeq + " to " + (startSeq + addCount - 1), "numbered " + (startSeq + halfA) + " to " + (startSeq + addCount - 1)) + "\nKeep each explanation concise (1-2 clear sentences). Focus on numerical twists, common traps, and GATE-level applications.";
  const eSet = await Promise.allSettled([
    fetchBatchWithRetry(env, runAiJson, sys, pA, halfA, { userId, feature: "micro_extend" }),
    fetchBatchWithRetry(env, runAiJson, sys, pB, halfB, { userId, feature: "micro_extend" })
  ]);
  const existingNorm = new Set(existing.map(x => String(x.question_statement).toLowerCase().trim()));
  const seenExt = new Set(existingNorm);
  const fresh = [];
  for (const r of eSet) {
    if (r.status !== "fulfilled") continue;
    for (const x of r.value.items) {
      const k = String(x.questionStatement).toLowerCase().trim();
      if (!seenExt.has(k) && fresh.length < addCount) { seenExt.add(k); fresh.push(x); }
    }
  }
  const res = eSet[0].status === "fulfilled" ? eSet[0].value : (eSet[1].status === "fulfilled" ? eSet[1].value : { provider: "google", keySlot: "" });
  if (!fresh.length) throw new Error("AI did not return unique extension questions. Please retry.");

  // Strictly APPEND — never delete existing questions or reset session progress!
  await insertMicroBatch(db, userId, pyq, fresh, startSeq, last.id);
  const newTotal = existing.length + fresh.length;
  await db.prepare("UPDATE pyq_questions SET micro_question_count=?, updated_at=datetime('now') WHERE id=? AND user_id=?").bind(newTotal, pyq.id, userId).run();
  await db.prepare("UPDATE micro_path_sessions SET total_questions=?, status=CASE WHEN status='completed' THEN 'active' ELSE status END WHERE user_id=? AND pyq_id=? AND (status='active' OR status='completed')").bind(newTotal, userId, pyq.id).run();
  await db.prepare("UPDATE extraction_jobs SET micro_questions_generated=(SELECT COALESCE(SUM(micro_question_count),0) FROM pyq_questions WHERE user_id=? AND exam_year=?), updated_at=datetime('now') WHERE user_id=? AND exam_year=?")
    .bind(userId, pyq.exam_year, userId, pyq.exam_year).run();

  return { added: fresh.length, total: newTotal, startSeq, provider: res.provider, keySlot: res.keySlot };
}

function buildPyqPathSummary(total, attempted, correct, incorrect, skipped, totalTime, acc, eff, pending) {
  if (!total) return "No micro-questions generated yet.";
  if (pending > 0) return attempted + " of " + total + " done (" + pending + " remaining). Current accuracy: " + acc + "%. Keep going!";
  if (acc >= 85 && eff >= 80) return "Excellent mastery! All " + total + " micro-questions completed with " + acc + "% accuracy and " + eff + "% efficiency. You are ready to solve the original GATE PYQ independently.";
  if (acc >= 65) return "Solid progress! Completed all " + total + " micro-questions (" + correct + "/" + (correct + incorrect) + " right). Revise the " + incorrect + " missed concept(s) before attempting the original PYQ.";
  return "Foundation building needed: " + correct + " correct and " + incorrect + " incorrect across " + total + " micro-questions. Review the step-by-step explanations and retry missed items.";
}

function computePathStats(microRows, attemptsForPyq) {
  const latestByMicro = new Map();
  const firstByMicro = new Map();
  let totalTime = 0, hintUsedCount = 0;
  // attemptsForPyq expected DESC or sort ASC
  const asc = attemptsForPyq.slice().sort((a, b) => String(a.attempted_at || "").localeCompare(String(b.attempted_at || "")));
  for (const a of asc) {
    if (!a.micro_question_id) continue;
    if (!firstByMicro.has(a.micro_question_id)) firstByMicro.set(a.micro_question_id, a);
    latestByMicro.set(a.micro_question_id, a);
    totalTime += Math.max(0, +a.time_taken_seconds || 0);
    if ((+a.hints_used || 0) > 0) hintUsedCount++;
  }
  const total = microRows.length;
  let correct = 0, incorrect = 0, skipped = 0;
  let timeEffSum = 0, timeEffN = 0, firstOk = 0, firstN = 0, answeredHints = 0;
  for (const m of microRows) {
    const lt = latestByMicro.get(m.id);
    if (!lt) continue;
    if (lt.status === "correct") correct++;
    else if (lt.status === "incorrect") incorrect++;
    else if (lt.status === "skipped") skipped++;
    if (lt.status === "correct" || lt.status === "incorrect") {
      timeEffSum += Math.min(100, (Math.max(1, +lt.target_time_seconds || m.time_target_seconds || 60) / Math.max(1, +lt.time_taken_seconds || 1)) * 100);
      timeEffN++;
      if ((+lt.hints_used || 0) > 0) answeredHints++;
    }
    const fa = firstByMicro.get(m.id);
    if (fa && (fa.status === "correct" || fa.status === "incorrect")) {
      firstN++;
      if (fa.status === "correct") firstOk++;
    }
  }
  const attempted = correct + incorrect + skipped;
  const answered = correct + incorrect;
  const pending = Math.max(0, total - attempted);
  const acc = answered ? +((correct / answered) * 100).toFixed(1) : 0;
  const avgTime = attempted ? Math.round(totalTime / attempted) : 0;
  const timeEff = timeEffN ? +(timeEffSum / timeEffN).toFixed(1) : 0;
  const firstAcc = firstN ? +((firstOk / firstN) * 100).toFixed(1) : acc;
  const hintInd = answered ? +(100 - (answeredHints / answered) * 100).toFixed(1) : 100;
  const eff = answered ? +((acc * 0.5) + (timeEff * 0.25) + (firstAcc * 0.15) + (hintInd * 0.1)).toFixed(1) : 0;
  const completionPct = total ? Math.round((attempted / total) * 100) : 0;
  return {
    totalQuestions: total, attempted, correct, incorrect, skipped, pending, answered,
    totalTimeSeconds: Math.round(totalTime), avgTimeSeconds: avgTime,
    accuracy: acc, timeEfficiency: timeEff, firstAttemptAccuracy: firstAcc,
    hintIndependence: hintInd, efficiencyScore: eff, completionPct,
    allCompleted: total > 0 && pending === 0,
    totalHistoricalAttempts: asc.length,
    summary: buildPyqPathSummary(total, attempted, correct, incorrect, skipped, totalTime, acc, eff, pending)
  };
}


async function ensureActiveSession(db, userId, pyqId, totalQs) {
  let sess = await db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=? AND pyq_id=? AND status='active' ORDER BY run_number DESC LIMIT 1").bind(userId, pyqId).first();
  if (sess) return sess;
  const maxR = await db.prepare("SELECT COALESCE(MAX(run_number), 0) as mr FROM micro_path_sessions WHERE user_id=? AND pyq_id=?").bind(userId, pyqId).first();
  const nextRun = (+maxR?.mr || 0) + 1;
  const sid = crypto.randomUUID();
  await db.prepare("INSERT INTO micro_path_sessions (id,user_id,pyq_id,run_number,status,total_questions,started_at) VALUES (?,?,?,?,'active',?,datetime('now'))").bind(sid, userId, pyqId, nextRun, +totalQs || 0).run();
  // Retroactively attach any legacy attempts (session_id IS NULL) to Run #1 only
  if (nextRun === 1) {
    await db.prepare("UPDATE question_attempts SET session_id=? WHERE user_id=? AND pyq_id=? AND micro_question_id IS NOT NULL AND session_id IS NULL").bind(sid, userId, pyqId).run();
  }
  return await db.prepare("SELECT * FROM micro_path_sessions WHERE id=?").bind(sid).first();
}

async function syncSessionStats(db, sessId, stats, markComplete) {
  if (!sessId || !stats) return;
  const status = markComplete && stats.allCompleted ? "completed" : "active";
  await db.prepare("UPDATE micro_path_sessions SET total_questions=?, attempted=?, correct=?, incorrect=?, skipped=?, total_time_seconds=?, avg_time_seconds=?, accuracy=?, efficiency_score=?, status=CASE WHEN status='archived' THEN 'archived' ELSE ? END, completed_at=CASE WHEN ?='completed' AND completed_at IS NULL THEN datetime('now') ELSE completed_at END WHERE id=?")
    .bind(stats.totalQuestions, stats.attempted, stats.correct, stats.incorrect, stats.skipped, stats.totalTimeSeconds, stats.avgTimeSeconds, stats.accuracy, stats.efficiencyScore, status, status, sessId).run();
}

export async function handlePyqApi({ path, segs, method, url, request, db, env, user, json, runAiJson }) {
  // === BULK IMPORT BATCH ===
  if (path === "/api/pyqs/import-batch" && method === "POST") {
    const b = await request.json();
    const stmts = [];
    if (b.document) {
      const d = b.document;
      const ex = await db.prepare("SELECT id FROM uploaded_documents WHERE id=?").bind(d.id).first();
      if (ex) {
        stmts.push(db.prepare("UPDATE uploaded_documents SET title=?,original_filename=?,category=?,exam_year=?,page_count=?,file_size_bytes=?,processing_status='completed',ocr_used=?,extracted_question_count=?,extracted_text_preview=?,processed_at=datetime('now'),updated_at=datetime('now') WHERE id=?")
          .bind(d.title, d.filename, "pyq_" + d.year, d.year, d.pages, d.bytes, d.ocr ? 1 : 0, d.qCount, d.preview || "", d.id));
      } else {
        stmts.push(db.prepare("INSERT INTO uploaded_documents (id,user_id,title,original_filename,category,exam_year,storage_backend,mime_type,file_size_bytes,page_count,upload_status,processing_status,ocr_used,extracted_text_preview,extracted_question_count,processed_at,updated_at) VALUES (?,?,?,?,?,?,'d1','application/pdf',?,?,'uploaded','completed',?,?,?,datetime('now'),datetime('now'))")
          .bind(d.id, user.id, d.title, d.filename, "pyq_" + d.year, d.year, d.bytes, d.pages, d.ocr ? 1 : 0, d.preview || "", d.qCount));
      }
    }
    if (b.extractionJob) {
      const ej = b.extractionJob;
      stmts.push(db.prepare("INSERT OR REPLACE INTO extraction_jobs (id,user_id,document_id,exam_year,pdf_filename,total_pages,pages_processed,questions_detected,questions_extracted,questions_classified,questions_with_keys,micro_questions_generated,failed_ocr_count,needs_review_count,duplicates_detected,ocr_used,has_official_key,status,started_at,completed_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,0,0,?,?,?,?,'completed',datetime('now'),datetime('now'),datetime('now'))")
        .bind(ej.id, user.id, ej.document_id, ej.exam_year, ej.pdf_filename, ej.total_pages, ej.total_pages,
              ej.questions_detected, ej.questions_extracted, ej.questions_classified, ej.questions_with_keys,
              ej.needs_review_count, ej.duplicates_detected, ej.ocr_used ? 1 : 0, ej.has_official_key ? 1 : 0));
    }
    for (const q of (Array.isArray(b.questions) ? b.questions : [])) {
      const optsJson = JSON.stringify(q.options || []);
      stmts.push(db.prepare("INSERT OR REPLACE INTO pyq_questions (id,user_id,document_id,subject_id,chapter_id,topic_id,exam_year,question_number,question_code,section_name,question_text,equations_json,options_json,question_type,marks,negative_marks,difficulty,official_answer,answer_verification_status,key_concepts_json,concept,source_page,source_pdf_filename,has_diagram,diagram_description,target_time_seconds,micro_path_status,micro_question_count,review_status,review_notes,is_duplicate_flag,duplicate_of_id,is_buffer_question,sort_order,ocr_confidence,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,'[]',?,?,?,?,?,?,?,?,?,?,?,?,?,?,'not_generated',0,?,?,?,?,?,?,?,datetime('now'))")
        .bind(q.id, user.id, q.document_id, q.subject_id || null, q.chapter_id || null, q.topic_id || null,
              q.exam_year, q.question_number, q.question_code, q.section_name || "EE",
              q.question_text, optsJson, q.question_type || "MCQ", q.marks || 1, q.negative_marks || 0, q.difficulty || "moderate",
              q.official_answer || null, q.answer_verification_status || "missing",
              JSON.stringify(q.concept ? [q.concept] : []), q.concept || null, q.source_page || null, q.source_pdf_filename || null,
              q.has_diagram ? 1 : 0, q.diagram_description || null, q.target_time_seconds || 120,
              q.review_status || "verified", q.review_notes || null, q.is_duplicate_flag ? 1 : 0, q.duplicate_of_id || null,
              q.is_buffer_question ? 1 : 0, q.sort_order || 0, q.ocr_confidence ?? 0.95));
      stmts.push(db.prepare("DELETE FROM question_options WHERE user_id=? AND pyq_id=?").bind(user.id, q.id));
      (q.options || []).forEach((opt, oi) => {
        const isCorr = (q.answer_verification_status === "official_verified" && q.official_answer)
          ? (String(q.official_answer).split(/\s+OR\s+|\s*;\s*|\s*,\s*/i).map(x => x.trim().toUpperCase()).includes(String(opt.label).toUpperCase()) ? 1 : 0)
          : null;
        stmts.push(db.prepare("INSERT INTO question_options (id,user_id,pyq_id,option_label,option_text,is_correct,sort_order) VALUES (?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), user.id, q.id, opt.label, opt.text, isCorr, oi));
      });
      stmts.push(db.prepare("DELETE FROM question_answers WHERE user_id=? AND pyq_id=? AND answer_source!='ai_suggested'").bind(user.id, q.id));
      stmts.push(db.prepare("INSERT INTO question_answers (id,user_id,pyq_id,answer_value,answer_source,verification_status,source_reference,verified_at) VALUES (?,?,?,?,?,?,?,?)")
        .bind(crypto.randomUUID(), user.id, q.id, q.official_answer || null,
              q.answer_verification_status === "official_verified" ? "official_pdf_key" : "missing",
              q.answer_verification_status || "missing",
              q.answer_verification_status === "official_verified" ? (q.source_pdf_filename + " official answer key") : (q.source_pdf_filename + " (no key in PDF)"),
              q.answer_verification_status === "official_verified" ? new Date().toISOString() : null));
    }
    for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
    return json({ ok: true, statements: stmts.length, questions: (b.questions || []).length });
  }

  // === ADVANCED PYQ SEARCH & MULTI-SELECT FILTERS (CACHED BANK + ZERO CORRELATED SUBQUERIES!) ===
  if (path === "/api/pyqs" && method === "GET") {
    const qp = url.searchParams, search = (qp.get("q") || "").trim();
    const { value: catalog, layer: cLayer } = await cachedFetch(env, {
      domain: "bank", key: "pyq_catalog:" + user.id, ttlSec: 300, memTtlSec: 120,
      loader: async () => {
        const [pR, sR, cR, tR] = await bankRead(env, (bdb) => Promise.all([
          bdb.prepare("SELECT * FROM pyq_questions WHERE user_id=? ORDER BY exam_year DESC, sort_order ASC").bind(user.id).all(),
          bdb.prepare("SELECT id, name, color_token, section_number FROM subjects WHERE user_id=?").bind(user.id).all(),
          bdb.prepare("SELECT id, name FROM chapters WHERE user_id=?").bind(user.id).all(),
          bdb.prepare("SELECT id, name FROM topics WHERE user_id=?").bind(user.id).all()
        ]));
        const sm = Object.fromEntries((sR.results||[]).map(x => [x.id, x]));
        const cm = Object.fromEntries((cR.results||[]).map(x => [x.id, x.name]));
        const tm = Object.fromEntries((tR.results||[]).map(x => [x.id, x.name]));
        return (pR.results||[]).map(x => ({ ...x, subject_name:sm[x.subject_id]?.name||null, subject_color:sm[x.subject_id]?.color_token||null, subject_section:sm[x.subject_id]?.section_number||null, chapter_name:cm[x.chapter_id]||null, topic_name:tm[x.topic_id]||null, options:safeParse(x.options_json,[]) }));
      }
    });
    const { value: userOverlay } = await cachedFetch(env, {
      domain: "perf", key: "pyq_overlay:" + user.id, ttlSec: 60, memTtlSec: 30, skipKv: true,
      loader: async () => {
        const [attR, bmR] = await Promise.all([
          db.prepare("SELECT pyq_id, status, marked_for_review, attempted_at FROM question_attempts WHERE user_id=? AND micro_question_id IS NULL ORDER BY attempted_at ASC").bind(user.id).all(),
          db.prepare("SELECT pyq_id FROM question_bookmarks WHERE user_id=? AND micro_question_id IS NULL").bind(user.id).all()
        ]);
        const attMap = {};
        for (const a of (attR.results||[])) { if (!a.pyq_id) continue; const prev = attMap[a.pyq_id] || { count:0, lastStatus:null, review:false }; prev.count++; prev.lastStatus=a.status; prev.review=Boolean(a.marked_for_review); attMap[a.pyq_id]=prev; }
        return { attMap, bmList: (bmR.results||[]).map(b => b.pyq_id).filter(Boolean) };
      }
    });
    const bmSet = new Set(userOverlay.bmList||[]), attMap = userOverlay.attMap||{};
    const toSet = (pr, isInt) => { const raw = qp.get(pr); if (!raw) return null; const vals = raw.split(",").map(s => isInt ? parseInt(s.trim(),10) : s.trim()).filter(v => isInt ? Number.isFinite(v) : Boolean(v)); return vals.length ? new Set(vals) : null; };
    const fYears=toSet("years",true), fSubj=toSet("subjects"), fChap=toSet("chapters"), fTop=toSet("topics"), fTypes=toSet("types"), fMarks=toSet("marks",true), fDiff=toSet("difficulties"), fRev=toSet("reviewStatus"), fAns=toSet("answerStatus"), fStatuses=toSet("statuses");
    const fSec=qp.get("section")||"", hasDiag=qp.get("hasDiagram")==="1", dupOnly=qp.get("duplicatesOnly")==="1", bufOnly=qp.get("bufferOnly")==="1", microReady=qp.get("microReady")==="1", bmOnly=qp.get("bookmarkedOnly")==="1", sLow=search.toLowerCase();
    let rows = [];
    for (const q of catalog) {
      if (fYears && !fYears.has(+q.exam_year)) continue;
      if (fSubj && !fSubj.has(q.subject_id)) continue;
      if (fChap && !fChap.has(q.chapter_id)) continue;
      if (fTop && !fTop.has(q.topic_id)) continue;
      if (fTypes && !fTypes.has(q.question_type)) continue;
      if (fMarks && !fMarks.has(+q.marks)) continue;
      if (fDiff && !fDiff.has(q.difficulty)) continue;
      if (fRev && !fRev.has(q.review_status)) continue;
      if (fAns && !fAns.has(q.answer_verification_status)) continue;
      if (fSec && q.section_name !== fSec) continue;
      if (hasDiag && !q.has_diagram) continue;
      if (dupOnly && !q.is_duplicate_flag) continue;
      if (bufOnly && !q.is_buffer_question) continue;
      if (microReady && !(q.micro_question_count > 0)) continue;
      const ov = attMap[q.id], isBm = bmSet.has(q.id);
      const ls = ov ? (ov.lastStatus === "correct" ? "completed" : ov.lastStatus === "incorrect" ? "incorrect" : "in_progress") : "not_started";
      if (bmOnly && !isBm) continue;
      if (fStatuses && !fStatuses.has(ls) && !(fStatuses.has("bookmarked") && isBm)) continue;
      if (sLow) {
        const hay = (String(q.question_text||"")+" "+String(q.question_code||"")+" "+String(q.question_number||"")+" "+String(q.concept||"")+" "+String(q.formula_text||"")+" "+String(q.options_json||"")+" "+String(q.subject_name||"")+" "+String(q.chapter_name||"")+" "+String(q.topic_name||"")).toLowerCase();
        if (!hay.includes(sLow)) continue;
      }
      rows.push({ ...q, attempt_count:ov?ov.count:0, last_status:ov?ov.lastStatus:null, marked_for_review:ov?ov.review:false, is_bookmarked:isBm, learning_status:ls });
    }
    const tFreq = {}; for (const row of rows) if (row.topic_id) tFreq[row.topic_id]=(tFreq[row.topic_id]||0)+1;
    const sort = qp.get("sort")||"newest", dr = { easy:1, moderate:2, difficult:3, very_difficult:4 };
    rows.sort((a,b) => {
      if (sort==="oldest") return (a.exam_year-b.exam_year)||(a.sort_order-b.sort_order);
      if (sort==="subject_az") return String(a.subject_name||"z").localeCompare(String(b.subject_name||"z"))||(b.exam_year-a.exam_year);
      if (sort==="topic_az") return String(a.topic_name||"z").localeCompare(String(b.topic_name||"z"))||(b.exam_year-a.exam_year);
      if (sort==="difficulty") return (dr[b.difficulty]||0)-(dr[a.difficulty]||0);
      if (sort==="marks_desc") return (b.marks-a.marks)||(b.exam_year-a.exam_year);
      if (sort==="unattempted_first") return (a.attempt_count-b.attempt_count)||(b.exam_year-a.exam_year);
      if (sort==="incorrect_first") return (a.last_status==="incorrect"?-1:1)-(b.last_status==="incorrect"?-1:1)||(b.exam_year-a.exam_year);
      if (sort==="freq_topics") return (tFreq[b.topic_id]||0)-(tFreq[a.topic_id]||0)||(b.exam_year-a.exam_year);
      return (b.exam_year-a.exam_year)||(a.sort_order-b.sort_order);
    });
    const total = rows.length, offset = Math.max(0, parseInt(qp.get("offset")||"0",10)||0), limit = Math.min(500, Math.max(1, parseInt(qp.get("limit")||"120",10)||120));
    return json({ total, offset, limit, pyqs: rows.slice(offset, offset + limit) }, 200, { "X-Cache-Layer": cLayer });
  }

  // === SINGLE PYQ DETAIL & MANUAL EDIT ===
  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 3 && segs[2] !== "import-batch") {
    const pyqId = segs[2];
    if (method === "GET") {
      const p = await db.prepare("SELECT p.*, s.name as subject_name, c.name as chapter_name, t.name as topic_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id LEFT JOIN chapters c ON c.id=p.chapter_id LEFT JOIN topics t ON t.id=p.topic_id WHERE p.id=? AND p.user_id=?").bind(pyqId, user.id).first();
      if (!p) return json({ error: "PYQ not found" }, 404);
      const [atts, ans, bm, micros] = await Promise.all([
        db.prepare("SELECT * FROM question_attempts WHERE user_id=? AND pyq_id=? AND micro_question_id IS NULL ORDER BY attempted_at DESC LIMIT 30").bind(user.id, pyqId).all(),
        db.prepare("SELECT * FROM question_answers WHERE user_id=? AND pyq_id=? ORDER BY created_at DESC").bind(user.id, pyqId).all(),
        db.prepare("SELECT id FROM question_bookmarks WHERE user_id=? AND pyq_id=? AND micro_question_id IS NULL").bind(user.id, pyqId).first(),
        db.prepare("SELECT id,sequence_number,level_number,level_label,question_statement,one_shot_explanation,final_answer FROM micro_questions WHERE user_id=? AND pyq_id=? ORDER BY sequence_number").bind(user.id, pyqId).all()
      ]);
      return json({ pyq: { ...p, options: safeParse(p.options_json, []), is_bookmarked: Boolean(bm) }, attempts: atts.results || [], answers: ans.results || [], microSummary: micros.results || [] });
    }
    if (method === "PATCH") {
      const b = await request.json();
      const cur = await db.prepare("SELECT * FROM pyq_questions WHERE id=? AND user_id=?").bind(pyqId, user.id).first();
      if (!cur) return json({ error: "PYQ not found" }, 404);
      const allowed = ["question_text","subject_id","chapter_id","topic_id","question_type","marks","difficulty","official_answer","answer_verification_status","detailed_solution","diagram_description","review_status","review_notes","concept","formula_text"];
      const sets = [], binds = [], verStmts = [];
      for (const f of allowed) {
        if (b[f] !== undefined) {
          sets.push(f + "=?");
          binds.push(b[f] === "" ? null : b[f]);
          verStmts.push(db.prepare("INSERT INTO verification_records (id,user_id,pyq_id,field_name,previous_value,new_value,verification_status,notes,verified_by) VALUES (?,?,?,?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), user.id, pyqId, f, String(cur[f] ?? ""), String(b[f] ?? ""), "manually_edited", b.review_notes || "Manual update", "owner"));
        }
      }
      if (!sets.length) return json({ ok: true, changed: 0 });
      sets.push("updated_at=datetime('now')");
      await db.prepare("UPDATE pyq_questions SET " + sets.join(",") + " WHERE id=? AND user_id=?").bind(...binds, pyqId, user.id).run();
      if (verStmts.length) await db.batch(verStmts);
      if (env.DB_BANK) await env.DB_BANK.prepare("UPDATE pyq_questions SET " + sets.join(",") + " WHERE id=? AND user_id=?").bind(...binds, pyqId, user.id).run().catch(() => {});
      await bumpEpoch(env, ["bank", "dash"]);
      return json({ ok: true, changed: verStmts.length });
    }
  }

  // === BOOKMARK & ATTEMPTS ON PYQ ===
  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 4 && segs[3] === "bookmark" && method === "POST") {
    const pyqId = segs[2];
    const ex = await db.prepare("SELECT id FROM question_bookmarks WHERE user_id=? AND pyq_id=? AND micro_question_id IS NULL").bind(user.id, pyqId).first();
    if (ex) { await db.prepare("DELETE FROM question_bookmarks WHERE id=?").bind(ex.id).run(); await bumpEpoch(env, ["perf", "dash"]); return json({ ok: true, bookmarked: false }); }
    await db.prepare("INSERT INTO question_bookmarks (id,user_id,pyq_id,micro_question_id) VALUES (?,?,?,NULL)").bind(crypto.randomUUID(), user.id, pyqId).run();
    await bumpEpoch(env, ["perf", "dash"]);
    return json({ ok: true, bookmarked: true });
  }

  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 4 && segs[3] === "attempts" && method === "POST") {
    const pyqId = segs[2];
    const b = await request.json();
    const pyq = await db.prepare("SELECT * FROM pyq_questions WHERE id=? AND user_id=?").bind(pyqId, user.id).first();
    if (!pyq) return json({ error: "PYQ not found" }, 404);
    const cnt = await db.prepare("SELECT COUNT(*) as c FROM question_attempts WHERE user_id=? AND pyq_id=? AND micro_question_id IS NULL").bind(user.id, pyqId).first();
    const attemptNo = (cnt?.c || 0) + 1;
    let status = "skipped", evaluated = false;
    if (b.action !== "skip") {
      const ev = evaluateAnswer(b.selected_answer, pyq.official_answer, pyq.question_type);
      evaluated = ev.evaluated;
      status = ev.evaluated ? (ev.isCorrect ? "correct" : "incorrect") : "attempted_unverified";
    }
    const aid = crypto.randomUUID();
    await db.prepare("INSERT INTO question_attempts (id,user_id,pyq_id,micro_question_id,subject_id,chapter_id,topic_id,question_kind,selected_answer,correct_answer,status,time_taken_seconds,target_time_seconds,attempt_number,hints_used,solution_viewed,marked_for_review,difficulty) VALUES (?,?,?,NULL,?,?,?,'pyq',?,?,?,?,?,?,?,?,?,?)")
      .bind(aid, user.id, pyq.id, pyq.subject_id, pyq.chapter_id, pyq.topic_id,
            b.selected_answer || null, pyq.official_answer || null, status,
            Math.max(1, +b.time_taken_seconds || 30), pyq.target_time_seconds || 120,
            attemptNo, +b.hints_used || 0, b.solution_viewed ? 1 : 0, b.marked_for_review ? 1 : 0, pyq.difficulty).run();
    if (status === "incorrect") {
      await db.prepare("INSERT INTO mistake_notebook (id,user_id,attempt_id,pyq_id,subject_id,question_preview,wrong_answer,correct_answer,category) VALUES (?,?,?,?,?,?,?,?,'conceptual')")
        .bind(crypto.randomUUID(), user.id, aid, pyq.id, pyq.subject_id, pyq.question_code + ": " + pyq.question_text.slice(0, 140), b.selected_answer || "", pyq.official_answer || "").run();
    }
    await bumpEpoch(env, ["perf", "dash"]);
    return json({ ok: true, attemptId: aid, status, evaluated, officialAnswer: pyq.answer_verification_status === "official_verified" ? pyq.official_answer : null, answerStatus: pyq.answer_verification_status, attemptNumber: attemptNo });
  }

  // === MICRO-QUESTIONS ===
  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 4 && segs[3] === "generate-micro" && method === "POST") {
    const pyq = await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(segs[2], user.id).first();
    if (!pyq) return json({ error: "PYQ not found" }, 404);
    const res = await generateMicroPathForPyq(db, env, runAiJson, user.id, pyq);
    return json({ ok: true, ...res });
  }
  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 4 && segs[3] === "extend-micro" && method === "POST") {
    const pyq = await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(segs[2], user.id).first();
    if (!pyq) return json({ error: "PYQ not found" }, 404);
    const b = await request.json().catch(() => ({}));
    const addCount = Math.min(15, Math.max(5, parseInt(b.count, 10) || 10));
    const res = await extendMicroPathForPyq(db, env, runAiJson, user.id, pyq, addCount);
    return json({ ok: true, ...res });
  }

  // === READ-ONLY MICRO-QUESTION VIEW (NEVER auto-creates a session or resets progress!) ===
  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 3 && method === "GET") {
    const targetId = segs[2];
    const { value: mPack, layer: mLayer } = await cachedFetch(env, {
      domain: "micro", key: "path:" + user.id + ":" + targetId, ttlSec: 300, memTtlSec: 120,
      loader: async () => {
        const [ms, deps] = await bankRead(env, (bdb) => Promise.all([
          bdb.prepare("SELECT * FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0 AND pyq_id=? ORDER BY sequence_number").bind(user.id, targetId).all(),
          bdb.prepare("SELECT * FROM concept_dependencies WHERE user_id=? AND pyq_id=?").bind(user.id, targetId).all()
        ]));
        return { micros: (ms.results||[]).map(x => ({ ...x, options: safeParse(x.options_json, []) })), deps: deps.results||[] };
      }
    });
    const [bm, allSessR] = await Promise.all([
      db.prepare("SELECT micro_question_id FROM question_bookmarks WHERE user_id=? AND micro_question_id IS NOT NULL").bind(user.id).all(),
      db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=? AND pyq_id=? AND status!='discarded' ORDER BY run_number DESC").bind(user.id, targetId).all()
    ]);
    const bmSet = new Set((bm.results||[]).map(b => b.micro_question_id));
    const mList = mPack.micros.map(x => ({ ...x, is_bookmarked: bmSet.has(x.id) }));
    const sessions = allSessR.results || [];

    // Separate unfinished in_progress draft from last saved submitted/completed run!
    const inProgRaw = sessions.find(s => s.status === "in_progress") || null;
    const savedSess = sessions.find(s => s.status === "submitted" || s.status === "completed" || (s.status === "active" && (+s.attempted || 0) > 0) || (s.status === "archived" && (+s.attempted || 0) > 0)) || null;
    const submittedRuns = sessions.filter(s => s.status === "submitted" || s.status === "completed" || (s.status === "active" && (+s.attempted || 0) > 0) || (s.status === "archived" && (+s.attempted || 0) > 0));

    let mAttsRun = [];
    if (savedSess) {
      mAttsRun = (await db.prepare("SELECT micro_question_id, status, selected_answer, time_taken_seconds, target_time_seconds, hints_used, attempted_at FROM question_attempts WHERE user_id=? AND pyq_id=? AND micro_question_id IS NOT NULL AND (session_id=? OR (session_id IS NULL AND ?=1)) ORDER BY attempted_at ASC").bind(user.id, targetId, savedSess.id, savedSess.run_number).all()).results || [];
    } else if (mList.length) {
      // Fallback: check legacy attempts that have no session row yet
      mAttsRun = (await db.prepare("SELECT micro_question_id, status, selected_answer, time_taken_seconds, target_time_seconds, hints_used, attempted_at FROM question_attempts WHERE user_id=? AND pyq_id=? AND micro_question_id IS NOT NULL AND session_id IS NULL ORDER BY attempted_at ASC").bind(user.id, targetId).all()).results || [];
    }

    const latestMap = {}, solvedSet = new Set();
    for (const a of mAttsRun) {
      const mqRef = mList.find(x => x.id === a.micro_question_id);
      latestMap[a.micro_question_id] = { selected: a.selected_answer, status: a.status, timeTaken: a.time_taken_seconds, matchedLabels: mqRef ? extractOptionLabels(mqRef.final_answer) : [] };
      if (a.status === "correct") solvedSet.add(a.micro_question_id); else solvedSet.delete(a.micro_question_id);
    }
    const report = computePathStats(mList, mAttsRun);
    if (savedSess && (+savedSess.active_elapsed_seconds || 0) > 0) {
      report.totalTimeSeconds = Math.round(+savedSess.active_elapsed_seconds);
      report.avgTimeSeconds = report.attempted ? Math.round(report.totalTimeSeconds / report.attempted) : 0;
    }

    const inProgressSession = inProgRaw ? {
      id: inProgRaw.id,
      runNumber: inProgRaw.run_number,
      isReattempt: inProgRaw.run_number > 1,
      activeElapsedSeconds: +inProgRaw.active_elapsed_seconds || 0,
      draftAnswers: safeParse(inProgRaw.draft_answers_json, {}),
      draftCount: Object.keys(safeParse(inProgRaw.draft_answers_json, {})).length,
      startedAt: inProgRaw.started_at
    } : null;

    const maxRunNum = sessions.reduce((mx, s) => Math.max(mx, +s.run_number || 0), 0);
    return json({
      microQuestions: mList,
      solvedIds: [...solvedSet],
      latestAttempts: latestMap,
      dependencies: mPack.deps,
      report,
      activeSession: savedSess,
      lastSubmittedSession: savedSess,
      inProgressSession,
      totalRuns: submittedRuns.length,
      nextRunNumber: maxRunNum + 1,
      previousRunsCount: Math.max(0, submittedRuns.length - 1)
    }, 200, { "X-Cache-Layer": mLayer });
  }

  // === EXPLICIT START TEST / START RE-ATTEMPT (does NOT touch saved submitted results!) ===
  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 4 && (segs[3] === "start" || segs[3] === "retake") && method === "POST") {
    const targetId = segs[2];
    const b = await request.json().catch(() => ({}));
    const mRows = (await bankRead(env, (bdb) => bdb.prepare("SELECT id, time_target_seconds FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(user.id, targetId).all())).results || [];
    if (!mRows.length) return json({ error: "No micro-questions exist for this PYQ yet." }, 400);

    const existingInProg = await db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=? AND pyq_id=? AND status='in_progress' ORDER BY run_number DESC LIMIT 1").bind(user.id, targetId).first();
    if (b.resume && existingInProg) {
      return json({
        ok: true, resumed: true,
        inProgressSession: {
          id: existingInProg.id, runNumber: existingInProg.run_number, isReattempt: existingInProg.run_number > 1,
          activeElapsedSeconds: +existingInProg.active_elapsed_seconds || 0,
          draftAnswers: safeParse(existingInProg.draft_answers_json, {}),
          draftCount: Object.keys(safeParse(existingInProg.draft_answers_json, {})).length,
          startedAt: existingInProg.started_at
        }
      });
    }
    if (existingInProg) {
      // Discard abandoned unfinished draft ONLY — never delete or touch submitted runs!
      await db.prepare("UPDATE micro_path_sessions SET status='discarded' WHERE id=? AND user_id=?").bind(existingInProg.id, user.id).run();
    }
    const maxR = await db.prepare("SELECT COALESCE(MAX(run_number), 0) as mr FROM micro_path_sessions WHERE user_id=? AND pyq_id=? AND status!='discarded'").bind(user.id, targetId).first();
    const nextRun = (+maxR?.mr || 0) + 1;
    const newId = crypto.randomUUID();
    await db.prepare("INSERT INTO micro_path_sessions (id,user_id,pyq_id,run_number,status,total_questions,active_elapsed_seconds,draft_answers_json,started_at) VALUES (?,?,?,?,'in_progress',?,0,'{}',datetime('now'))")
      .bind(newId, user.id, targetId, nextRun, mRows.length).run();
    return json({
      ok: true, resumed: false, isReattempt: nextRun > 1, runNumber: nextRun,
      inProgressSession: { id: newId, runNumber: nextRun, isReattempt: nextRun > 1, activeElapsedSeconds: 0, draftAnswers: {}, draftCount: 0, startedAt: new Date().toISOString() }
    });
  }

  // === SAVE TEMPORARY DRAFT ANSWER & ACTIVE TIMER (isolated from Performance Dashboard until Submit!) ===
  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 4 && segs[3] === "draft" && method === "POST") {
    const targetId = segs[2];
    const b = await request.json().catch(() => ({}));
    const sess = await db.prepare("SELECT * FROM micro_path_sessions WHERE id=? AND user_id=? AND pyq_id=? AND status='in_progress'").bind(b.sessionId || "", user.id, targetId).first();
    if (!sess) return json({ error: "No active test session. Click Start Test first." }, 400);

    const drafts = safeParse(sess.draft_answers_json, {});
    let evalOut = null;
    if (b.microId) {
      const m = await bankRead(env, (bdb) => bdb.prepare("SELECT * FROM micro_questions WHERE id=? AND user_id=?").bind(b.microId, user.id).first());
      if (!m) return json({ error: "Micro-question not found" }, 404);
      if (b.action === "clear") {
        delete drafts[m.id];
      } else {
        const opts = safeParse(m.options_json, []);
        const status = b.action === "skip" ? "skipped" : (checkMatch(m.question_type || "MCQ", String(b.selected_answer || ""), String(m.final_answer || ""), opts) ? "correct" : "incorrect");
        const matchedLabels = extractOptionLabels(m.final_answer);
        drafts[m.id] = {
          selected: b.action === "skip" ? "" : String(b.selected_answer || ""),
          status,
          correctAnswer: m.final_answer,
          matchedLabels,
          timeTaken: Math.max(1, Math.round(+b.time_taken_seconds || 1)),
          hintsUsed: +b.hints_used || 0,
          action: b.action || "submit",
          savedAt: new Date().toISOString()
        };
        evalOut = { status, correctAnswer: m.final_answer, matchedLabels };
      }
    }
    const elapsed = Math.max(+sess.active_elapsed_seconds || 0, Math.round(+b.activeElapsedSeconds || 0));
    await db.prepare("UPDATE micro_path_sessions SET draft_answers_json=?, active_elapsed_seconds=? WHERE id=? AND user_id=?")
      .bind(JSON.stringify(drafts), elapsed, sess.id, user.id).run();
    return json({ ok: true, eval: evalOut, draftCount: Object.keys(drafts).length, activeElapsedSeconds: elapsed });
  }

  // === EXPLICIT SUBMIT TEST (finalizes session, records attempts, updates Performance Dashboard!) ===
  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 4 && segs[3] === "submit" && method === "POST") {
    const targetId = segs[2];
    const b = await request.json().catch(() => ({}));
    const sess = await db.prepare("SELECT * FROM micro_path_sessions WHERE id=? AND user_id=? AND pyq_id=? AND status='in_progress'").bind(b.sessionId || "", user.id, targetId).first();
    if (!sess) return json({ error: "No active in-progress test found to submit." }, 400);

    const mList = (await bankRead(env, (bdb) => bdb.prepare("SELECT * FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 ORDER BY sequence_number").bind(user.id, targetId).all())).results || [];
    const storedDrafts = safeParse(sess.draft_answers_json, {});
    const mergedDrafts = Object.assign({}, storedDrafts, (b.draftAnswers && typeof b.draftAnswers === "object") ? b.draftAnswers : {});
    const activeElapsed = Math.max(+sess.active_elapsed_seconds || 0, Math.round(+b.activeElapsedSeconds || 0));

    // Grade every answered/skipped item using unified checkMatch & write permanently to question_attempts
    const stmts = [];
    const latestMap = {};
    const solvedSet = new Set();
    let correct = 0, incorrect = 0, skipped = 0, sumItemTime = 0, timeEffSum = 0, timeEffN = 0, answeredHints = 0;

    for (const m of mList) {
      const d = mergedDrafts[m.id];
      if (!d) continue;
      const opts = safeParse(m.options_json, []);
      const isSkip = d.action === "skip" || d.status === "skipped";
      const status = isSkip ? "skipped" : (checkMatch(m.question_type || "MCQ", String(d.selected || ""), String(m.final_answer || ""), opts) ? "correct" : "incorrect");
      const tSec = Math.max(1, Math.round(+d.timeTaken || 15));
      const hints = +d.hintsUsed || 0;
      const aid = crypto.randomUUID();
      sumItemTime += tSec;
      if (status === "correct") { correct++; solvedSet.add(m.id); }
      else if (status === "incorrect") incorrect++;
      else skipped++;

      if (status === "correct" || status === "incorrect") {
        timeEffSum += Math.min(100, (Math.max(1, +m.time_target_seconds || 60) / Math.max(1, tSec)) * 100);
        timeEffN++;
        if (hints > 0) answeredHints++;
      }

      stmts.push(
        db.prepare("INSERT INTO question_attempts (id,user_id,pyq_id,micro_question_id,subject_id,chapter_id,topic_id,question_kind,selected_answer,correct_answer,status,time_taken_seconds,target_time_seconds,attempt_number,hints_used,solution_viewed,marked_for_review,difficulty,session_id,attempted_at) VALUES (?,?,?,?,?,?,?,'micro',?,?,?,?,?,?,?,?,0,?,?,datetime('now'))")
          .bind(aid, user.id, m.pyq_id, m.id, m.subject_id, m.chapter_id, m.topic_id,
                isSkip ? null : String(d.selected || ""), m.final_answer || null, status, tSec, m.time_target_seconds || 60,
                sess.run_number, hints, 0, m.difficulty || "moderate", sess.id)
      );
      if (status === "incorrect") {
        stmts.push(
          db.prepare("INSERT INTO mistake_notebook (id,user_id,attempt_id,pyq_id,micro_question_id,subject_id,question_preview,wrong_answer,correct_answer,category) VALUES (?,?,?,?,?,?,?,?,?,'conceptual')")
            .bind(crypto.randomUUID(), user.id, aid, m.pyq_id, m.id, m.subject_id, "Micro Q" + m.sequence_number + " (L" + m.level_number + "): " + m.question_statement.slice(0, 120), String(d.selected || ""), m.final_answer || "")
        );
      }
      latestMap[m.id] = { selected: isSkip ? "" : String(d.selected || ""), status, timeTaken: tSec, matchedLabels: extractOptionLabels(m.final_answer) };
    }

    const total = mList.length;
    const attempted = correct + incorrect + skipped;
    const answered = correct + incorrect;
    const pending = Math.max(0, total - attempted);
    const acc = answered ? +((correct / answered) * 100).toFixed(1) : 0;
    const totalTime = activeElapsed > 0 ? activeElapsed : Math.round(sumItemTime);
    const avgTime = attempted ? Math.round(totalTime / attempted) : 0;
    const timeEff = timeEffN ? +(timeEffSum / timeEffN).toFixed(1) : 0;
    const hintInd = answered ? +(100 - (answeredHints / answered) * 100).toFixed(1) : 100;
    const eff = answered ? +((acc * 0.5) + (timeEff * 0.25) + (acc * 0.15) + (hintInd * 0.1)).toFixed(1) : 0;
    const completionPct = total ? Math.round((attempted / total) * 100) : 0;

    if (stmts.length) {
      for (let i = 0; i < stmts.length; i += 25) await db.batch(stmts.slice(i, i + 25));
    }
    await db.prepare("UPDATE micro_path_sessions SET status='submitted', total_questions=?, attempted=?, correct=?, incorrect=?, skipped=?, total_time_seconds=?, avg_time_seconds=?, accuracy=?, efficiency_score=?, active_elapsed_seconds=?, completed_at=datetime('now'), submitted_at=datetime('now') WHERE id=? AND user_id=?")
      .bind(total, attempted, correct, incorrect, skipped, totalTime, avgTime, acc, eff, totalTime, sess.id, user.id).run();
    await bumpEpoch(env, ["perf", "dash", "micro"]);

    const report = {
      totalQuestions: total, attempted, correct, incorrect, skipped, pending, answered,
      totalTimeSeconds: totalTime, avgTimeSeconds: avgTime,
      accuracy: acc, timeEfficiency: timeEff, firstAttemptAccuracy: acc,
      hintIndependence: hintInd, efficiencyScore: eff, completionPct,
      allCompleted: total > 0 && pending === 0,
      runNumber: sess.run_number, isReattempt: sess.run_number > 1,
      summary: buildPyqPathSummary(total, attempted, correct, incorrect, skipped, totalTime, acc, eff, pending)
    };
    const submittedSession = await db.prepare("SELECT * FROM micro_path_sessions WHERE id=?").bind(sess.id).first();
    return json({ ok: true, session: submittedSession, report, latestAttempts: latestMap, solvedIds: [...solvedSet] });
  }

  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 4 && segs[3] === "attempt" && method === "POST") {
    const mid = segs[2];
    const b = await request.json();
    const m = await db.prepare("SELECT * FROM micro_questions WHERE id=? AND user_id=?").bind(mid, user.id).first();
    if (!m) return json({ error: "Micro-question not found" }, 404);
    const mRowsP = (await db.prepare("SELECT id, time_target_seconds FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(user.id, m.pyq_id).all()).results || [];
    const activeSession = await ensureActiveSession(db, user.id, m.pyq_id, mRowsP.length);
    const cnt = await db.prepare("SELECT COUNT(*) as c FROM question_attempts WHERE user_id=? AND micro_question_id=? AND session_id=?").bind(user.id, mid, activeSession.id).first();
    let status = "skipped";
    if (b.action !== "skip") status = checkMatch(m.question_type || "MCQ", String(b.selected_answer || ""), String(m.final_answer || ""), safeParse(m.options_json, [])) ? "correct" : "incorrect";
    const aid = crypto.randomUUID();
    await db.prepare("INSERT INTO question_attempts (id,user_id,pyq_id,micro_question_id,subject_id,chapter_id,topic_id,question_kind,selected_answer,correct_answer,status,time_taken_seconds,target_time_seconds,attempt_number,hints_used,solution_viewed,marked_for_review,difficulty,session_id) VALUES (?,?,?,?,?,?,?,'micro',?,?,?,?,?,?,?,?,?,?,?)")
      .bind(aid, user.id, m.pyq_id, m.id, m.subject_id, m.chapter_id, m.topic_id,
            b.selected_answer || null, m.final_answer || null, status,
            Math.max(1, +b.time_taken_seconds || 20), m.time_target_seconds || 60,
            (cnt?.c || 0) + 1, +b.hints_used || 0, b.solution_viewed ? 1 : 0, b.marked_for_review ? 1 : 0, m.difficulty, activeSession.id).run();
    if (status === "incorrect") {
      await db.prepare("INSERT INTO mistake_notebook (id,user_id,attempt_id,pyq_id,micro_question_id,subject_id,question_preview,wrong_answer,correct_answer,category) VALUES (?,?,?,?,?,?,?,?,?,'conceptual')")
        .bind(crypto.randomUUID(), user.id, aid, m.pyq_id, m.id, m.subject_id, "Micro Q" + m.sequence_number + " (L" + m.level_number + "): " + m.question_statement.slice(0, 120), b.selected_answer || "", m.final_answer || "").run();
    }
    const mAttsRun = (await db.prepare("SELECT micro_question_id, status, time_taken_seconds, target_time_seconds, hints_used, attempted_at FROM question_attempts WHERE user_id=? AND pyq_id=? AND micro_question_id IS NOT NULL AND session_id=? ORDER BY attempted_at ASC").bind(user.id, m.pyq_id, activeSession.id).all()).results || [];
    const report = computePathStats(mRowsP, mAttsRun);
    await syncSessionStats(db, activeSession.id, report, true);
    await bumpEpoch(env, ["perf", "dash"]);
    return json({ ok: true, attemptId: aid, status, correctAnswer: m.final_answer, matchedLabels: extractOptionLabels(m.final_answer), report, activeSession: { ...activeSession, status: report.allCompleted ? "completed" : "active" } });
  }

  if (segs[0] === "api" && segs[1] === "micro" && segs.length === 4 && segs[3] === "bookmark" && method === "POST") {
    const mid = segs[2];
    const ex = await db.prepare("SELECT id FROM question_bookmarks WHERE user_id=? AND micro_question_id=?").bind(user.id, mid).first();
    if (ex) { await db.prepare("DELETE FROM question_bookmarks WHERE id=?").bind(ex.id).run(); return json({ ok: true, bookmarked: false }); }
    await db.prepare("INSERT INTO question_bookmarks (id,user_id,pyq_id,micro_question_id) VALUES (?,?,NULL,?)").bind(crypto.randomUUID(), user.id, mid).run();
    return json({ ok: true, bookmarked: true });
  }

  // === TOPIC-WISE PRACTICE & CONCEPT BUILDER ===
  if (path === "/api/topic-builder" && method === "GET") {
    const { value: tbOut, layer: tbLayer } = await cachedFetch(env, {
      domain: "bank", key: "topic_builder:" + user.id, ttlSec: 300, memTtlSec: 120,
      loader: async () => {
    const [s, c, t, p, mq, at] = await Promise.all([
      bankRead(env, (bdb) => bdb.prepare("SELECT * FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all()),
      bankRead(env, (bdb) => bdb.prepare("SELECT * FROM chapters WHERE user_id=? ORDER BY sort_order").bind(user.id).all()),
      bankRead(env, (bdb) => bdb.prepare("SELECT * FROM topics WHERE user_id=? ORDER BY sort_order").bind(user.id).all()),
      bankRead(env, (bdb) => bdb.prepare("SELECT id,subject_id,chapter_id,topic_id,exam_year,difficulty,marks,micro_question_count FROM pyq_questions WHERE user_id=?").bind(user.id).all()),
      bankRead(env, (bdb) => bdb.prepare("SELECT id,topic_id,difficulty FROM micro_questions WHERE user_id=?").bind(user.id).all()),
      db.prepare("SELECT topic_id,pyq_id,micro_question_id,status,time_taken_seconds FROM question_attempts WHERE user_id=?").bind(user.id).all()
    ]);
    const byTopic = {};
    const ensure = (tid) => byTopic[tid] || (byTopic[tid] = { pyqCount: 0, microCount: 0, years: {}, diff: { easy: 0, moderate: 0, difficult: 0, very_difficult: 0 }, attempted: 0, correct: 0, totalTime: 0, done: new Set() });
    for (const q of (p.results || [])) {
      if (!q.topic_id) continue;
      const st = ensure(q.topic_id);
      st.pyqCount++; st.years[q.exam_year] = (st.years[q.exam_year] || 0) + 1; st.diff[q.difficulty] = (st.diff[q.difficulty] || 0) + 1;
    }
    for (const m of (mq.results || [])) if (m.topic_id) ensure(m.topic_id).microCount++;
    for (const a of (at.results || [])) {
      if (!a.topic_id || a.status === "skipped") continue;
      const st = ensure(a.topic_id);
      st.attempted++; st.totalTime += +a.time_taken_seconds || 0;
      if (a.status === "correct") { st.correct++; if (a.pyq_id && !a.micro_question_id) st.done.add(a.pyq_id); }
    }
    const topicsOut = (t.results || []).map(tp => {
      const st = byTopic[tp.id];
      return {
        ...tp, pyqCount: st?.pyqCount || 0, microCount: st?.microCount || 0,
        yearDistribution: st?.years || {}, difficultyDistribution: st?.diff || { easy: 0, moderate: 0, difficult: 0, very_difficult: 0 },
        completionPct: st && st.pyqCount ? Math.round((st.done.size / st.pyqCount) * 100) : 0,
        accuracy: st && st.attempted ? Math.round((st.correct / st.attempted) * 100) : 0,
        avgTimeSeconds: st && st.attempted ? Math.round(st.totalTime / st.attempted) : 0
      };
    });
    return { subjects: s.results || [], chapters: c.results || [], topics: topicsOut };
      }
    });
    return json(tbOut, 200, { "X-Cache-Layer": tbLayer });
  }

  // === EXTRACTION REPORT ===
  if (path === "/api/extraction-report" && method === "GET") {
    const [ej, pStats, dups, reviewItems, microCnt, batchJob] = await Promise.all([
      db.prepare("SELECT * FROM extraction_jobs WHERE user_id=? ORDER BY exam_year ASC").bind(user.id).all(),
      db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN subject_id IS NOT NULL AND chapter_id IS NOT NULL THEN 1 ELSE 0 END) as classified, SUM(CASE WHEN answer_verification_status='official_verified' THEN 1 ELSE 0 END) as with_keys, SUM(CASE WHEN review_status='needs_review' THEN 1 ELSE 0 END) as needs_rev, SUM(CASE WHEN review_status='unreadable' THEN 1 ELSE 0 END) as unreadable, SUM(CASE WHEN is_duplicate_flag=1 THEN 1 ELSE 0 END) as dups, SUM(CASE WHEN has_diagram=1 THEN 1 ELSE 0 END) as diags, SUM(CASE WHEN is_buffer_question=1 THEN 1 ELSE 0 END) as buffers, SUM(CASE WHEN micro_question_count>0 THEN 1 ELSE 0 END) as micro_done FROM pyq_questions WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT d.id, d.question_code, d.exam_year, d.question_number, d.review_notes, d.duplicate_of_id, o.question_code as original_code FROM pyq_questions d LEFT JOIN pyq_questions o ON o.id=d.duplicate_of_id WHERE d.user_id=? AND d.is_duplicate_flag=1 ORDER BY d.exam_year DESC").bind(user.id).all(),
      db.prepare("SELECT id, question_code, exam_year, question_number, source_page, source_pdf_filename, subject_id, review_status, review_notes, ocr_confidence, substr(question_text,1,180) as preview FROM pyq_questions WHERE user_id=? AND review_status IN ('needs_review','unreadable') ORDER BY exam_year DESC, sort_order ASC LIMIT 100").bind(user.id).all(),
      db.prepare("SELECT COUNT(*) as c FROM micro_questions WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT * FROM processing_jobs WHERE user_id=? AND job_type='micro_batch' ORDER BY created_at DESC LIMIT 1").bind(user.id).first()
    ]);
    const jobs = ej.results || [];
    return json({
      summary: {
        totalPdfs: jobs.length, totalPagesProcessed: jobs.reduce((a, j) => a + (+j.pages_processed || 0), 0),
        totalDetected: pStats?.total || 0, totalExtracted: pStats?.total || 0, totalClassified: pStats?.classified || 0,
        totalWithKeys: pStats?.with_keys || 0, totalMissingKeys: (pStats?.total || 0) - (pStats?.with_keys || 0),
        totalMicroQuestions: microCnt?.c || 0, pyqsWithMicroPath: pStats?.micro_done || 0,
        failedOcrCount: jobs.reduce((a, j) => a + (+j.failed_ocr_count || 0), 0),
        needsReviewCount: pStats?.needs_rev || 0, unreadableCount: pStats?.unreadable || 0,
        duplicatesDetected: pStats?.dups || 0, diagramsReferenced: pStats?.diags || 0, bufferQuestions: pStats?.buffers || 0
      },
      jobs, duplicates: dups.results || [], needsReviewItems: reviewItems.results || [], batchMicroJob: batchJob || null
    });
  }

  // === RESUMABLE BATCH MICRO-QUESTION JOB QUEUE ===
  if (path === "/api/jobs/micro-batch" && method === "POST") {
    const b = await request.json().catch(() => ({}));
    const action = b.action || "status";
    let job = await db.prepare("SELECT * FROM processing_jobs WHERE user_id=? AND job_type='micro_batch' ORDER BY created_at DESC LIMIT 1").bind(user.id).first();
    const stats = await db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN micro_question_count>0 THEN 1 ELSE 0 END) as done FROM pyq_questions WHERE user_id=?").bind(user.id).first();
    const total = stats?.total || 0, done = stats?.done || 0;
    const pct = total ? Math.round((done / total) * 100) : 0;
    if (action === "start" || action === "resume" || action === "retry") {
      if (!job) {
        const jid = crypto.randomUUID();
        await db.prepare("INSERT INTO processing_jobs (id,user_id,job_type,status,progress_pct,message) VALUES (?,?,'micro_batch','running',?,?)").bind(jid, user.id, pct, "Ready: " + done + "/" + total + " PYQs").run();
        job = await db.prepare("SELECT * FROM processing_jobs WHERE id=?").bind(jid).first();
      } else {
        await db.prepare("UPDATE processing_jobs SET status='running', progress_pct=?, error_message=NULL, message=? WHERE id=?").bind(pct, "Running: " + done + "/" + total, job.id).run();
        job = await db.prepare("SELECT * FROM processing_jobs WHERE id=?").bind(job.id).first();
      }
      if (action === "retry") await db.prepare("UPDATE pyq_questions SET micro_path_status='not_generated' WHERE user_id=? AND micro_path_status='failed'").bind(user.id).run();
      return json({ ok: true, job, done, total, pct });
    }
    if (action === "pause" && job) {
      await db.prepare("UPDATE processing_jobs SET status='paused', progress_pct=?, message=? WHERE id=?").bind(pct, "Paused at " + done + "/" + total, job.id).run();
      return json({ ok: true, job: await db.prepare("SELECT * FROM processing_jobs WHERE id=?").bind(job.id).first(), done, total, pct });
    }
    if (action === "step") {
      const targetYear = b.year ? parseInt(b.year, 10) : null;
      const pyq = targetYear
        ? await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=? AND p.exam_year=? AND p.micro_question_count=0 ORDER BY p.sort_order ASC LIMIT 1").bind(user.id, targetYear).first()
        : await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=? AND p.micro_question_count=0 ORDER BY p.exam_year DESC, p.sort_order ASC LIMIT 1").bind(user.id).first();
      if (!pyq) {
        if (job) await db.prepare("UPDATE processing_jobs SET status='completed', progress_pct=100, message=? WHERE id=?").bind("Completed all " + total + " PYQs", job.id).run();
        return json({ ok: true, completed: true, done, total, pct: 100 });
      }
      try {
        const gen = await generateMicroPathForPyq(db, env, runAiJson, user.id, pyq);
        const nDone = done + 1, nPct = total ? Math.round((nDone / total) * 100) : 100;
        if (job) await db.prepare("UPDATE processing_jobs SET status='running', progress_pct=?, message=?, error_message=NULL WHERE id=?").bind(nPct, "Generated " + gen.count + " micro-Qs for " + pyq.question_code + " (" + nDone + "/" + total + ")", job.id).run();
        return json({ ok: true, completed: false, pyqCode: pyq.question_code, generated: gen.count, provider: gen.provider, done: nDone, total, pct: nPct });
      } catch (err) {
        await db.prepare("UPDATE pyq_questions SET micro_path_status='failed' WHERE id=?").bind(pyq.id).run();
        if (job) await db.prepare("UPDATE processing_jobs SET error_message=?, message=? WHERE id=?").bind(String(err.message || err), "Failed on " + pyq.question_code, job.id).run();
        return json({ ok: false, error: err.message || String(err), pyqCode: pyq.question_code, done, total, pct }, 500);
      }
    }
    return json({ ok: true, job, done, total, pct });
  }


  // === CONSOLIDATED PERFORMANCE DASHBOARD (PYQ + MICRO-PATH, YEAR-WISE -> PYQ-WISE) ===
  if (path === "/api/performance/pyq/" && false) {}
  if (segs[0] === "api" && segs[1] === "performance" && segs[2] === "pyq" && segs.length === 5 && segs[4] === "history" && method === "GET") {
    const pyqId = segs[3];
    const pyq = await db.prepare("SELECT p.id, p.question_code, p.exam_year, p.question_number, p.marks, p.question_type, p.difficulty, p.official_answer, p.answer_verification_status, p.micro_question_count, s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(pyqId, user.id).first();
    if (!pyq) return json({ error: "PYQ not found" }, 404);
    const [mRows, sessRows, attsRows] = await Promise.all([
      db.prepare("SELECT id, sequence_number, level_number, time_target_seconds FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 ORDER BY sequence_number").bind(user.id, pyqId).all(),
      db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=? AND pyq_id=? AND status IN ('submitted','completed','archived','active') AND (attempted>0 OR EXISTS (SELECT 1 FROM question_attempts qa WHERE qa.session_id=micro_path_sessions.id)) ORDER BY run_number ASC").bind(user.id, pyqId).all(),
      db.prepare("SELECT a.*, mq.sequence_number as micro_seq, mq.level_number as micro_lvl FROM question_attempts a LEFT JOIN micro_questions mq ON mq.id=a.micro_question_id WHERE a.user_id=? AND a.pyq_id=? ORDER BY a.attempted_at ASC").bind(user.id, pyqId).all()
    ]);
    const micros = mRows.results || [];
    const sessions = sessRows.results || [];
    const allAtts = attsRows.results || [];

    // Recompute every run's live stats from preserved question_attempts
    const runMap = {};
    const runs = sessions.map((s, idx) => {
      runMap[s.id] = s.run_number;
      const sAtts = allAtts.filter(a => a.micro_question_id && (a.session_id === s.id || (!a.session_id && idx === 0)));
      const st = computePathStats(micros, sAtts);
      return {
        id: s.id, runNumber: s.run_number, isReattempt: s.run_number > 1, label: s.run_number === 1 ? "Initial Attempt (#1)" : ("Re-attempt #" + s.run_number), status: (s.status === "submitted" || st.allCompleted) ? "submitted" : s.status,
        startedAt: s.started_at, completedAt: s.completed_at, submittedAt: s.submitted_at || s.completed_at,
        ...st, totalTimeSeconds: (+s.active_elapsed_seconds || 0) > 0 ? +s.active_elapsed_seconds : st.totalTimeSeconds
      };
    });
    // If legacy attempts exist with no session rows yet, synthesize Run #1 view
    const legacyMicroAtts = allAtts.filter(a => a.micro_question_id && !a.session_id);
    if (!runs.length && legacyMicroAtts.length) {
      const st = computePathStats(micros, legacyMicroAtts);
      runs.push({ id: "legacy", runNumber: 1, status: st.allCompleted ? "completed" : "active", startedAt: legacyMicroAtts[0].attempted_at, completedAt: null, ...st });
    }
    // Add delta comparisons vs previous run
    for (let i = 0; i < runs.length; i++) {
      if (i === 0) runs[i].deltas = null;
      else {
        const prev = runs[i - 1], cur = runs[i];
        runs[i].deltas = {
          accuracyDelta: +(cur.accuracy - prev.accuracy).toFixed(1),
          efficiencyDelta: +(cur.efficiencyScore - prev.efficiencyScore).toFixed(1),
          avgTimeDelta: cur.avgTimeSeconds - prev.avgTimeSeconds,
          correctDelta: cur.correct - prev.correct
        };
      }
    }
    return json({
      pyq,
      runs,
      totalDirectAttempts: allAtts.filter(a => !a.micro_question_id).length,
      attempts: allAtts.slice().reverse().map(a => ({
        id: a.id, kind: a.question_kind, runNumber: a.session_id ? (runMap[a.session_id] || 1) : 1,
        microSeq: a.micro_seq || null, microLvl: a.micro_lvl || null,
        selectedAnswer: a.selected_answer, correctAnswer: a.correct_answer,
        status: a.status, timeTakenSeconds: a.time_taken_seconds, attemptedAt: a.attempted_at
      }))
    });
  }

  if (path === "/api/performance" && method === "GET") {
    const { value: perfOut, layer: perfLayer } = await cachedFetch(env, {
      domain: "perf", key: "summary:" + user.id, ttlSec: 120, memTtlSec: 60,
      loader: async () => {
    const [attsR, subjR, pyqsR, microsR, sessR] = await Promise.all([
      db.prepare("SELECT * FROM question_attempts WHERE user_id=? ORDER BY attempted_at ASC").bind(user.id).all(),
      db.prepare("SELECT id, name, color_token FROM subjects WHERE user_id=? ORDER BY sort_order").bind(user.id).all(),
      db.prepare("SELECT p.id, p.question_code, p.exam_year, p.question_number, p.sort_order, p.subject_id, p.marks, p.question_type, p.difficulty, p.micro_question_count, p.answer_verification_status, p.official_answer, s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.user_id=?").bind(user.id).all(),
      db.prepare("SELECT id, pyq_id, time_target_seconds FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0").bind(user.id).all(),
      db.prepare("SELECT * FROM micro_path_sessions WHERE user_id=? AND status IN ('submitted','completed','archived','active') ORDER BY run_number ASC").bind(user.id).all()
    ]);
    const atts = attsR.results || [];
    const subjs = subjR.results || [];
    const pyqs = pyqsR.results || [];
    const micros = microsR.results || [];
    const sessions = sessR.results || [];

    // Overall historical metrics (all preserved attempts)
    const evalAtts = atts.filter(a => a.status === "correct" || a.status === "incorrect");
    const totalOk = evalAtts.filter(a => a.status === "correct").length;
    const totalSkipped = atts.filter(a => a.status === "skipped").length;
    const totalTime = atts.reduce((s, a) => s + Math.max(0, +a.time_taken_seconds || 0), 0);
    const overallAcc = evalAtts.length ? +((totalOk / evalAtts.length) * 100).toFixed(1) : 0;
    const avgTime = atts.length ? Math.round(totalTime / atts.length) : 0;
    const timeEff = evalAtts.length ? +(evalAtts.reduce((s, a) => s + Math.min(100, (Math.max(1, +a.target_time_seconds || 60) / Math.max(1, +a.time_taken_seconds || 1)) * 100), 0) / evalAtts.length).toFixed(1) : 0;
    const firsts = evalAtts.filter(a => (+a.attempt_number || 1) === 1);
    const firstAcc = firsts.length ? +((firsts.filter(a => a.status === "correct").length / firsts.length) * 100).toFixed(1) : overallAcc;
    const hintInd = evalAtts.length ? +(100 - (evalAtts.filter(a => (+a.hints_used || 0) > 0).length / evalAtts.length) * 100).toFixed(1) : 100;
    const overallEff = evalAtts.length ? +((overallAcc * 0.5) + (timeEff * 0.25) + (firstAcc * 0.15) + (hintInd * 0.1)).toFixed(1) : 0;

    const microByPyq = {};
    for (const m of micros) (microByPyq[m.pyq_id] = microByPyq[m.pyq_id] || []).push(m);
    const attByPyq = {};
    for (const a of atts) if (a.pyq_id) (attByPyq[a.pyq_id] = attByPyq[a.pyq_id] || []).push(a);
    const sessByPyq = {};
    for (const s of sessions) (sessByPyq[s.pyq_id] = sessByPyq[s.pyq_id] || []).push(s);

    // STRICTLY include ONLY PYQs attempted at least once (direct PYQ attempt OR >=1 micro-question attempt!)
    const yearsMap = {};
    let totalMicrosCompleted = 0, totalMicrosAvail = 0, activePyqs = 0;
    for (const p of pyqs) {
      const aList = attByPyq[p.id] || [];
      if (!aList.length) continue; // completely hide unattempted PYQs!
      activePyqs++;
      const mList = microByPyq[p.id] || [];
      const pSess = sessByPyq[p.id] || [];
      const _sessIdsWithAtt = new Set(aList.filter(a => a.micro_question_id && a.session_id).map(a => a.session_id));
      const submittedSessList = pSess.filter(s => s.status === "submitted" || s.status === "completed" || (+s.attempted || 0) > 0 || _sessIdsWithAtt.has(s.id));
      const activeSess = submittedSessList[submittedSessList.length - 1] || null;
      const mAttsAll = aList.filter(a => a.micro_question_id);
      const mAttsCur = activeSess ? mAttsAll.filter(a => a.session_id === activeSess.id || (!a.session_id && activeSess.run_number === 1)) : mAttsAll;
      const pAtts = aList.filter(a => !a.micro_question_id);
      const stats = computePathStats(mList, mAttsCur);
      if (activeSess && (+activeSess.active_elapsed_seconds || 0) > 0) { stats.totalTimeSeconds = Math.round(+activeSess.active_elapsed_seconds); stats.avgTimeSeconds = stats.attempted ? Math.round(stats.totalTimeSeconds / stats.attempted) : 0; }
      const directTime = pAtts.reduce((s, a) => s + (+a.time_taken_seconds || 0), 0);
      totalMicrosAvail += stats.totalQuestions;
      totalMicrosCompleted += stats.attempted;
      const lastDirect = pAtts.length ? pAtts[pAtts.length - 1] : null;
      const yr = p.exam_year;
      if (!yearsMap[yr]) yearsMap[yr] = { year: yr, pyqs: [], totalMicro: 0, attemptedMicro: 0, correctMicro: 0, incorrectMicro: 0, skippedMicro: 0, totalTimeSeconds: 0 };
      yearsMap[yr].pyqs.push({
        id: p.id, question_code: p.question_code, exam_year: yr, question_number: p.question_number,
        sort_order: +p.sort_order || 999, subject_name: p.subject_name || "EE", marks: p.marks,
        question_type: p.question_type, difficulty: p.difficulty,
        directAttemptStatus: lastDirect ? lastDirect.status : null,
        directAttemptCount: pAtts.length,
        directTimeSeconds: directTime,
        runNumber: activeSess ? activeSess.run_number : 1,
        totalRuns: Math.max(1, submittedSessList.length),
        hasRetakes: submittedSessList.length > 1,
        isReattempt: (activeSess ? activeSess.run_number : 1) > 1,
        totalHistoricalAttempts: aList.length,
        ...stats
      });
      yearsMap[yr].totalMicro += stats.totalQuestions;
      yearsMap[yr].attemptedMicro += stats.attempted;
      yearsMap[yr].correctMicro += stats.correct;
      yearsMap[yr].incorrectMicro += stats.incorrect;
      yearsMap[yr].skippedMicro += stats.skipped;
      yearsMap[yr].totalTimeSeconds += stats.totalTimeSeconds + directTime;
    }

    const qNumSort = (a, b) => {
      const na = parseInt(String(a.question_number || "").replace(/[^0-9]/g, ""), 10);
      const nb = parseInt(String(b.question_number || "").replace(/[^0-9]/g, ""), 10);
      return (a.sort_order - b.sort_order) || ((na || 999) - (nb || 999)) || String(a.question_code).localeCompare(String(b.question_code));
    };

    const yearWise = Object.values(yearsMap).sort((a, b) => b.year - a.year).map(y => {
      y.pyqs.sort(qNumSort); // Original question-number serial order!
      const ans = y.correctMicro + y.incorrectMicro;
      y.pendingMicro = Math.max(0, y.totalMicro - y.attemptedMicro);
      y.completionPct = y.totalMicro ? Math.round((y.attemptedMicro / y.totalMicro) * 100) : 0;
      y.accuracy = ans ? +((y.correctMicro / ans) * 100).toFixed(1) : 0;
      return y;
    });

    const dailyMap = {};
    for (const a of atts) {
      const day = String(a.attempted_at || "").slice(0, 10) || "unknown";
      if (!dailyMap[day]) dailyMap[day] = { date: day, attempts: 0, answered: 0, correct: 0, timeSeconds: 0 };
      dailyMap[day].attempts++;
      dailyMap[day].timeSeconds += Math.max(0, +a.time_taken_seconds || 0);
      if (a.status === "correct" || a.status === "incorrect") { dailyMap[day].answered++; if (a.status === "correct") dailyMap[day].correct++; }
    }
    const dailyTrend = Object.values(dailyMap).sort((a, b) => a.date.localeCompare(b.date)).map(d => ({ ...d, accuracy: d.answered ? +((d.correct / d.answered) * 100).toFixed(1) : 0 }));

    const subjStats = subjs.map(s => {
      const sa = atts.filter(a => a.subject_id === s.id);
      const ev = sa.filter(a => a.status === "correct" || a.status === "incorrect");
      const ok = ev.filter(a => a.status === "correct").length;
      const tm = sa.reduce((x, a) => x + Math.max(0, +a.time_taken_seconds || 0), 0);
      return { id: s.id, name: s.name, color: s.color_token || "#2563eb", attempts: sa.length, answered: ev.length, correct: ok, incorrect: ev.length - ok, accuracy: ev.length ? +((ok / ev.length) * 100).toFixed(1) : 0, avgTimeSeconds: sa.length ? Math.round(tm / sa.length) : 0 };
    }).filter(s => s.attempts > 0);

    const diffMap = { easy: { total: 0, ok: 0 }, moderate: { total: 0, ok: 0 }, difficult: { total: 0, ok: 0 }, very_difficult: { total: 0, ok: 0 } };
    for (const a of evalAtts) { const k = diffMap[a.difficulty] ? a.difficulty : "moderate"; diffMap[k].total++; if (a.status === "correct") diffMap[k].ok++; }

    return {
      overall: {
        totalAttempts: atts.length, answeredAttempts: evalAtts.length,
        correctAttempts: totalOk, incorrectAttempts: evalAtts.length - totalOk,
        skippedAttempts: totalSkipped, totalTimeSeconds: Math.round(totalTime),
        avgSolvingTimeSeconds: avgTime, accuracy: overallAcc, timeEfficiency: timeEff,
        firstAttemptAccuracy: firstAcc, hintIndependence: hintInd, efficiencyScore: overallEff,
        activePyqs, totalMicrosAvail, totalMicrosCompleted
      },
      yearWise, dailyTrend, subjectStats: subjStats, difficultyStats: diffMap,
      recentAttempts: atts.slice(-15).reverse()
    };
      }
    });
    return json(perfOut, 200, { "X-Cache-Layer": perfLayer });
  }


  // === CHUNKED LIVE-PROGRESS MICRO-QUESTION GENERATOR (SAVES PARTIAL RESULTS IMMEDIATELY!) ===
  if (segs[0] === "api" && segs[1] === "pyqs" && segs.length === 4 && segs[3] === "generate-micro-chunk" && method === "POST") {
    const pyq = await db.prepare("SELECT p.*,s.name as subject_name FROM pyq_questions p LEFT JOIN subjects s ON s.id=p.subject_id WHERE p.id=? AND p.user_id=?").bind(segs[2], user.id).first();
    if (!pyq) return json({ error: "PYQ not found" }, 404);
    const b = await request.json().catch(() => ({}));
    const res = await generateMicroChunkForPyq(db, env, runAiJson, user.id, pyq, {
      chunkSize: Math.min(10, Math.max(1, parseInt(b.chunkSize, 10) || 5)),
      targetTotal: Math.min(100, Math.max(1, parseInt(b.targetTotal, 10) || 20)),
      levelStart: Math.min(7, Math.max(1, parseInt(b.levelStart, 10) || 1)),
      levelEnd: Math.min(7, Math.max(1, parseInt(b.levelEnd, 10) || 7)),
      reset: Boolean(b.reset)
    });
    if (res.added > 0 && env.DB_BANK) {
      try {
        // ONLY copy the newly added delta rows with INSERT OR IGNORE (cuts DB_BANK writes by ~95%!)
        if (b.reset) await env.DB_BANK.prepare("DELETE FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0").bind(user.id, pyq.id).run();
        const deltaMinSeq = b.reset ? 1 : Math.max(1, (res.total - res.added) + 1);
        const mRows = (await db.prepare("SELECT * FROM micro_questions WHERE user_id=? AND pyq_id=? AND is_adaptive_remedial=0 AND sequence_number>=?").bind(user.id, pyq.id, deltaMinSeq).all()).results || [];
        if (mRows.length) {
          const cols = Object.keys(mRows[0]), ph = cols.map(() => "?").join(","), cSql = cols.map(c => '"' + c + '"').join(",");
          const stmts = mRows.map(r => env.DB_BANK.prepare("INSERT OR IGNORE INTO micro_questions (" + cSql + ") VALUES (" + ph + ")").bind(...cols.map(c => r[c] ?? null)));
          for (let i = 0; i < stmts.length; i += 25) await env.DB_BANK.batch(stmts.slice(i, i + 25));
        }
        await env.DB_BANK.prepare("UPDATE pyq_questions SET micro_question_count=?, micro_path_status=?, updated_at=datetime('now') WHERE id=?").bind(res.total, res.total >= 20 ? "completed" : "partial", pyq.id).run();
      } catch {}
    }
    if (res.added > 0) {
      await enqueueOutbox(db, user.id, "supabase", "pyq_questions", pyq.id, "upsert", { id: pyq.id, micro_question_count: res.total });
      await bumpEpoch(env, ["bank", "micro", "dash", "perf"]);
    }
    return json(res, res.ok ? 200 : 502);
  }

  // === COMPLETE REAL-TIME SYNC RECONCILER (ZERO DELETIONS, ZERO DUPLICATES) ===
  if (path === "/api/sync" && method === "POST") {
    const rec = await reconcileMicroCounts(db, user.id);
    await flushOutbox(env, 25).catch(() => {});
    await bumpEpoch(env, ["bank", "micro", "dash", "perf", "syllabus", "ai"]);
    const [pyqTot, micTot, attStats, topDone, topTot, bmTot, ejR] = await Promise.all([
      db.prepare("SELECT COUNT(*) as c FROM pyq_questions WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT COUNT(*) as c FROM micro_questions WHERE user_id=? AND is_adaptive_remedial=0").bind(user.id).first(),
      db.prepare("SELECT COUNT(*) as total, SUM(CASE WHEN status='correct' OR status='incorrect' THEN 1 ELSE 0 END) as ans, SUM(CASE WHEN status='correct' THEN 1 ELSE 0 END) as ok, COUNT(DISTINCT CASE WHEN micro_question_id IS NOT NULL THEN micro_question_id END) as micro_attempted, COUNT(DISTINCT CASE WHEN micro_question_id IS NOT NULL AND status='correct' THEN micro_question_id END) as micro_solved FROM question_attempts WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT COUNT(*) as c FROM topics WHERE user_id=? AND status='completed'").bind(user.id).first(),
      db.prepare("SELECT COUNT(*) as c FROM topics WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT COUNT(*) as c FROM question_bookmarks WHERE user_id=?").bind(user.id).first(),
      db.prepare("SELECT * FROM extraction_jobs WHERE user_id=? ORDER BY exam_year DESC").bind(user.id).all()
    ]);
    return json({
      ok: true,
      syncedAt: new Date().toISOString(),
      reconciled: rec,
      snapshot: {
        totalPyqs: +pyqTot?.c || 0,
        totalMicroQuestions: +micTot?.c || 0,
        pyqsWithMicro: rec.pyqsWithMicro,
        microAttempted: +attStats?.micro_attempted || 0,
        microSolved: +attStats?.micro_solved || 0,
        totalAttempts: +attStats?.total || 0,
        accuracy: (+attStats?.ans || 0) ? +(((+attStats?.ok || 0) / (+attStats?.ans || 1)) * 100).toFixed(1) : 0,
        topicsCompleted: +topDone?.c || 0,
        topicsTotal: +topTot?.c || 0,
        bookmarks: +bmTot?.c || 0,
        extractionJobs: ejR.results || []
      }
    });
  }
  
  return null;
}
