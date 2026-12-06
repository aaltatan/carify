import { describe, test, expect } from 'vitest';
import { type Due, type DocDue, noticeKey, planNotifications } from './planner';

const TODAY = '2026-06-01T10:00';

const due = (over: Partial<Due>): Due => ({
  id: 'oil',
  item: 'Oil',
  car: 'Corolla',
  status: 'ok',
  dueKm: null,
  dueDate: null,
  soonDays: 30,
  ...over,
});

test('an overdue item not yet sent is notified now', () => {
  const plan = planNotifications([due({ status: 'overdue', dueKm: 60000 })], [], new Map(), TODAY);

  expect(plan.now).toEqual([{ key: 'oil:overdue::60000', status: 'overdue', item: 'Oil', car: 'Corolla' }]);
});

test('an item already delivered is not notified again', () => {
  const d = due({ status: 'overdue', dueKm: 60000 });

  const plan = planNotifications([d], [], new Map([[noticeKey(d, 'overdue'), '2026-05-01']]), TODAY);

  expect(plan.now).toEqual([]);
});

test('a due date 60 days ahead schedules soon and due at 09:00', () => {
  const plan = planNotifications([due({ dueDate: '2026-07-31' })], [], new Map(), TODAY);

  expect(plan.now).toEqual([]);

  expect(plan.scheduled.map((s) => [s.notice.status, s.at])).toEqual([
    ['soon', '2026-07-01T09:00'],
    ['overdue', '2026-07-31T09:00'],
  ]);
});

test('a due date 10 days ahead notifies soon now and schedules the due day', () => {
  const plan = planNotifications([due({ status: 'soon', dueDate: '2026-06-11' })], [], new Map(), TODAY);

  expect(plan.now.map((n) => n.status)).toEqual(['soon']);

  expect(plan.scheduled.map((s) => [s.notice.status, s.at])).toEqual([['overdue', '2026-06-11T09:00']]);
});

test('nothing is scheduled in the past or for today', () => {
  const plan = planNotifications([due({ status: 'overdue', dueDate: TODAY.slice(0, 10) })], [], new Map(), TODAY);

  expect(plan.scheduled).toEqual([]);
});

test('a scheduled notice that has fired is not repeated as a now notice', () => {
  const d = due({ status: 'soon', dueDate: '2026-06-20' });

  const plan = planNotifications([d], [], new Map([[noticeKey(d, 'soon'), '2026-05-21']]), TODAY);

  expect(plan.now).toEqual([]);
});

test('a registration expiring in 45 days is scheduled 15 days from today', () => {
  const doc: DocDue = { id: 'car1:registration', item: 'Registration', car: 'Corolla', date: '2026-07-16' };

  const plan = planNotifications([], [doc], new Map(), TODAY);

  expect(plan.now).toEqual([]);

  expect(plan.scheduled.map((s) => s.at)).toEqual(['2026-06-16T09:00', '2026-07-16T09:00']);
});

test('a document expiring within 30 days is notified now', () => {
  const doc: DocDue = { id: 'car1:insurance', item: 'Insurance', car: 'Corolla', date: '2026-06-20' };

  expect(planNotifications([], [doc], new Map(), TODAY).now).toHaveLength(1);
});

test('the key changes when the due point changes, so a new due point notifies again', () => {
  expect(noticeKey(due({ dueKm: 60000 }), 'soon')).not.toBe(noticeKey(due({ dueKm: 70000 }), 'soon'));
});

test('ok items with no due date produce nothing', () => {
  expect(planNotifications([due({ dueKm: 99999 })], [], new Map(), TODAY)).toEqual({ now: [], scheduled: [] });
});

describe('timestamps', () => {
  test('opening the app before 09:00 on the due day does not lose the reminder', () => {
    const d = due({ status: 'overdue', dueDate: '2026-06-10' });

    const log = new Map([[noticeKey(d, 'overdue'), '2026-06-10T09:00']]);

    const plan = planNotifications([d], [], log, '2026-06-10T08:00');

    expect([...plan.now.map((n) => n.key), ...plan.scheduled.map((s) => s.notice.key)]).toContain(noticeKey(d, 'overdue'));
  });

  test('a notice shown now is not also scheduled for later the same day', () => {
    const d = due({ status: 'overdue', dueDate: '2026-06-10' });

    const plan = planNotifications([d], [], new Map(), '2026-06-10T08:00');

    expect(plan.now.map((n) => n.key)).toEqual([noticeKey(d, 'overdue')]);

    expect(plan.scheduled).toEqual([]);
  });

  test('after 09:00 on the due day a fired reminder is not repeated', () => {
    const d = due({ status: 'overdue', dueDate: '2026-06-10' });

    const log = new Map([[noticeKey(d, 'overdue'), '2026-06-10T09:00']]);

    expect(planNotifications([d], [], log, '2026-06-10T10:00')).toEqual({ now: [], scheduled: [] });
  });
});

test('an expired document is notified as due, not as due soon', () => {
  const doc: DocDue = { id: 'car1:insurance', item: 'Insurance', car: 'Corolla', date: '2026-05-01' };

  const plan = planNotifications([], [doc], new Map(), TODAY);

  expect(plan.now.map((n) => n.status)).toEqual(['overdue']);
});

test('a document also gets a notice on the day it expires', () => {
  const doc: DocDue = { id: 'car1:registration', item: 'Registration', car: 'Corolla', date: '2026-07-16' };

  const plan = planNotifications([], [doc], new Map(), TODAY);

  expect(plan.scheduled.map((s) => [s.notice.status, s.at])).toEqual([
    ['soon', '2026-06-16T09:00'],
    ['overdue', '2026-07-16T09:00'],
  ]);
});

describe('a timed reminder', () => {
  const upcoming = ['2026-06-07T10:00', '2026-06-14T10:00'];

  test('is scheduled at each of its own times, with no "soon"', () => {
    const plan = planNotifications([due({ dueDate: '2026-06-07', upcoming })], [], new Map(), TODAY);

    expect(plan.now).toEqual([]);

    expect(plan.scheduled.map((s) => [s.notice.key, s.notice.status, s.at])).toEqual([
      ['oil:overdue:2026-06-07:', 'overdue', '2026-06-07T10:00'],
      ['oil:overdue:2026-06-14:', 'overdue', '2026-06-14T10:00'],
    ]);
  });

  test('pending and already delivered by the OS is not shown again, pending and undelivered is', () => {
    const d = due({ status: 'overdue', dueDate: '2026-05-31', upcoming });

    const delivered = new Map([[noticeKey(d, 'overdue'), '2026-05-31T10:00']]);

    expect(planNotifications([d], [], delivered, TODAY).now).toEqual([]);

    expect(planNotifications([d], [], new Map(), TODAY).now.map((n) => n.key)).toEqual(['oil:overdue:2026-05-31:']);
  });
});

test('a km-only item schedules due soon from its estimated date, and never a scheduled overdue', () => {
  const plan = planNotifications([due({ dueKm: 60000, estimatedDate: '2026-07-31' })], [], new Map(), TODAY);

  expect(plan.scheduled.map((s) => [s.notice.status, s.at])).toEqual([['soon', '2026-07-01T09:00']]);
});

test('an estimate earlier than the due date brings due soon forward', () => {
  const plan = planNotifications([due({ dueKm: 60000, dueDate: '2026-12-01', estimatedDate: '2026-08-01' })], [], new Map(), TODAY);

  expect(plan.scheduled.map((s) => [s.notice.status, s.at])).toEqual([
    ['soon', '2026-07-02T09:00'],
    ['overdue', '2026-12-01T09:00'],
  ]);
});

test('scheduled notices fire at the chosen time, and paperwork warns the chosen days early', () => {
  const doc: DocDue = { id: 'car:insurance', item: 'Insurance', car: 'Corolla', date: '2026-09-10' };

  const plan = planNotifications([due({ dueDate: '2026-07-31' })], [doc], new Map(), TODAY, { time: '18:30', docLeadDays: 10 });

  expect(plan.scheduled.map((s) => s.at)).toEqual([
    '2026-07-01T18:30',
    '2026-07-31T18:30',
    '2026-08-31T18:30',
    '2026-09-10T18:30',
  ]);
});

test('a km nudge shows once its day has come, else is scheduled, with its own text as the title', () => {
  const nudge = (date: string) => ({ id: 'car:km', item: 'Time to update the km', car: 'Corolla', date });

  const past = planNotifications([], [], new Map(), TODAY, { nudges: [nudge('2026-05-20')] });

  expect(past.now).toEqual([{ key: 'car:km:soon:2026-05-20:', status: 'soon', item: 'Time to update the km', car: 'Corolla', plain: true }]);

  const coming = planNotifications([], [], new Map(), TODAY, { nudges: [nudge('2026-06-20')] });

  expect(coming.scheduled.map((s) => s.at)).toEqual(['2026-06-20T09:00']);
});
