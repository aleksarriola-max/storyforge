import { describe, it, expect, beforeEach } from 'vitest';
import { createDb } from '../db/db.js';
import { createProjectsService } from '../services/projectsService.js';

describe('projectsService', () => {
  let db, service;

  beforeEach(() => {
    db = createDb(':memory:');
    service = createProjectsService(db);
  });

  it('ensureProject creates a new project when absent', () => {
    const project = service.ensureProject({ id: 'p1', title: 'Meridian' });
    expect(project.id).toBe('p1');
    expect(project.title).toBe('Meridian');
    expect(project.createdAt).toBeTypeOf('string');
  });

  it('ensureProject returns the existing project unmodified on a repeat call with a different title', () => {
    const first = service.ensureProject({ id: 'p1', title: 'Original' });
    const second = service.ensureProject({ id: 'p1', title: 'Different' });
    expect(second).toEqual(first);
    expect(second.title).toBe('Original');
  });

  it('projectExists is true after ensureProject, false for an unensured id', () => {
    expect(service.projectExists('p1')).toBe(false);
    service.ensureProject({ id: 'p1', title: 'Meridian' });
    expect(service.projectExists('p1')).toBe(true);
    expect(service.projectExists('never-ensured')).toBe(false);
  });

  it('getProject returns null for an unknown id', () => {
    expect(service.getProject('nope')).toBeNull();
  });
});
