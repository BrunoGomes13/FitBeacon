import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getTrainingProgress } from '../src/api/trainingProgress.ts';
import { BeaconStateMachine } from '../src/beacon/BeaconStateMachine.ts';
import { MockBeaconProvider } from '../src/beacon/MockBeaconProvider.ts';
import { SessionConclusionController } from '../src/student/SessionConclusionController.ts';
import {
  getDetectedEquipmentRoute,
  getEquipmentRoute,
  shouldShowNearbyEquipmentBanner,
  shouldShowNearbyEquipmentPrompt,
} from '../src/student/homePresentation.ts';
import {
  createWorkoutStart,
  getWorkoutRoute,
  shouldConcludeStartedWorkout,
} from '../src/student/workoutPresentation.ts';

const equipment = {
  _id: 'equipment-id',
  gymId: 'gym-id',
  name: 'Leg press',
  areaId: { _id: 'area-id', name: 'Musculação', description: '' },
  beacon: {
    uuid: 'b6f2d3b0-2a7c-4c52-8e90-02bd52100001',
    major: 12,
    minor: 34,
    txPower: -59,
    rssiEnter: -65,
    rssiExit: -75,
  },
  adjustments: [],
  exerciseIds: [],
  media: {},
};

test('gera a rota correta para abrir o equipamento', () => {
  assert.equal(
    getEquipmentRoute(equipment),
    '/equipment?equipmentId=equipment-id&uuid=b6f2d3b0-2a7c-4c52-8e90-02bd52100001&major=12&minor=34',
  );
});

test('exibe o banner de proximidade apenas com equipamento detectado e Bluetooth ativo', () => {
  assert.equal(shouldShowNearbyEquipmentBanner(null), false);
  assert.equal(shouldShowNearbyEquipmentBanner(equipment), true);
  assert.equal(shouldShowNearbyEquipmentBanner(equipment, false), false);
});

test('exibe o aviso de equipamento próximo nas áreas principais do aluno', () => {
  for (const pathname of [
    '/equipment-list',
    '/equipment',
    '/history',
    '/history-detail',
    '/profile',
    '/profile-info',
  ]) {
    assert.equal(shouldShowNearbyEquipmentPrompt(pathname), true);
  }
  assert.equal(shouldShowNearbyEquipmentPrompt('/home'), false);
  assert.equal(shouldShowNearbyEquipmentPrompt('/equipment', true), false);
  assert.equal(shouldShowNearbyEquipmentPrompt('/workout'), false);
});

test('beacon abre o equipamento já no primeiro exercício vinculado e na aba de execução', () => {
  const withExercises = {
    ...equipment,
    exerciseIds: [{ _id: 'exercise-first' }, { _id: 'exercise-second' }],
  };

  assert.equal(
    getDetectedEquipmentRoute(withExercises),
    '/equipment?equipmentId=equipment-id&uuid=b6f2d3b0-2a7c-4c52-8e90-02bd52100001&major=12&minor=34&exerciseId=exercise-first&tab=execution',
  );
});

test('treino inicia o exercício escolhido e mantém identidade, origem e séries ao retomar', () => {
  const withExercises = {
    ...equipment,
    exerciseIds: [{ _id: 'exercise-a' }, { _id: 'exercise-b' }],
  };
  const manualWorkout = createWorkoutStart(
    withExercises,
    'exercise-b',
    null,
    undefined,
    () => 'manual-session',
    () => 1_000,
  );
  assert.equal(manualWorkout.origin, 'manual');
  assert.equal(manualWorkout.exerciseId, 'exercise-b');
  assert.equal(manualWorkout.exerciseIndex, 1);
  assert.match(getWorkoutRoute(manualWorkout), /exerciseId=exercise-b/);
  assert.match(getWorkoutRoute(manualWorkout), /origin=manual/);

  const withProgress = {
    ...manualWorkout,
    accumulatedSeconds: 42,
    resumedAt: null,
    pausedAt: new Date(43_000).toISOString(),
    timerStatus: 'paused',
    sets: [{ exerciseId: 'exercise-a', setNumber: 1, load: 20, reps: 12 }],
  };
  const resumedWorkout = createWorkoutStart(
    withExercises,
    'exercise-a',
    withProgress,
    undefined,
    () => 'unused-session',
  );
  assert.equal(resumedWorkout.clientSessionId, 'manual-session');
  assert.equal(resumedWorkout.origin, 'manual');
  assert.equal(resumedWorkout.exerciseId, 'exercise-a');
  assert.equal(resumedWorkout.accumulatedSeconds, 42);
  assert.equal(resumedWorkout.timerStatus, 'paused');
  assert.deepEqual(resumedWorkout.sets, withProgress.sets);

  const beaconWorkout = createWorkoutStart(
    withExercises,
    'exercise-a',
    null,
    { clientSessionId: 'beacon-session', startedAt: 1_000 },
    () => 'unused-session',
    () => 30_000,
  );
  assert.equal(beaconWorkout.origin, 'beacon');
  assert.equal(beaconWorkout.clientSessionId, 'beacon-session');
  assert.equal(beaconWorkout.startedAt, new Date(30_000).toISOString());
});

test('aproximar do beacon não conclui sessão; só a sessão de um treino iniciado pode ser salva', () => {
  assert.equal(shouldConcludeStartedWorkout(null, 'nearby-beacon-session'), false);
  assert.equal(
    shouldConcludeStartedWorkout('another-workout-session', 'nearby-beacon-session'),
    false,
  );
  assert.equal(
    shouldConcludeStartedWorkout('started-workout-session', 'started-workout-session'),
    true,
  );
});

test('calcula progresso real semanal e mensal a partir do histórico', () => {
  const sessions = [
    {
      startedAt: '2026-11-02T10:00:00.000Z',
      durationSec: 3_600,
      sets: [{}, {}],
    },
    {
      startedAt: '2026-10-25T10:00:00.000Z',
      durationSec: 1_800,
      sets: [{}],
    },
  ];
  const now = new Date('2026-11-02T12:00:00.000Z');

  assert.deepEqual(getTrainingProgress(sessions, 'week', now), {
    workouts: 1,
    durationMinutes: 60,
    sets: 2,
  });
  assert.deepEqual(getTrainingProgress(sessions, 'month', now), {
    workouts: 1,
    durationMinutes: 60,
    sets: 2,
  });
});

test('Mock: aproximar, abrir, treinar, finalizar, aproximar de novo e afastar', async (context) => {
  context.mock.timers.enable({ apis: ['Date', 'setInterval'], now: 1_000 });
  const provider = new MockBeaconProvider();
  const machine = new BeaconStateMachine();
  const routes = ['/home'];
  const savedSessions = [];
  const registeredSets = [];
  const sessionByBeacon = new Map();
  const conclusion = new SessionConclusionController(() => {
    routes.splice(0, routes.length, '/home');
  });
  const handleEvents = (events) => {
    for (const event of events) {
      if (event.type === 'session-start') {
        const clientSessionId = `session-${event.at}`;
        sessionByBeacon.set(event.beacon.key, clientSessionId);
        conclusion.begin(clientSessionId);
      }
      if (event.type === 'zone-enter') {
        routes.splice(0, routes.length, '/home', getEquipmentRoute(equipment));
      }
      if (event.type === 'session-end' || event.type === 'session-discarded') {
        const clientSessionId = sessionByBeacon.get(event.session.beacon.key);
        sessionByBeacon.delete(event.session.beacon.key);
        if (!clientSessionId) continue;
        conclusion.conclude(clientSessionId, () => {
          if (event.type === 'session-end') savedSessions.push(clientSessionId);
        });
      }
    }
  };
  const ticker = globalThis.setInterval(
    () => handleEvents(machine.tick(Date.now())),
    1_000,
  );
  await provider.start(
    (reading) => handleEvents(machine.update(reading)),
    () => {},
  );
  const advance = (durationMs) => {
    for (let elapsed = 0; elapsed < durationMs; elapsed += 500) {
      context.mock.timers.tick(500);
    }
  };

  try {
    provider.simulate('approach');
    advance(35_000);
    assert.equal(routes.length, 2);
    assert.match(routes[1], /^\/equipment\?/);
    routes.push('/workout');
    assert.equal(routes.at(-1), '/workout');
    registeredSets.push({ exerciseId: 'exercise-id', setNumber: 1, load: 20, reps: 12 });
    assert.equal(registeredSets.length, 1);

    provider.simulate('exit');
    handleEvents(machine.reset(Date.now()));
    assert.deepEqual(routes, ['/home']);
    assert.equal(savedSessions.length, 1);

    provider.simulate('approach');
    advance(35_000);
    assert.equal(routes.length, 2);
    provider.simulate('exit');
    advance(15_000);
    assert.deepEqual(routes, ['/home']);
    assert.equal(savedSessions.length, 2);
    assert.equal(registeredSets[0].reps, 12);
  } finally {
    globalThis.clearInterval(ticker);
    await provider.stop();
  }
});
