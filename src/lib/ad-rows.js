import config from '../../data/config.json' with { type: 'json' };

/** Where the ads of a list of records stand (config.ads): after `listAfter` rows, then every `listEvery`, `listMax` at most. */
const { listAfter, listEvery, listMax } = config.ads;

/** How many ads stand before the row at this index (0: the first row). */
export const adsBefore = (index) => (index < listAfter ? 0 : Math.min(listMax, 1 + Math.floor((index - listAfter) / listEvery)));

/** Whether an ad stands right before the row at this index. */
export const adAt = (index) => index > 0 && adsBefore(index) > adsBefore(index - 1);
