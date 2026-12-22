import { describe, expect, it } from 'vitest';
import { searchDataFlows, summariseDataFlow } from '../src/services/abs/searchDataFlows.js';
import type { DataFlow } from '../src/types/abs.js';

function flow(id: string, name: string, description = ''): DataFlow {
    return { id, agencyID: 'ABS', version: '1.0.0', name, description };
}

const flows = [
    flow('RETAIL', 'Retail trade', 'Mentions the labour force in passing'),
    flow('LF', 'Labour Force', 'Employment and unemployment'),
    flow('LF_HOURS', 'Hours worked', 'Labour Force hours'),
    flow('CPI', 'Consumer Price Index', 'Inflation'),
];

const ids = (results: DataFlow[]): string[] => results.map((result) => result.id);

describe('searchDataFlows', () => {
    it.each(['', '   '])('returns every flow in order for a blank search (%j)', (search) => {
        expect(searchDataFlows(flows, search)).toEqual(flows);
    });

    it('ignores case and surrounding whitespace', () => {
        expect(ids(searchDataFlows(flows, '  consumer PRICE '))).toEqual(['CPI']);
    });

    it('matches on description', () => {
        expect(ids(searchDataFlows(flows, 'inflation'))).toEqual(['CPI']);
    });

    it('requires every word, in any order', () => {
        expect(ids(searchDataFlows(flows, 'hours labour'))).toEqual(['LF_HOURS']);
        expect(searchDataFlows(flows, 'labour nonsense')).toEqual([]);
    });

    it('puts name matches ahead of description-only matches', () => {
        expect(ids(searchDataFlows(flows, 'labour force'))).toEqual(['LF', 'RETAIL', 'LF_HOURS']);
    });

    it('puts names that start with the search ahead of names that only contain it', () => {
        const census = [flow('C16_G43', 'Census 2016, Labour force status'), ...flows];
        expect(ids(searchDataFlows(census, 'labour force')).slice(0, 2)).toEqual(['LF', 'C16_G43']);
    });

    it('puts an exact id match first', () => {
        const withPrefix = [flow('LF_HOURS', 'Hours'), flow('LF', 'Labour Force')];
        expect(ids(searchDataFlows(withPrefix, 'lf'))).toEqual(['LF', 'LF_HOURS']);
    });

    it('treats regular expression characters literally', () => {
        expect(searchDataFlows(flows, '.*')).toEqual([]);
    });
});

describe('summariseDataFlow', () => {
    it('leaves a short description alone and drops undeclared fields', () => {
        const source = {
            ...flow('CPI', 'Consumer Price Index', 'Inflation'),
            structure: { id: 'CPI', version: '1.0.0', agencyID: 'ABS' },
        };
        expect(summariseDataFlow(source)).toEqual(flow('CPI', 'Consumer Price Index', 'Inflation'));
    });

    it('shortens a long description and marks it as cut', () => {
        const { description } = summariseDataFlow(flow('X', 'X', 'word '.repeat(200)));
        expect(description.length).toBeLessThanOrEqual(300);
        expect(description).toMatch(/word…$/);
    });
});
