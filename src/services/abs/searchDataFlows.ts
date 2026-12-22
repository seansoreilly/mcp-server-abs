import type { DataFlow } from '../../types/abs.js';

/** Long enough to tell two datasets apart, short enough to list many. */
const MAX_DESCRIPTION_LENGTH = 300;

/** Lower is better; `undefined` means the dataflow does not match. */
function matchRank(flow: DataFlow, query: string, words: string[]): number | undefined {
    const id = flow.id.toLowerCase();
    const name = flow.name.toLowerCase();
    const title = `${id} ${name}`;
    const everything = `${title} ${flow.description.toLowerCase()}`;

    if (id === query) return 0;
    if (name.startsWith(query)) return 1;
    if (words.every((word) => title.includes(word))) return 2;
    if (words.every((word) => everything.includes(word))) return 3;
    return undefined;
}

/**
 * Finds dataflows containing every word of `search`, ignoring case.
 *
 * An exact id comes first, then names starting with the search, then other
 * matches on id and name, then matches that need the description. Within each
 * group the original order is kept. A blank search matches everything.
 */
export function searchDataFlows(flows: DataFlow[], search: string): DataFlow[] {
    const query = search.trim().toLowerCase();
    if (query === '') return flows;

    const words = query.split(/\s+/);
    return flows
        .flatMap((flow) => {
            const rank = matchRank(flow, query, words);
            return rank === undefined ? [] : [{ flow, rank }];
        })
        .sort((a, b) => a.rank - b.rank)
        .map(({ flow }) => flow);
}

/** The listing form of a dataflow: declared fields only, description shortened. */
export function summariseDataFlow(flow: DataFlow): DataFlow {
    const { id, agencyID, version, name, description } = flow;
    return {
        id,
        agencyID,
        version,
        name,
        description:
            description.length > MAX_DESCRIPTION_LENGTH
                ? `${description.slice(0, MAX_DESCRIPTION_LENGTH - 1).trimEnd()}…`
                : description,
    };
}
