import { expect, test } from '@playwright/test';
import sample from '../data/samples/position-report.sample.json';
import { positionReportToVessel } from '../lib/aisstream/position-report';

type ReportOverrides = {
  messageType?: unknown;
  metadata?: {
    MMSI?: unknown;
    ShipName?: unknown;
    time_utc?: unknown;
  };
  position?: {
    Latitude?: unknown;
    Longitude?: unknown;
    Sog?: unknown;
    Cog?: unknown;
  };
};

function makeReport(overrides: ReportOverrides = {}) {
  return {
    MessageType: overrides.messageType ?? 'PositionReport',
    MetaData: {
      MMSI: 235091175,
      ShipName: 'OSPREY BA4',
      time_utc: '2026-11-26 18:52:09.438777476 +0000 UTC',
      ...overrides.metadata,
    },
    Message: {
      PositionReport: {
        Latitude: 50.857141666666664,
        Longitude: 0.9891966666666666,
        Sog: 6.9,
        Cog: 77.2,
        ...overrides.position,
      },
    },
  };
}

test('Преобразует образец AIS в судно по полям PositionReport', () => {
  expect(positionReportToVessel(sample.raw)).toEqual({
    id: '235091175',
    name: 'OSPREY BA4',
    lat: 50.857141666666664,
    lon: 0.9891966666666666,
    speedKnots: 6.9,
    courseDeg: 77.2,
    timestamp: '2026-11-26T18:52:09.438Z',
    source: 'aisstream',
  });
});

test('Обрезает название и оставляет неизвестные speed и course как null', () => {
  expect(
    positionReportToVessel(
      makeReport({
        metadata: { ShipName: '  OSPREY BA4  ' },
        position: { Sog: undefined, Cog: 360 },
      }),
    ),
  ).toEqual({
    id: '235091175',
    name: 'OSPREY BA4',
    lat: 50.857141666666664,
    lon: 0.9891966666666666,
    speedKnots: null,
    courseDeg: null,
    timestamp: '2026-11-26T18:52:09.438Z',
    source: 'aisstream',
  });
});

test('Пустое или отсутствующее MMSI и непарсимое время отбрасывают отчёт', () => {
  for (const mmsi of [undefined, null, '', '   ']) {
    expect(positionReportToVessel(makeReport({ metadata: { MMSI: mmsi } }))).toBeNull();
  }

  for (const timeUtc of [undefined, '', 'not a date', '2026-02-30 12:00:00 +0000 UTC']) {
    expect(
      positionReportToVessel(makeReport({ metadata: { time_utc: timeUtc } })),
    ).toBeNull();
  }
});

test('Нечисловые и выходящие за диапазон координаты отбрасывают отчёт', () => {
  for (const latitude of [undefined, '50.8', Number.NaN, 91, -91]) {
    expect(
      positionReportToVessel(makeReport({ position: { Latitude: latitude } })),
    ).toBeNull();
  }

  for (const longitude of [undefined, '1.2', Number.NaN, 181, -181]) {
    expect(
      positionReportToVessel(makeReport({ position: { Longitude: longitude } })),
    ).toBeNull();
  }
});

test('Скорость и курс принимают ноль, а значения вне диапазонов становятся null', () => {
  const zeroValues = positionReportToVessel(
    makeReport({ position: { Sog: 0, Cog: 0 } }),
  );
  expect(zeroValues?.speedKnots).toBe(0);
  expect(zeroValues?.courseDeg).toBe(0);

  for (const speedKnots of [-1, 102.3, Number.POSITIVE_INFINITY, '8']) {
    expect(
      positionReportToVessel(makeReport({ position: { Sog: speedKnots } }))
        ?.speedKnots,
    ).toBeNull();
  }

  for (const courseDeg of [-1, 360, Number.POSITIVE_INFINITY, '90']) {
    expect(
      positionReportToVessel(makeReport({ position: { Cog: courseDeg } }))
        ?.courseDeg,
    ).toBeNull();
  }
});

test('Отклоняет сообщение другого типа и пустое название делает null', () => {
  expect(
    positionReportToVessel(makeReport({ messageType: 'SubscriptionConfirmation' })),
  ).toBeNull();
  expect(
    positionReportToVessel(makeReport({ metadata: { ShipName: '   ' } }))?.name,
  ).toBeNull();
});
