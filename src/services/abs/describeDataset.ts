import type { DatasetDescription, DimensionValue } from '../../types/abs.js';

/**
 * Turns an `availableconstraint/{id}?references=all` response (SDMX-JSON) into
 * what a caller needs to filter the dataset.
 *
 * The code lists alone are not enough: they include parent codes with no data
 * of their own. The constraint holds the codes that really occur, so values are
 * the intersection of the two.
 *
 * `search` keeps values whose code equals it, or whose name contains every
 * word. `limit` caps the values listed for each dimension.
 */
export function describeDataset(body: unknown, search: string, limit: number): DatasetDescription {
    const data = asRecord(asRecord(body)?.data);
    const dataflow = records(data?.dataflows)[0];
    const constraint = records(data?.dataConstraints)[0];
    const components = asRecord(records(data?.dataStructures)[0]?.dataStructureComponents);
    const dimensions = records(asRecord(components?.dimensionList)?.dimensions);
    if (!dataflow || !constraint || dimensions.length === 0) {
        throw new Error('Unexpected dataset structure in ABS API response');
    }

    const available = new Map(
        records(constraint.cubeRegions)
            .flatMap((region) => records(region.keyValues))
            .map((entry) => [entry.id, entry])
    );
    const matches = valueMatcher(search);

    const described = [...dimensions]
        .sort((a, b) => Number(a.position) - Number(b.position))
        .map((dimension) => {
            const used = new Set(
                records(available.get(dimension.id)?.values).map(({ value }) => value)
            );
            const values = codesFor(dimension, data?.codelists).filter(
                (code) => used.has(code.id) && matches(code)
            );
            return {
                id: String(dimension.id),
                name: conceptName(dimension, data?.conceptSchemes),
                valueCount: values.length,
                values: values.slice(0, limit),
            };
        });

    const timeRange = [...available.values()]
        .map((entry) => asRecord(entry.timeRange))
        .find((range) => range !== undefined);
    const count = records(constraint.annotations).find(({ id }) => id === 'obs_count')?.title;

    return {
        name: String(dataflow.name),
        ...(count !== undefined && { observations: Number(count) }),
        ...period('startPeriod', timeRange),
        ...period('endPeriod', timeRange),
        keyFormat: described.map(({ id }) => id).join('.'),
        dimensions: described,
    };
}

function valueMatcher(search: string): (value: DimensionValue) => boolean {
    const query = search.trim().toLowerCase();
    if (query === '') return () => true;
    const words = query.split(/\s+/);
    return ({ id, name }) => {
        const text = name.toLowerCase();
        return id.toLowerCase() === query || words.every((word) => text.includes(word));
    };
}

/** The codes a dimension can take, from the code list its URN points to. */
function codesFor(dimension: Record<string, unknown>, codelists: unknown): DimensionValue[] {
    const urn = asRecord(dimension.localRepresentation)?.enumeration;
    const codelist = records(codelists).find((list) => reference(list) === urnReference(urn));
    return records(codelist?.codes).map(({ id, name }) => ({ id: String(id), name: String(name) }));
}

/** A dimension's readable name, falling back to its id. */
function conceptName(dimension: Record<string, unknown>, schemes: unknown): string {
    // `...Concept=ABS:CS_COMMON(1.0.0).FREQ`: the scheme, then the concept id.
    const target = urnReference(dimension.conceptIdentity);
    const concept = records(schemes)
        .flatMap((scheme) =>
            records(scheme.concepts).map(({ id, name }) => ({
                key: `${reference(scheme)}.${id}`,
                name,
            }))
        )
        .find(({ key }) => key === target);
    return String(concept?.name ?? dimension.id);
}

function reference({ agencyID, id, version }: Record<string, unknown>): string {
    return `${agencyID}:${id}(${version})`;
}

/** The part of an SDMX URN after `=`, e.g. `ABS:CL_FREQ(1.0.0)`. */
function urnReference(urn: unknown): string | undefined {
    return typeof urn === 'string' ? urn.split('=')[1] : undefined;
}

/** `{ startPeriod: '2001-01-01' }`, or nothing when the response has no range. */
function period(
    key: 'startPeriod' | 'endPeriod',
    timeRange: Record<string, unknown> | undefined
): Record<string, string> {
    const value = asRecord(timeRange?.[key])?.period;
    return typeof value === 'string' ? { [key]: value.slice(0, 10) } : {};
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;
}

function records(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.map(asRecord).filter((entry) => entry !== undefined) : [];
}
