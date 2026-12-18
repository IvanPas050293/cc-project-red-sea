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

function makeSyntheticReport(overrides: ReportOverrides = {}) {
  const base = structuredClone(sample.raw);
  return {
    ...base,
    MessageType: overrides.messageType ?? base.MessageType,
    MetaData: { ...base.MetaData, ...overrides.metadata },
    Message: {
      ...base.Message,
      PositionReport: {
        ...base.Message.PositionReport,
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

test('Синтетический вариант обрезает название и оставляет неизвестные speed и course как null', () => {
  expect(
    positionReportToVessel(
      makeSyntheticReport({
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

test('Синтетические варианты с пустым MMSI или неверным временем отбрасываются', () => {
  for (const mmsi of [undefined, null, '', '   ']) {
    expect(positionReportToVessel(makeSyntheticReport({ metadata: { MMSI: mmsi } }))).toBeNull();
  }

  for (const timeUtc of [undefined, '', 'not a date', '2026-02-30 12:00:00 +0000 UTC']) {
    expect(
      positionReportToVessel(makeSyntheticReport({ metadata: { time_utc: timeUtc } })),
    ).toBeNull();
  }
});

test('Синтетические координаты вне диапазона и строковые координаты отбрасываются', () => {
  for (const latitude of [undefined, '50.8', Number.NaN, 91, -91]) {
    expect(
      positionReportToVessel(makeSyntheticReport({ position: { Latitude: latitude } })),
    ).toBeNull();
  }

  for (const longitude of [undefined, '1.2', Number.NaN, 181, -181]) {
    expect(
      positionReportToVessel(makeSyntheticReport({ position: { Longitude: longitude } })),
    ).toBeNull();
  }

  expect(
    positionReportToVessel(
      makeSyntheticReport({ position: { Latitude: 95, Longitude: -200 } }),
    ),
  ).toBeNull();
});

test('Синтетические варианты сохраняют нулевые скорость и курс, остальные значения валидируют', () => {
  const zeroValues = positionReportToVessel(
    makeSyntheticReport({ position: { Sog: 0, Cog: 0 } }),
  );
  expect(zeroValues?.speedKnots).toBe(0);
  expect(zeroValues?.courseDeg).toBe(0);

  for (const speedKnots of [-1, 102.3, Number.POSITIVE_INFINITY, '8']) {
    expect(
      positionReportToVessel(makeSyntheticReport({ position: { Sog: speedKnots } }))
        ?.speedKnots,
    ).toBeNull();
  }

  for (const courseDeg of [-1, 360, Number.POSITIVE_INFINITY, '90']) {
    expect(
      positionReportToVessel(makeSyntheticReport({ position: { Cog: courseDeg } }))
        ?.courseDeg,
    ).toBeNull();
  }
});

test('Синтетическое неподходящее сообщение отклоняется, пустое название становится null', () => {
  expect(
    positionReportToVessel(makeSyntheticReport({ messageType: 'SubscriptionConfirmation' })),
  ).toBeNull();
  expect(
    positionReportToVessel(makeSyntheticReport({ metadata: { ShipName: '   ' } }))?.name,
  ).toBeNull();
});
