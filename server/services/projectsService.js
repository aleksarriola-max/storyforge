export function createProjectsService(db) {
  const insertStmt = db.prepare(
    'INSERT INTO projects (id, title, created_at) VALUES (@id, @title, @createdAt)'
  );
  const selectStmt = db.prepare(
    'SELECT id, title, created_at as createdAt FROM projects WHERE id = ?'
  );

  function getProject(id) {
    return selectStmt.get(id) ?? null;
  }

  // Idempotent upsert: returns the existing project unmodified if id already
  // exists (no update semantics), else creates and returns a new one.
  function ensureProject({ id, title }) {
    const existing = getProject(id);
    if (existing) return existing;
    const project = { id, title: title ?? null, createdAt: new Date().toISOString() };
    insertStmt.run(project);
    return project;
  }

  function projectExists(id) {
    return getProject(id) !== null;
  }

  return { getProject, ensureProject, projectExists };
}
