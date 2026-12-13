// Task actions wired to the core, for TaskRow. `act` comes from useProfile.
import { completeTask, dropTask } from '../../core/complete.js';
import { bringToToday, moveToQuadrant, pauseTask, postponeTask, resumeTask, splitTask, updateTask } from '../../core/tasks/actions.js';

export function taskActions(act, { onAsk, onNote }) {
  return {
    onDone: (t) => act(({ store, rules }) => completeTask(store, rules, t.id)),
    onDrop: (t) => act(({ store, rules }) => dropTask(store, rules, t.id)),
    onPause: (t) => act(({ store }) => pauseTask(store, t.id)),
    onResume: (t) => act(({ store }) => resumeTask(store, t.id)),
    onToday: (t) => act(({ store }) => bringToToday(store, t.id)),
    onSplit: (t, parts) => act(({ store, rules }) => splitTask(store, rules, t.id, parts)),
    onEdit: (t, edit) => act(({ store }) => updateTask(store, t.id, edit)),
    onMove: async (t, q) => {
      const res = await act(({ store, rules }) => moveToQuadrant(store, rules, t.id, q));
      if (res?.stillUrgent) onNote(`"${t.title}" is still urgent because of its due date. Change the date to make it calm.`);
    },
    onPostpone: async (t, date) => {
      const res = await act(({ store, rules }) => postponeTask(store, rules, t.id, date));
      if (res?.ask) onAsk(t, res.postponed);
    },
  };
}
