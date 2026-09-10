// @author ixxxxoooo
import { invoke } from '@tauri-apps/api/core';
import { expect, it } from 'vitest';
import { createPluginDatabase } from '../database';

it('binds persistence to its owner across navigation', async () => {
  const db = createPluginDatabase('sticky-notes');
  await db.put('notes_v3', '{"notes":{}}');
  expect(invoke).toHaveBeenCalledWith('db_put', {
    pluginId: 'sticky-notes',
    callerPluginId: 'sticky-notes',
    key: 'notes_v3',
    value: '{"notes":{}}',
  });
});
