---
outline: false
---

<script setup>
import { computed } from 'vue';
import { data } from './endpoints.data';

const REPO = 'https://github.com/SengathitBannavong/TeamTrace/blob/main/';
const modules = computed(() => {
  const groups = new Map();
  for (const e of data) {
    if (!groups.has(e.module)) groups.set(e.module, []);
    groups.get(e.module).push(e);
  }
  return [...groups].map(([name, rows]) => ({
    name,
    rows,
    done: rows.filter((r) => r.file).length,
  }));
});
const total = data.filter((e) => e.inSpec).length;
const done = data.filter((e) => e.inSpec && e.file).length;
</script>

# API endpoints

Every endpoint in [spec/07-api.md](../../spec/07-api.md), matched against the routers in `server/src/**/controller/*.ts` when this site is built. A row with a file is served by the code today; a row without one is specified but not built yet.

**{{ done }} of {{ total }} specified endpoints are implemented.** All paths are under `/api/v1`. Request bodies, status codes and errors are described in [spec/07-api.md](../../spec/07-api.md).

<template v-for="m in modules" :key="m.name">
  <h2>{{ m.name }} <small>({{ m.done }}/{{ m.rows.length }})</small></h2>
  <table>
    <thead>
      <tr><th>UC</th><th>Method</th><th>Path</th><th>Access</th><th>Code</th></tr>
    </thead>
    <tbody>
      <tr v-for="e in m.rows" :key="e.method + e.path">
        <td>{{ e.uc }}</td>
        <td><code>{{ e.method }}</code></td>
        <td><code>{{ e.path }}</code></td>
        <td>{{ e.access }}</td>
        <td>
          <a v-if="e.file" :href="REPO + e.file" target="_blank">{{ e.file.split('/').pop() }}</a>
          <span v-if="e.serviceCall"> → <code>{{ e.serviceCall }}()</code></span>
          <span v-if="!e.file">⬜ not built</span>
        </td>
      </tr>
    </tbody>
  </table>
</template>
