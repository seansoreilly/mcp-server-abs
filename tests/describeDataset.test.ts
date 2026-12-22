import fs from 'node:fs/promises';
import path from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { describeDataset } from '../src/services/abs/describeDataset.js';
import { repoRoot } from './helpers.js';

/** A real ABS response for CPI, captured 2026-12-22 with links and translations removed. */
let cpi: unknown;

beforeAll(async () => {
    const file = path.join(repoRoot, 'tests', 'fixtures', 'cpi-availability.json');
    cpi = JSON.parse(await fs.readFile(file, 'utf8'));
});

describe('describeDataset', () => {
    it('summarises the dataset', () => {
        expect(describeDataset(cpi, '', 20)).toMatchObject({
            name: 'Consumer Price Index (CPI)',
            observations: 369098,
            startPeriod: '1948-07-01',
            endPeriod: '2026-10-31',
            keyFormat: 'MEASURE.INDEX.TSEST.REGION.FREQ',
        });
    });

    it('lists dimensions in key order with readable names and values', () => {
        const { dimensions } = describeDataset(cpi, '', 20);
        expect(dimensions.map(({ id }) => id)).toEqual([
            'MEASURE',
            'INDEX',
            'TSEST',
            'REGION',
            'FREQ',
        ]);
        expect(dimensions[4]).toEqual({
            id: 'FREQ',
            name: 'Frequency',
            valueCount: 2,
            values: [
                { id: 'M', name: 'Monthly' },
                { id: 'Q', name: 'Quarterly' },
            ],
        });
    });

    it('leaves out codes that have no data', () => {
        // The code list has 166 entries; only 161 appear in the data.
        const index = describeDataset(cpi, '', 1000).dimensions[1];
        expect(index.valueCount).toBe(161);
        expect(index.values).toHaveLength(161);
    });

    it('limits values per dimension but counts them all', () => {
        const index = describeDataset(cpi, '', 3).dimensions[1];
        expect(index.values).toHaveLength(3);
        expect(index.valueCount).toBe(161);
    });

    it('searches value names, keeping every dimension', () => {
        const { dimensions } = describeDataset(cpi, 'MELBOURNE', 20);
        expect(dimensions).toHaveLength(5);
        expect(dimensions[3].values).toEqual([{ id: '2', name: 'Melbourne' }]);
        expect(dimensions[1]).toMatchObject({ valueCount: 0, values: [] });
    });

    it('finds a value by its exact code', () => {
        const { dimensions } = describeDataset(cpi, '10001', 20);
        expect(dimensions[1].values.map(({ id }) => id)).toEqual(['10001']);
    });

    it.each([null, {}, { data: {} }, { data: { dataStructures: [] } }])(
        'rejects an unexpected response shape (%j)',
        (body) => {
            expect(() => describeDataset(body, '', 20)).toThrow(/unexpected/i);
        }
    );
});
