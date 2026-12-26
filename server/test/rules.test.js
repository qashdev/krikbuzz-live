import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://unused';
process.env.JWT_SECRET ??= 'test-secret-test-secret-test-secret!';
const { isFaithful } = await import('../src/commentary.js');
const { bucketFor, isOpen, nextOver, pointsFor } = await import('../src/predictions.js');
const { addWait, isObviousAbuse, takeSlot } = await import('../src/chat.js');
const { isGrounded } = await import('../src/summary.js');

test('buckets and points', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 36].map(bucketFor), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  assert.deepEqual([pointsFor('0-5', 5), pointsFor('0-5', 6), pointsFor('0-5', 11), pointsFor('11+', 8)], [10, 3, 0, 3]);
});

test('an over is open until its first ball', () => {
  const ball = { innings: 1, over: 4, inningsOver: false, matchOver: false };
  assert.deepEqual([isOpen(ball, 1, 4), isOpen(ball, 1, 5), isOpen(ball, 2, 1), isOpen(null, 1, 1)], [false, true, true, true]);
  assert.equal(isOpen({ ...ball, inningsOver: true }, 1, 5), false);
  assert.deepEqual(nextOver(ball), { innings: 1, over: 5 });
  assert.deepEqual(nextOver({ ...ball, over: 20 }), { innings: 2, over: 1 });
  assert.equal(nextOver({ ...ball, innings: 2, over: 20 }), null);
});

test('commentary that disagrees with the ball is refused', () => {
  const ball = { batter: 'Karan Malhotra', bowler: 'Samar Shaikh', batRuns: 1, extraType: null, wicketType: null };
  assert.ok(isFaithful('Malhotra nudges it away and jogs a comfortable single.', ball));
  for (const line of [
    'Malhotra moves to 47 with a single.', 'Malhotra launches it for a huge six!', 'Malhotra is caught, a big wicket!',
    'Malhotra brings up his fifty in style.', 'Rane and Malhotra steal a single.', null,
  ]) assert.equal(isFaithful(line, ball), false, String(line));
  const out = { ...ball, batRuns: 0, wicketType: 'lbw' };
  assert.ok(isFaithful('Shaikh traps Malhotra lbw, and he has to go!', out));
  assert.equal(isFaithful('Shaikh has Malhotra caught and he is gone!', out), false);
});

test('a summary with a number that is not in the facts is refused', () => {
  const facts = ['Mumbai 150/6 in 20.0 overs.', 'Rane made 52 off 30 balls.'];
  assert.ok(isGrounded({ headline: 'Rane leads Mumbai', highlights: ['Mumbai made 150/6.', 'Rane hit 52.', 'It took 30 balls.'] }, facts));
  assert.equal(isGrounded({ headline: 'Rane leads Mumbai', highlights: ['Mumbai made 151.', 'Rane hit 52.', 'x'] }, facts), false);
  assert.equal(isGrounded(null, facts), false);
});

test('word list catches disguises but not cricket talk', () => {
  for (const text of ['ch.u.t.i.y.a', 'you b1tch', 'f**k off', 'MADARCHOD', 'you are an idiot', 'You stupid loser', 'tu bewakoof hai', 'I will kill you', 'shut up']) assert.ok(isObviousAbuse(text), text);
  for (const text of ['what a shot', 'Rane is rubbish today', 'Shikhar hit it', 'class innings, 45 off 30', 'Assam fans here', 'what a stupid shot', 'that was a useless over', 'he will find the gap', 'your team is winning']) assert.equal(isObviousAbuse(text), false, text);
});

test('5 messages in 10 seconds, then the window slides', () => {
  const results = [0, 1, 2, 3, 4, 5].map((t) => takeSlot('u1', 1000 + t));
  assert.deepEqual(results, [true, true, true, true, true, false]);
  assert.equal(takeSlot('u1', 11_001), true);
});

test('a slow check does not let a sixth message through', () => {
  let now = 50_000;
  const results = [];
  for (let i = 0; i < 6; i++) {
    results.push(takeSlot('slow', now));
    now += 3000; // each message waits 3 s for moderation
    addWait('slow', 3000, now);
  }
  assert.deepEqual(results, [true, true, true, true, true, false]);
  assert.equal(takeSlot('slow', now + 10_001), true);
});
