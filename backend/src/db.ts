import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import { config } from "./config.js";

let dbInstance: DatabaseSync | null = null;

function hasColumn(db: DatabaseSync, table: string, column: string): boolean {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  return cols.some((c) => c.name === column);
}

export function runInTransaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // Ignore rollback errors if not in transaction
    }
    throw err;
  }
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  fs.mkdirSync(path.dirname(config.databaseUrl), { recursive: true });
  fs.mkdirSync(config.uploadDir, { recursive: true });

  const db = new DatabaseSync(config.databaseUrl);
  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA foreign_keys = ON;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS analyses (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      progress_percent INTEGER NOT NULL DEFAULT 0,
      progress_stage TEXT,
      uploaded_count INTEGER NOT NULL DEFAULT 0,
      analysed_count INTEGER NOT NULL DEFAULT 0,
      failed_count INTEGER NOT NULL DEFAULT 0,
      error_message TEXT
    );

    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL,
      filename TEXT NOT NULL,
      paper_label TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_size_bytes INTEGER NOT NULL,
      page_count INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'queued',
      upload_status TEXT NOT NULL DEFAULT 'uploaded',
      extraction_status TEXT NOT NULL DEFAULT 'pending',
      cache_hit INTEGER NOT NULL DEFAULT 0,
      error_message TEXT,
      warnings_json TEXT NOT NULL DEFAULT '[]',
      title TEXT,
      authors TEXT,
      year TEXT,
      abstract TEXT,
      extracted_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS paper_summaries (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL UNIQUE,
      sha256_hash TEXT NOT NULL,
      objectives TEXT,
      problem_statement TEXT,
      methodology TEXT,
      algorithms_models TEXT,
      datasets TEXT,
      metrics TEXT,
      results TEXT,
      limitations TEXT,
      future_work TEXT,
      structured_summary_json TEXT NOT NULL,
      model_identifier TEXT NOT NULL,
      prompt_version TEXT NOT NULL,
      token_usage_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chunks (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      section TEXT NOT NULL,
      text TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS chunk_vectors (
      id TEXT PRIMARY KEY,
      chunk_id TEXT NOT NULL UNIQUE,
      paper_id TEXT NOT NULL,
      analysis_id TEXT NOT NULL,
      sha256_hash TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      section TEXT NOT NULL,
      text TEXT NOT NULL,
      embedding_json TEXT NOT NULL,
      embedding_model TEXT NOT NULL,
      embedding_version TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS evidence (
      id TEXT PRIMARY KEY,
      paper_id TEXT NOT NULL,
      analysis_id TEXT NOT NULL,
      page_number INTEGER NOT NULL,
      section TEXT NOT NULL,
      field TEXT NOT NULL,
      passage TEXT NOT NULL,
      chunk_id TEXT,
      verified INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS comparisons (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL,
      tables_json TEXT NOT NULL,
      similarities_json TEXT NOT NULL,
      differences_json TEXT NOT NULL,
      summaries_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS collection_analyses (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL,
      analysis_type TEXT NOT NULL,
      cache_key TEXT NOT NULL,
      comparison_json TEXT,
      similarity_json TEXT,
      gaps_json TEXT,
      ai_synthesis_json TEXT,
      analysis_version TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS theme_coverage (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL,
      theme_id TEXT NOT NULL,
      theme_name TEXT NOT NULL,
      category TEXT NOT NULL,
      aliases_json TEXT NOT NULL DEFAULT '[]',
      paper_id TEXT NOT NULL,
      state TEXT NOT NULL,
      evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE,
      FOREIGN KEY (paper_id) REFERENCES papers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS potential_gaps (
      id TEXT PRIMARY KEY,
      analysis_id TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      kind TEXT NOT NULL,
      description TEXT NOT NULL,
      present_count INTEGER NOT NULL,
      unknown_count INTEGER NOT NULL,
      analysed_count INTEGER NOT NULL,
      uploaded_count INTEGER NOT NULL,
      failed_count INTEGER NOT NULL,
      supporting_evidence_ids_json TEXT NOT NULL DEFAULT '[]',
      limitations_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL,
      FOREIGN KEY (analysis_id) REFERENCES analyses(id) ON DELETE CASCADE
    );
  `);

  // Safe, non-destructive column migrations for existing databases
  if (!hasColumn(db, "analyses", "updated_at")) {
    db.exec(`ALTER TABLE analyses ADD COLUMN updated_at TEXT;`);
    db.exec(`UPDATE analyses SET updated_at = created_at WHERE updated_at IS NULL;`);
  }
  if (!hasColumn(db, "analyses", "progress_percent")) {
    db.exec(`ALTER TABLE analyses ADD COLUMN progress_percent INTEGER NOT NULL DEFAULT 0;`);
    db.exec(`UPDATE analyses SET progress_percent = 100 WHERE status = 'completed';`);
  }
  if (!hasColumn(db, "analyses", "progress_stage")) {
    db.exec(`ALTER TABLE analyses ADD COLUMN progress_stage TEXT;`);
  }
  if (!hasColumn(db, "analyses", "user_id")) {
    db.exec(`ALTER TABLE analyses ADD COLUMN user_id TEXT;`);
  }
  if (!hasColumn(db, "papers", "upload_status")) {
    db.exec(`ALTER TABLE papers ADD COLUMN upload_status TEXT NOT NULL DEFAULT 'uploaded';`);
  }
  if (!hasColumn(db, "papers", "extraction_status")) {
    db.exec(`ALTER TABLE papers ADD COLUMN extraction_status TEXT NOT NULL DEFAULT 'pending';`);
  }
  if (!hasColumn(db, "papers", "abstract")) {
    db.exec(`ALTER TABLE papers ADD COLUMN abstract TEXT;`);
  }
  if (!hasColumn(db, "papers", "cache_hit")) {
    db.exec(`ALTER TABLE papers ADD COLUMN cache_hit INTEGER NOT NULL DEFAULT 0;`);
  }

  // Indexes for fast lookups and caching
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_papers_analysis_id ON papers(analysis_id);
    CREATE INDEX IF NOT EXISTS idx_papers_sha256_status ON papers(sha256_hash, status);
    CREATE INDEX IF NOT EXISTS idx_chunks_paper_page ON chunks(paper_id, page_number);
    CREATE INDEX IF NOT EXISTS idx_chunk_vectors_analysis ON chunk_vectors(analysis_id);
    CREATE INDEX IF NOT EXISTS idx_chunk_vectors_paper ON chunk_vectors(paper_id);
    CREATE INDEX IF NOT EXISTS idx_chunk_vectors_hash ON chunk_vectors(sha256_hash, embedding_model, embedding_version);
    CREATE INDEX IF NOT EXISTS idx_evidence_paper_id ON evidence(paper_id);
    CREATE INDEX IF NOT EXISTS idx_paper_summaries_hash_ver ON paper_summaries(sha256_hash, model_identifier, prompt_version);
    CREATE INDEX IF NOT EXISTS idx_collection_analyses_lookup ON collection_analyses(analysis_id, analysis_type, cache_key);
  `);

  dbInstance = db;
  return db;
}
