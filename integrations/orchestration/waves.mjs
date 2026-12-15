export function waves(tasks) {
  if (!Array.isArray(tasks)) {
    throw new TypeError('tasks must be an array');
  }

  const indexById = new Map();
  const ids = new Array(tasks.length);
  const dependsLists = new Array(tasks.length);

  for (let i = 0; i < tasks.length; i += 1) {
    const task = tasks[i];

    if (task === null || typeof task !== 'object' || Array.isArray(task)) {
      throw new TypeError(`task at index ${i} must be an object`);
    }

    const { id, depends } = task;

    if (typeof id !== 'string' || !id.trim()) {
      throw new TypeError(`task at index ${i} must have a non-empty string id`);
    }

    if (indexById.has(id)) {
      throw new Error(`duplicate task id: ${id}`);
    }

    if (!Array.isArray(depends)) {
      throw new TypeError(`task "${id}" must have a depends array`);
    }

    const seen = new Set();
    for (const dependency of depends) {
      if (typeof dependency !== 'string' || !dependency.trim()) {
        throw new TypeError(`task "${id}" has an invalid dependency id`);
      }

      if (seen.has(dependency)) {
        throw new Error(`task "${id}" has repeated dependency "${dependency}"`);
      }

      seen.add(dependency);
    }

    indexById.set(id, i);
    ids[i] = id;
    dependsLists[i] = depends;
  }

  const indegree = new Array(tasks.length).fill(0);
  const dependents = Array.from({ length: tasks.length }, () => []);

  for (let i = 0; i < tasks.length; i += 1) {
    for (const dependency of dependsLists[i]) {
      if (!indexById.has(dependency)) {
        throw new Error(`task "${ids[i]}" depends on unknown task "${dependency}"`);
      }

      const dependencyIndex = indexById.get(dependency);
      indegree[i] += 1;
      dependents[dependencyIndex].push(i);
    }
  }

  let current = [];
  for (let i = 0; i < tasks.length; i += 1) {
    if (indegree[i] === 0) {
      current.push(i);
    }
  }

  const result = [];
  let processed = 0;

  while (current.length > 0) {
    const layer = [];
    const next = [];

    for (const index of current) {
      layer.push(tasks[index]);
      processed += 1;

      for (const dependentIndex of dependents[index]) {
        indegree[dependentIndex] -= 1;
        if (indegree[dependentIndex] === 0) {
          next.push(dependentIndex);
        }
      }
    }

    next.sort((a, b) => a - b);
    result.push(layer);
    current = next;
  }

  if (processed !== tasks.length) {
    throw new Error('dependency cycle detected');
  }

  return result;
}
